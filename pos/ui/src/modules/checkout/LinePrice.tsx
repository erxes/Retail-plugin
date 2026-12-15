import { Badge } from 'erxes-ui';
import { useConfig } from '@/hooks/useConfig';
import { formatMoney } from '@/lib/money';

/**
 * A line's unit price: the price list's, with the shelf price struck through when a tier the
 * quantity reaches takes it lower.
 */
export const LinePrice = ({ unitPrice, shelfPrice }: { unitPrice: number; shelfPrice: number }) => {
  const { currency } = useConfig();

  if (unitPrice >= shelfPrice)
    return <span className="tabular-nums">{formatMoney(unitPrice, currency)}</span>;

  const percent = ((shelfPrice - unitPrice) * 100) / shelfPrice;

  return (
    <>
      <span className="tabular-nums">{formatMoney(unitPrice, currency)}</span>
      <s className="text-3xs text-muted-foreground">{formatMoney(shelfPrice, currency)}</s>
      <Badge variant="success" size="sm">
        −{Number(percent.toFixed(1))}%
      </Badge>
    </>
  );
};
