import { os } from '@orpc/server';

/** server.ts passes the request's Authorization header: a signed-in cashier's session. */
export const base = os.$context<{ authorization: string | undefined }>();
