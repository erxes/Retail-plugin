import { asc, count, isNotNull, isNull, ne } from 'drizzle-orm';
import { z } from 'zod';
import { AIMAGS, gates, places, pos, productPlaces } from '#/db/schema.ts';
import { listProducts } from '#/modules/products/catalogCopy.ts';
import { reads } from '#/orpc.ts';
import { PERMISSIONS } from '#/permissions.ts';
import { reachOf, reaches } from './access.ts';
import { unitsOf } from './places.ts';

const Gate = z.object({
  id: z.string(),
  name: z.string(),
  keeperId: z.string().nullable(),
  /** Products picked at this gate. */
  products: z.number(),
});

const Named = z.object({
  branchId: z.string(),
  name: z.string(),
  code: z.string().nullable(),
  aimag: z.enum(AIMAGS).nullable(),
  /** Whether it sells at tills: it has a POS. */
  till: z.boolean(),
});

const Warehouse = Named.extend({
  /** Who picks the general list. */
  keeperId: z.string().nullable(),
  gates: z.array(Gate),
  /** Products picked at no gate here: the general list. */
  general: z.number(),
});

const Store = Named.extend({ sourceBranchId: z.string().nullable() });

/**
 * The places as one picture: each warehouse with its gates, the products and keeper of each and
 * of the general list, and the stores each one supplies. The web draws it on the places page.
 */
const structure = reads(...Object.values(PERMISSIONS))
  .route({
    method: 'GET',
    summary:
      'The places as a map: each warehouse with its gates, their products and keepers, and the stores each supplies',
  })
  .output(
    z.object({ products: z.number(), warehouses: z.array(Warehouse), stores: z.array(Store) }),
  )
  .handler(async ({ context: { tx, member } }) => {
    const reach = await reachOf(member);

    const rows = (
      await tx
        .select({
          branchId: places.branchId,
          kind: places.kind,
          aimag: places.aimag,
          keeperId: places.keeperId,
          sourceBranchId: places.sourceBranchId,
        })
        .from(places)
        .where(ne(places.kind, 'gate'))
        .orderBy(asc(places.position), asc(places.createdAt))
    ).filter((row) => reaches(reach, row.branchId));

    const live = await tx
      .select({
        id: gates.id,
        warehouseBranchId: gates.warehouseBranchId,
        name: gates.name,
        keeperId: gates.keeperId,
      })
      .from(gates)
      .where(isNull(gates.archivedAt))
      .orderBy(asc(gates.position), asc(gates.createdAt));

    const placed = new Map(
      (
        await tx
          .select({ gateId: productPlaces.gateId, products: count() })
          .from(productPlaces)
          .where(isNotNull(productPlaces.gateId))
          .groupBy(productPlaces.gateId)
      ).map((row) => [row.gateId, row.products]),
    );

    const tills = new Set(
      (await tx.select({ branchId: pos.branchId }).from(pos)).map((row) => row.branchId),
    );

    const units = await unitsOf(member.orgId);

    const products = (await listProducts(member.orgId)).length;

    const named = (branchId: string, aimag: (typeof AIMAGS)[number] | null) => ({
      branchId,
      name: units.get(branchId)?.name ?? branchId,
      code: units.get(branchId)?.code ?? null,
      aimag,
      till: tills.has(branchId),
    });

    const warehouses = rows
      .filter((row) => row.kind === 'warehouse')
      .map((row) => {
        const own = live
          .filter((gate) => gate.warehouseBranchId === row.branchId)
          .map(({ id, name, keeperId }) => ({ id, name, keeperId, products: placed.get(id) ?? 0 }));

        return {
          ...named(row.branchId, row.aimag),
          keeperId: row.keeperId,
          gates: own,
          general: Math.max(0, products - own.reduce((sum, gate) => sum + gate.products, 0)),
        };
      });

    const stores = rows
      .filter((row) => row.kind === 'store')
      .map((row) => ({ ...named(row.branchId, row.aimag), sourceBranchId: row.sourceBranchId }));

    return { products, warehouses, stores };
  });

export const structureProcedures = { structure };
