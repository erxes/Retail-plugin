import { ORPCError } from '@orpc/client';
import { describe, expect, it } from 'vite-plus/test';
import { standInHub } from '@/test/hub';
import { CASHIER, configOf, orderOf, receiptOf } from '@/test/standIns';
import { openTill, press, typeInto, words } from '@/test/till';

const BY_HAND = 'Баримтыг eBarimt системээс гараар буцаана уу';

/** The till of an admin, who may return a sale. */
const asAdmin = () => {
  const config = configOf('pos-1', 'Салбар дэлгүүр');

  return { ...config, pos: { ...config.pos, adminIds: [CASHIER.id] } };
};

/** An admin returns a paid order, whose tax receipts are then `receipts`. */
const returnOrder = async (receipts: () => unknown[]) => {
  standInHub({
    'configs/current': asAdmin,
    'orders/list': () => ({ orders: [orderOf('o1', '20261201_0007')], total: 1 }),
    'orders/detail': () => orderOf('o1', '20261201_0007'),
    'orders/return': () => ({ ...orderOf('o1', '20261201_0007'), status: 'return' }),
    'receipts/ofOrder': receipts,
  });
  await openTill({ path: '/history' });
  await press('Үйлдэл');
  await press('Буцаах');
  await typeInto(document.querySelector('#return-description'), 'Гэмтэлтэй бараа');
  await press('Буцаалт хадгалах');
};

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
