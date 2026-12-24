import { existsSync } from 'node:fs';
import type { ServerResponse } from 'node:http';
import { isIP } from 'node:net';
import { join, resolve } from 'node:path';
import { onError, ORPCError } from '@orpc/server';
import { RPCHandler } from '@orpc/server/node';
import express, { type RequestHandler } from 'express';
import { pinoHttp } from 'pino-http';
import { config } from '#/config.ts';
import { logger } from '#/logger.ts';
import { router } from '#/router.ts';
import { headerOf, logFailure } from '#/rpc.ts';

/** Whether an IP address is this device's own for itself: what comes from one never left it. */
const isLoopback = (address = '') =>
  isIP(address) !== 0 && (address === '::1' || /^(::ffff:)?127\./.test(address));

/** The device a web address names, whatever this one calls itself in it. */
const machineOf = (address: string) => {
  const host = URL.parse(address)?.hostname.replace(/^\[|\]$/g, '') ?? '';

  return isLoopback(host) ? 'localhost' : host;
};

/**
 * Refuses a call from another site's page, as a browser says by its Origin: none open on the till
 * may drive it. And one that came by a name: the till is opened by its address, while a site can
 * point its own name at this device to pass for the till's page (DNS rebinding).
 */
const checkPage = (host: string | undefined, origin: string | undefined) => {
  const machine = machineOf(`http://${host}`);
  const byAddress = machine === 'localhost' || isIP(machine) !== 0;

  if (!byAddress || (origin !== undefined && machineOf(origin) !== machine)) {
    throw new ORPCError('FORBIDDEN', {
      message: 'Кассыг зөвхөн өөрийнх нь хаягаар, жишээ нь http://192.168.1.20:3489 гэж нээнэ',
    });
  }
};

/** The most a call may send, in bytes: many times the longest order. */
const LARGEST_BODY = 1024 * 1024;

/**
 * Refuses a call that sends more, or doesn't say how much, before any of it is read: a caller needs no
 * sign-in to fill the hub's memory. A browser always says.
 */
const checkSize: RequestHandler = ({ headers }, res, next) => {
  if (!headers['transfer-encoding'] && Number(headers['content-length'] ?? 0) <= LARGEST_BODY) {
    next();

    return;
  }

  res.set('Connection', 'close').sendStatus(413);
};

const rpc = new RPCHandler(router, {
  interceptors: [
    onError(logFailure),
    (call) => {
      const { headers } = call.request;

      checkPage(headerOf(headers, 'host'), headerOf(headers, 'origin'));

      return call.next();
    },
  ],
});

/** The till's calls now running, each until its answer has gone. */
const running = new Map<ServerResponse, Promise<unknown>>();

/** Settles once the calls now running are answered. A screen's live stream, begun, never ends itself. */
export const answered = () =>
  Promise.allSettled(
    [...running].flatMap(([res, call]) => (res.headersSent && !res.writableEnded ? [] : [call])),
  );

/** The hub: the till's API at /rpc and its pages; requests log to `log` (tests pass their own). */
export const createApp = (log = logger) => {
  const app = express();

  app.disable('x-powered-by');
  app.use(pinoHttp({ logger: log }));
  // No site may show the till inside its own page, for a cashier to press what they don't see.
  app.use((_req, res, next) => {
    res.setHeader('X-Frame-Options', 'DENY');
    next();
  });

  /** Answers once the hub is up: it listens only when its database is open and migrated. */
  app.get('/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.use('/rpc', checkSize, async (req, res, next) => {
    const call = rpc.handle(req, res, {
      prefix: '/rpc',
      context: {
        authorization: req.headers.authorization,
        onDevice: isLoopback(req.socket.remoteAddress),
      },
    });

    running.set(res, call);

    const { matched } = await call.finally(() => running.delete(res));

    if (!matched) next();
  });

  const uiDir = config.uiDir && resolve(config.uiDir);

  if (uiDir && existsSync(join(uiDir, 'index.html'))) {
    app.use(express.static(uiDir));
    // The till routes in the browser: every other page is its index.html.
    app.get('/{*path}', (_req, res) => {
      res.sendFile('index.html', { root: uiDir });
    });
  }

  return app;
};
