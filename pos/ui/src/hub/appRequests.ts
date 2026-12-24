import { CapacitorHttp } from '@capacitor/core';
import type {
  AppAnswer,
  AppHttpAnswer,
  AppHttpRequest,
  AppRequest,
} from '@retail/pos-server/worker/messages';
import { till } from '@/device/plugin';

// What the hub in its web worker asks the tablet's app for, passed on by the page: its database and
// the network.

/** An answer's text. The app reads JSON by itself, so what it read is written out again. */
const textOf = (data: unknown) => (typeof data === 'string' ? data : (JSON.stringify(data) ?? ''));

/** Gives a call up after `ms`: the app counts only how long nothing comes, not the whole call. */
const within = async <T>(ms: number, call: Promise<T>): Promise<T> => {
  let timer: ReturnType<typeof setTimeout> | undefined;

  const late = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error(`No answer in ${ms} ms`)), ms);
  });

  try {
    return await Promise.race([call, late]);
  } finally {
    clearTimeout(timer);
  }
};

const callHttp = async ({
  url,
  method,
  headers,
  body,
  timeoutMs,
}: AppHttpRequest): Promise<AppHttpAnswer> => {
  const answer = await within(
    timeoutMs,
    CapacitorHttp.request({
      url,
      method,
      headers,
      data: body ?? undefined,
      responseType: 'text',
      connectTimeout: timeoutMs,
      readTimeout: timeoutMs,
    }),
  );

  return { status: answer.status, headers: answer.headers, body: textOf(answer.data) };
};

const askApp = async (request: AppRequest): Promise<AppAnswer> => {
  const { id } = request;

  switch (request.kind) {
    case 'open':
      await till.open();

      return { id, kind: 'opened' };
    case 'query': {
      const { rows } = await till.query({ sql: request.sql, params: request.params });

      return { id, kind: 'rows', rows };
    }

    case 'http':
      return { id, kind: 'http', answer: await callHttp(request.request) };
  }
};

/** The app's answer to what the hub asked, or why there is none. */
export const answerOf = (request: AppRequest): Promise<AppAnswer> =>
  askApp(request).catch((error: unknown) => ({
    id: request.id,
    kind: 'failed',
    error: error instanceof Error ? error.message : String(error),
  }));
