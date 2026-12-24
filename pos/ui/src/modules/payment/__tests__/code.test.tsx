import { ORPCError } from '@orpc/client';
import { describe, expect, it } from 'vite-plus/test';
import { standInHub } from '@/test/hub';
import { orderOf, statusOf } from '@/test/standIns';
import { button, openTill, press, scan, type, words } from '@/test/till';

const ZUN = { id: 'c1', code: 'ZUN', kind: 'percent' as const, value: 10, minTotal: 0 };

/** An order of two at 1,200₮, not paid. */
const unpaid = () => ({ ...orderOf('o1', '20261201_0007'), cashAmount: 0, paidAt: null });

/** The same with a tenth off by a coupon. */
const withCoupon = () => {
  const order = unpaid();

  return {
    ...order,
    coupon: ZUN,
    totalAmount: 216_000,
    items: order.items.map((item) => ({ ...item, discount: 24_000, couponDiscount: 24_000 })),
  };
};

/** The same paid a part of by a voucher worth 5,000₮. */
const withVoucher = () => ({
  ...unpaid(),
  paidAmounts: [
    {
      type: 'giftVoucher',
      amount: 240_000,
      info: { voucherId: 'v1', code: 'GIFT', value: 500_000 },
    },
  ],
});

/** The payment of an order, open at the field for a code; the hub then has what `useCode` answers. */
const openCode = async (use: () => ReturnType<typeof unpaid>) => {
  let order = unpaid();

  const sent = standInHub({
    'orders/save': unpaid,
    'orders/detail': () => order,
    'orders/useCode': () => (order = use()),
    'orders/dropCoupon': () => (order = unpaid()),
  });

  await openTill();
  await press('Цэвэр ус — Сагсанд нэмэх');
  await press('Төлбөр төлөх1,200₮');
  await press('Купон, ваучерКодыг уншуулах эсвэл бичнэ');

  return {
    asked: () => sent.filter(({ path }) => path === 'orders/useCode').map(({ input }) => input),
    paths: () => sent.map(({ path }) => path),
  };
};

describe('a coupon or a gift voucher at the payment', () => {
  it('is typed: a coupon is then on the order, to be taken off again', async () => {
    const { asked, paths } = await openCode(withCoupon);

    await type('Купон, ваучерын код', 'zun');
    await press('Ашиглах');

    expect(asked()).toEqual([{ id: 'o1', code: 'zun' }]);
    expect(words()).toContain('Төлбөрийн нөхцөлөө сонгоно уу');
    expect(words()).toContain('Купон ZUN−240₮');
    expect(words()).toContain('2,160₮');

    await press('Купоныг авах');

    expect(paths()).toContain('orders/dropCoupon');
    expect(words()).not.toContain('Купон ZUN');
  });

  it('is scanned, with the computer’s keyboard in Mongolian too', async () => {
    const { asked } = await openCode(withVoucher);

    await scan('AB-1290', { mongolian: true });

    expect(asked()).toEqual([{ id: 'o1', code: 'AB-1290' }]);
    expect(words()).toContain('Ваучерын үлдсэн 2,600₮ дахин ашиглагдахгүй');
    expect(words()).toContain('Бүрэн төлөгдсөн');
  });

  it('refused, says why where the cashier can type it again', async () => {
    const WHY = 'Энэ купоны хугацаа дууссан байна';

    await openCode(() => {
      throw new ORPCError('BAD_REQUEST', { message: WHY });
    });
    await type('Купон, ваучерын код', 'ZUN');
    await press('Ашиглах');

    expect(words()).toContain(WHY);
    expect(button('Ашиглах')).toBeDefined();
  });

  it('waits for the internet, and says so', async () => {
    standInHub({
      'orders/save': unpaid,
      'orders/detail': unpaid,
      'sync/status': () => statusOf({ connection: 'offline' }),
    });
    await openTill();
    await press('Цэвэр ус — Сагсанд нэмэх');
    await press('Төлбөр төлөх1,200₮');

    expect(button('Купон, ваучерИнтернэтгүй байна').hasAttribute('disabled')).toBe(true);
  });
});
