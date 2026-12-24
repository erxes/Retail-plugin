import { once } from 'node:events';
import { DeviceConnect } from '@retail/api/pos-client';
import express, { type Response } from 'express';
import type { z } from 'zod';

// An address that isn't the shop's erxes: a phone on its Wi-Fi, or a link someone sent. It takes any
// code, and says of itself what the test tells it.

/** A config that never ends, as one sent to fill the till's memory. */
export const ENDLESS = Symbol('endless');

const sendForever = (res: Response) => {
  const chunk = Buffer.alloc(1024 * 1024, ' ');

  const write = () => {
    if (res.closed) return;

    if (res.write(chunk)) setImmediate(write);
    else res.once('drain', write);
  };

  write();
};

/** Starts one that says it has the POS `posId`, whose config is `config`. */
export const startStranger = async (posId: string, config: unknown) => {
  const asked: z.infer<typeof DeviceConnect>[] = [];
  const pushed: unknown[] = [];
  const app = express().use(express.json());

  app.post('/pos-client/connect', (req, res) => {
    asked.push(DeviceConnect.parse(req.body));
    res.json({ token: 'a-token-of-the-stranger', posId });
  });
  app.get('/pos-client/config', (_req, res) => {
    if (config === ENDLESS) sendForever(res);
    else res.json(config);
  });
  app.post('/pos-client/orders', (req, res) => {
    pushed.push(req.body);
    res.json({ orders: [] });
  });

  const server = app.listen(0, '127.0.0.1');

  await once(server, 'listening');

  const address = server.address();

  if (!address || typeof address === 'string') throw new Error('The stranger is not on a port');

  return {
    url: `http://127.0.0.1:${address.port}`,
    asked,
    pushed,
    close: () => {
      server.close();
    },
  };
};
