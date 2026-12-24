import { z } from 'zod';

/** PosAPI may pass a receipt on to the tax office before it answers, over the shop's internet. */
const TIMEOUT_MS = 30_000;

const PutAnswer = z.object({
  status: z.string().optional(),
  id: z.string().nullish(),
  date: z.string().nullish(),
  lottery: z.string().nullish(),
  qrData: z.string().nullish(),
  message: z.string().nullish(),
});

const ErrorAnswer = z.object({ message: z.string().nullish() });

const describe = (error: unknown) =>
  error instanceof Error ? error.message : 'Could not reach PosAPI';

/** A failed call's code and words, with those of what caused it. */
const detailsOf = (error: unknown): string =>
  error instanceof Error
    ? `${'code' in error ? String(error.code) : ''} ${error.message} ${detailsOf(error.cause)}`
    : '';

/** What a call fails with that never left: no such machine, no program there, or no network at all. */
const NEVER_SENT = new RegExp(
  [
    'ECONNREFUSED|ENOTFOUND|EAI_AGAIN|EHOSTUNREACH|EHOSTDOWN|ENETUNREACH',
    'UND_ERR_CONNECT_TIMEOUT|bad port',
    // Android's own words, and iPadOS's.
    'failed to connect|unable to resolve host',
    'could not connect to the server|hostname could not be found|appears to be offline',
  ].join('|'),
  'i',
);

const send = (url: string, method: 'POST' | 'DELETE', body: unknown) =>
  fetch(`${url.replace(/\/+$/, '')}/rest/receipt`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });

/**
 * Why there is no receipt: PosAPI refused it; never heard of it; or heard, but its answer never came
 * or can't be read, so it may have issued one.
 */
type NoReceipt = 'refused' | 'unreached' | 'unanswered';

export type PutResult =
  | {
      ok: true;
      billId: string | null;
      billDate: string | null;
      lottery: string | null;
      qrData: string | null;
      response: unknown;
    }
  | { ok: false; why: NoReceipt; error: string; response: unknown };

export const putReceipt = async (url: string, receipt: unknown): Promise<PutResult> => {
  try {
    const response: unknown = await (await send(url, 'POST', receipt)).json();
    const answer = PutAnswer.parse(response);

    if (answer.status !== 'SUCCESS')
      return {
        ok: false,
        why: 'refused',
        error: answer.message ?? 'PosAPI refused the receipt',
        response,
      };

    return {
      ok: true,
      billId: answer.id ?? null,
      billDate: answer.date ?? null,
      lottery: answer.lottery ?? null,
      qrData: answer.qrData ?? null,
      response,
    };
  } catch (error) {
    const why = NEVER_SENT.test(detailsOf(error)) ? 'unreached' : 'unanswered';

    return { ok: false, why, error: describe(error), response: null };
  }
};

export interface ReturnFailure {
  error: string;
  reached: boolean;
}

export const deleteReceipt = async (
  url: string,
  bill: { id: string; date: string },
): Promise<ReturnFailure | null> => {
  try {
    const response = await send(url, 'DELETE', bill);

    if (response.ok) return null;

    const body: unknown = await response.json().catch(() => null);

    return {
      error: ErrorAnswer.safeParse(body).data?.message ?? 'PosAPI refused the return',
      reached: true,
    };
  } catch (error) {
    return { error: describe(error), reached: false };
  }
};
