import { act } from 'react';
import { getI18n } from 'react-i18next';
import { afterEach, describe, expect, it } from 'vite-plus/test';
import { type Receipt, ReceiptMenu } from '@/selling/ReceiptMenu.tsx';
import { registerTranslations } from '~/i18n/i18n.ts';
import { button, renderAsOwner, standIn } from '~/test/api.tsx';
import { click, settle } from '~/test/render.ts';

const WHEN = new Date('2026-12-24T10:00:00Z');

const FAILED: Receipt = {
  id: 'receipt-1',
  key: 'order-1',
  kind: 'put',
  referenceType: 'retail.pos_order',
  referenceId: 'order-1',
  number: 'ПО-000001',
  status: 'failed',
  buyerType: 'B2C_RECEIPT',
  customerTin: null,
  customerName: null,
  totalAmount: 480_000,
  totalVat: 43_636,
  totalCityTax: 0,
  billId: null,
  billDate: null,
  lottery: null,
  qrData: null,
  error: 'PosAPI could not be reached: see that it is running',
  request: null,
  response: null,
  ebarimtId: 'config-1',
  returnOfId: null,
  replacesId: null,
  coreReceiptId: null,
  inactiveAt: null,
  sentAt: null,
  createdBy: 'owner',
  createdAt: WHEN,
  updatedAt: WHEN,
};

const UNANSWERED: Receipt = {
  ...FAILED,
  status: 'unanswered',
  error: 'PosAPI never answered: the receipt may have been issued',
};

const question = () => document.querySelector('[role="alertdialog"], [role="dialog"]');

/** The menu of a receipt's row, and what retail is asked once «Send again» is picked there. */
const askToSend = async (row: Receipt) => {
  const sent = standIn(() => ({ ...row, status: 'success', error: null }));

  await renderAsOwner(<ReceiptMenu row={row} />);
  await click(document.querySelector('button'));
  await click(document.querySelector('[cmdk-item], [role="option"]'));
  await settle();

  return () => sent.filter(({ path }) => path === 'receipts/resend');
};

const speak = (language: string) =>
  act(async () => {
    await getI18n().changeLanguage(language);
  });

describe('sending a receipt again', () => {
  afterEach(() => speak('en'));

  it('says why it failed, and sends it only once told to', async () => {
    const resent = await askToSend(FAILED);

    expect(question()?.textContent).toContain('PosAPI could not be reached');
    expect(question()?.textContent).not.toContain('eBarimt first');
    expect(resent()).toEqual([]);

    await click(button('Send again'));
    await settle();

    expect(resent()).toEqual([{ path: 'receipts/resend', input: { id: 'receipt-1' } }]);
  });

  it('is not offered for one given up, whose order was returned', async () => {
    standIn(() => null);
    await renderAsOwner(<ReceiptMenu row={{ ...UNANSWERED, inactiveAt: WHEN }} />);

    expect(document.querySelector('button')).toBeNull();
  });

  it('has its member look first for one that may be out already, in their words', async () => {
    registerTranslations();
    await speak('mn');

    const resent = await askToSend(UNANSWERED);

    expect(question()?.textContent).toContain('PosAPI хариу өгөөгүй: баримт гарсан байж магадгүй');
    expect(question()?.textContent).toContain('Эхлээд и-баримтын системээс шалгаарай');

    await click(button('Болих'));
    await settle();

    expect(resent()).toEqual([]);
  });
});
