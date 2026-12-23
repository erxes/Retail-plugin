import type { PluginMember } from '@erxes/plugin-sdk';
import { passCoreError } from '@erxes/plugin-sdk';
import { ORPCError } from '@orpc/server';
import { inArray, or, type SQLWrapper } from 'drizzle-orm';
import { core } from '#/core.ts';

/**
 * The branches a member works at, as core's team restrictions say: their own branches and those
 * under them. Null is every branch: restrictions off, an owner, or one in no branch.
 */
export type Reach = ReadonlySet<string> | null;

type Asker = Pick<PluginMember, 'orgId' | 'userId'>;

/** How long a member's branches are kept before core is asked again. */
const KEEP_MS = 15_000;

const kept = new Map<string, { at: number; reach: Reach }>();

export const reachOf = async (member: Asker): Promise<Reach> => {
  // Another plugin reads for the organisation with what its owner approved.
  if (member.userId.startsWith('plugin:')) return null;

  const key = `${member.orgId}/${member.userId}`;
  const hit = kept.get(key);

  if (hit && Date.now() - hit.at < KEEP_MS) return hit.reach;

  const { branchIds } = await core
    .forOrg(member.orgId)
    .units.restrictions({ userId: member.userId })
    .catch(passCoreError('branches'));

  const reach = branchIds ? new Set(branchIds) : null;

  kept.set(key, { at: Date.now(), reach });

  return reach;
};

/** Whether a member with this reach works at a branch. */
export const reaches = (reach: Reach, branchId: string) => reach === null || reach.has(branchId);

const outsideReach = () => new ORPCError('FORBIDDEN', { message: 'You do not work at this place' });

/** Refuses a member who does not work at each named place; a missing one is no place. */
export const checkReach = async (member: Asker, ...branchIds: (string | null | undefined)[]) => {
  const reach = await reachOf(member);

  if (branchIds.some((branchId) => branchId && !reaches(reach, branchId))) throw outsideReach();

  return reach;
};

/** Keeps rows to those at one of the member's branches by any of the columns; none for all. */
export const withinReach = (reach: Reach, ...columns: SQLWrapper[]) =>
  reach === null ? undefined : or(...columns.map((column) => inArray(column, [...reach])));
