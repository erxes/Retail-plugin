import { compileFilter, type FilterFields, FilterParam } from '@erxes/plugin-sdk/filter';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Tx } from '#/db/client.ts';
import { PERMISSIONS } from '#/permissions.ts';
import { scopeOf, spotsOf } from '#/modules/places/scope.ts';
import { listProducts, namedProducts } from '#/modules/products/catalogCopy.ts';
import { reads } from '#/orpc.ts';
import { atSpots, freeOf, lotsIn, type Spot, stockRows } from './core.ts';
import { type At, atKey, presentAt } from './present.ts';

const IdList = z
  .string()
  .transform((value) => value.split(',').filter(Boolean))
  .pipe(z.array(z.string().min(1)).max(100));

/** A product as a stock list says it: its name, and the unit and box its numbers count. */
const Named = z.object({
  productId: z.string(),
  name: z.string(),
  code: z.string().nullable(),
  unit: z.string(),
  packSize: z.number().nullable(),
});

const Balance = Named.extend({
  branchId: z.string(),
  departmentId: z.string().nullable(),
  quantity: z.number(),
  reserved: z.number(),
  free: z.number(),
  /** On its way in: a transfer on the road, goods a driver brings back. */
  coming: z.number(),
});

const LotBalance = Named.extend({
  branchId: z.string(),
  departmentId: z.string().nullable(),
  lotNumber: z.string(),
  expiresAt: z.date().nullable(),
  quantity: z.number(),
  heldAt: z.date().nullable(),
});

const column = (name: string) => sql.raw(`listed.${name}`);

const BALANCE_FIELDS = {
  'subject.productId': { type: 'product', expr: column('product_id') },
  'subject.branchId': { type: 'select', expr: column('branch_id') },
} satisfies FilterFields;

const LOT_FIELDS = {
  ...BALANCE_FIELDS,
  'subject.expiresAt': {
    type: 'date',
    expr: sql.raw("nullif(listed.expires_at, '')::timestamptz"),
  },
} satisfies FilterFields;

/** The products a search finds, or undefined for no search. */
const searched = async (orgId: string, search: string | undefined) =>
  search
    ? new Set((await listProducts(orgId, { search })).map((product) => product.id))
    : undefined;

const Keys = z.array(z.object({ key: z.coerce.number().int() }));

/**
 * The rows a list filter keeps, in order: core's rows as a table SQL filters, so a list's filter
 * bar works as it does on retail's own tables. `columns` says each row's values.
 */
const kept = async <Row>(
  tx: Tx,
  rows: Row[],
  columns: Record<string, (row: Row) => string>,
  where: ReturnType<typeof compileFilter>,
) => {
  if (!where || rows.length === 0) return rows;

  const { rows: keys } = await tx.execute(sql`
    select listed.key from unnest(${sql.join(
      Object.values(columns).map((valueOf) => sql`${sql.param(rows.map(valueOf))}::text[]`),
      sql`, `,
    )}) with ordinality as listed(${sql.raw(Object.keys(columns).join(', '))}, key)
    where ${where}
    order by listed.key`);

  return Keys.parse(keys).flatMap((one) => rows[one.key - 1] ?? []);
};

/** A page of rows, and where the next one starts. */
const pageAt = <Row>(rows: Row[], offset: number, limit: number) => ({
  rows: rows.slice(offset, offset + limit),
  nextCursor: rows.length > offset + limit ? offset + limit : null,
});

/** Each row with its product's name, code, unit and box. */
const withNames = async <Row extends { productId: string }>(orgId: string, rows: Row[]) => {
  const named = await namedProducts(
    orgId,
    rows.map((row) => row.productId),
  );

  return rows.map((row) => ({
    ...(named.get(row.productId) ?? {
      name: row.productId,
      code: null,
      unit: 'pcs',
      packSize: null,
    }),
    ...row,
  }));
};

type StockRow = Awaited<ReturnType<typeof stockRows>>[number];

const atOf = (row: Pick<StockRow, 'productId' | 'branchId' | 'departmentId'>): At => ({
  productId: row.productId,
  branchId: row.branchId ?? null,
  departmentId: row.departmentId ?? null,
});

const isShown = (row: StockRow) =>
  (row.remainder ?? 0) !== 0 || (row.soonIn ?? 0) !== 0 || (row.soonOut ?? 0) !== 0;

