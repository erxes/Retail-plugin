import { createORPCClient } from '@orpc/client';
import { RPCLink } from '@orpc/client/fetch';
import { createTanstackQueryUtils } from '@orpc/tanstack-query';
import type { Client } from '@retail/api';
import { pluginFetch } from 'erxes-ui';
import { inMemberWords } from '~/i18n/refusals.ts';

export const PLUGIN = 'retail';

const PREFIX = '/rpc';

const link = new RPCLink({
  url: new URL(PREFIX, window.location.origin),
  interceptors: [
    (call) =>
      call.next().catch((error: unknown) => {
        throw inMemberWords(error);
      }),
  ],
  fetch: async (request) => {
    const { pathname, search } = new URL(request.url);

    return pluginFetch(PLUGIN, `rpc${pathname.slice(PREFIX.length)}${search}`, {
      method: request.method,
      headers: request.headers,
      body: request.method === 'GET' ? undefined : await request.arrayBuffer(),
      signal: request.signal,
    });
  },
});

const client: Client = createORPCClient(link);

export const orpc = createTanstackQueryUtils(client, { path: [PLUGIN] });
