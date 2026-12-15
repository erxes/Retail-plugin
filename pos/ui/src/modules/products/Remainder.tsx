import { Badge } from 'erxes-ui';

/** A product's free stock at the store, as the hub keeps it. */
export interface Kept {
  remainder: number;
}

export const Remainder = ({ kept }: { kept: Kept | undefined }) =>
  kept ? (
    <Badge variant="muted" size="sm" className="tabular-nums">
      {kept.remainder}
    </Badge>
  ) : null;
