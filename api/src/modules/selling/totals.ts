import type { PluginMember } from '@erxes/plugin-sdk';
import { ORPCError } from '@orpc/server';
import { and, eq, inArray } from 'drizzle-orm';
import type { Tx } from '#/db/client.ts';
import { b2bStores, productTerms } from '#/db/schema.ts';
import { PERMISSIONS } from '#/permissions.ts';
import { activeCompanyOf } from '#/modules/contacts/companies.ts';
import { activeCustomerOf } from '#/modules/contacts/customers.ts';
import { couponDiscount } from '#/modules/loyalty/coupons.ts';
import { pointsDiscount } from '#/modules/loyalty/points.ts';
import { type CoreProduct, lineProduct } from '#/modules/products/core.ts';
import { activeProducts } from '#/modules/products/products.ts';
import { pricesOf } from './prices.ts';
import type { OrderKind } from './delivery.ts';
import type { OrderFields } from './schemas.ts';

const VAT_PERCENT = 10;

const invalid = (message: string) => new ORPCError('BAD_REQUEST', { message });

export const vatOf = (total: number) => Math.round((total * VAT_PERCENT) / (100 + VAT_PERCENT));

/** What each line keeps of its product, as core has it now. */
const productOfLine = (products: Map<string, CoreProduct>, productId: string) => {
  const product = products.get(productId);

  if (!product) throw invalid(`No such product: ${productId}`);

  return lineProduct(product);
};

const pricedLines = async (
  tx: Tx,
  products: Map<string, CoreProduct>,
  kind: OrderKind,
  input: OrderFields,
) => {
  if (kind === 'transfer')
    return input.lines.map((line, position) => {
      if (line.unitPrice !== undefined || line.discount > 0)
        throw invalid('A transfer’s lines carry no price');

      return {
        ...line,
        ...productOfLine(products, line.productId),
        position,
        unitPrice: 0,
        amount: 0,
      };
    });

  const quoted = await pricesOf(tx, products, input.branchId, input.lines);

  return input.lines.map((line, position) => {
    const unitPrice = line.unitPrice ?? quoted[position]?.unitPrice;

    if (unitPrice === undefined || unitPrice === null)
      throw invalid(`${quoted[position]?.name ?? line.productId} has no price`);
    const gross = Math.round(line.quantity * unitPrice);

    if (line.discount > gross) throw invalid('A line’s discount is more than the line');

    return {
      ...line,
      ...productOfLine(products, line.productId),
      position,
      unitPrice,
      amount: gross - line.discount,
    };
  });
};

/** Only a store licensed for alcohol buys it. */
const checkAlcohol = async (
  tx: Tx,
  products: Map<string, CoreProduct>,
  companyId: string,
  input: OrderFields,
) => {
  const [store] = await tx
    .select({ alcoholLicensed: b2bStores.alcoholLicensed })
    .from(b2bStores)
    .where(eq(b2bStores.companyId, companyId));

  if (!store || store.alcoholLicensed) return;

  const [alcohol] = await tx
    .select({ productId: productTerms.productId })
    .from(productTerms)
    .where(
      and(
        inArray(
          productTerms.productId,
          input.lines.map((line) => line.productId),
        ),
        eq(productTerms.alcohol, true),
      ),
    )
    .limit(1);

  if (alcohol)
    throw invalid(
      `${products.get(alcohol.productId)?.name ?? alcohol.productId} is alcohol: only a licensed store buys it`,
    );
};

const checkBuyer = async (tx: Tx, products: Map<string, CoreProduct>, input: OrderFields) => {
  if (input.customerId) await activeCustomerOf(tx, input.customerId);

  const company = input.companyId ? await activeCompanyOf(tx, input.companyId) : null;

  if (input.billType === 'company' && !company?.registerNumber)
    throw invalid('A company bill needs a company with a register number');

  if (input.companyId) await checkAlcohol(tx, products, input.companyId, input);
};

export const totalsOf = async (
  tx: Tx,
  member: Pick<PluginMember, 'can' | 'orgId'>,
  { orderId, kind }: { orderId: string; kind: OrderKind },
  input: OrderFields,
) => {
  if (
    input.lines.some((line) => line.unitPrice !== undefined) &&
    !member.can(PERMISSIONS.priceManage)
  )
    throw new ORPCError('FORBIDDEN', { message: 'Only who manages prices sets a line’s price' });

  const products = await activeProducts(
    member.orgId,
    input.lines.map((line) => line.productId),
  );

  await checkBuyer(tx, products, input);

  const lines = await pricedLines(tx, products, kind, input);
  const subtotal = lines.reduce((sum, line) => sum + line.amount, 0);

  const coupon = input.couponCode
    ? await couponDiscount(tx, { code: input.couponCode, subtotal, orderId })
    : { couponId: null, discount: 0 };

  if (input.pointsSpent > 0 && !input.customerId) throw invalid('Points need a customer');

  const points = await pointsDiscount(tx, input.pointsSpent);

  if (points > subtotal - coupon.discount)
    throw invalid('The points are worth more than the order');

  const total = subtotal - coupon.discount - points;

  return {
    lines,
    order: {
      branchId: input.branchId,
      customerId: input.customerId,
      companyId: input.companyId,
      billType: input.billType,
      note: input.note,
      subtotal,
      couponId: coupon.couponId,
      couponDiscount: coupon.discount,
      pointsSpent: input.pointsSpent,
      pointsDiscount: points,
      total,
      vat: vatOf(total),
    },
  };
};
