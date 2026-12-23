import { ORPCError } from '@orpc/server';
import { and, asc, eq, getTableColumns, isNotNull, sql } from 'drizzle-orm';
import { createSelectSchema } from 'drizzle-zod';
import type { Tx } from '#/db/client.ts';
import { isAmong } from '#/db/ids.ts';
import { gates, productPlaces } from '#/db/schema.ts';

const { orgId: _orgId, ...gateColumns } = getTableColumns(gates);

export const Gate = createSelectSchema(gates).omit({ orgId: true });

/** A warehouse's gates in their order, archived ones last. */
export const gatesOf = (tx: Tx, warehouseBranchId: string) =>
  tx
    .select(gateColumns)
    .from(gates)
    .where(eq(gates.warehouseBranchId, warehouseBranchId))
    .orderBy(sql`${gates.archivedAt} is not null`, asc(gates.position), asc(gates.createdAt));

export const gateOf = async (tx: Tx, id: string) => {
  const [gate] = await tx.select(gateColumns).from(gates).where(eq(gates.id, id));

  if (!gate) throw new ORPCError('NOT_FOUND', { message: 'No such gate' });

  return gate;
};

/** The gate each product is picked at in a warehouse now; null puts it on the general list. */
export const productGates = async (tx: Tx, warehouseBranchId: string, productIds: string[]) => {
  const placed = productIds.length
    ? await tx
        .select({ productId: productPlaces.productId, gateId: productPlaces.gateId })
        .from(productPlaces)
        .where(
          and(
            eq(productPlaces.warehouseBranchId, warehouseBranchId),
            isAmong(productPlaces.productId, new Set(productIds)),
            isNotNull(productPlaces.gateId),
          ),
        )
    : [];

  const placedAt = new Map(placed.map((row) => [row.productId, row.gateId]));

  return (productId: string) => placedAt.get(productId) ?? null;
};

/** The gates a member keeps, with their warehouses. */
export const keptBy = (tx: Tx, userId: string) =>
  tx
    .select(gateColumns)
    .from(gates)
    .where(eq(gates.keeperId, userId))
    .orderBy(asc(gates.warehouseBranchId), asc(gates.position));
