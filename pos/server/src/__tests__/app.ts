import { DatabaseSync } from 'node:sqlite';
import { createORPCClient } from '@orpc/client';
import { RPCLink } from '@orpc/client/message-port';
import { z } from 'zod';
import type { AppAnswer, AppHttpRequest, AppRequest } from '#/worker/messages.ts';
import type { Client } from '#/router.ts';
import { serveWorker } from '#/worker/worker.ts';

// The Android app around the hub's worker, played over real message ports: a SQLite of its own, set
// up as Android's is, and its calls to the network.

const { fetch } = globalThis;

const Values = z.array(z.union([z.string(), z.number(), z.null()]));

/** The app's side: tests hold its start back, fail it, garble its answers, or take its network away. */
export interface App {
  open: () => Promise<void>;
  /** A statement's rows as the app gives them. */
  rows: (rows: string) => string;
  http: (request: AppHttpRequest) => Promise<Response>;
  /** What the hub asked it to call. */
  asked: AppHttpRequest[];
}

export const newApp = (): App => ({
  open: async () => undefined,
  rows: (rows) => rows,
  http: ({ url, method, headers, body }) => fetch(url, { method, headers, body }),
  asked: [],
});

const answerer = (app: App) => {
  // Android's own SQLite has foreign keys off until it is told.
  const database = new DatabaseSync(':memory:', { enableForeignKeyConstraints: false });

  return async (request: AppRequest): Promise<AppAnswer> => {
    const { id } = request;

    switch (request.kind) {
      case 'open':
        await app.open();

        return { id, kind: 'opened' };
      case 'query': {
        const statement = database.prepare(request.sql);

        statement.setReturnArrays(true);

        const values = Values.parse(JSON.parse(request.params));

        return { id, kind: 'rows', rows: app.rows(JSON.stringify(statement.all(...values))) };
      }

      case 'http': {
        app.asked.push(request.request);

        const answer = await app.http(request.request);

        return {
          id,
          kind: 'http',
          answer: {
            status: answer.status,
            headers: Object.fromEntries(answer.headers),
            body: await answer.text(),
          },
        };
      }
    }
  };
};

/** Starts the hub's worker in `app`: the till that calls it, signed in once it is given a token. */
export const startWorker = (app: App) => {
  const calls = new MessageChannel();
  const requests = new MessageChannel();
  const answerOf = answerer(app);
  const session: { token?: string } = {};

  requests.port1.addEventListener('message', ({ data }: { data: AppRequest }) => {
    void answerOf(data)
      .catch((error: unknown): AppAnswer => ({
        id: data.id,
        kind: 'failed',
        error: error instanceof Error ? error.message : String(error),
      }))
      .then((answer) => requests.port1.postMessage(answer));
  });
  requests.port1.start();

  serveWorker({
    rpc: calls.port2,
    app: requests.port2,
    platform: 'android',
    model: 'Test tablet',
    version: '2.0.0',
  });

  const till: Client = createORPCClient(
    new RPCLink({
      port: calls.port1,
      headers: (): Record<string, string> =>
        session.token ? { authorization: `Bearer ${session.token}` } : {},
    }),
  );

  calls.port1.start();

  return {
    till,
    session,
    /** Ends the app once the hub has no query out: it asks one at a time, the next test's after it. */
    close: async () => {
      await till.configs.list().catch(() => undefined);
      calls.port1.close();
      requests.port1.close();
    },
  };
};
