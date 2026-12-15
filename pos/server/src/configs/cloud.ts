import { ORPCError } from '@orpc/server';
import { ClientConfig, ConfigRevision, PosPing } from '@retail/api/pos-client';
import { z } from 'zod';
import { config } from '#/config.ts';

const Refusal = z.object({ message: z.string() });

/** The retail API's refusal for the till: its token, its request, or the API itself failing. */
const refusalCode = (status: number) => {
  if (status === 401) return 'UNAUTHORIZED';

  return status < 500 ? 'BAD_REQUEST' : 'BAD_GATEWAY';
};

/**
 * Calls the retail API's `/pos-client` signed with the POS token, and parses its answer. A call the
 * till waits on while selling gives up after `timeoutMs`, so an order is never held up for long
 * when the internet is down.
 */
export const callRetail = async <T extends z.ZodType>(
  token: string,
  path: string,
  schema: T,
  body?: unknown,
  { timeoutMs = 30_000 }: { timeoutMs?: number } = {},
): Promise<z.infer<T>> => {
  const url = `${config.retailUrl}/pos-client${path}`;

  const response = await fetch(url, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      authorization: `Bearer ${token}`,
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  }).catch((error: unknown) => {
    throw new ORPCError('SERVICE_UNAVAILABLE', {
      message: `Could not reach ${url}: check the internet`,
      cause: error,
    });
  });

  const answer: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    throw new ORPCError(refusalCode(response.status), {
      message:
        Refusal.safeParse(answer).data?.message ?? `The retail API answered ${response.status}`,
    });
  }

  const parsed = schema.safeParse(answer);

  if (!parsed.success) {
    throw new ORPCError('BAD_GATEWAY', {
      message: `The retail API sent an answer this hub can't read: ${z.prettifyError(parsed.error)}`,
    });
  }

  return parsed.data;
};

/** A call the till can't make offline: out of reach, it says so in the cashier's words. */
export const needsInternet = <T>(call: Promise<T>, message: string) =>
  call.catch((error: unknown) => {
    if (error instanceof ORPCError && error.code === 'SERVICE_UNAVAILABLE') {
      throw new ORPCError('SERVICE_UNAVAILABLE', { message, cause: error });
    }

    throw error;
  });

/** Whether erxes answered each POS's last ping, and when, so devices polling at once ask once. */
const pinged = new Map<string, { online: boolean; at: number }>();

const PING_EVERY = 15_000;

/**
 * Whether erxes can serve the till now: the retail API and core both answer. Asked at most every
 * 15 s per POS. A failed ping is the answer, not an error to pass on: offline when nothing or a
 * failure answers; any other refusal (an older retail API without the ping) still answered.
 */
export const erxesAnswers = async (token: string) => {
  const last = pinged.get(token);

  if (last && Date.now() - last.at < PING_EVERY) return last.online;

  const online = await callRetail(token, '/ping', PosPing, undefined, { timeoutMs: 5000 }).then(
    () => true,
    // callRetail's codes for no answer, and for the retail API or core failing.
    (error: unknown) =>
      !(
        error instanceof ORPCError &&
        (error.code === 'SERVICE_UNAVAILABLE' || error.code === 'BAD_GATEWAY')
      ),
  );

  pinged.set(token, { online, at: Date.now() });

  return online;
};

/** Pulls the POS's config from the retail API. */
export const pullConfig = (token: string) => callRetail(token, '/config', ClientConfig);

/** The POS's config revision in erxes now: a quick question, asked every 30 s. */
export const configRevision = (token: string) =>
  callRetail(token, '/config/revision', ConfigRevision, undefined, { timeoutMs: 5000 });
