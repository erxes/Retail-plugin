import { ORPCError } from '@orpc/client';
import { describe, expect, it, vi } from 'vite-plus/test';
import { z } from 'zod';
import { noAnswer, standInHub } from '@/test/hub';
import { orderOf } from '@/test/standIns';
import { button, later, openTill, press, pressBeside, words } from '@/test/till';

const unpaid = () => ({ ...orderOf('o1', '20261201_0007'), cashAmount: 0, paidAt: null });

/** A cashier with an order of 2,400₮ saved, its payment open. */
const openPayment = async (own: Parameters<typeof standInHub>[0] = {}) => {
  const sent = standInHub({ 'orders/save': unpaid, 'orders/detail': unpaid, ...own });

  await openTill();
  await press('Цэвэр ус — Сагсанд нэмэх');
  await press('Төлбөр төлөх1,200₮');

  return sent;
};

const Payment = z.looseObject({ paidBefore: z.number() });

/** Every payment the till sent. */
const payments = (sent: ReturnType<typeof standInHub>) =>
  sent.filter(({ path }) => path === 'orders/addPayment').map(({ input }) => Payment.parse(input));

describe('the payment of an order', () => {
  it('stays open under the second of two quick presses', async () => {
    await openPayment();
    await pressBeside();

    expect(words()).toContain('Төлбөрийн нөхцөлөө сонгоно уу');
  });

  it('says what was paid before it, and is then on the order', async () => {
    let paid = 0;

    const sent = await openPayment({
      'orders/detail': () => ({ ...unpaid(), cashAmount: paid }),
      'orders/addPayment': () => {
        paid = 240_000;

        return { ...unpaid(), cashAmount: paid };
      },
    });

    await press('Бэлнээр');
    await press('Гүйлгээ хийх');

    expect(payments(sent)).toEqual([{ id: 'o1', paidBefore: 0, cashAmount: 240_000 }]);
    expect(words()).toContain('Бүрэн төлөгдсөн');
  });

  it('goes back to what is left when only its answer was lost', async () => {
    let paid = 0;

    const sent = await openPayment({
      'orders/detail': () => ({ ...unpaid(), cashAmount: paid }),
      'orders/addPayment': () => {
        paid = 100_000;

        return noAnswer();
      },
    });

    await press('Бэлнээр');
    await press('Гүйлгээ хийх');

    expect(words()).toContain('Касс хариу өгсөнгүй');
    expect(words()).toContain('Төлсөн 1,000₮');
    expect(words()).toContain('Төлбөрийн нөхцөлөө сонгоно уу');
    expect(payments(sent)).toHaveLength(1);
  });

  it('is not added twice when nothing answered for a while', async () => {
    let paid = 0;
    let away = false;

    vi.useFakeTimers({ shouldAdvanceTime: true });

    const sent = await openPayment({
      'orders/detail': () => (away ? noAnswer() : { ...unpaid(), cashAmount: paid }),
      'orders/addPayment': () => {
        if (paid)
          throw new ORPCError('CONFLICT', { message: 'Захиалгын төлбөр өөрчлөгдсөн байна' });

        paid = 100_000;
        away = true;

        return noAnswer();
      },
    });

    await press('Бэлнээр');
    await press('Гүйлгээ хийх');
    await later(10_000);

    // Back in reach, the page reads the order again under the cashier, who presses once more.
    away = false;
    window.dispatchEvent(new Event('visibilitychange'));
    await later(100);

    expect(words()).toContain('Төлсөн 1,000₮');

    await press('Гүйлгээ хийх');

    expect(payments(sent).map(({ paidBefore }) => paidBefore)).toEqual([0, 0]);
    expect(words()).toContain('Захиалгын төлбөр өөрчлөгдсөн байна');
    expect(words()).toContain('Төлсөн 1,000₮');
    expect(words()).toContain('Төлбөрийн нөхцөлөө сонгоно уу');
  });
});

const ONLINE_TOO = 'Энэ захиалгыг онлайнаар бас төлсөн байна: «Төлбөр цуцлах» дарна уу';

const covered = () => ({ ...unpaid(), cashAmount: 240_000 });

/** An order its cash covers, whose receipt is being asked for; `own` answers over that. */
const openReceipt = async (own: Parameters<typeof standInHub>[0] = {}) => {
  const sent = await openPayment({
    'orders/save': covered,
    'orders/detail': covered,
    'receipts/ofOrder': () => [],
    ...own,
  });

  expect(words()).toContain('Төлбөрийн баримт авах');

  return sent;
};

const receiptShown = () => words().includes('Төлбөрийн баримт авах');

describe('closing the sale', () => {
  it('shows what to do when the buyer paid online too, over the button that does it', async () => {
    let order = { ...unpaid(), cashAmount: 240_000 };

    const sent = await openReceipt({
      'orders/detail': () => order,
      'orders/settle': () => {
        throw new ORPCError('CONFLICT', { message: ONLINE_TOO });
      },
      'orders/clearPayments': () => {
        order = { ...unpaid(), paidAmounts: [{ type: 'qpay', amount: 100_000 }] };

        return order;
      },
    });

    await press('Баримт хэвлэх');

    expect(receiptShown()).toBe(false);
    expect(words()).toContain(ONLINE_TOO);

    await press('Төлбөр цуцлах');

    expect(sent.map(({ path }) => path)).toContain('orders/clearPayments');
    expect(words()).not.toContain(ONLINE_TOO);
    expect(words()).toContain('Төлсөн 1,000₮');
    expect(words()).toContain('Төлбөрийн нөхцөлөө сонгоно уу');
  });

  it('goes on to the next sale when only its answer was lost', async () => {
    let paidAt: Date | null = null;

    await openReceipt({
      'orders/detail': () => ({ ...unpaid(), cashAmount: 240_000, paidAt }),
      'orders/settle': () => {
        paidAt = new Date();

        return noAnswer();
      },
    });
    vi.stubGlobal('print', () => undefined);
    await press('Баримт хэвлэх');

    expect(receiptShown()).toBe(false);
    expect(words()).toContain('Төлбөр амжилттай төлөгдлөө');
    expect(words()).toContain('Сагс хоосон');
    vi.unstubAllGlobals();
  });

  it('can be left with a finger, to pay another way', async () => {
    await openReceipt();
    await press('Хаах');

    expect(receiptShown()).toBe(false);
    expect(button('Төлбөр цуцлах')).toBeDefined();
  });

  it('shows the order as it is when its payments can’t be taken off', async () => {
    let paid = 240_000;

    await openReceipt({
      'orders/detail': () => ({ ...unpaid(), cashAmount: paid }),
      'orders/clearPayments': () => {
        paid = 50_000;

        throw new ORPCError('CONFLICT', { message: 'Онлайнаар төлсөн төлбөрийг цуцлахгүй' });
      },
    });
    await press('Хаах');
    await press('Төлбөр цуцлах');

    expect(words()).toContain('Онлайнаар төлсөн төлбөрийг цуцлахгүй');
    expect(words()).toContain('Төлсөн 500₮');
  });
});
