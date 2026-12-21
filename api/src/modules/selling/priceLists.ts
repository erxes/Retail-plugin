import {
  compileFilter,
  escapeLike,
  type FilterFields,
  FilterParam,
} from '@erxes/plugin-sdk/filter';
import { ORPCError } from '@orpc/server';
import { and, asc, count, desc, eq, getTableColumns, ilike } from 'drizzle-orm';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import type { Tx } from '#/db/client.ts';
import { PRICE_LIST_STATUSES, priceListItems, priceLists } from '#/db/schema.ts';
import { activeProducts } from '#/modules/products/products.ts';
import { reads, writes } from '#/orpc.ts';
import { PageInput, pageOf, paged } from '#/paging.ts';
import { PERMISSIONS } from '#/permissions.ts';

const { orgId: _orgId, ...columns } = getTableColumns(priceLists);

const { orgId: _itemOrg, priceListId: _list, ...itemColumns } = getTableColumns(priceListItems);

const PriceList = createSelectSchema(priceLists).omit({ orgId: true });

const PriceListItem = createSelectSchema(priceListItems).omit({ orgId: true, priceListId: true });

const PriceListWithItems = PriceList.extend({ items: z.array(PriceListItem) });

const FILTER_FIELDS = {
  'subject.branchId': { type: 'select', expr: priceLists.branchId },
  'subject.status': { type: 'select', expr: priceLists.status },
  'subject.startsAt': { type: 'date', expr: priceLists.startsAt },
  'subject.endsAt': { type: 'date', expr: priceLists.endsAt },
} satisfies FilterFields;

const Id = z.string().trim().min(1).max(100);

const When = z.coerce
  .date()
  .nullish()
  .transform((value) => value ?? null);

const PriceListInput = z
  .object({
    name: z.string().trim().min(1).max(200),
    branchId: Id.nullish().transform((id) => id ?? null),
    startsAt: When,
    endsAt: When,
    items: z
      .array(
        z.object({
          productId: Id,
          minQuantity: z.number().min(0.001).multipleOf(0.001).max(1e9).default(1),
          price: z.number().int().min(0),
        }),
      )
      .max(2000),
  })
  .refine((list) => !list.startsAt || !list.endsAt || list.startsAt < list.endsAt, {
    message: 'A price list ends after it starts',
    path: ['endsAt'],
  })
  .refine(
    (list) =>
      new Set(list.items.map((item) => `${item.productId}/${item.minQuantity}`)).size ===
      list.items.length,
    { message: 'A product has one price per quantity', path: ['items'] },
  );

const notFound = () => new ORPCError('NOT_FOUND', { message: 'No such price list' });

const listWithItems = async (tx: Tx, id: string) => {
  const [list] = await tx.select(columns).from(priceLists).where(eq(priceLists.id, id));

  if (!list) throw notFound();

  const items = await tx
    .select(itemColumns)
    .from(priceListItems)
    .where(eq(priceListItems.priceListId, id))
    .orderBy(asc(priceListItems.productId), asc(priceListItems.minQuantity));

  return { ...list, items };
};

const insertItems = async (
  tx: Tx,
  orgId: string,
  priceListId: string,
  items: z.infer<typeof PriceListInput>['items'],
) => {
  if (items.length === 0) return;

  await activeProducts(orgId, [...new Set(items.map((item) => item.productId))]);
  await tx.insert(priceListItems).values(items.map((item) => ({ ...item, orgId, priceListId })));
};

const list = reads(PERMISSIONS.orderView)
  .route({ method: 'GET', summary: 'List price lists, the newest first' })
  .input(
    z.object({
      filter: FilterParam.optional(),
      search: z.string().trim().max(200).optional(),
      ...PageInput,
    }),
  )
  .output(pageOf(PriceList.extend({ itemCount: z.number() })))
  .handler(async ({ input, context: { tx } }) => {
    const where = and(
      compileFilter(FILTER_FIELDS, input.filter),
      input.search ? ilike(priceLists.name, `%${escapeLike(input.search)}%`) : undefined,
    );

    const rows = await tx
      .select({
        ...columns,
        itemCount: tx.$count(priceListItems, eq(priceListItems.priceListId, priceLists.id)),
      })
      .from(priceLists)
      .where(where)
      .orderBy(desc(priceLists.createdAt), desc(priceLists.id))
      .limit(input.limit + 1)
      .offset(input.cursor ?? 0);

    const [total] = await tx.select({ value: count() }).from(priceLists).where(where);

    return paged(rows, input, total?.value ?? 0);
  });

const get = reads(PERMISSIONS.orderView)
  .route({ method: 'GET', summary: 'Get one price list with its prices' })
  .input(z.object({ id: z.string() }))
  .output(PriceListWithItems)
  .handler(async ({ input, context: { tx } }) => listWithItems(tx, input.id));

const create = writes(PERMISSIONS.priceManage)
  .route({ summary: 'Add a price list' })
  .input(PriceListInput)
  .output(PriceListWithItems)
  .handler(async ({ input: { items, ...fields }, context: { tx, member } }) => {
    const [created] = await tx
      .insert(priceLists)
      .values({ ...fields, orgId: member.orgId, createdBy: member.userId })
      .returning({ id: priceLists.id });

    if (!created) throw new ORPCError('INTERNAL_SERVER_ERROR');

    await insertItems(tx, member.orgId, created.id, items);

    return listWithItems(tx, created.id);
  });

const update = writes(PERMISSIONS.priceManage)
  .route({ summary: 'Change a price list and replace its prices' })
  .input(PriceListInput.safeExtend({ id: z.string() }))
  .output(PriceListWithItems)
  .handler(async ({ input: { id, items, ...fields }, context: { tx, member } }) => {
    await listWithItems(tx, id);

    await tx.update(priceLists).set(fields).where(eq(priceLists.id, id));
    await tx.delete(priceListItems).where(eq(priceListItems.priceListId, id));
    await insertItems(tx, member.orgId, id, items);

    return listWithItems(tx, id);
  });

const setStatus = writes(PERMISSIONS.priceManage)
  .route({ summary: 'Archive a price list, or bring it back' })
  .input(z.object({ id: z.string(), status: z.enum(PRICE_LIST_STATUSES) }))
  .output(PriceListWithItems)
  .handler(async ({ input, context: { tx } }) => {
    await listWithItems(tx, input.id);

    await tx.update(priceLists).set({ status: input.status }).where(eq(priceLists.id, input.id));

    return listWithItems(tx, input.id);
  });

const remove = writes(PERMISSIONS.priceManage)
  .route({ summary: 'Delete a price list; orders keep the prices they were given' })
  .input(z.object({ id: z.string() }))
  .output(z.object({ id: z.string() }))
  .handler(async ({ input, context: { tx } }) => {
    await listWithItems(tx, input.id);

    await tx.delete(priceLists).where(eq(priceLists.id, input.id));

    return { id: input.id };
  });

export const priceListProcedures = { list, get, create, update, setStatus, remove };
