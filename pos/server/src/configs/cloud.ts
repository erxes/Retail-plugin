import { ORPCError } from '@orpc/server';
import { ClientConfig, ConfigRevision, PosPing } from '@retail/api/pos-client';
import { z } from 'zod';
import { readClock, ticks } from '#/clock.ts';
import { device } from '#/device.ts';

/** Where a retail API is, and the token it knows this device by. */
export interface Retail {
  /** Null for a POS from before devices had tokens of their own: no retail knows it now. */
  retailUrl: string | null;
  /** Null only for the call that asks for one. */
  token: string | null;
}

/** A POS on this device and its retail: what a call made for it needs. */
export interface PosLink extends Retail {
  posId: string;
  token: string;
}

const Refusal = z.object({ message: z.string() });

/** The device's token is no good any more. Not UNAUTHORIZED: that is the cashier's own sign-in. */
const DEVICE_DISCONNECTED = 'DEVICE_DISCONNECTED';

const disconnected = (
  message = 'Энэ касс erxes-ээс салсан байна: менежерээс шинэ код авч дахин холбоно уу',
  cause?: Error,
) => new ORPCError(DEVICE_DISCONNECTED, { status: 403, message, cause });

/** What retail refused, in its own words; or that what answered isn't retail doing its work. */
const refused = (status: number, answer: unknown, cause: Error) => {
  const message = Refusal.safeParse(answer).data?.message;

  if (status === 401) return disconnected(message, cause);

  if (message && status === 429) return new ORPCError('TOO_MANY_REQUESTS', { message, cause });

  // Retail's own limit, or a proxy's before it, which answers with a page of its own.
  if (status === 413) {
    return new ORPCError('PAYLOAD_TOO_LARGE', {
      message: 'Нэг дор илгээхэд хэт том тул erxes хүлээж авсангүй: менежертээ хэлнэ үү',
      cause,
    });
  }

  if (message && status < 500) return new ORPCError('BAD_REQUEST', { message, cause });

  return new ORPCError('BAD_GATEWAY', {
    message: 'erxes одоогоор хариу өгөхгүй байна: түр хүлээгээд дахин оролдоно уу',
    cause,
  });
};

const jsonOf = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};

/** The most of an answer the hub reads: many times a store's whole catalog. */
const LARGEST = 64 * 1024 * 1024;

/** An answer's text. One that goes on past `LARGEST` is given up, or it would fill the till's memory. */
const textOf = async (response: Response) => {
  let size = 0;

  const counted = new TransformStream<Uint8Array, Uint8Array>({
    transform: (chunk, controller) => {
      size += chunk.byteLength;

      if (size > LARGEST) controller.error(new Error('The answer is too large'));
      else controller.enqueue(chunk);
    },
  });

  try {
    return await new Response(response.body?.pipeThrough(counted)).text();
  } catch (error) {
    if (size <= LARGEST) throw error;

    throw new ORPCError('BAD_GATEWAY', {
      message: 'erxes-ийн хариу хэт том тул хүлээж авсангүй: менежертээ хэлнэ үү',
      cause: error,
    });
  }
};

/**
 * Calls the retail API's `/pos-client` signed with the device's token, and parses its answer. A
 * call the till waits on while selling gives up after `timeoutMs`, so an order is never held up for
 * long when the internet is down.
 */
