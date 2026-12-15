import { IconPlus } from '@tabler/icons-react';
import { cn } from 'erxes-ui';
import { useConfig } from '@/hooks/useConfig';
import { useAddToCart, useStockLimit } from '@/hooks/useStock';
import { formatNum, symbolOf, toMajor } from '@/lib/money';
import type { Product } from '@/lib/types';
import { type Kept, Remainder } from './Remainder';

const initialsOf = (value: string) =>
  value
    .split(/\s+/)
    .map((word) => /^\p{L}/u.exec(word)?.[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase() || '?';

export const ProductItem = ({
  product,
  kept,
  inCart,
}: {
  product: Product;
  kept?: Kept;
  inCart: number;
}) => {
  const addToCart = useAddToCart();
  const { currency } = useConfig();
  const limit = useStockLimit()(product.id);
  // The stock has no more of it than the cart already holds.
  const soldOut = limit !== undefined && inCart >= limit;

  return (
    <div
      className={cn(
        'group relative isolate flex min-w-0 flex-col overflow-hidden rounded-lg bg-background p-1 text-left text-foreground shadow-sm transition-shadow hover:shadow-lg focus-within:shadow-focus',
        soldOut && 'opacity-60',
        inCart > 0 && 'ring-1 ring-primary/40',
      )}
    >
      <div className="relative aspect-4/3 overflow-hidden rounded-md bg-muted">
        <div
          aria-hidden
          className="flex size-full items-center justify-center bg-linear-to-br from-primary/10 to-primary/5 text-2xl font-semibold tracking-tight text-primary-text"
        >
          {initialsOf(product.name)}
        </div>
        {inCart > 0 && (
          <span className="absolute right-1.5 top-1.5 z-10 flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-2xs font-semibold tabular-nums text-primary-foreground shadow-sm">
            {inCart}
          </span>
        )}
      </div>
      <div className="flex min-w-0 flex-col gap-1.5 px-2 pb-1 pt-2">
        <div title={product.name} className="line-clamp-2 min-h-8 text-sm font-medium">
          {product.name}
        </div>
        {product.code && (
          <span className="w-fit max-w-full truncate rounded border bg-muted px-1.5 font-mono text-2xs text-muted-foreground">
            {product.code}
          </span>
        )}
      </div>
      <div className="mt-auto flex items-center justify-between gap-2 px-2 pb-1 pt-1">
        <div className="flex min-w-0 items-baseline gap-1.5">
          <span className="truncate text-sm font-semibold tabular-nums">
            {formatNum(toMajor(product.price, currency))}
            <span className="ml-0.5 text-xs font-normal text-muted-foreground">
              {symbolOf(currency)}
            </span>
          </span>
          <Remainder kept={kept} />
        </div>
        <span
          aria-hidden
          className="inline-flex size-7 flex-none items-center justify-center rounded bg-accent text-foreground transition-colors group-hover:bg-primary group-hover:text-primary-foreground"
        >
          <IconPlus className="size-4" />
        </span>
      </div>
      <button
        type="button"
        aria-label={`${product.name} — Сагсанд нэмэх`}
        onClick={() => addToCart(product)}
        className="absolute inset-0 cursor-pointer rounded-lg focus-visible:outline-hidden"
      />
    </div>
  );
};
