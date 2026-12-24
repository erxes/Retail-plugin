import { putReceipt } from '@retail/api/ebarimt';
import { TaxpayerCompany } from '@retail/api/pos-client';
import { callRetail } from '#/configs/cloud.ts';
import { db } from '#/db/client.ts';
import { logger } from '#/logger.ts';
import { orderDetail } from '#/orders/queries.ts';
import {
  goesOut,
  type Issuer,
  keepOutcome,
  MAYBE_ISSUED,
  OFF,
  openReceipt,
  type Receipt,
} from './rows.ts';
import { buildSale } from './sale.ts';

const TIN = /^(\d{11}|\d{12}|\d{14})$/;

/** The company's tax number: the one the cashier gave, or the tax office's for its register. */
const companyOf = async (issuer: Issuer, receipt: Receipt) => {
  const no = receipt.registerNumber ?? '';

  if (receipt.customerTin) return { tin: receipt.customerTin, name: receipt.customerName };

  if (TIN.test(no)) return { tin: no, name: receipt.customerName };

  const found = await callRetail(issuer, '/companies/find', TaxpayerCompany, { no });

  return { tin: found.tin, name: found.name ?? receipt.customerName };
};

const buyerOf = async (issuer: Issuer, receipt: Receipt) => {
  if (receipt.type === 'B2B_RECEIPT') {
    const company = await companyOf(issuer, receipt);

    return {
      type: 'B2B_RECEIPT' as const,
      customerTin: company.tin,
      customerName: company.name,
      consumerNo: null,
    };
  }

  return {
    type: 'B2C_RECEIPT' as const,
    customerTin: null,
    customerName: null,
    consumerNo:
      receipt.consumerNo && /^\d{8}$/.test(receipt.consumerNo) ? receipt.consumerNo : null,
  };
};

/**
 * What a receipt keeps of a send that failed for this. One that went out before with no answer may
 * have been issued then, whatever came of it now: only a success settles that.
 */
const failed = ({ sentAt }: Receipt, words: string) => ({
  status: 'failed' as const,
  sentAt,
  error: sentAt ? `${words}. ${MAYBE_ISSUED}` : words,
});

/** Builds the receipt from the paid order and sends it to PosAPI; null when it was given up first. */
const issue = async (issuer: Issuer, receipt: Receipt) => {
  const taxpayer = issuer.config.ebarimt;

  if (!taxpayer) throw new Error(OFF);

  if (issuer.config.currency !== 'MNT') throw new Error('И-баримт зөвхөн төгрөгөөр гарна');

  const order = await orderDetail(db, issuer.posId, receipt.orderId);
  const buyer = await buyerOf(issuer, receipt);
  const built = buildSale(issuer.config, taxpayer, order, { ...buyer, buyerType: buyer.type });

  if (!built) throw new Error('Захиалгад баримтад орох бараа алга');

  if (!(await goesOut(receipt))) return null;

  const result = await putReceipt(taxpayer.posApiUrl, built.request);
  const sent = { ...buyer, ...built.totals, ebarimtId: taxpayer.id, request: built.request };

  if (result.ok) {
    const { ok: _ok, response, ...bill } = result;

    return { ...sent, ...bill, status: 'success' as const, error: null, response };
  }

  const { why, error, response } = result;

  logger.warn({ receiptId: receipt.id, why, error }, 'eBarimt receipt failed');

  // Its `sentAt` stays: the answer to this one is not known.
  if (why === 'unanswered')
    return { ...sent, status: 'failed' as const, error: MAYBE_ISSUED, response };

  return {
    ...sent,
    ...failed(
      receipt,
      why === 'refused'
        ? error
        : 'PosAPI-тай холбогдож чадсангүй: ажиллаж байгаа эсэхийг шалгаад дахин илгээнэ үү',
    ),
    response,
  };
};

/** Issues the receipt at PosAPI; a problem stays on it, with why, never thrown. */
export const sendPut = async (issuer: Issuer, id: string) => {
  const receipt = await openReceipt(issuer.posId, id);

  if (!receipt) return;

  const outcome = await issue(issuer, receipt).catch((error: unknown) => {
    logger.warn({ err: error, receiptId: id }, 'eBarimt receipt not issued');

    return failed(receipt, error instanceof Error ? error.message : 'И-баримт үүсгэж чадсангүй');
  });

  if (outcome) await keepOutcome(receipt, outcome);
};
