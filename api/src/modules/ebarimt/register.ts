import type { EbarimtSettings } from '@erxes/core-contract';
import { passCoreError } from '@erxes/plugin-sdk';
import { ORPCError } from '@orpc/server';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { core } from '#/core.ts';
import { withOrg } from '#/db/client.ts';
import { ebarimtReceipts } from '#/db/schema.ts';

export type Receipt = typeof ebarimtReceipts.$inferSelect;

export const unreachable = (error: unknown) =>
  error instanceof ORPCError && (error.status >= 500 || error.code === 'SERVICE_UNAVAILABLE');

export const configsOf = async (orgId: string) =>
  (await core.forOrg(orgId).ebarimt.configs().catch(passCoreError('eBarimt'))).data;

export const pickConfig = (configs: EbarimtSettings[], id?: string | null) =>
  (id ? configs.find((config) => config.id === id) : configs.find((config) => config.isDefault)) ??
  null;

export const configProblem = (config: EbarimtSettings | null) => {
  if (!config) return 'No eBarimt config: add one in Settings › eBarimt';

  return config.status === 'active' ? null : `The eBarimt config ${config.name} is turned off`;
};

export const findCompany = (orgId: string, no: string) =>
  core.forOrg(orgId).ebarimt.findCompany({ no }).catch(passCoreError('the tax office'));

const text = (value: string | null) => value?.trim() || undefined;

const Request = z.record(z.string(), z.unknown());

export const recordReceipt = async (orgId: string, id: string): Promise<string | null> => {
  const [receipt] = await withOrg(orgId, (tx) =>
    tx.select().from(ebarimtReceipts).where(eq(ebarimtReceipts.id, id)),
  );

  if (receipt?.status !== 'success') return null;

  if (receipt.coreReceiptId) return receipt.coreReceiptId;

  const earlierId = receipt.returnOfId ?? receipt.replacesId;
  const previousId = earlierId ? await recordReceipt(orgId, earlierId) : null;

  if (receipt.kind === 'return' && !previousId) return null;

  const recorded = await core
    .forOrg(orgId)
    .ebarimt.recordReceipt({
      kind: receipt.kind,
      status: 'success',
      buyerType: receipt.buyerType ?? 'B2C_RECEIPT',
      customerTin: text(receipt.customerTin),
      customerName: text(receipt.customerName),
      totalAmount: receipt.totalAmount,
      totalVat: receipt.totalVat,
      totalCityTax: receipt.totalCityTax,
      billId: text(receipt.billId),
      billDate: text(receipt.billDate),
      lottery: text(receipt.lottery),
      qrData: text(receipt.qrData),
      request: Request.safeParse(receipt.request).data,
      response: receipt.response ?? undefined,
      referenceType: receipt.referenceType,
      referenceId: receipt.referenceId,
      dedupeKey: receipt.key,
      settingsId: receipt.ebarimtId ?? undefined,
      previousId: previousId ?? undefined,
    })
    .catch(passCoreError('eBarimt'));

  await withOrg(orgId, (tx) =>
    tx
      .update(ebarimtReceipts)
      .set({ coreReceiptId: recorded.receipt.id })
      .where(eq(ebarimtReceipts.id, id)),
  );

  return recorded.receipt.id;
};
