import { coreAnswered, passCoreError } from '@erxes/plugin-sdk';
import { eq, exists, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Tx } from '#/db/client.ts';
import {
  orderLines,
  PRODUCT_STATUSES,
  PRODUCT_UNITS,
  priceListItems,
  productPlaces,
  productTerms,
  stockLines,
} from '#/db/schema.ts';
import { activeCompanyOf } from '#/modules/contacts/companies.ts';
import { callsCore } from '#/orpc.ts';
import { PERMISSIONS } from '#/permissions.ts';
import { catalogChanged } from './catalogCopy.ts';
import { BOX, type CoreProduct, catalogOf, lookupProducts } from './core.ts';
import { notFound } from './products.ts';
import { Product, retailProduct, termsOf } from './terms.ts';

const Id = z.string().trim().min(1).max(100);

const ProductFields = z.object({
  code: z.string().trim().min(1).max(60),
  name: z.string().trim().min(1).max(200),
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
  /** `lot`: its goods come in with a lot number and expiry, and sales take the first to expire. */
  stockTracking: z.enum(['none', 'lot']).default('none'),
  supplierId: Id.nullish().transform((id) => id ?? null),
  alcohol: z.boolean().default(false),
  description: z.string().trim().max(5000).default(''),
});

type ProductFields = z.infer<typeof ProductFields>;

const productErrors = {
  CODE_TAKEN: { status: 409, message: 'Another product has this code' },
  BARCODE_TAKEN: { status: 409, message: 'Another product has this barcode' },
  IN_USE: { status: 409, message: 'Stock or orders use this product: archive it instead' },
};

/** Core's fields of a product as retail edits them; the units and barcodes it doesn't edit stay. */
const coreFields = (fields: ProductFields, before?: CoreProduct) => ({
  kind: 'goods' as const,
  code: fields.code,
  name: fields.name,
  categoryId: fields.categoryId,
  unit: fields.unit,
  price: fields.price,
  weightGrams: fields.weightGrams,
  stockTracking: fields.stockTracking,
  description: fields.description,
  subUnits: [
    ...(before?.subUnits ?? []).filter((one) => one.unit !== BOX),
    ...(fields.packSize ? [{ unit: BOX, ratio: fields.packSize }] : []),
  ],
  barcodes: [
    ...(fields.barcode ? [fields.barcode] : []),
    ...(before?.barcodes ?? []).slice(1).filter((one) => one !== fields.barcode),
  ],
});

const termsFields = ({ supplierId, alcohol, cityTax, classificationCode }: ProductFields) => ({
  supplierId,
  alcohol,
  cityTax,
  classificationCode,
});

/** Whether another of retail's products is sold under this barcode. */
const barcodeTaken = async (orgId: string, barcode: string | null, id = '') => {
  if (!barcode) return false;

  const page = await catalogOf(orgId)
    .list({ search: barcode, limit: 100 })
    .catch(passCoreError('products'));

  return page.data.some((one) => one.id !== id && one.barcodes.includes(barcode));
};

/** Core's code clash as retail's own error; anything else as core answered it. */
const fromCore = (taken: () => Error) => (error: unknown) => {
  if (coreAnswered(error) && error.code === 'TAKEN') throw taken();

  return passCoreError('products')(error);
};

const saveTerms = (tx: Tx, orgId: string, productId: string, fields: ProductFields) =>
  tx
    .insert(productTerms)
    .values({ orgId, productId, ...termsFields(fields) })
    .onConflictDoUpdate({
      target: [productTerms.orgId, productTerms.productId],
      set: termsFields(fields),
    });

