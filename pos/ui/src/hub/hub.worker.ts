import { serveWorker } from '@retail/pos-server/worker';
import type { HubStart } from '@retail/pos-server/worker/messages';

// The hub of a tablet's app, in a web worker of the till's page, whose first message starts it.
globalThis.addEventListener(
  'message',
  ({ data }: MessageEvent<HubStart>) => {
    serveWorker(data);
  },
  { once: true },
);
