import { z } from 'zod';
import type { SqlValue } from '#/device.ts';
import type { AppAnswer, AppRequest } from './messages.ts';

// The app as the hub in its web worker reaches it: each request goes out on the port with a number,
// and the answer comes back with the same one.

const Rows = z.array(z.array(z.union([z.string(), z.number(), z.null()])));

/** The longest the app may take over a call whose own limit isn't known. */
const LONGEST_MS = 120_000;

/** The statuses an answer has no body with: `Response` refuses even an empty one. */
const NO_BODY = new Set([204, 205, 304]);

/** Rejects once the signal does, with why. */
const untilAborted = (signal: AbortSignal) =>
  new Promise<never>((_resolve, reject) => {
    const abort = () => {
      const reason: unknown = signal.reason;

      reject(reason instanceof Error ? reason : new Error('The call was aborted'));
    };

    if (signal.aborted) abort();
    else signal.addEventListener('abort', abort, { once: true });
  });

const failureOf = (answer: AppAnswer) =>
  answer.kind === 'failed' ? answer.error : `The app answered with ${answer.kind}`;

const timeoutSignal = AbortSignal.timeout.bind(AbortSignal);

/** What the hub asks of the app over its port: the database, and the network as `fetch` gives it. */
export const appOver = (port: MessagePort) => {
  const waiting = new Map<number, (answer: AppAnswer) => void>();
  const limits = new WeakMap<AbortSignal, number>();
  let asked = 0;

  port.addEventListener('message', ({ data }: { data: AppAnswer }) => {
    waiting.get(data.id)?.(data);
    waiting.delete(data.id);
  });
  port.start();

  const ask = (request: (id: number) => AppRequest) =>
    new Promise<AppAnswer>((resolve) => {
      asked += 1;
      waiting.set(asked, resolve);
      port.postMessage(request(asked));
    });

  return {
    open: async () => {
      const answer = await ask((id) => ({ id, kind: 'open' }));

      if (answer.kind !== 'opened') throw new Error(failureOf(answer));
    },

    query: async (sql: string, params: SqlValue[]) => {
      const answer = await ask((id) => ({
        id,
        kind: 'query',
        sql,
        params: JSON.stringify(params),
      }));

      if (answer.kind !== 'rows') throw new Error(failureOf(answer));

      return Rows.parse(JSON.parse(answer.rows));
    },

    /**
     * `AbortSignal.timeout`, remembering for how long: a signal doesn't say, and the app must know,
     * or it goes on with a call the hub has given up.
     */
    timeout: (ms: number) => {
      const signal = timeoutSignal(ms);

      limits.set(signal, ms);

      return signal;
    },

    /** `fetch` through the app, for its callers the same: what fails, or is aborted, rejects. */
    fetch: async (input: string | URL | Request, init?: RequestInit) => {
      const request = new Request(input, init);
      const signal = init?.signal ?? request.signal;

      signal.throwIfAborted();

      const body = await request.text();

      const call = ask((id) => ({
        id,
        kind: 'http',
        request: {
          url: request.url,
          method: request.method,
          headers: Object.fromEntries(request.headers),
          body: body || null,
          timeoutMs: limits.get(signal) ?? LONGEST_MS,
        },
      }));

      const answer = await Promise.race([call, untilAborted(signal)]);

      if (answer.kind !== 'http') throw new TypeError(failureOf(answer));

      const { status, headers, body: text } = answer.answer;

      return new Response(NO_BODY.has(status) ? null : text, { status, headers });
    },
  };
};
