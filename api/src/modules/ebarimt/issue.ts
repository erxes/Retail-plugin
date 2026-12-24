import type { EbarimtSettings } from '@erxes/core-contract';
import { and, desc, eq, inArray, isNull, ne } from 'drizzle-orm';
import { inTurn, type Tx, withOrg } from '#/db/client.ts';
import { ebarimtReceipts, ORDER_SHIPPED, orders } from '#/db/schema.ts';
import { logger } from '#/logger.ts';
import { orderWithLines } from '#/modules/selling/rows.ts';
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

const NO_ANSWER = 'PosAPI never answered: the receipt may have been issued';

const UNREACHED = 'PosAPI could not be reached: see that it is running';

const EARLIER_UNANSWERED =
  'An earlier receipt of this order may have been issued: look into it before sending this one';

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

/** The receipt as it is, for who found it given up, or another sending it. */
export const heldBack = async (orgId: string, id: string): Promise<Outcome> => {
  const [receipt] = await withOrg(orgId, (tx) =>
    tx.select().from(ebarimtReceipts).where(eq(ebarimtReceipts.id, id)),
  );

  return { receipt: receipt ?? null, retryable: receipt?.status === 'pending' };
};

/**
 * Keeps why sending the receipt came to nothing. One PosAPI never answered for before may have been
 * issued then, whatever came of it now: only a success settles that.
 */
const cameToNothing = (
  orgId: string,
  receipt: Receipt,
  why: Partial<Receipt> & { status: 'failed' | 'cancelled' },
  retryable = false,
) =>
  receipt.status === 'unanswered'
    ? settle(orgId, receipt.id, { ...why, status: 'unanswered', sentAt: null })
    : settle(orgId, receipt.id, why, retryable);

const describe = (error: unknown) =>
  error instanceof Error ? error.message : 'The receipt could not be built';

/** The order's other receipts that count still: the one issued last, and those never answered for. */
const othersOf = async (tx: Tx, receipt: Receipt) => {
  const others = await tx
    .select()
    .from(ebarimtReceipts)
    .where(
      and(
        eq(ebarimtReceipts.referenceType, receipt.referenceType),
        eq(ebarimtReceipts.referenceId, receipt.referenceId),
        eq(ebarimtReceipts.kind, 'put'),
        inArray(ebarimtReceipts.status, ['success', 'unanswered']),
        isNull(ebarimtReceipts.inactiveAt),
        ne(ebarimtReceipts.id, receipt.id),
      ),
    )
    .orderBy(desc(ebarimtReceipts.createdAt));

  return {
    previous: others.find(({ status, billId }) => status === 'success' && billId) ?? null,
    unanswered: others.filter(({ status }) => status === 'unanswered'),
  };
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
      ...(await othersOf(tx, receipt)),
    };
  });

const buyerOf = async (orgId: string, companyNo: string | null): Promise<Buyer> => {
  if (!companyNo) return { buyerType: 'B2C_RECEIPT', customerTin: null, customerName: null };

  const company = await findCompany(orgId, companyNo);

  return { buyerType: 'B2B_RECEIPT', customerTin: company.tin, customerName: company.name };
};

type Sale = NonNullable<Awaited<ReturnType<typeof saleOf>>>;

/**
 * Marks the receipt gone out, right before it is: should this process stop meanwhile, nothing sends
 * it again by itself. False when another took it since: then it does not go.
 */
const goesOut = (orgId: string, { id, sentAt }: Receipt, fields: Partial<Receipt>) =>
  withOrg(orgId, async (tx) => {
    const [gone] = await tx
      .update(ebarimtReceipts)
      .set({
        ...fields,
        status: 'unanswered',
        error: NO_ANSWER,
        response: null,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(ebarimtReceipts.id, id),
          sentAt ? eq(ebarimtReceipts.sentAt, sentAt) : isNull(ebarimtReceipts.sentAt),
          isNull(ebarimtReceipts.inactiveAt),
        ),
      )
      .returning({ id: ebarimtReceipts.id });

    return Boolean(gone);
  });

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
    return cameToNothing(orgId, receipt, {
      status: 'cancelled',
      error: 'Nothing left to put on a receipt',
    });

  const fields = { ...buyer, ...built.totals, request: built.request, ebarimtId: config.id };

  if (!(await goesOut(orgId, receipt, fields))) return heldBack(orgId, receipt.id);

  const result = await putReceipt(config.posApiUrl, built.request);

  if (!result.ok) {
    const { why, error, response } = result;

    logger.warn({ orgId, receiptId: receipt.id, why, error }, 'eBarimt receipt failed');

    // It stays `unanswered`: a person looks whether it was issued, then sends it again.
    if (why === 'unanswered') return settle(orgId, receipt.id, { sentAt: null });

    return cameToNothing(
      orgId,
      receipt,
      { status: 'failed', error: why === 'refused' ? error : UNREACHED, response },
      why === 'unreached',
    );
  }

  const { ok: _ok, response, ...bill } = result;
  const replaced = [...(sale.previous ? [sale.previous] : []), ...sale.unanswered];

  return {
    receipt: await withOrg(orgId, async (tx) => {
      await inTurn(replaced, ({ id }) => update(tx, id, { inactiveAt: new Date() }));

      return update(tx, receipt.id, {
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

/** Issues the receipt; `byPerson`, though an earlier one of its order was never answered for. */
export const issueReceipt = async (
  orgId: string,
  receipt: Receipt,
  byPerson: boolean,
): Promise<Outcome> => {
  try {
    const [sale, configs] = await Promise.all([saleOf(orgId, receipt), configsOf(orgId)]);

    if (!sale)
      return await cameToNothing(orgId, receipt, {
        status: 'cancelled',
        error: 'The order is no longer billed: it was cancelled or taken back',
      });

    if (sale.unanswered.length > 0 && !byPerson)
      return await cameToNothing(orgId, receipt, { status: 'failed', error: EARLIER_UNANSWERED });

    const config = pickConfig(configs);
    const problem = configProblem(config);

    if (!config || problem)
      return await cameToNothing(orgId, receipt, { status: 'failed', error: problem });

    return await send(orgId, receipt, {
      config,
      sale,
      buyer: await buyerOf(orgId, sale.companyNo),
    });
  } catch (error) {
    logger.warn({ err: error, orgId, receiptId: receipt.id }, 'eBarimt receipt failed');

    // What broke may have broken once it was out: then it is kept as unanswered, and stays so.
    const { receipt: now } = await heldBack(orgId, receipt.id);

    return cameToNothing(
      orgId,
      now ?? receipt,
      { status: 'failed', error: describe(error) },
      unreachable(error),
    );
  }
};
