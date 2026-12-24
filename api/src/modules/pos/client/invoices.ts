import { passCoreError } from '@erxes/plugin-sdk';
import { ORPCError } from '@orpc/server';
import { eq } from 'drizzle-orm';
import type { z } from 'zod';
import { PLUGIN } from '#/config.ts';
import { core } from '#/core.ts';
import { withOrg } from '#/db/client.ts';
import { pos } from '#/db/schema.ts';
import { notFound } from '../pos.ts';
import type { PosRef } from '../tokens.ts';
import { TillInvoice } from './contract.ts';
import type { TillInvoiceCreate, TillInvoiceRef } from './schemas.ts';

// A till's online payment (QPay and the like): core's invoice through one of the POS's gateways, for
// an order the till has not pushed yet, so its reference is the till's own id. The till shows its
// QR and asks after it until it is paid; the till issues the order's eBarimt receipt, core none.

const REFERENCE_TYPE = 'retail.pos_till_order';

const tillOf = ({ orgId, posId }: PosRef) =>
  withOrg(orgId, async (tx) => {
    const [found] = await tx
      .select({ name: pos.name, gatewayIds: pos.gatewayIds })
      .from(pos)
      .where(eq(pos.id, posId));

    if (!found) throw notFound();

    return found;
  });

export const createTillInvoice = async (ref: PosRef, input: z.infer<typeof TillInvoiceCreate>) => {
  const till = await tillOf(ref);

  if (!till.gatewayIds.includes(input.gatewayId))
    throw new ORPCError('BAD_REQUEST', {
      message: 'Энэ касс уг хэрэгслээр төлбөр авахаа больсон: тохиргоогоо шинэчилнэ үү',
    });

  const invoice = await core
    .forOrg(ref.orgId)
    .payments.createInvoice({
      gatewayId: input.gatewayId,
      amount: input.amount,
      currency: 'MNT',
      description: `${till.name} ${input.number}`.slice(0, 255),
      referenceType: REFERENCE_TYPE,
      referenceId: input.orderId,
      metadata: { posId: ref.posId, number: input.number },
      taxReceipt: false,
    })
    .catch(passCoreError('payments'));

  return TillInvoice.parse(invoice);
};

/** The POS's own invoice as core has it now; NOT_FOUND for another's. */
const ownInvoice = async ({ orgId, posId }: PosRef, id: string) => {
  const invoice = await core
    .forOrg(orgId)
    .payments.getInvoice({ id })
    .catch(passCoreError('payments'));

  if (
    invoice.source !== PLUGIN ||
    invoice.referenceType !== REFERENCE_TYPE ||
    invoice.metadata['posId'] !== posId
  )
    throw new ORPCError('NOT_FOUND', { message: 'erxes-д энэ кассын ийм нэхэмжлэх алга' });

  return invoice;
};

/** Whether the payer paid: core asks the gateway about a waiting invoice. */
export const checkTillInvoice = async (ref: PosRef, { id }: z.infer<typeof TillInvoiceRef>) =>
  TillInvoice.parse(await ownInvoice(ref, id));

/** The cashier backed out: a waiting invoice is cancelled; any other stays as it is. */
export const cancelTillInvoice = async (ref: PosRef, { id }: z.infer<typeof TillInvoiceRef>) => {
  const invoice = await ownInvoice(ref, id);

  if (invoice.status !== 'pending') return TillInvoice.parse(invoice);

  return TillInvoice.parse(
    await core.forOrg(ref.orgId).payments.cancelInvoice({ id }).catch(passCoreError('payments')),
  );
};
