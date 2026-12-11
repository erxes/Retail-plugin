import { eq } from 'drizzle-orm';
import { withOrg } from '#/db/client.ts';
import { ebarimtReceipts } from '#/db/schema.ts';
import { logger } from '#/logger.ts';
import { type Outcome, settle, update } from './issue.ts';
import { deleteReceipt } from './posapi.ts';
import { cancelUnissued, RETURNED_FIRST } from './queue.ts';
import { configProblem, configsOf, pickConfig, type Receipt, unreachable } from './register.ts';

const originalOf = (orgId: string, id: string | null) =>
  withOrg(orgId, async (tx) => {
    const [original] = id
      ? await tx.select().from(ebarimtReceipts).where(eq(ebarimtReceipts.id, id))
      : [];

    return original ?? null;
  });

const copied = (original: Receipt) => ({
  buyerType: original.buyerType,
  customerTin: original.customerTin,
  customerName: original.customerName,
  totalAmount: original.totalAmount,
  totalVat: original.totalVat,
  totalCityTax: original.totalCityTax,
  billId: original.billId,
  billDate: original.billDate,
  ebarimtId: original.ebarimtId,
  request: { id: original.billId, date: original.billDate },
});

const configFor = async (orgId: string, original: Receipt) => {
  try {
    const config = pickConfig(await configsOf(orgId), original.ebarimtId);

    return { config, error: configProblem(config), retryable: false };
  } catch (error) {
    logger.warn({ err: error, orgId, receiptId: original.id }, 'eBarimt configs unreachable');

    return { config: null, error: 'Core could not be reached', retryable: unreachable(error) };
  }
};

export const returnReceipt = async (orgId: string, giveBack: Receipt): Promise<Outcome> => {
  const original = await originalOf(orgId, giveBack.returnOfId);

  const unissued =
    original?.status === 'failed' && !original.inactiveAt
      ? await withOrg(orgId, (tx) =>
          cancelUnissued(tx, eq(ebarimtReceipts.id, original.id), RETURNED_FIRST),
        )
      : null;

  if (original?.status === 'pending' || unissued?.length === 0)
    return settle(orgId, giveBack.id, { sentAt: null }, true);

  if (
    original?.status !== 'success' ||
    original.inactiveAt ||
    !original.billId ||
    !original.billDate
  )
    return settle(orgId, giveBack.id, {
      status: 'cancelled',
      error: 'Nothing to take back: the receipt was never issued, or was replaced',
    });

  const found = await configFor(orgId, original);

  if (!found.config || found.error)
    return settle(
      orgId,
      giveBack.id,
      { ...copied(original), status: 'failed', error: found.error },
      found.retryable,
    );

  const failure = await deleteReceipt(found.config.posApiUrl, {
    id: original.billId,
    date: original.billDate,
  });

  if (failure) {
    logger.warn({ orgId, receiptId: original.id, error: failure.error }, 'eBarimt return failed');

    return settle(
      orgId,
      giveBack.id,
      { ...copied(original), status: 'failed', error: failure.error },
      !failure.reached,
    );
  }

  return {
    receipt: await withOrg(orgId, async (tx) => {
      await update(tx, original.id, { inactiveAt: new Date() });

      return update(tx, giveBack.id, { ...copied(original), status: 'success', error: null });
    }),
    retryable: false,
  };
};
