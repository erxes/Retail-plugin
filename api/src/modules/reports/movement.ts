import { ORPCError } from '@orpc/server';
import { type AnyColumn, and, asc, eq, lt, or, type SQL, sql } from 'drizzle-orm';
import { z } from 'zod';
import { addDays, startOfDay, TimeZone } from '#/days.ts';
import { products, stockDocuments, stockMoves } from '#/db/schema.ts';
import { inPlace } from '#/modules/places/leaves.ts';
import { SALE_REFERENCES, TRANSFER_REFERENCE } from '#/modules/selling/sync.ts';
import { reads } from '#/orpc.ts';
import { PERMISSIONS } from '#/permissions.ts';
import { ofDocument } from './stock.ts';

const [POS = '', ...DELIVERED] = SALE_REFERENCES;

const among = (source: SQL, references: string[]) =>
  sql`${source} in (${sql.join(
    references.map((reference) => sql`${reference}`),
    sql`, `,
  )})`;

const sumOf = (value: AnyColumn | SQL, where: SQL) =>
  sql`coalesce(sum(${value}) filter (where ${where}), 0)`.mapWith(Number);

const MovementRow = z.object({
  productId: z.string(),
  name: z.string(),
  code: z.string(),
  openingUnits: z.number(),
  openingValue: z.number(),
  received: z.number(),
  receivedValue: z.number(),
  pos: z.number(),
  orders: z.number(),
  otherOut: z.number(),
  outValue: z.number(),
  transferred: z.number(),
  transferredValue: z.number(),
  adjusted: z.number(),
  adjustedValue: z.number(),
  closingUnits: z.number(),
  closingValue: z.number(),
});

const Day = z.iso.date();

export const movement = reads(PERMISSIONS.stockView)
  .route({
    method: 'GET',
    summary:
      'Stock movement by product for a period, in units and at cost: opening, received, out (POS, delivered orders, other issues), transfers, adjustments and closing',
  })
  .input(
    z.object({
      from: Day,
      to: Day,
      branchId: z.string().optional(),
      timeZone: TimeZone.default('UTC'),
    }),
  )
  .output(z.array(MovementRow))
  .handler(async ({ input: { from, to, branchId, timeZone }, context: { tx } }) => {
    if (from > to) {
      throw new ORPCError('BAD_REQUEST', { message: 'The period starts after it ends' });
    }

    const start = startOfDay(from, timeZone);
    const end = startOfDay(addDays(to, 1), timeZone);
    const { quantity, unitCost, movedAt } = stockMoves;
    const { kind } = stockDocuments;
    const source = sql`coalesce(${stockDocuments.referenceType}, 'manual')`;
    const before = sql`${movedAt} < ${start}`;
    const during = sql`${movedAt} >= ${start}`;
    const fromSales = among(source, SALE_REFERENCES);
    const ordered = sql`${source} = ${TRANSFER_REFERENCE}`;
    const out = sql`-${quantity}`;
    const value = sql`${quantity} * ${unitCost}`;
    const receivedIn = sql`${during} and ${kind} = 'receipt' and not ${fromSales} and not ${ordered}`;
    const otherOutIn = sql`${during} and ${kind} = 'issue' and not ${fromSales} and not ${ordered}`;
    const transferIn = sql`${during} and (${kind} = 'transfer' or ${ordered})`;
    const adjustedIn = sql`${during} and ${kind} in ('adjustment', 'count')`;

    return tx
      .select({
        productId: stockMoves.productId,
        name: sql<string>`coalesce(${products.name}, ${stockMoves.productId})`,
        code: sql<string>`coalesce(${products.code}, '')`,
        openingUnits: sumOf(quantity, before),
        openingValue: sumOf(value, before),
        received: sumOf(quantity, receivedIn),
        receivedValue: sumOf(value, receivedIn),
        pos: sumOf(out, sql`${during} and ${source} = ${POS}`),
        orders: sumOf(out, sql`${during} and ${among(source, DELIVERED)}`),
        otherOut: sumOf(out, otherOutIn),
        outValue: sumOf(
          sql`-${value}`,
          sql`${during} and (${fromSales} or (${kind} = 'issue' and not ${ordered}))`,
        ),
        transferred: sumOf(quantity, transferIn),
        transferredValue: sumOf(value, transferIn),
        adjusted: sumOf(quantity, adjustedIn),
        adjustedValue: sumOf(value, adjustedIn),
        closingUnits: sql`coalesce(sum(${quantity}), 0)`.mapWith(Number),
        closingValue: sql`coalesce(sum(${value}), 0)`.mapWith(Number),
      })
      .from(stockMoves)
      .innerJoin(stockDocuments, ofDocument)
      .leftJoin(products, eq(products.id, stockMoves.productId))
      .where(and(lt(movedAt, end), inPlace(stockMoves.branchId, branchId)))
      .groupBy(stockMoves.productId, products.name, products.code)
      .having(
        or(
          sql`sum(${quantity}) filter (where ${before}) <> 0`,
          sql`count(*) filter (where ${during}) > 0`,
        ),
      )
      .orderBy(asc(stockMoves.productId));
  });
