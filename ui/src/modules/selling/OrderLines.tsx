import { PanelSection, useMoney } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { ProductName } from '~/components/products.tsx';
import { useInAllText, useQuantityText } from '~/components/quantity.tsx';
import type { Order } from './useOrders.ts';

export const OrderLinesView = ({ order }: { order: Order }) => {
  const { t } = useTranslation('retail');
  const money = useMoney();
  const quantityText = useQuantityText();
  const inAllText = useInAllText();

  const totals: [string, number][] = [
    [t('subtotal', 'Subtotal'), order.subtotal],
    [t('coupon', 'Coupon'), -order.couponDiscount],
    [t('points', 'Points'), -order.pointsDiscount],
  ];

  return (
    <PanelSection title={t('products', 'Products')}>
      <ul className="flex flex-col divide-y text-xs">
        {order.lines.map((line) => (
          <li key={line.id} className="flex items-start gap-3 py-2">
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <ProductName name={line.name} code={line.code} />
              <span className="text-muted-foreground tabular-nums">
                {quantityText(line.quantity, line)} {inAllText(line.quantity, line)} ×{' '}
                {money(line.unitPrice, order.currency)}
                {line.requestedQuantity !== line.quantity && (
                  <span className="text-destructive">
                    {' · '}
                    {t('asked', {
                      asked: quantityText(line.requestedQuantity, line),
                      defaultValue: 'Asked {{asked}}',
                    })}
                  </span>
                )}
                {line.receivedQuantity !== null && line.receivedQuantity !== line.quantity && (
                  <span className="text-destructive">
                    {' · '}
                    {t('received-only', {
                      received: quantityText(line.receivedQuantity, line),
                      defaultValue: '{{received}} came in',
                    })}
                  </span>
                )}
              </span>
            </span>
            <span className="w-28 shrink-0 text-right font-medium tabular-nums">
              {money(line.amount, order.currency)}
            </span>
          </li>
        ))}
      </ul>
      <dl className="flex flex-col gap-1 py-2 text-xs tabular-nums">
        {totals
          .filter(([, amount]) => amount !== 0)
          .map(([label, amount]) => (
            <div key={label} className="flex justify-between text-muted-foreground">
              <dt>{label}</dt>
              <dd>{money(amount, order.currency)}</dd>
            </div>
          ))}
        <div className="flex justify-between font-medium">
          <dt>{t('total', 'Total')}</dt>
          <dd>{money(order.total, order.currency)}</dd>
        </div>
        <div className="flex justify-between text-muted-foreground">
          <dt>{t('vat-inside', 'VAT inside')}</dt>
          <dd>{money(order.vat, order.currency)}</dd>
        </div>
      </dl>
    </PanelSection>
  );
};
