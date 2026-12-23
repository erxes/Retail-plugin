import { Badge } from 'erxes-ui';

/** A product's free stock at the store, as the hub keeps it. */
export const Remainder = ({ left }: { left: number | undefined }) =>
  left === undefined ? null : (
    <Badge variant="muted" size="sm" className="tabular-nums">
      {left}
    </Badge>
  );
