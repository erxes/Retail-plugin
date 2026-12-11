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

const inOrg = (actions: string[], change: boolean) =>
  checksPermission(
    base.middleware(async ({ context: { member }, next }) => {
      if (!actions.some((action) => member.can(action))) {
        throw new ORPCError('FORBIDDEN', {
          message: `You need the ${actions.join(' or ')} permission`,
        });
      }

      if (change && !member.canChange()) {
        throw new ORPCError('FORBIDDEN', { message: 'Read-only: this plugin left your plan' });
      }

      const later: (() => Promise<void>)[] = [];

      const result = await withOrg(member.orgId, async (tx) =>
        next({
          context: {
            tx,
            afterCommit: (work: () => Promise<void>) => {
              later.push(work);
            },
          },
        }),
      );

      await later.reduce<Promise<void>>((done, work) => done.then(work), Promise.resolve());

      return result;
    }),
    actions,
    { reads: !change },
  );

export const reads = (...actions: string[]) => base.use(inOrg(actions, false));

export const writes = (...actions: string[]) => base.use(inOrg(actions, true));
