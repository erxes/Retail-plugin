import { ORPCError } from '@orpc/client';
import { describe, expect, it } from 'vite-plus/test';
import { standInHub } from '@/test/hub';
import { CASHIER, COLLEAGUE, configOf, orderOf, receiptOf } from '@/test/standIns';
import { button, openTill, press, typeInto, words } from '@/test/till';

const BY_HAND = 'Баримтыг eBarimt системээс гараар буцаана уу';

/** The till of an admin, who may return a sale. */
const asAdmin = () => {
  const config = configOf('pos-1', 'Салбар дэлгүүр');

  return { ...config, pos: { ...config.pos, adminIds: [CASHIER.id] } };
};

/** An admin's return of a paid order, open; its colleague sold last. Gives what the hub is sent. */
const openReturn = async (receipts: () => unknown[]) => {
  const sent = standInHub({
    'configs/current': asAdmin,
    'orders/list': () => ({ orders: [orderOf('o1', '20261201_0007')], total: 1 }),
    'orders/detail': () => orderOf('o1', '20261201_0007'),
    'orders/likelyGiver': () => ({ userId: COLLEAGUE.id }),
    'orders/return': () => ({ ...orderOf('o1', '20261201_0007'), status: 'return' }),
    'receipts/ofOrder': receipts,
  });

  await openTill({ path: '/history' });
  await press('Үйлдэл');
  await press('Буцаах');
  await typeInto(document.querySelector('#return-description'), 'Гэмтэлтэй бараа');

  return sent;
};

/** The order returned, its tax receipts then being `receipts`. */
const returnOrder = async (receipts: () => unknown[]) => {
  await openReturn(receipts);
  await press('Буцаалт хадгалах');
};

const GIVER = 'Мөнгө өгсөн';

describe('returning a sale', () => {
  it('warns of a tax receipt that didn’t go back, and says what to do', async () => {
    await returnOrder(() => [
      receiptOf('o1'),
      { ...receiptOf('o1'), id: 'r2', kind: 'return', status: 'failed', error: BY_HAND },
    ]);

    expect(words()).toContain('и-баримт нь буцаагдсангүй');
    expect(words()).toContain(BY_HAND);
  });

  it('says it is saved when all went back', async () => {
    await returnOrder(() => [
      { ...receiptOf('o1'), inactiveAt: new Date() },
      { ...receiptOf('o1'), id: 'r2', kind: 'return' },
    ]);

    expect(words()).toContain('Буцаалт амжилттай хадгалагдлаа');
  });

  it('comes from the cash of who sold last, unless another is picked', async () => {
    const sent = await openReturn(() => [receiptOf('o1')]);
    const returned = () => sent.findLast(({ path }) => path === 'orders/return')?.input;

    expect(button(GIVER).textContent).toContain('Ээлжийн кассчин');

    await press('Буцаалт хадгалах');

    expect(returned()).toMatchObject({ cashAmount: 240_000, givenBy: COLLEAGUE.id });

    await press('Үйлдэл');
    await press('Буцаах');
    await typeInto(document.querySelector('#return-description'), 'Гэмтэлтэй бараа');
    await press(GIVER);
    await press('Кассчин');
    await press('Буцаалт хадгалах');

    expect(returned()).toMatchObject({ givenBy: CASHIER.id });
  });
});

describe('returning a sale a gift voucher paid a part of', () => {
  it('gives that part back on the voucher, whatever the money goes back as', async () => {
    const paid = {
      ...orderOf('o1', '20261201_0007'),
      cashAmount: 140_000,
      paidAmounts: [
        {
          type: 'giftVoucher',
          amount: 100_000,
          info: { voucherId: 'v1', code: 'GIFT', value: 100_000 },
        },
      ],
    };

    const sent = standInHub({
      'configs/current': asAdmin,
      'orders/list': () => ({ orders: [paid], total: 1 }),
      'orders/detail': () => paid,
      'orders/likelyGiver': () => ({ userId: COLLEAGUE.id }),
      'orders/return': () => ({ ...paid, status: 'return' }),
      'receipts/ofOrder': () => [],
    });

    await openTill({ path: '/history' });
    await press('Үйлдэл');
    await press('Буцаах');

    expect(words()).toContain('Ваучер дахин хүчинтэй болно');
    expect(document.querySelector('#return-giftVoucher')).toBeNull();

    await typeInto(document.querySelector('#return-description'), 'Гэмтэлтэй бараа');
    await press('Буцаалт хадгалах');

    expect(sent.findLast(({ path }) => path === 'orders/return')?.input).toMatchObject({
      cashAmount: 140_000,
      paidAmounts: [{ type: 'giftVoucher', amount: 100_000 }],
    });
  });
});

describe('deleting an order paid online meanwhile', () => {
  it('says why it can’t be, and reads the orders again', async () => {
    const WHY = 'Энэ захиалгыг онлайнаар төлсөн тул устгахгүй';

    const sent = standInHub({
      'orders/list': () => ({
        orders: [{ ...orderOf('o1', '20261201_0007'), status: 'new', paidAt: null }],
        total: 1,
      }),
      'orders/cancel': () => {
        throw new ORPCError('CONFLICT', { message: WHY });
      },
    });

    await openTill({ path: '/history' });
    await press('Үйлдэл');
    await press('Устгах');

    const before = sent.filter(({ path }) => path === 'orders/list').length;

    await press('Устгах');

    expect(words()).toContain(WHY);
    expect(sent.filter(({ path }) => path === 'orders/list').length).toBeGreaterThan(before);
  });
});
