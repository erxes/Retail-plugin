import { and, asc, eq, inArray, isNull } from 'drizzle-orm';
import { storedPos } from '#/configs/stored.ts';
import { db } from '#/db/client.ts';
import { orders, receipts } from '#/db/schema.ts';
import { inTurn, oneAtATimeBy } from '#/db/turns.ts';
import { logger } from '#/logger.ts';
import { sendReturn } from './giveBack.ts';
import { sendPut } from './issue.ts';
import { type Issuer, keepOutcome, MAYBE_GIVEN_BACK, MAYBE_ISSUED, type Receipt } from './rows.ts';

// The hub issues a paid order's eBarimt receipt at the shop's PosAPI (`config.ebarimt.posApiUrl`, on
// the shop's own machine, so it works offline) and returns it when the order is returned. A failure
// stays on the receipt, with why, for the cashier to send it again from history.

/**
 * An order's receipts are sent in turn, whoever asks: the sale just closed, history, or the hub's own
 * round. So in its turn none of them is on its way.
 */
const ofOrder = oneAtATimeBy();

const send = (issuer: Issuer, receipt: Pick<Receipt, 'id' | 'kind'>) =>
  receipt.kind === 'put' ? sendPut(issuer, receipt.id) : sendReturn(issuer, receipt.id);

/** Sends one receipt or return again, as the cashier asked from history. */
export const sendReceipt = (issuer: Issuer, receipt: Pick<Receipt, 'id' | 'kind' | 'orderId'>) =>
  ofOrder(receipt.orderId, () => send(issuer, receipt));

/**
 * Sends the order's waiting receipts and returns, oldest first. One that went out and still waits was
 * cut off with the hub that sent it: it says so, for the cashier to look before it goes again.
 */
export const sendWaiting = (issuer: Issuer, orderId: string) =>
  ofOrder(orderId, async () => {
    const waiting = await db
      .select()
      .from(receipts)
      .where(
        and(
          eq(receipts.orderId, orderId),
          eq(receipts.status, 'pending'),
          isNull(receipts.inactiveAt),
        ),
      )
      .orderBy(asc(receipts.createdAt));

    await inTurn(waiting, (receipt) =>
      receipt.sentAt
        ? keepOutcome(receipt, {
            status: 'failed',
            error: receipt.kind === 'put' ? MAYBE_ISSUED : MAYBE_GIVEN_BACK,
          })
        : send(issuer, receipt),
    );
  });

/**
 * Sends what a hub that stopped left behind, of one POS or of all, until `isOver`. An order leaves the
 * outbox only once its receipts are done (`sync/push.ts`), so only those there are looked through.
 */
export const sendLeft = async ({
  posId: only,
  isOver,
}: {
  posId?: string;
  isOver?: () => boolean;
}) => {
  const left = await db
    .selectDistinct({ posId: orders.posId, orderId: orders.id })
    .from(orders)
    .innerJoin(receipts, eq(receipts.orderId, orders.id))
    .where(
      and(
        only ? eq(orders.posId, only) : undefined,
        inArray(orders.syncState, ['pending', 'refused']),
        eq(receipts.status, 'pending'),
        isNull(receipts.inactiveAt),
      ),
    );

  await inTurn(left, async ({ posId, orderId }) => {
    if (isOver?.()) return;

    try {
      await sendWaiting({ ...(await storedPos(posId)), posId }, orderId);
    } catch (error) {
      logger.warn({ err: error, posId, orderId }, 'the receipts left wait for the next round');
    }
  });
};
