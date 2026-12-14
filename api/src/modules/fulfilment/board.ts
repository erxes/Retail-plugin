import { and, eq, gt, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Tx } from '#/db/client.ts';
import { dayIn, localDay, LOCAL_ZONE } from '#/days.ts';
import {
  companies,
  creditMoves,
  orders,
  pickLists,
  products,
  stockMoves,
  stockReservations,
  TRIP_OPEN,
  trips,
} from '#/db/schema.ts';
import { standingExprs } from '#/modules/credit/ledger.ts';
import { inPlace } from '#/modules/places/leaves.ts';
import { named, placeOf, placesUnder } from '#/modules/places/places.ts';
import { tripRows } from '#/modules/trips/rows.ts';
import { reads } from '#/orpc.ts';
import { PERMISSIONS } from '#/permissions.ts';

const Alert = z.object({
  kind: z.enum(['shortage', 'overdue', 'overload']),
  orderId: z.string().nullable(),
  tripId: z.string().nullable(),
  companyId: z.string().nullable(),
  title: z.string(),
  detail: z.string(),
});

const Board = z.object({
  draft: z.number(),
  accepted: z.number(),
  picking: z.number(),
  ready: z.number(),
  shipped: z.number(),
  delivered: z.number(),
  gates: z.array(
    z.object({ gateBranchId: z.string(), name: z.string(), total: z.number(), done: z.number() }),
  ),
  alerts: z.array(Alert),
});

type Alert = z.infer<typeof Alert>;

const counted = (where: string) => sql`count(*) filter (where ${sql.raw(where)})`.mapWith(Number);

const STARTED = `exists (select 1 from retail_pick_lists list where list.order_id = retail_orders.id and list.status <> 'open')`;

const countsOf = async (tx: Tx, branchId: string, date: string) => {
  const [row] = await tx
    .select({
      draft: counted(`status = 'draft'`),
      accepted: counted(`status = 'accepted' and ready_at is null and not ${STARTED}`),
      picking: counted(`status = 'accepted' and ready_at is null and ${STARTED}`),
      ready: counted(`status = 'accepted' and ready_at is not null`),
      shipped: counted(`status = 'shipped'`),
      delivered:
        sql`count(*) filter (where ${orders.status} = 'delivered' and ${localDay(orders.deliveredAt, LOCAL_ZONE)} = ${date})`.mapWith(
          Number,
        ),
    })
    .from(orders)
    .where(eq(orders.branchId, branchId));

  return row ?? { draft: 0, accepted: 0, picking: 0, ready: 0, shipped: 0, delivered: 0 };
};

const gatesOf = async (tx: Tx, orgId: string, branchId: string) => {
  const rows = await tx
    .select({
      gateBranchId: pickLists.gateBranchId,
      total: sql`count(*)`.mapWith(Number),
      done: sql`count(*) filter (where ${pickLists.status} = 'done')`.mapWith(Number),
    })
    .from(pickLists)
    .innerJoin(orders, eq(orders.id, pickLists.orderId))
    .where(and(eq(orders.branchId, branchId), eq(orders.status, 'accepted')))
    .groupBy(pickLists.gateBranchId);

  const gates = await placesUnder(tx, branchId);
  const all = await named(orgId, [await placeOf(tx, branchId), ...gates]);
  const names = new Map(all.map((place) => [place.branchId, place.name]));

  const ids = new Set([
    ...gates.map((gate) => gate.branchId),
    ...rows.map((row) => row.gateBranchId),
  ]);

  return [...ids].map((gateBranchId) => {
    const counts = rows.find((row) => row.gateBranchId === gateBranchId);

    return {
      gateBranchId,
      name: names.get(gateBranchId) ?? gateBranchId,
      total: counts?.total ?? 0,
      done: counts?.done ?? 0,
    };
  });
};

