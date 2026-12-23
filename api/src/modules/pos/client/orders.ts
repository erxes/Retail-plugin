import { and, eq } from 'drizzle-orm';
import { inTurn, type Tx, withOrg } from '#/db/client.ts';
import { companies, customers, ebarimtReceipts, orderLines, orders, pos } from '#/db/schema.ts';
import { logger } from '#/logger.ts';
import { stockPlaceOf } from '#/modules/places/places.ts';
import { type CoreProduct, lineProduct, lookupProducts } from '#/modules/products/core.ts';
import { queueJob } from '#/modules/ebarimt/queue.ts';
import { orderWithLines } from '#/modules/selling/rows.ts';
import { moveTo } from '#/modules/selling/steps.ts';
import { referenceOf, syncOrder } from '#/modules/selling/sync.ts';
import { vatOf } from '#/modules/selling/totals.ts';
import { nextNumber } from '#/modules/stock/numbers.ts';
import { notFound } from '../pos.ts';
import type { PosRef } from './config.ts';
import type { ClientOrder, TillReceipt } from './schemas.ts';

// A till's paid orders come to retail through `/pos-client/orders`: each becomes a delivered POS
// order at its place, its goods leaving the place's stock, and a returned one comes back. The till
// issued their eBarimt receipts at the place's PosAPI; the ones that went through are recorded here
// and in core's register, and retail issues none of its own for them.

type Order = Awaited<ReturnType<typeof orderWithLines>>;

/** The hub's id for an order is its client key, as an app's is. */
const pushedBefore = async (tx: Tx, branchId: string, hubId: string) => {
  const [found] = await tx
    .select({ id: orders.id })
    .from(orders)
    .where(and(eq(orders.kind, 'pos'), eq(orders.branchId, branchId), eq(orders.clientKey, hubId)))
    .for('update');

  return found ? orderWithLines(tx, found.id) : null;
};

/** The buyer, when retail has them: the till finds buyers among retail's contacts. */
const buyerOf = async (tx: Tx, pushed: ClientOrder) => {
  if (!pushed.buyerId) return { customerId: null, companyId: null };

  if (pushed.buyerType === 'company') {
    const [company] = await tx
      .select({ id: companies.id })
      .from(companies)
      .where(eq(companies.id, pushed.buyerId));

    return { customerId: null, companyId: company?.id ?? null };
  }

  const [customer] = await tx
    .select({ id: customers.id })
    .from(customers)
    .where(eq(customers.id, pushed.buyerId));

  return { customerId: customer?.id ?? null, companyId: null };
};

const amountOf = (line: ClientOrder['lines'][number]) =>
  Math.round(line.quantity * line.unitPrice) - line.discount;

/** The paid order as retail keeps it: delivered at its place, at the till's prices. */
const create = async (
  tx: Tx,
  { orgId, posId }: PosRef,
  settings: { branchId: string; name: string },
  pushed: ClientOrder,
  { paidAt, products }: { paidAt: Date; products: Map<string, CoreProduct> },
) => {
  const company = pushed.receipts.some((receipt) => receipt.type === 'B2B_RECEIPT');

  const [made] = await tx
    .insert(orders)
    .values({
      orgId,
      number: await nextNumber(tx, orgId, 'pos_order'),
      kind: 'pos',
      status: 'delivered',
      branchId: settings.branchId,
      departmentId: (await stockPlaceOf(tx, settings.branchId)).departmentId,
      ...(await buyerOf(tx, pushed)),
      subtotal: pushed.lines.reduce(
        (sum, line) => sum + Math.round(line.quantity * line.unitPrice),
        0,
      ),
      total: pushed.totalAmount,
      vat: vatOf(pushed.totalAmount),
      cashAmount: pushed.cashAmount,
      cardAmount: pushed.paidAmounts.reduce((sum, paid) => sum + paid.amount, 0),
      mobileAmount: pushed.mobileAmount,
      billType: company ? 'company' : 'person',
      note: [`${settings.name} ${pushed.number}`, pushed.description].filter(Boolean).join(' · '),
      clientKey: pushed.id,
      createdBy: pushed.userId ?? `pos:${posId}`,
      paidAt,
      shippedAt: paidAt,
      deliveredAt: paidAt,
      createdAt: pushed.createdAt,
    })
    .returning({ id: orders.id });

  if (!made) throw new Error(`Till order ${pushed.id} was not saved`);

  if (pushed.lines.length > 0) {
    await tx.insert(orderLines).values(
      pushed.lines.map((line, position) => {
        const product = products.get(line.productId);

        return {
          orgId,
          orderId: made.id,
          position,
          productId: line.productId,
          ...(product && lineProduct(product)),
          quantity: line.quantity,
          requestedQuantity: line.quantity,
          unitPrice: line.unitPrice,
          discount: line.discount,
          amount: amountOf(line),
        };
      }),
    );
  }

  const order = await orderWithLines(tx, made.id);

  await syncOrder(tx, orgId, order);

  return order;
};