const create = callsCore(PERMISSIONS.productManage)
  .route({ summary: 'Add a product to core’s catalog, with retail’s terms' })
  .errors(productErrors)
  .input(ProductFields)
  .output(Product)
  .handler(async ({ input, context: { member, inOrg }, errors }) => {
    const supplierId = input.supplierId;

    if (supplierId) await inOrg((tx) => activeCompanyOf(tx, supplierId));

    if (await barcodeTaken(member.orgId, input.barcode)) throw errors.BARCODE_TAKEN();

    const created = await catalogOf(member.orgId)
      .create(coreFields(input))
      .catch(fromCore(() => errors.CODE_TAKEN()));

    catalogChanged(member.orgId);
    await inOrg((tx) => saveTerms(tx, member.orgId, created.id, input));

    return retailProduct(created, termsFields(input));
  });

const update = callsCore(PERMISSIONS.productManage)
  .route({ summary: 'Change a product in core’s catalog, and retail’s terms' })
  .errors(productErrors)
  .input(ProductFields.extend({ id: Id }))
  .output(Product)
  .handler(async ({ input: { id, ...fields }, context: { member, inOrg }, errors }) => {
    const before = (await lookupProducts(member.orgId, [id])).get(id);

    if (!before) throw notFound();

    const supplierId = fields.supplierId;

    if (supplierId) await inOrg((tx) => activeCompanyOf(tx, supplierId));

    // Only a new barcode must be free: products that already share one (from an old catalog) still
    // save their other changes.
    const newBarcode = fields.barcode !== (before.barcodes[0] ?? null);

    if (newBarcode && (await barcodeTaken(member.orgId, fields.barcode, id)))
      throw errors.BARCODE_TAKEN();

    const updated = await catalogOf(member.orgId)
      .update({ id, ...coreFields(fields, before) })
      .catch(fromCore(() => errors.CODE_TAKEN()));

    catalogChanged(member.orgId);
    await inOrg((tx) => saveTerms(tx, member.orgId, id, fields));

    return retailProduct(updated, termsFields(fields));
  });

const setStatus = callsCore(PERMISSIONS.productManage)
  .route({ summary: 'Archive a product, or bring it back' })
  .input(z.object({ id: Id, status: z.enum(PRODUCT_STATUSES) }))
  .output(Product)
  .handler(async ({ input, context: { member, inOrg } }) => {
    const products = catalogOf(member.orgId);

    const changed = await (
      input.status === 'archived'
        ? products.archive({ id: input.id })
        : products.restore({ id: input.id })
    ).catch(passCoreError('products'));

    catalogChanged(member.orgId);

    const terms = await inOrg((tx) => termsOf(tx, [input.id]));

    return retailProduct(changed, terms.get(input.id));
  });

const usedBy = (tx: Tx, id: string) =>
  tx
    .select({
      stocked: exists(tx.select().from(stockLines).where(eq(stockLines.productId, id))),
      sold: exists(tx.select().from(orderLines).where(eq(orderLines.productId, id))),
      priced: exists(tx.select().from(priceListItems).where(eq(priceListItems.productId, id))),
    })
    .from(sql`(select 1) as one`);

const remove = callsCore(PERMISSIONS.productManage)
  .route({
    summary: 'Take a product nothing in retail uses yet out of retail; core’s catalog keeps it',
  })
  .errors(productErrors)
  .input(z.object({ id: Id }))
  .output(z.object({ id: z.string() }))
  .handler(async ({ input, context: { member, inOrg }, errors }) => {
    if (!(await lookupProducts(member.orgId, [input.id])).has(input.id)) throw notFound();

    const [use] = await inOrg((tx) => usedBy(tx, input.id));

    if (use && Object.values(use).some(Boolean)) throw errors.IN_USE();

    await catalogOf(member.orgId)
      .use({ ids: [input.id], used: false })
      .catch(passCoreError('products'));

    catalogChanged(member.orgId);
    await inOrg(async (tx) => {
      await tx.delete(productPlaces).where(eq(productPlaces.productId, input.id));
      await tx.delete(productTerms).where(eq(productTerms.productId, input.id));
    });

    return { id: input.id };
  });

export const productWrites = { create, update, setStatus, remove };