/** Draft orders holding goods at a gate that holds more than it has. */
const shortages = async (tx: Tx, branchId: string): Promise<Alert[]> => {
  const onHand = sql`(select coalesce(sum(${stockMoves.quantity}), 0) from ${stockMoves} where ${stockMoves.branchId} = ${stockReservations.branchId} and ${stockMoves.productId} = ${stockReservations.productId})`;

  const held = sql`(select sum(other.quantity) from ${stockReservations} other where other.branch_id = ${stockReservations.branchId} and other.product_id = ${stockReservations.productId})`;

  const rows = await tx
    .select({
      orderId: orders.id,
      number: orders.number,
      companyId: orders.companyId,
      companyName: companies.primaryName,
      product: products.name,
    })
    .from(stockReservations)
    .innerJoin(
      orders,
      and(
        eq(orders.id, stockReservations.referenceId),
        sql`${stockReservations.referenceType} = 'retail.' || ${orders.kind} || '_order'`,
      ),
    )
    .innerJoin(products, eq(products.id, stockReservations.productId))
    .leftJoin(companies, eq(companies.id, orders.companyId))
    .where(
      and(
        eq(orders.branchId, branchId),
        eq(orders.status, 'draft'),
        inPlace(stockReservations.branchId, branchId),
        sql`${held} > ${onHand}`,
      ),
    );

  return [...Map.groupBy(rows, (row) => row.orderId).values()].flatMap((same) => {
    const [first] = same;

    return first
      ? [
          {
            kind: 'shortage' as const,
            orderId: first.orderId,
            tripId: null,
            companyId: first.companyId,
            title: first.companyName ?? first.number,
            detail: same.map((row) => row.product).join(', '),
          },
        ]
      : [];
  });
};

/** Companies with open orders from the warehouse and debt past due. */
const overdue = async (tx: Tx, branchId: string): Promise<Alert[]> => {
  const open = tx
    .selectDistinct({ companyId: orders.companyId })
    .from(orders)
    .where(and(eq(orders.branchId, branchId), inArray(orders.status, ['draft', 'accepted'])));

  const { overdue: owed } = standingExprs(new Date());

  const rows = await tx
    .select({ companyId: creditMoves.companyId, name: companies.primaryName, overdue: owed })
    .from(creditMoves)
    .innerJoin(companies, eq(companies.id, creditMoves.companyId))
    .where(inArray(creditMoves.companyId, open))
    .groupBy(creditMoves.companyId, companies.primaryName)
    .having(gt(owed, 0));

  return rows.map((row) => ({
    kind: 'overdue' as const,
    orderId: null,
    tripId: null,
    companyId: row.companyId,
    title: row.name,
    detail: `₮${Math.round(row.overdue / 100).toLocaleString('en-US')}`,
  }));
};

const GRAMS_PER_KG = 1000;

const kilograms = (grams: number) => Math.round(grams / GRAMS_PER_KG).toLocaleString('en-US');

/** The day's open trips loaded past their vehicle's capacity. */
const overloads = async (tx: Tx, branchId: string, date: string): Promise<Alert[]> =>
  (
    await tripRows(tx).where(
      and(
        eq(trips.branchId, branchId),
        eq(trips.date, date),
        inArray(trips.status, [...TRIP_OPEN]),
      ),
    )
  )
    .filter((trip) => trip.loadGrams > trip.capacityKg * GRAMS_PER_KG)
    .map((trip) => ({
      kind: 'overload' as const,
      orderId: null,
      tripId: trip.id,
      companyId: null,
      title: trip.plate,
      detail: `${kilograms(trip.loadGrams)} / ${trip.capacityKg.toLocaleString('en-US')} kg`,
    }));

const board = reads(PERMISSIONS.orderAccept, PERMISSIONS.orderView)
  .route({
    method: 'GET',
    summary:
      'A warehouse’s board: orders per step (delivered on the day), pick lists per gate and what needs a look: shortages, overdue debt and trips loaded past their vehicle',
  })
  .input(z.object({ branchId: z.string(), date: z.iso.date().optional() }))
  .output(Board)
  .handler(async ({ input, context: { tx, member } }) => {
    const date = input.date ?? dayIn(new Date(), LOCAL_ZONE);

    return {
      ...(await countsOf(tx, input.branchId, date)),
      gates: await gatesOf(tx, member.orgId, input.branchId),
      alerts: [
        ...(await shortages(tx, input.branchId)),
        ...(await overdue(tx, input.branchId)),
        ...(await overloads(tx, input.branchId, date)),
      ],
    };
  });

export const boardProcedures = { board };
