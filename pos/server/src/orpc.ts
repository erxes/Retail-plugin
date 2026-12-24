import { os } from '@orpc/server';

/** What a call comes with, over HTTP (`server.ts`) or from the app's own page (`worker/worker.ts`). */
export interface Caller {
  /** The request's Authorization header: a signed-in cashier's session. */
  authorization: string | undefined;
  /** Whether it was made on the device the hub runs on, not from another one in the store. */
  onDevice: boolean;
}

export const base = os.$context<Caller>();
