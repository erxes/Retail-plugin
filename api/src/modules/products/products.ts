import {
  compileFilter,
  escapeLike,
  type FilterFields,
  FilterParam,
} from '@erxes/plugin-sdk/filter';
import { ORPCError } from '@orpc/server';
import {
  and,
  type Column,
  count,
  desc,
  eq,
  exists,
  getTableColumns,
  ilike,
  inArray,
  ne,
  or,
  sql,
} from 'drizzle-orm';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import type { Tx } from '#/db/client.ts';
import {
  orderLines,
  PRODUCT_STATUSES,
  PRODUCT_UNITS,
  products,
  purchaseOrderLines,
  stockLevels,
  stockLines,
  stockReservations,
} from '#/db/schema.ts';
import { activeCompanyOf } from '#/modules/contacts/companies.ts';
import { categoryOf } from '#/modules/products/categories.ts';
import { reads, writes } from '#/orpc.ts';
import { PageInput, pageOf, paged } from '#/paging.ts';
import { PERMISSIONS } from '#/permissions.ts';

const { orgId: _orgId, ...columns } = getTableColumns(products);

const Product = createSelectSchema(products).omit({ orgId: true });

const FILTER_FIELDS = {
  'subject.categoryId': { type: 'select', expr: products.categoryId },
  'subject.status': { type: 'select', expr: products.status },
  'subject.unit': { type: 'select', expr: products.unit },
  'subject.price': { type: 'number', expr: products.price },
  'subject.supplierId': { type: 'company', expr: products.supplierId },
  'subject.alcohol': { type: 'boolean', expr: products.alcohol },
  'subject.createdAt': { type: 'date', expr: products.createdAt },
} satisfies FilterFields;

const Id = z.string().trim().min(1).max(100);

const ProductFields = z.object({
  code: z.string().trim().min(1).max(60),
  name: z.string().trim().min(1).max(300),
  barcode: z
    .string()
    .trim()
    .max(60)
    .nullish()
    .transform((barcode) => barcode || null),
  categoryId: Id.nullish().transform((id) => id ?? null),
  unit: z.enum(PRODUCT_UNITS).default('pcs'),
  price: z.number().int().min(0).default(0),
  classificationCode: z
    .string()
    .trim()
    .regex(/^\d{7}$/, 'A classification code has 7 digits')
    .nullish()
    .or(z.literal(''))
    .transform((code) => code || null),
  cityTax: z.boolean().default(false),
  weightGrams: z
    .number()
    .int()
    .min(0)
    .max(10_000_000)
    .nullish()
    .transform((grams) => grams ?? null),
  packSize: z
    .number()
    .int()
    .min(2)
    .max(10_000)
    .nullish()
    .transform((size) => size ?? null),
  supplierId: Id.nullish().transform((id) => id ?? null),
  alcohol: z.boolean().default(false),
  description: z.string().trim().max(5000).default(''),
});

const productErrors = {
  CODE_TAKEN: { status: 409, message: 'Another product has this code' },
  BARCODE_TAKEN: { status: 409, message: 'Another product has this barcode' },
  IN_USE: { status: 409, message: 'Stock or orders use this product: archive it instead' },
};

const notFound = () => new ORPCError('NOT_FOUND', { message: 'No such product' });

const productOf = async (tx: Tx, id: string) => {
  const [product] = await tx.select(columns).from(products).where(eq(products.id, id));

  if (!product) throw notFound();

  return product;
};

const clashes = async (
  tx: Tx,
  { code, barcode }: { code: string; barcode: string | null },
  id = '',
) => {
  const taken = await tx
    .select({ code: products.code, barcode: products.barcode })
    .from(products)
    .where(
      and(
        ne(products.id, id),
        or(eq(products.code, code), barcode ? eq(products.barcode, barcode) : undefined),
      ),
    );

  return {
    code: taken.some((product) => product.code === code),
    barcode: barcode !== null && taken.some((product) => product.barcode === barcode),
  };
};

const matches = (search: string | undefined) => {
  if (!search) return undefined;

  const like = `%${escapeLike(search)}%`;

  return or(ilike(products.name, like), ilike(products.code, like), ilike(products.barcode, like));
};

export const activeProducts = async (tx: Tx, ids: string[]) => {
  const found = ids.length
    ? await tx
        .select({
          id: products.id,
          name: products.name,
          price: products.price,
          status: products.status,
        })
        .from(products)
        .where(inArray(products.id, ids))
    : [];

  const missing = ids.find((id) => !found.some((product) => product.id === id));

  if (missing) throw new ORPCError('NOT_FOUND', { message: `No such product: ${missing}` });

  const archived = found.find((product) => product.status !== 'active');

  if (archived)
    throw new ORPCError('BAD_REQUEST', { message: `The product ${archived.name} is archived` });

  return found;
};

export const productMatches = (productId: Column, search: string | undefined) =>
  search
    ? sql`${productId} in (select ${products.id} from ${products} where ${matches(search)})`
    : undefined;

