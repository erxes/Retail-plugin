import { deleteReceipt } from '@retail/api/ebarimt';
import { logger } from '#/logger.ts';
import {
  BY_HAND,
  goesOut,
  type Issuer,
  keepOutcome,
  MAYBE_GIVEN_BACK,
  OFF,
  openReceipt,
} from './rows.ts';

/** Gives an issued receipt back at PosAPI: the return succeeds, or keeps why it failed. */
export const sendReturn = async (issuer: Issuer, id: string) => {
  const giveBack = await openReceipt(issuer.posId, id);

  if (!giveBack) return;

  const posApiUrl = issuer.config.ebarimt?.posApiUrl;
  const { billId, billDate } = giveBack;

  if (!posApiUrl || !billId || !billDate) {
    await keepOutcome(giveBack, { status: 'failed', error: posApiUrl ? BY_HAND : OFF });

    return;
  }

  if (!(await goesOut(giveBack))) return;

  const failure = await deleteReceipt(posApiUrl, { id: billId, date: billDate });

  if (failure) logger.warn({ receiptId: id, error: failure.error }, 'eBarimt return failed');

  await keepOutcome(
    giveBack,
    failure
      ? { status: 'failed', error: failure.reached ? failure.error : MAYBE_GIVEN_BACK }
      : { status: 'success', error: null },
  );
};