export const callRetail = async <T extends z.ZodType>(
  { retailUrl, token }: Retail,
  path: string,
  schema: T,
  body?: unknown,
  { timeoutMs = 30_000 }: { timeoutMs?: number } = {},
): Promise<z.infer<T>> => {
  if (retailUrl === null) throw disconnected();

  const url = `${retailUrl}/pos-client${path}`;

  const { status, ok, date, text } = await fetch(url, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      'x-till-version': device().version,
      ...(token === null ? {} : { authorization: `Bearer ${token}` }),
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  })
    // Cut off halfway through its answer, retail is out of reach too.
    .then(async (response) => ({
      status: response.status,
      ok: response.ok,
      date: response.headers.get('date'),
      text: await textOf(response),
    }))
    .catch((error: unknown) => {
      if (error instanceof ORPCError) throw error;

      throw new ORPCError('SERVICE_UNAVAILABLE', {
        message: 'erxes-тэй холбогдож чадсангүй: интернэтээ шалгаад дахин оролдоно уу',
        cause: new Error(`Could not reach ${url}`, { cause: error }),
      });
    });

  const answer = jsonOf(text);

  if (!ok) {
    // Not from a page the shop's Wi-Fi shows in its place: that one's clock may be anything.
    if (Refusal.safeParse(answer).success) readClock(retailUrl, date);

    throw refused(status, answer, new Error(`${url} answered ${status}: ${text.slice(0, 200)}`));
  }

  const parsed = schema.safeParse(answer);

  if (!parsed.success) {
    throw new ORPCError('BAD_GATEWAY', {
      message: 'erxes-ийн хариуг уншиж чадсангүй: аппын шинэ хувилбарыг суулгана уу',
      cause: new Error(`${url} sent what this hub can't read: ${z.prettifyError(parsed.error)}`),
    });
  }

  readClock(retailUrl, date);

  return parsed.data;
};

/** The refusals that say nothing of what was sent: retail is offline, down, busy, or cut off. */
const WAITING = ['SERVICE_UNAVAILABLE', 'BAD_GATEWAY', 'TOO_MANY_REQUESTS', DEVICE_DISCONNECTED];

/** Whether retail takes this device no more: it must be connected again. */
export const isDisconnected = (error: unknown) =>
  error instanceof ORPCError && error.code === DEVICE_DISCONNECTED;

/** Whether a call failed for no fault of its own: what it sent waits, and goes again as it is. */
export const mustWait = (error: unknown) =>
  error instanceof ORPCError && WAITING.some((code) => error.code === code);

/** A call the till can't make offline: out of reach, it says so in the cashier's words. */
export const needsInternet = <T>(call: Promise<T>, message: string) =>
  call.catch((error: unknown) => {
    if (error instanceof ORPCError && error.code === 'SERVICE_UNAVAILABLE') {
      throw new ORPCError('SERVICE_UNAVAILABLE', { message, cause: error });
    }

    throw error;
  });

/**
 * How a POS stands with erxes. `disconnected`: its retail no longer takes this device's token, as a
 * manager disconnected it; the till sells on, and says it must be connected again.
 */
export const CONNECTIONS = ['online', 'offline', 'disconnected'] as const;

type Connection = (typeof CONNECTIONS)[number];

const PING_EVERY = 15_000;

/** Each token's last ping and when it was sent, so devices polling at once ask once. */
const pinged = new Map<string, { at: number; answer: Promise<Connection> }>();

const ping = (retail: Retail): Promise<Connection> =>
  callRetail(retail, '/ping', PosPing, undefined, { timeoutMs: 5000 }).then(
    () => 'online',
    (error: unknown) => {
      if (isDisconnected(error)) return 'disconnected';

      // Any other refusal is still an answer.
      return mustWait(error) ? 'offline' : 'online';
    },
  );

/** How the POS stands with erxes now, asked at most every 15 s: the retail API and core both answer. */
export const connectionOf = (pos: PosLink): Promise<Connection> => {
  const last = pinged.get(pos.token);

  if (last && ticks() - last.at < PING_EVERY) return last.answer;

  const answer = ping(pos);

  pinged.set(pos.token, { at: ticks(), answer });

  return answer;
};

/** How long the config may take: a store's whole catalog, over whatever internet the shop has. */
const CONFIG_MS = 120_000;

/** Pulls the POS's config from the retail API. */
export const pullConfig = (retail: Retail) =>
  callRetail(retail, '/config', ClientConfig, undefined, { timeoutMs: CONFIG_MS });

/** The POS's config revision in erxes now: a quick question, asked every 30 s. */
export const configRevision = (retail: Retail) =>
  callRetail(retail, '/config/revision', ConfigRevision, undefined, { timeoutMs: 5000 });
