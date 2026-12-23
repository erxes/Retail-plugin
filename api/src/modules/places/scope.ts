import type { PluginMember } from '@erxes/plugin-sdk';
import { inArray, ne, or, type SQLWrapper } from 'drizzle-orm';
import type { Tx } from '#/db/client.ts';
import { places } from '#/db/schema.ts';
import type { Spot } from '#/modules/stock/core.ts';
import { checkReach, reachOf } from './access.ts';

/**
 * The places a read covers: the one named, which the member must work at, or every place they
 * work at; null branches is every place.
 */
export interface Scope {
  /** The place named, or null for all the member's places. */
  branchId: string | null;
  branchIds: string[] | null;
}

export const scopeOf = async (
  member: Pick<PluginMember, 'orgId' | 'userId'>,
  branchId?: string | null,
): Promise<Scope> => {
  if (branchId) {
    await checkReach(member, branchId);

    return { branchId, branchIds: [branchId] };
  }

  const reach = await reachOf(member);

  return { branchId: null, branchIds: reach ? [...reach] : null };
};

/** Keeps rows to the scope's places by any of the columns; no condition for every place. */
export const inScope = (scope: Scope, ...columns: SQLWrapper[]) =>
  scope.branchIds === null
    ? undefined
    : or(...columns.map((column) => inArray(column, scope.branchIds ?? [])));

/** Where the scope's places keep their stock in core: each one's branch and department. */
export const spotsOf = async (tx: Tx, scope: Scope): Promise<Spot[]> =>
  (
    await tx
      .select({ branchId: places.branchId, departmentId: places.departmentId })
      .from(places)
      .where(
        scope.branchIds === null
          ? ne(places.kind, 'gate')
          : inArray(places.branchId, scope.branchIds),
      )
  ).map((place) => ({ branchId: place.branchId, departmentId: place.departmentId }));