/** The products and places a balances list covers, by the products' names. */
const listed = async (
  tx: Tx,
  { orgId, spots }: { orgId: string; spots: Spot[] },
  input: { productIds?: string[] | undefined; search?: string | undefined },
) => {
  const ids = await searched(orgId, input.search);
  const order = new Map((await listProducts(orgId)).map((product, index) => [product.id, index]));
  const place = (at: At) => order.get(at.productId) ?? Number.MAX_SAFE_INTEGER;

  const found = input.productIds?.length
    ? (await stockRows(orgId, input.productIds)).filter(atSpots(spots)).map(atOf)
    : await presentAt(tx, orgId, spots);

  return found
    .filter((at) => at.branchId !== null && (!ids || ids.has(at.productId)))
    .toSorted(
      (one, other) =>
        place(one) - place(other) ||
        one.productId.localeCompare(other.productId) ||
        (one.branchId ?? '').localeCompare(other.branchId ?? ''),
    );
};

const balances = reads(PERMISSIONS.stockView)
  .route({
    method: 'GET',
    summary:
      "List products' stock at the places the member works at, each its branch and department, from core",
  })
  .input(
    z.object({
      branchId: z.string().optional(),
      productIds: IdList.optional(),
      search: z.string().trim().max(200).optional(),
      filter: FilterParam.optional(),
      cursor: z.coerce.number().int().min(0).optional(),
      limit: z.coerce.number().int().min(1).max(500).default(100),
    }),
  )
  .output(z.object({ items: z.array(Balance), nextCursor: z.number().nullable() }))
  .handler(async ({ input, context: { tx, member } }) => {
    const spots = await spotsOf(tx, await scopeOf(member, input.branchId));

    const found = await kept(
      tx,
      await listed(tx, { orgId: member.orgId, spots }, input),
      { product_id: (at) => at.productId, branch_id: (at) => at.branchId ?? '' },
      compileFilter(BALANCE_FIELDS, input.filter),
    );

    const { rows, nextCursor } = pageAt(found, input.cursor ?? 0, input.limit);

    const stock = new Map(
      (
        await stockRows(
          member.orgId,
          rows.map((at) => at.productId),
        )
      )
        .filter(isShown)
        .map((row) => [atKey(atOf(row)), row]),
    );

    const shown = rows.flatMap((at) => {
      const row = stock.get(atKey(at));

      return row && at.branchId
        ? [
            {
              productId: at.productId,
              branchId: at.branchId,
              departmentId: at.departmentId,
              quantity: row.remainder ?? 0,
              reserved: row.soonOut ?? 0,
              free: freeOf(row),
              coming: row.soonIn ?? 0,
            },
          ]
        : [];
    });

    return { items: await withNames(member.orgId, shown), nextCursor };
  });

const lots = reads(PERMISSIONS.stockView)
  .route({
    method: 'GET',
    summary: 'List the lots left at the places the member works at, the first to expire first',
  })
  .input(
    z.object({
      branchId: z.string().optional(),
      search: z.string().trim().max(200).optional(),
      filter: FilterParam.optional(),
      cursor: z.coerce.number().int().min(0).optional(),
      limit: z.coerce.number().int().min(1).max(500).default(100),
    }),
  )
  .output(z.object({ items: z.array(LotBalance), nextCursor: z.number().nullable() }))
  .handler(async ({ input, context: { tx, member } }) => {
    const spots = await spotsOf(tx, await scopeOf(member, input.branchId));
    const ids = await searched(member.orgId, input.search);

    const all = (await lotsIn(member.orgId, spots))
      .flatMap((lot) =>
        lot.lotNumber && lot.branchId && lot.count > 0 && (!ids || ids.has(lot.productId))
          ? [
              {
                productId: lot.productId,
                branchId: lot.branchId,
                departmentId: lot.departmentId ?? null,
                lotNumber: lot.lotNumber,
                expiresAt: lot.expiresOn ? new Date(`${lot.expiresOn}T00:00:00Z`) : null,
                quantity: lot.count,
                heldAt: lot.heldAt ? new Date(lot.heldAt) : null,
              },
            ]
          : [],
      )
      .toSorted(
        (one, other) =>
          (one.expiresAt?.getTime() ?? Number.MAX_SAFE_INTEGER) -
            (other.expiresAt?.getTime() ?? Number.MAX_SAFE_INTEGER) ||
          one.productId.localeCompare(other.productId) ||
          one.branchId.localeCompare(other.branchId) ||
          one.lotNumber.localeCompare(other.lotNumber),
      );

    const found = await kept(
      tx,
      all,
      {
        product_id: (lot) => lot.productId,
        branch_id: (lot) => lot.branchId,
        expires_at: (lot) => lot.expiresAt?.toISOString() ?? '',
      },
      compileFilter(LOT_FIELDS, input.filter),
    );

    const { rows, nextCursor } = pageAt(found, input.cursor ?? 0, input.limit);

    return { items: await withNames(member.orgId, rows), nextCursor };
  });

export const balanceProcedures = { balances, lots };
