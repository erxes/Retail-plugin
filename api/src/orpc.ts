import type { PluginMember } from '@erxes/plugin-sdk';
import { checksPermission } from '@erxes/plugin-sdk/openapi';
import { ORPCError, os } from '@orpc/server';
import { withOrg } from '#/db/client.ts';

const base = os.$context<{ member: PluginMember }>();

export const callsCore = (action: string) =>
  base.use(
    checksPermission(
      base.middleware(({ context: { member }, next }) => {
        if (!member.can(action) || member.userId.startsWith('plugin:'))
          throw new ORPCError('FORBIDDEN', { message: `You need the ${action} permission` });

        if (!member.canChange())
          throw new ORPCError('FORBIDDEN', { message: 'Read-only: this plugin left your plan' });

        return next({
          context: {
            inOrg: <T>(fn: Parameters<typeof withOrg<T>>[1]) => withOrg(member.orgId, fn),
          },
        });
      }),
      [action],
    ),
  );

const inOrg = (action: string, change: boolean) =>
  checksPermission(
    base.middleware(({ context: { member }, next }) => {
      if (!member.can(action)) {
        throw new ORPCError('FORBIDDEN', { message: `You need the ${action} permission` });
      }

      if (change && !member.canChange()) {
        throw new ORPCError('FORBIDDEN', { message: 'Read-only: this plugin left your plan' });
      }

      return withOrg(member.orgId, async (tx) => next({ context: { tx } }));
    }),
    [action],
    { reads: !change },
  );

export const reads = (action: string) => base.use(inOrg(action, false));

export const writes = (action: string) => base.use(inOrg(action, true));
