import { asc, count, isNotNull, isNull, ne } from 'drizzle-orm';
import { z } from 'zod';
import { gates, places, pos, productPlaces } from '#/db/schema.ts';
import { tillsOf } from '#/modules/pos/pos.ts';
import { listProducts } from '#/modules/products/catalogCopy.ts';
import { reads } from '#/orpc.ts';
import { PERMISSIONS } from '#/permissions.ts';
import { reachOf, reaches } from './access.ts';
import { Gate } from './gateRows.ts';
import { named, Place, placeColumns } from './places.ts';

const Shown = Place.pick({
  branchId: true,
  name: true,
  code: true,
  aimag: true,
  address: true,
  sourceBranchId: true,
  /** Who picks a warehouse's general list. */
  keeperId: true,
}).extend({
  /** How many tills it has connected; none, not even 0, where it has no POS. */
  tills: z.number().nullable(),
});

const Warehouse = Shown.extend({
  /** Its gates in use, with how many products are picked at each. */
  gates: z.array(
    Gate.pick({ id: true, name: true, keeperId: true }).extend({ products: z.number() }),
  ),
  /** Products picked at no gate here: the general list. */
  general: z.number(),
});

/**
 * The places in one read: each warehouse with its gates, the products and keeper of each and of the
 * general list, and the stores with the warehouse that supplies them. The places page is this.
 */
const structure = reads(...Object.values(PERMISSIONS))
  .route({
    method: 'GET',
    summary:
      'Every warehouse with its gates, their products and keepers, and every store with its tills and the warehouse that supplies it',
  })
  .output(z.object({ warehouses: z.array(Warehouse), stores: z.array(Shown) }))
  .handler(async ({ context: { tx, member } }) => {
    const reach = await reachOf(member);

    const rows = (
      await tx
        .select(placeColumns)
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

    const tills = new Map(
      (await tx.select({ branchId: pos.branchId, tills: tillsOf(tx) }).from(pos)).map((row) => [
        row.branchId,
        row.tills,
      ]),
    );

    const products = (await listProducts(member.orgId)).length;

    const shown = (await named(member.orgId, rows)).map((place) => ({
      ...place,
      tills: tills.get(place.branchId) ?? null,
    }));

    return {
      warehouses: shown
        .filter((place) => place.kind === 'warehouse')
        .map((place) => {
          const own = live
            .filter((gate) => gate.warehouseBranchId === place.branchId)
            .map((gate) => ({ ...gate, products: placed.get(gate.id) ?? 0 }));

          return {
            ...place,
            gates: own,
            general: Math.max(0, products - own.reduce((sum, gate) => sum + gate.products, 0)),
          };
        }),
      stores: shown.filter((place) => place.kind === 'store'),
    };
  });

export const structureProcedures = { structure };
