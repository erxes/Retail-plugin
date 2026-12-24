import { StandardRPCJsonSerializer } from '@orpc/client/standard';
import { HostSessionProvider, setPluginRuntime } from 'erxes-ui';
import type { ReactNode } from 'react';
import { afterEach, vi } from 'vite-plus/test';
import { z } from 'zod';
import { PERMISSIONS } from '@retail/api/permissions';
import { render, settle } from './render.ts';

const serializer = new StandardRPCJsonSerializer();

/** What a call sends; one that takes nothing has no `json`. */
const Call = z.object({ json: z.record(z.string(), z.unknown()).default({}) });

/** A call the page made: its procedure and what it sent. */
export interface Sent {
  path: string;
  input: Record<string, unknown>;
}

/**
 * Answers the page's calls in place of retail's API, and of core's (`/core/v1/users`); what it sent is
 * in the list this returns.
 */
export const standIn = (answerOf: (path: string, input: Record<string, unknown>) => unknown) => {
  const sent: Sent[] = [];

  setPluginRuntime({
    session: async () => ({
      token: 't',
      expiresAt: '2999-01-01T00:00:00Z',
      apiUrl: 'http://api.test',
    }),
    subscribe: () => () => undefined,
  });
  vi.stubGlobal(
    'fetch',
    vi.fn(async (request: Request | string, init?: RequestInit) => {
      const url = new URL(typeof request === 'string' ? request : request.url);
      const path = url.pathname.replace(/^\/rpc\/retail\//, '').replace(/^\/rpc\//, '');

      const body = init?.body
        ? Call.parse(
            JSON.parse(new TextDecoder().decode(z.instanceof(ArrayBuffer).parse(init.body))),
          )
        : { json: {} };

      sent.push({ path, input: body.json });

      const answer = answerOf(path, body.json);

      if (path.startsWith('/core/')) return Response.json(answer);

      const [json, meta] = serializer.serialize(answer);

      return Response.json({ json, meta });
    }),
  );

  return sent;
};

afterEach(() => {
  vi.unstubAllGlobals();
  setPluginRuntime(null);
});

const OWNER = {
  user: { id: 'owner', email: 'owner@demo.mn', fullName: 'Owner', username: null, avatarUrl: null },
  organization: {
    id: 'org',
    name: 'Бүтэн Оргил',
    country: 'MN',
    currency: 'MNT',
    currencies: [],
    timezone: 'Asia/Ulaanbaatar',
  },
  permissions: Object.values(PERMISSIONS),
};

/** Renders a page or a panel's slot for a member who may do only this, its first reads done. */
export const renderAs = async (permissions: string[], node: ReactNode) => {
  await render(
    <HostSessionProvider session={{ ...OWNER, permissions }}>{node}</HostSessionProvider>,
  );
  await settle();
};

/** The same for a member who may do everything. */
export const renderAsOwner = (node: ReactNode) => renderAs(OWNER.permissions, node);

export const button = (name: string) =>
  [...document.querySelectorAll('button')].find((each) => each.textContent?.trim() === name);
