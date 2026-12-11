import { z } from 'zod';

const TIMEOUT_MS = 10_000;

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

const send = (url: string, method: 'POST' | 'DELETE', body: unknown) =>
  fetch(`${url.replace(/\/+$/, '')}/rest/receipt`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });

export type PutResult =
  | {
      ok: true;
      billId: string | null;
      billDate: string | null;
      lottery: string | null;
      qrData: string | null;
      response: unknown;
    }
  | { ok: false; error: string; response: unknown };

export const putReceipt = async (url: string, receipt: unknown): Promise<PutResult> => {
  try {
    const response: unknown = await (await send(url, 'POST', receipt)).json();
    const answer = PutAnswer.parse(response);

    if (answer.status !== 'SUCCESS')
      return { ok: false, error: answer.message ?? 'PosAPI refused the receipt', response };

    return {
      ok: true,
      billId: answer.id ?? null,
      billDate: answer.date ?? null,
      lottery: answer.lottery ?? null,
      qrData: answer.qrData ?? null,
      response,
    };
  } catch (error) {
    return { ok: false, error: describe(error), response: null };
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
