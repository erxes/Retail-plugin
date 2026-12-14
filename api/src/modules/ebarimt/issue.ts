import type { EbarimtSettings } from '@erxes/core-contract';
import { and, desc, eq, isNotNull, isNull, ne } from 'drizzle-orm';
import { type Tx, withOrg } from '#/db/client.ts';
import { ebarimtReceipts, ORDER_SHIPPED, orders } from '#/db/schema.ts';
import { logger } from '#/logger.ts';
import { orderWithLines } from '#/modules/selling/orders.ts';
import { type Buyer, buildReceipt } from './build.ts';
import { putReceipt } from './posapi.ts';
import {
  configProblem,
  configsOf,
  findCompany,
  pickConfig,
  type Receipt,
  unreachable,
} from './register.ts';
import { companyNoOf, keptLines } from './sale.ts';

export interface Outcome {
  receipt: Receipt | null;
  retryable: boolean;
}

export const update = async (tx: Tx, id: string, fields: Partial<Receipt>) => {
  const [row] = await tx
    .update(ebarimtReceipts)
    .set({ ...fields, updatedAt: new Date() })
    .where(eq(ebarimtReceipts.id, id))
    .returning();

  return row ?? null;
};

export const settle = async (
  orgId: string,
  id: string,
  fields: Partial<Receipt>,
  retryable = false,
): Promise<Outcome> => ({
  receipt: await withOrg(orgId, (tx) => update(tx, id, fields)),
  retryable,
});

const describe = (error: unknown) =>
  error instanceof Error ? error.message : 'The receipt could not be built';

const previousOf = async (tx: Tx, receipt: Receipt) => {
  const [previous] = await tx
    .select()
    .from(ebarimtReceipts)
    .where(
      and(
        eq(ebarimtReceipts.referenceType, receipt.referenceType),
        eq(ebarimtReceipts.referenceId, receipt.referenceId),
        eq(ebarimtReceipts.kind, 'put'),
        eq(ebarimtReceipts.status, 'success'),
        isNotNull(ebarimtReceipts.billId),
        isNull(ebarimtReceipts.inactiveAt),
        ne(ebarimtReceipts.id, receipt.id),
      ),
    )
    .orderBy(desc(ebarimtReceipts.createdAt))
    .limit(1);

  return previous ?? null;
};

const saleOf = (orgId: string, receipt: Receipt) =>
  withOrg(orgId, async (tx) => {
    const [found] = await tx
      .select({ status: orders.status, paidAt: orders.paidAt })
      .from(orders)
      .where(eq(orders.id, receipt.referenceId));

    if (!found?.paidAt || !ORDER_SHIPPED.some((status) => status === found.status)) return null;

    const order = await orderWithLines(tx, receipt.referenceId);

    return {
      order,
      lines: await keptLines(tx, order),
      companyNo: await companyNoOf(tx, order),
      previous: await previousOf(tx, receipt),
    };
  });

const buyerOf = async (orgId: string, companyNo: string | null): Promise<Buyer> => {
  if (!companyNo) return { buyerType: 'B2C_RECEIPT', customerTin: null, customerName: null };

  const company = await findCompany(orgId, companyNo);

  return { buyerType: 'B2B_RECEIPT', customerTin: company.tin, customerName: company.name };
};

type Sale = NonNullable<Awaited<ReturnType<typeof saleOf>>>;

const send = async (
  orgId: string,
  receipt: Receipt,
  { config, sale, buyer }: { config: EbarimtSettings; sale: Sale; buyer: Buyer },
): Promise<Outcome> => {
  const built = buildReceipt({
    config,
    lines: sale.lines,
    cardAmount: sale.order.cardAmount,
    mobileAmount: sale.order.mobileAmount,
    paidAt: sale.order.paidAt ?? new Date(),
    buyer,
    inactiveId: sale.previous?.billId ?? null,
    today: new Date(),
  });

  if (!built)
    return settle(orgId, receipt.id, {
      status: 'cancelled',
      error: 'Nothing left to put on a receipt',
    });

  const result = await putReceipt(config.posApiUrl, built.request);
  const fields = { ...buyer, ...built.totals, request: built.request, ebarimtId: config.id };

  if (!result.ok) {
    logger.warn({ orgId, receiptId: receipt.id, error: result.error }, 'eBarimt receipt failed');

    const failed = { ...fields, status: 'failed' as const, error: result.error };

    return settle(
      orgId,
      receipt.id,
      { ...failed, response: result.response },
      result.response === null,
    );
  }

  const { ok: _ok, response, ...bill } = result;

  return {
    receipt: await withOrg(orgId, async (tx) => {
      if (sale.previous) await update(tx, sale.previous.id, { inactiveAt: new Date() });

      return update(tx, receipt.id, {
        ...fields,
        ...bill,
        status: 'success',
        error: null,
        response,
        replacesId: sale.previous?.id ?? null,
      });
    }),
    retryable: false,
  };
};

export const issueReceipt = async (orgId: string, receipt: Receipt): Promise<Outcome> => {
  try {
    const [sale, configs] = await Promise.all([saleOf(orgId, receipt), configsOf(orgId)]);

    if (!sale)
      return await settle(orgId, receipt.id, {
        status: 'cancelled',
        error: 'The order is no longer billed: it was cancelled or taken back',
      });

    const config = pickConfig(configs);
    const problem = configProblem(config);

    if (!config || problem)
      return await settle(orgId, receipt.id, { status: 'failed', error: problem });

    return await send(orgId, receipt, {
      config,
      sale,
      buyer: await buyerOf(orgId, sale.companyNo),
    });
  } catch (error) {
    logger.warn({ err: error, orgId, receiptId: receipt.id }, 'eBarimt receipt failed');

    return settle(
      orgId,
      receipt.id,
      { status: 'failed', error: describe(error) },
      unreachable(error),
    );
  }
};
