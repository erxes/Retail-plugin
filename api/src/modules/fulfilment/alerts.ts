import { and, eq, gt, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Tx } from '#/db/client.ts';
import {
  companies,
  creditMoves,
  orderLines,
  orderPayments,
  orders,
  TRIP_OPEN,
  trips,
} from '#/db/schema.ts';
import { isWaiting, standingExprs } from '#/modules/credit/ledger.ts';
import { freeAt } from '#/modules/stock/free.ts';
import { tripRows } from '#/modules/trips/rows.ts';

// What a warehouse's board flags for a look: orders asking more than is free, shops with debt
// past due, trips loaded past their vehicle, and finished trips still owing goods or cash.

const ALERT_KINDS = [
  'shortage',
  'overdue',
  'transfer_waiting',
  'overload',
  'goods_out',
  'cash_due',
  'cash_short',
] as const;

export const Alert = z.object({
  kind: z.enum(ALERT_KINDS),
  orderId: z.string().nullable(),
  tripId: z.string().nullable(),
  companyId: z.string().nullable(),
  title: z.string(),
  detail: z.string(),
});

export type Alert = z.infer<typeof Alert>;

/** A trip as the board shows it: what it still owes once it is done. */
interface OwingTrip {
  tripId: string;
  plate: string;
  status: string;
  goodsOut: number;
  cashHanded: number;
  difference: number;
}

const tugrik = (minor: number) => `₮${Math.round(minor / 100).toLocaleString('en-US')}`;

/** Draft orders asking more of a product than the warehouse has free for sale. */
export const shortages = async (
  tx: Tx,
  orgId: string,
  place: { branchId: string; departmentId: string | null },
): Promise<Alert[]> => {
  const rows = await tx
    .select({
      orderId: orders.id,
      number: orders.number,
      companyId: orders.companyId,
      companyName: companies.primaryName,
      product: orderLines.name,
      productId: orderLines.productId,
    })
    .from(orderLines)
    .innerJoin(orders, eq(orders.id, orderLines.orderId))
    .leftJoin(companies, eq(companies.id, orders.companyId))
    .where(and(eq(orders.branchId, place.branchId), eq(orders.status, 'draft')));

  const free = await freeAt(
    orgId,
    rows.map((row) => ({ ...place, productId: row.productId })),
  );

  const short = rows.filter((row) => free({ ...place, productId: row.productId }).free < 0);

  return [...Map.groupBy(short, (row) => row.orderId).values()].flatMap((same) => {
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
export const overdue = async (tx: Tx, branchId: string): Promise<Alert[]> => {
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
    detail: tugrik(row.overdue),
  }));
};

/** Transfers of the warehouse's shops that wait to be matched to the account. */
export const transfersWaiting = async (tx: Tx, branchId: string): Promise<Alert[]> => {
  const rows = await tx
    .select({
      orderId: orders.id,
      number: orders.number,
      companyId: orders.companyId,
      companyName: companies.primaryName,
      amount: sql`sum(${orderPayments.amount})`.mapWith(Number),
    })
    .from(orderPayments)
    .innerJoin(orders, eq(orders.id, orderPayments.orderId))
    .leftJoin(companies, eq(companies.id, orders.companyId))
    .where(and(eq(orders.branchId, branchId), isWaiting))
    .groupBy(orders.id, companies.primaryName)
    .orderBy(orders.createdAt);

  return rows.map((row) => ({
    kind: 'transfer_waiting' as const,
    orderId: row.orderId,
    tripId: null,
    companyId: row.companyId,
    title: row.companyName ?? row.number,
    detail: tugrik(row.amount),
  }));
};

const GRAMS_PER_KG = 1000;

const kilograms = (grams: number) => Math.round(grams / GRAMS_PER_KG).toLocaleString('en-US');

/** The day's open trips loaded past their vehicle's capacity. */
export const overloads = async (tx: Tx, branchId: string, date: string): Promise<Alert[]> =>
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

/** Finished trips that still owe goods or cash: what the manager takes in tonight. */
export const handovers = (rows: OwingTrip[]): Alert[] =>
  rows
    .filter((trip) => trip.status === 'done')
    .flatMap((trip) => [
      ...(trip.goodsOut > 0
        ? [
            {
              kind: 'goods_out' as const,
              orderId: null,
              tripId: trip.tripId,
              companyId: null,
              title: trip.plate,
              detail: String(trip.goodsOut),
            },
          ]
        : []),
      ...(trip.difference > 0
        ? [
            {
              // Nothing counted in yet is money to take, not money missing.
              kind: trip.cashHanded > 0 ? ('cash_short' as const) : ('cash_due' as const),
              orderId: null,
              tripId: trip.tripId,
              companyId: null,
              title: trip.plate,
              detail: tugrik(trip.difference),
            },
          ]
        : []),
    ]);
