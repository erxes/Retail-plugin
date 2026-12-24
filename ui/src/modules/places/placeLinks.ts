import { listFilterQuery } from 'erxes-ui';
import { createSerializer } from 'nuqs';
import { paths } from '~/layout/paths.ts';

const filterUrl = createSerializer(listFilterQuery);

const where = (path: string, field: string, value: string) =>
  filterUrl(path, { advanced: { match: 'all', rules: [{ path: field, op: 'eq', value }] } });

/** The products picked at one gate of a warehouse, or at none, to move them to another. */
export const placedAt = (branchId: string, gateId: string | null) =>
  where(paths.placement(branchId), 'subject.gateId', gateId ?? 'unplaced');

/** What a place has in stock. */
export const balancesOf = (branchId: string) => where(paths.balances, 'subject.branchId', branchId);
