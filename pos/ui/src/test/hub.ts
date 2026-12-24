import { ORPCError } from '@orpc/client';
import { StandardRPCJsonSerializer } from '@orpc/client/standard';
import { afterEach } from 'vite-plus/test';
import { z } from 'zod';
import { CASHIER, configOf, posOf, statusOf } from './standIns';

const serializer = new StandardRPCJsonSerializer();

/** What a call sends; one that takes nothing has no `json`. */
const Body = z.object({ json: z.unknown().optional() });

/** A call the till made: its procedure, what it sent, and the session it was made in. */
interface Sent {
  path: string;
  input: unknown;
  session: string | null;
}

/** How the hub answers a procedure; what throws is refused, an `ORPCError` in its own words. */
export type Answers = Record<string, (input: unknown) => unknown>;

/** A hub with one POS and its cashier signed in, that has sent everything. */
const USUAL: Answers = {
  'configs/list': () => [posOf('pos-1', 'Салбар дэлгүүр')],
  'configs/current': () => configOf('pos-1', 'Салбар дэлгүүр'),
  'auth/currentUser': () => CASHIER,
  'sync/status': () => statusOf(),
  'orders/list': () => ({ orders: [], total: 0 }),
  'orders/opened': () => ({ ok: true }),
  'logs/cart': () => ({ ok: true }),
};

let answers = USUAL;

let sent: Sent[] = [];

let asked = 0;

/** Whether the till waits for an answer still, but for a stream's. */
export const isAsked = () => asked > 0;

/** How a browser fails a call nothing answers. */
class NoAnswer extends TypeError {}

/** The call reaches nothing, or its answer never comes back. */
export const noAnswer = (): never => {
  throw new NoAnswer('Failed to fetch');
};

const refusal = (error: unknown) => {
  if (error instanceof NoAnswer) throw error;

  const refused = error instanceof ORPCError ? error : new ORPCError('INTERNAL_SERVER_ERROR');

  return Response.json({ json: refused.toJSON(), meta: [] }, { status: refused.status });
};

/** A live stream that has nothing to say until the till closes it. */
const quiet = (signal: AbortSignal) =>
  new Promise<Response>((_, reject) => {
    signal.addEventListener('abort', () => reject(new Error('Closed')));
  });

const answer = async (request: Request, path: string) => {
  const text = await request.text();
  const input = text ? Body.parse(JSON.parse(text)).json : undefined;

  sent.push({ path, input, session: request.headers.get('authorization') });

  try {
    const known = answers[path];

    if (!known) throw new ORPCError('NOT_FOUND', { message: `No stand-in for ${path}` });

    const [json, meta] = serializer.serialize(await known(input));

    return Response.json({ json, meta });
  } catch (error) {
    return refusal(error);
  }
};

const ask = async (request: Request) => {
  const path = new URL(request.url).pathname.replace('/rpc/', '');

  if (path === 'orders/watch') return quiet(request.signal);

  asked += 1;

  return answer(request, path).finally(() => {
    asked -= 1;
  });
};

// The way to the hub keeps the `fetch` it finds as it is made, so a test imports this file before
// anything of the till's.
Object.assign(globalThis, {
  fetch: (request: Request | URL | string, init?: RequestInit) => ask(new Request(request, init)),
});

/** Stands in for the hub the page came from: `own` answers over the usual ones. Gives what it is sent. */
export const standInHub = (own: Answers = {}) => {
  answers = { ...USUAL, ...own };

  return sent;
};

afterEach(() => {
  answers = USUAL;
  sent = [];
});
