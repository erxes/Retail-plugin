import { compileFilter, type FilterFields, FilterParam, textArray } from '@erxes/plugin-sdk/filter';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Tx } from '#/db/client.ts';
import { PERMISSIONS } from '#/permissions.ts';
import { branchesWithin } from '#/modules/places/leaves.ts';
import { listProducts, productIdsMatching } from '#/modules/products/core.ts';
import { reads } from '#/orpc.ts';
import { freeOf, lotsOf, stockRows } from './core.ts';

const IdList = z
  .string()
  .transform((value) => value.split(',').filter(Boolean))
  .pipe(z.array(z.string().min(1)).max(100));

const Balance = z.object({
  productId: z.string(),
  branchId: z.string(),
  quantity: z.number(),
  reserved: z.number(),
  free: z.number(),
});

const LotBalance = z.object({
  productId: z.string(),
  branchId: z.string(),
  lotNumber: z.string(),
  expiresAt: z.date().nullable(),
  quantity: z.number(),
  heldAt: z.date().nullable(),
});

const row = (column: string) => sql.raw(`listed.${column}`);

const BALANCE_FIELDS = {
  'subject.productId': { type: 'product', expr: row('product_id') },
  'subject.branchId': { type: 'select', expr: row('branch_id') },
} satisfies FilterFields;

const LOT_FIELDS = {
  ...BALANCE_FIELDS,
  'subject.expiresAt': {
    type: 'date',
    expr: sql.raw("nullif(listed.expires_at, '')::timestamptz"),
  },
} satisfies FilterFields;

/** The products a stock list reads: those named, those a search finds, or all retail uses. */
const productsFor = async (orgId: string, input: { productIds?: string[]; search?: string }) => {
  if (input.productIds?.length) return input.productIds;

  if (input.search) return productIdsMatching(orgId, input.search);

  return (await listProducts(orgId, {})).map((product) => product.id);
};

const Keys = z.array(z.object({ key: z.coerce.number().int() }));

/**
 * The indexes of the rows a list filter keeps, in order: core's rows as a table SQL filters, so a
 * list's filter bar works as it does on retail's own tables.
 */
const kept = async (
  tx: Tx,
  columns: Record<string, string[]>,
  where: ReturnType<typeof compileFilter>,
) => {
  const names = Object.keys(columns);

  const { rows } = await tx.execute(sql`
    select listed.key from unnest(${sql.join(
      Object.values(columns).map((values) => sql`${textArray(values)}::text[]`),
      sql`, `,
    )}) with ordinality as listed(${sql.raw(names.join(', '))}, key)
    where ${where ?? sql`true`}
    order by listed.key`);

  return Keys.parse(rows).map((one) => one.key - 1);
};

const balances = reads(PERMISSIONS.stockView)
  .route({ method: 'GET', summary: "List products' stock by branch, from core" })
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
    const offset = input.cursor ?? 0;
    const branches = input.branchId ? new Set(await branchesWithin(tx, input.branchId)) : null;
    const ids = await productsFor(member.orgId, input);

    const all = (await stockRows(member.orgId, ids))
      .flatMap((one) =>
        one.branchId && (!branches || branches.has(one.branchId)) && (one.remainder ?? 0) !== 0
          ? [
              {
                productId: one.productId,
                branchId: one.branchId,
                quantity: one.remainder ?? 0,
                reserved: one.soonOut ?? 0,
                free: freeOf(one),
              },
            ]
          : [],
      )
      .toSorted(
        (one, other) =>
          one.productId.localeCompare(other.productId) ||
          one.branchId.localeCompare(other.branchId),
      );

    const keys = await kept(
      tx,
      { product_id: all.map((one) => one.productId), branch_id: all.map((one) => one.branchId) },
      compileFilter(BALANCE_FIELDS, input.filter),
    );

    const found = keys.flatMap((key) => all[key] ?? []);

    return {
      items: found.slice(offset, offset + input.limit),
      nextCursor: found.length > offset + input.limit ? offset + input.limit : null,
    };
  });

const lots = reads(PERMISSIONS.stockView)
  .route({ method: 'GET', summary: 'List the lots left in stock, the first to expire first' })
  .input(
    z.object({
      search: z.string().trim().max(200).optional(),
      filter: FilterParam.optional(),
      cursor: z.coerce.number().int().min(0).optional(),
      limit: z.coerce.number().int().min(1).max(500).default(100),
    }),
  )
  .output(z.object({ items: z.array(LotBalance), nextCursor: z.number().nullable() }))
  .handler(async ({ input, context: { tx, member } }) => {
    const offset = input.cursor ?? 0;

    const all = (await lotsOf(member.orgId, await productsFor(member.orgId, input)))
      .flatMap((lot) =>
        lot.lotNumber && lot.branchId && lot.count > 0
          ? [
              {
                productId: lot.productId,
                branchId: lot.branchId,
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

    const keys = await kept(
      tx,
      {
        product_id: all.map((one) => one.productId),
        branch_id: all.map((one) => one.branchId),
        expires_at: all.map((one) => one.expiresAt?.toISOString() ?? ''),
      },
      compileFilter(LOT_FIELDS, input.filter),
    );

    const found = keys.flatMap((key) => all[key] ?? []);

    return {
      items: found.slice(offset, offset + input.limit),
      nextCursor: found.length > offset + input.limit ? offset + input.limit : null,
    };
  });

export const balanceProcedures = { balances, lots };
