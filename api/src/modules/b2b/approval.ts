import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { PERMISSIONS } from '#/permissions.ts';
import { b2bStores } from '#/db/schema.ts';
import { writes } from '#/orpc.ts';
import { settingsOf } from './settings.ts';
import { B2bStore, CreditDays, lockedStore, storeOf } from './stores.ts';

const approvalErrors = {
  WRONG_STATUS: { status: 409, message: 'The store is not at that step' },
  CREDIT_PAUSED: {
    status: 409,
    message: 'Credit is paused for an audit: approve the store for cash, or end the audit',
  },
};

const Credit = z.object({
  id: z.string(),
  creditLimit: z.coerce.number().int().min(0).max(1e15),
  creditDays: CreditDays,
});

const Reason = z.object({ id: z.string(), note: z.string().trim().min(1).max(2000) });

const approve = writes(PERMISSIONS.b2bApprove)
  .route({ summary: 'Approve a store for B2B ordering, with its credit' })
  .errors(approvalErrors)
  .input(Credit)
  .output(B2bStore)
  .handler(async ({ input: { id, ...credit }, context: { tx, member }, errors }) => {
    if ((await lockedStore(tx, id)).status === 'active') throw errors.WRONG_STATUS();

    if (credit.creditLimit > 0 && (await settingsOf(tx)).creditAuditMode)
      throw errors.CREDIT_PAUSED();

    await tx
      .update(b2bStores)
      .set({ ...credit, status: 'active', decidedBy: member.userId, decidedAt: new Date() })
      .where(eq(b2bStores.id, id));

    return storeOf(tx, id);
  });

const setCredit = writes(PERMISSIONS.b2bApprove)
  .route({ summary: 'Change a store’s credit limit and terms' })
  .errors(approvalErrors)
  .input(Credit)
  .output(B2bStore)
  .handler(async ({ input: { id, ...credit }, context: { tx }, errors }) => {
    if ((await lockedStore(tx, id)).status === 'rejected') throw errors.WRONG_STATUS();

    const { creditLimit } = await storeOf(tx, id);

    if (credit.creditLimit > creditLimit && (await settingsOf(tx)).creditAuditMode)
      throw errors.CREDIT_PAUSED();

    await tx.update(b2bStores).set(credit).where(eq(b2bStores.id, id));

    return storeOf(tx, id);
  });

const reject = writes(PERMISSIONS.b2bApprove)
  .route({ summary: 'Reject a pending store application, with the reason' })
  .errors(approvalErrors)
  .input(Reason)
  .output(B2bStore)
  .handler(async ({ input: { id, note }, context: { tx, member }, errors }) => {
    if ((await lockedStore(tx, id)).status !== 'pending') throw errors.WRONG_STATUS();

    await tx
      .update(b2bStores)
      .set({ status: 'rejected', note, decidedBy: member.userId, decidedAt: new Date() })
      .where(eq(b2bStores.id, id));

    return storeOf(tx, id);
  });

const block = writes(PERMISSIONS.b2bApprove)
  .route({ summary: 'Block an active store from ordering, with the reason' })
  .errors(approvalErrors)
  .input(Reason)
  .output(B2bStore)
  .handler(async ({ input: { id, note }, context: { tx, member }, errors }) => {
    if ((await lockedStore(tx, id)).status !== 'active') throw errors.WRONG_STATUS();

    await tx
      .update(b2bStores)
      .set({ status: 'blocked', note, decidedBy: member.userId, decidedAt: new Date() })
      .where(eq(b2bStores.id, id));

    return storeOf(tx, id);
  });

export const approvalProcedures = { approve, setCredit, reject, block };