const list = reads(PERMISSIONS.productView)
  .route({ method: 'GET', summary: 'List products, the newest first' })
  .input(
    z.object({
      filter: FilterParam.optional(),
      search: z.string().trim().max(200).optional(),
      categoryId: Id.optional(),
      status: z.enum(PRODUCT_STATUSES).optional(),
      ...PageInput,
    }),
  )
  .output(pageOf(Product))
  .handler(async ({ input, context: { tx, member } }) => {
    const where = and(
      compileFilter(FILTER_FIELDS, input.filter, { me: member.userId }),
      matches(input.search),
      input.categoryId ? eq(products.categoryId, input.categoryId) : undefined,
      input.status ? eq(products.status, input.status) : undefined,
    );

    const rows = await tx
      .select(columns)
      .from(products)
      .where(where)
      .orderBy(desc(products.createdAt), desc(products.id))
      .limit(input.limit + 1)
      .offset(input.cursor ?? 0);

    const [total] = await tx.select({ value: count() }).from(products).where(where);

    return paged(rows, input, total?.value ?? 0);
  });

const byIds = reads(PERMISSIONS.productView)
  .route({ method: 'GET', summary: 'Get products by id, archived ones too' })
  .input(z.object({ ids: z.array(Id).max(500) }))
  .output(z.object({ data: z.array(Product) }))
  .handler(async ({ input, context: { tx } }) => ({
    data:
      input.ids.length === 0
        ? []
        : await tx.select(columns).from(products).where(inArray(products.id, input.ids)),
  }));

const get = reads(PERMISSIONS.productView)
  .route({ method: 'GET', summary: 'Get one product' })
  .input(z.object({ id: z.string() }))
  .output(Product)
  .handler(async ({ input, context: { tx } }) => productOf(tx, input.id));

const create = writes(PERMISSIONS.productManage)
  .route({ summary: 'Add a product' })
  .errors(productErrors)
  .input(ProductFields)
  .output(Product)
  .handler(async ({ input, context: { tx, member }, errors }) => {
    const taken = await clashes(tx, input);

    if (taken.code) throw errors.CODE_TAKEN();

    if (taken.barcode) throw errors.BARCODE_TAKEN();

    if (input.categoryId) await categoryOf(tx, input.categoryId);

    if (input.supplierId) await activeCompanyOf(tx, input.supplierId);

    const [created] = await tx
      .insert(products)
      .values({ ...input, orgId: member.orgId, createdBy: member.userId })
      .returning(columns);

    if (!created) throw new ORPCError('INTERNAL_SERVER_ERROR');

    return created;
  });

const update = writes(PERMISSIONS.productManage)
  .route({ summary: 'Change a product' })
  .errors(productErrors)
  .input(ProductFields.extend({ id: z.string() }))
  .output(Product)
  .handler(async ({ input: { id, ...fields }, context: { tx }, errors }) => {
    await productOf(tx, id);

    const taken = await clashes(tx, fields, id);

    if (taken.code) throw errors.CODE_TAKEN();

    if (taken.barcode) throw errors.BARCODE_TAKEN();

    if (fields.categoryId) await categoryOf(tx, fields.categoryId);

    if (fields.supplierId) await activeCompanyOf(tx, fields.supplierId);

    await tx.update(products).set(fields).where(eq(products.id, id));

    return productOf(tx, id);
  });

const setStatus = writes(PERMISSIONS.productManage)
  .route({ summary: 'Archive a product, or bring it back' })
  .input(z.object({ id: z.string(), status: z.enum(PRODUCT_STATUSES) }))
  .output(Product)
  .handler(async ({ input, context: { tx } }) => {
    await productOf(tx, input.id);

    await tx.update(products).set({ status: input.status }).where(eq(products.id, input.id));

    return productOf(tx, input.id);
  });

const usedBy = (tx: Tx, id: string) =>
  tx
    .select({
      stocked: exists(tx.select().from(stockLines).where(eq(stockLines.productId, id))),
      ordered: exists(
        tx.select().from(purchaseOrderLines).where(eq(purchaseOrderLines.productId, id)),
      ),
      ruled: exists(tx.select().from(stockLevels).where(eq(stockLevels.productId, id))),
      held: exists(tx.select().from(stockReservations).where(eq(stockReservations.productId, id))),
      sold: exists(tx.select().from(orderLines).where(eq(orderLines.productId, id))),
    })
    .from(products)
    .where(eq(products.id, id));

const remove = writes(PERMISSIONS.productManage)
  .route({ summary: 'Delete a product nothing uses yet' })
  .errors(productErrors)
  .input(z.object({ id: z.string() }))
  .output(z.object({ id: z.string() }))
  .handler(async ({ input, context: { tx }, errors }) => {
    const [product] = await usedBy(tx, input.id);

    if (!product) throw notFound();

    if (Object.values(product).some(Boolean)) throw errors.IN_USE();

    await tx.delete(products).where(eq(products.id, input.id));

    return { id: input.id };
  });

export const productProcedures = { list, byIds, get, create, update, setStatus, remove };
