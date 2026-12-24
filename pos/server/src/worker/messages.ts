import type { TillPlatform } from '@retail/api/pos-client';

// What the Android app's page and the hub in its web worker say to each other. The worker reaches
// nothing itself: the page passes its database and network calls on to the app.

/** The page's first message: the two ports to talk over, and the device the app runs on. */
export interface HubStart {
  /** The till's calls: oRPC's message port link on the page, its handler in the worker. */
  rpc: MessagePort;
  /** The hub's calls to the app: an `AppRequest` out, its `AppAnswer` back. */
  app: MessagePort;
  platform: TillPlatform;
  model: string;
  version: string;
}

/** A call the hub makes over HTTP; the app makes it, so no page's cross-origin rules hold it. */
export interface AppHttpRequest {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: string | null;
  timeoutMs: number;
}

export interface AppHttpAnswer {
  status: number;
  headers: Record<string, string>;
  body: string;
}

/**
 * A statement's values, or its rows as arrays of values in column order, as JSON. The page passes the
 * text on as it is: a whole catalog read there would hold the till up.
 */
type SqlText = string;

export type AppRequest = { id: number } & (
  | { kind: 'open' }
  | { kind: 'query'; sql: string; params: SqlText }
  | { kind: 'http'; request: AppHttpRequest }
);

/** The answer to the request with that id: `error` says why there is none. */
export type AppAnswer = { id: number } & (
  | { kind: 'opened' }
  | { kind: 'rows'; rows: SqlText }
  | { kind: 'http'; answer: AppHttpAnswer }
  | { kind: 'failed'; error: string }
);
