import { buildReceipt, type Buyer, type KeptLine } from '@retail/api/ebarimt';
import type { ClientConfig } from '@retail/api/pos-client';
import { productsById } from '#/orders/catalog.ts';
import type { OrderDetail } from '#/orders/queries.ts';

// The receipt PosAPI gets for a paid order, built by retail's own builder (`@retail/api/ebarimt`),
// so the till taxes a sale as retail's orders do.

type Taxpayer = NonNullable<ClientConfig['ebarimt']>;

/** What the order took by card and by every other way but cash, whose shares PosAPI names. */
const paidOf = (config: ClientConfig, order: OrderDetail) => {
  const skipped = new Set(
    config.pos.paymentTypes.filter((type) => type.skipEbarimt).map((type) => type.type),
  );

  const others = order.paidAmounts.filter((paid) => !skipped.has(paid.type));

  return {
    cardAmount: others.reduce((sum, paid) => sum + paid.amount, 0),
    mobileAmount: order.mobileAmount,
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

  const lines: KeptLine[] = order.items.flatMap((item) => {
    const product = products.get(item.productId);

    if (!product) return [];

    return [
      {
        name: product.name,
        code: product.code,
        barcode: product.barcodes[0] ?? null,
        unit: product.unit,
        classificationCode: product.classificationCode,
        cityTax: product.cityTax,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        amount: Math.round(item.quantity * item.unitPrice) - item.discount,
      },
    ];
  });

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
