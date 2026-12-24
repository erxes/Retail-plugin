import { buildReceipt, type Buyer, type KeptLine } from '@retail/api/ebarimt';
import { type ClientConfig, GIFT_VOUCHER, type TillProduct } from '@retail/api/pos-client';
import { productsById } from '#/orders/catalog.ts';
import type { OrderDetail } from '#/orders/queries.ts';

// The receipt PosAPI gets for a paid order, built by retail's own builder (`@retail/api/ebarimt`),
// so the till taxes a sale as retail's orders do.

type Taxpayer = NonNullable<ClientConfig['ebarimt']>;

/**
 * What the order took by card and by every other way but cash, whose shares PosAPI names. A gift
 * voucher's goes as cash, as on retail's own receipts.
 */
const paidOf = (config: ClientConfig, order: OrderDetail) => {
  const skipped = new Set([
    GIFT_VOUCHER,
    ...config.pos.paymentTypes.filter((type) => type.skipEbarimt).map((type) => type.type),
  ]);

  const others = order.paidAmounts.filter((paid) => !skipped.has(paid.type));

  return {
    cardAmount: others.reduce((sum, paid) => sum + paid.amount, 0),
    mobileAmount: order.mobileAmount,
  };
};

type Goods = Pick<
  KeptLine,
  'code' | 'name' | 'barcode' | 'unit' | 'classificationCode' | 'cityTax'
>;

/**
 * What a line sold, as the receipt says it: the catalog's word, or for a product gone from it since,
 * the order's own, `p2 - Tea` (`orders/lines.ts`). The rest it no longer says, so the shop's own
 * classification stands.
 */
const goodsOf = (product: TillProduct | undefined, item: OrderDetail['items'][number]): Goods => {
  if (product) {
    const { code, name, barcodes, unit, classificationCode, cityTax } = product;

    return { code, name, barcode: barcodes[0] ?? null, unit, classificationCode, cityTax };
  }

  const [code = '', ...name] = item.name.split(' - ');

  return {
    code,
    name: name.join(' - '),
    barcode: null,
    unit: 'pcs',
    classificationCode: null,
    cityTax: false,
  };
};

/** The receipt for the paid order, or null when nothing on it is sold. */
export const buildSale = (
  config: ClientConfig,
  taxpayer: Taxpayer,
  order: OrderDetail,
  buyer: Buyer,
) => {
  const products = productsById(config);

  const lines = order.items.map((item): KeptLine => ({
    ...goodsOf(products.get(item.productId), item),
    quantity: item.quantity,
    unitPrice: item.unitPrice,
    amount: Math.round(item.quantity * item.unitPrice) - item.discount,
  }));

  return buildReceipt({
    config: taxpayer,
    lines,
    buyer,
    ...paidOf(config, order),
    paidAt: order.paidAt ?? new Date(),
    inactiveId: null,
    today: new Date(),
  });
};
