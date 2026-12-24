import type { AppRequest, HubStart } from '@retail/pos-server/worker/messages';
import { till } from '@/device/plugin';
import type { Tablet } from '@/device/tillApp';
import { answerOf } from './appRequests';

/** How long the hub may take to open its database and first answer, on the slowest tablet. */
const START_MS = 60_000;

/** Whether a hub still answers, and the calls that wait for it. */
const createLine = () => {
  const waiting = new Set<(why: Error) => void>();
  let gone: Error | undefined;

  return {
    /** The hub answers no more: what waits for it fails with why, and every later call. */
    end: (why: string) => {
      gone ??= new Error(why);

      for (const fail of waiting) fail(gone);

      waiting.clear();
    },
    /** Settles as the call does, or fails as soon as the hub is gone. */
    call: <T>(make: () => Promise<T>) =>
      new Promise<T>((resolve, reject) => {
        if (gone) {
          reject(gone);

          return;
        }

        waiting.add(reject);
        make()
          .then(resolve, reject)
          .finally(() => waiting.delete(reject));
      }),
  };
};

/**
 * Starts the hub in a web worker, and answers what it asks the app for. The till's calls go through
 * `port`, each inside `call`, which fails with why once the hub never started or ended.
 */
export const startHub = (platform: Tablet) => {
  const calls = new MessageChannel();
  const app = new MessageChannel();
  const line = createLine();
  let answers = false;

  const slow = setTimeout(() => line.end('Касс удаан хугацаанд хариу өгсөнгүй'), START_MS);

  calls.port1.addEventListener(
    'message',
    () => {
      answers = true;
      clearTimeout(slow);
    },
    { once: true },
  );
  calls.port1.addEventListener('close', () => line.end('Касс ажиллаж байгаад зогссон'));
  calls.port1.start();

  app.port1.addEventListener('message', ({ data }: MessageEvent<AppRequest>) => {
    void answerOf(data).then((answer) => app.port1.postMessage(answer));
  });
  app.port1.start();

  const run = async () => {
    const { model, version } = await till.info();
    const worker = new Worker(new URL('./hub.worker.ts', import.meta.url));

    // An error in a hub that already answers is its own to log: it goes on.
    worker.addEventListener('error', ({ message }) => {
      if (!answers) line.end(message || 'Аппын файл уншигдсангүй');
    });

    const start: HubStart = {
      rpc: calls.port2,
      app: app.port2,
      platform,
      model,
      version,
    };

    worker.postMessage(start, [calls.port2, app.port2]);
  };

  run().catch((error: unknown) => line.end(error instanceof Error ? error.message : String(error)));

  return { port: calls.port1, call: line.call };
};