const keyOf = (posId: string, hubId: string) => `pos:${posId}:${hubId}`;

/**
 * The receipts that went through, as retail's register keeps them: a return names the retail id of
 * the receipt it gives back. Each is recorded in core's register by the eBarimt job.
 */
const keepReceipts = async (
  tx: Tx,
  orgId: string,
  posId: string,
  order: Order,
  kept: TillReceipt[],
) => {
  const issued = kept
    .filter((receipt) => receipt.status === 'success')
    .toSorted((a, b) => Number(a.kind === 'return') - Number(b.kind === 'return'));

  await inTurn(issued, async (receipt) => {
    const [returned] = receipt.returnOfId
      ? await tx
          .select({ id: ebarimtReceipts.id })
          .from(ebarimtReceipts)
          .where(eq(ebarimtReceipts.key, keyOf(posId, receipt.returnOfId)))
      : [];

    const fields = {
      ...referenceOf(order),
      number: order.number,
      kind: receipt.kind,
      status: receipt.status,
      buyerType: receipt.type ?? null,
      customerTin: receipt.customerTin ?? null,
      customerName: receipt.customerName ?? null,
      totalAmount: receipt.totalAmount,
      totalVat: receipt.totalVat,
      totalCityTax: receipt.totalCityTax,
      billId: receipt.billId ?? null,
      billDate: receipt.billDate ?? null,
      lottery: receipt.lottery ?? null,
      qrData: receipt.qrData ?? null,
      request: receipt.request ?? null,
      response: receipt.response ?? null,
      ebarimtId: receipt.ebarimtId ?? null,
      returnOfId: returned?.id ?? null,
      inactiveAt: receipt.inactiveAt ?? null,
    };

    const [saved] = await tx
      .insert(ebarimtReceipts)
      .values({ ...fields, orgId, key: keyOf(posId, receipt.id), createdBy: order.createdBy })
      .onConflictDoUpdate({ target: [ebarimtReceipts.orgId, ebarimtReceipts.key], set: fields })
      .returning({ id: ebarimtReceipts.id, coreReceiptId: ebarimtReceipts.coreReceiptId });

    if (saved && !saved.coreReceiptId) await queueJob(tx, orgId, saved.id);
  });
};

/** One pushed order, in its own transaction: made once, given back once, its receipts kept. */
const saveOrder = async (ref: PosRef, pushed: ClientOrder) => {
  const products = await lookupProducts(
    ref.orgId,
    pushed.lines.map((line) => line.productId),
  );

  const unknown = pushed.lines.find((line) => !products.has(line.productId));

  if (unknown) throw new Error(`No such product: ${unknown.productId}`);

  return withOrg(ref.orgId, async (tx) => {
    const [settings] = await tx
      .select({ branchId: pos.branchId, name: pos.name })
      .from(pos)
      .where(eq(pos.id, ref.posId));

    if (!settings) throw notFound();

    if (!pushed.paidAt) throw new Error('Only a paid order comes to retail');

    const order =
      (await pushedBefore(tx, settings.branchId, pushed.id)) ??
      (await create(tx, ref, settings, pushed, { paidAt: pushed.paidAt, products }));

    const returned =
      pushed.status === 'return' && order.status === 'delivered'
        ? await moveTo(tx, ref.orgId, { id: order.id, from: order.status }, 'returned', {
            closedAt: new Date(pushed.returnInfo?.returnedAt ?? Date.now()),
          })
        : order;

    await keepReceipts(tx, ref.orgId, ref.posId, returned, pushed.receipts);

    return returned.id;
  });
};

const describe = (error: unknown) =>
  error instanceof Error ? error.message : 'The order could not be saved';

/** Each order's id in retail, or why it was refused; one refused leaves the rest saved. */
export const saveOrders = (ref: PosRef, pushed: ClientOrder[]) =>
  inTurn(pushed, (order) =>
    saveOrder(ref, order).then(
      (id) => ({ clientId: order.id, id }),
      (error: unknown) => {
        logger.warn({ err: error, ...ref, clientId: order.id }, 'a till order was refused');

        return { clientId: order.id, error: describe(error) };
      },
    ),
  );
