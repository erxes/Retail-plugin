import { IconMinus, IconPlus } from '@tabler/icons-react';
import { Button, Collapsible, cn, Input, Label } from 'erxes-ui';
import { useSetAtom } from 'jotai';
import { m } from 'motion/react';
import { useState } from 'react';
import type { PricedLine } from '@/hooks/useCartPrices';
import { useConfig } from '@/hooks/useConfig';
import { toMajor } from '@/lib/money';
import { menuOf } from '@/modules/products/catalog';
import { type CartItem as Item, updateCartAtom } from '@/store/cart.store';
import { LinePrice } from './LinePrice';

export const CART_COLUMNS = {
  row: 'flex items-center gap-2 px-3',
  count: 'w-21 flex-none',
  total: 'min-w-14 flex-none text-right',
  more: 'w-6 flex-none',
};

const itemVariants = {
  animate: { opacity: 1, height: 'auto', transition: { opacity: { delay: 0.15, duration: 0.15 } } },
  initial: { opacity: 0, height: 0 },
  exit: { opacity: 0, height: 0, transition: { opacity: { delay: 0, duration: 0.1 } } },
};

const Count = ({ item }: { item: Item }) => {
  const change = useSetAtom(updateCartAtom);
  const { config } = useConfig();
  const { key, quantity } = item;

  return (
    <div
      className={cn(CART_COLUMNS.count, 'flex h-7 items-center rounded-md border bg-background')}
    >
      <Button
        variant="ghost"
        size="icon"
        tone="muted"
        aria-label="Хасах"
        className="size-6 flex-none"
        onClick={() => change({ key, quantity: quantity - 1 })}
      >
        <IconMinus />
      </Button>
      <Input
        aria-label="Тоо ширхэг"
        variant="flush"
        text="sm"
        inputMode={config.pos.banFractions ? 'numeric' : 'decimal'}
        className="h-6 min-w-0 flex-1 px-0 text-center tabular-nums"
        value={quantity.toString()}
        onChange={(event) => {
          const value = config.pos.banFractions
            ? Number.parseInt(event.target.value, 10)
            : Number(event.target.value);

          change({ key, quantity: Number.isNaN(value) ? 0 : value });
        }}
      />
      <Button
        variant="ghost"
        size="icon"
        tone="muted"
        aria-label="Нэмэх"
        className="size-6 flex-none"
        onClick={() => change({ key, quantity: quantity + 1 })}
      >
        <IconPlus />
      </Button>
    </div>
  );
};

const ItemNote = ({ item }: { item: Item }) => {
  const change = useSetAtom(updateCartAtom);
  const id = `description-${item.key}`;

  return (
    <Collapsible.Panel>
      <div className="flex flex-col gap-1.5 px-3 pb-3 pt-0.5">
        <Label variant="muted" htmlFor={id}>
          Тайлбар
        </Label>
        <Input
          id={id}
          variant="bordered"
          text="sm"
          placeholder="Тайлбар бичих"
          value={item.description}
          onChange={(event) => change({ key: item.key, description: event.target.value })}
        />
      </div>
    </Collapsible.Panel>
  );
};

export const CartItem = ({
  item,
  line,
  first,
}: {
  item: Item;
  line: PricedLine | undefined;
  first: boolean;
}) => {
  const { config, currency } = useConfig();
  const { productId, name, unitPrice, quantity, description } = item;
  const shown = menuOf(config).find((one) => one.id === productId)?.name ?? name;
  const [noteOpen, setNoteOpen] = useState(Boolean(description));

  const lineTotal = line
    ? Math.round(line.quantity * line.unitPrice) - line.discount
    : Math.round(quantity * unitPrice);

  return (
    <Collapsible open={noteOpen} onOpenChange={setNoteOpen}>
      <m.div
        variants={itemVariants}
        animate="animate"
        initial="initial"
        exit="exit"
        transition={{ duration: 0.3 }}
        className={cn(
          'transition-colors hover:bg-accent',
          first ? 'bg-primary/5' : 'bg-background',
        )}
      >
        <div className={cn(CART_COLUMNS.row, 'py-2')}>
          <div className="min-w-0 flex-1">
            <p title={shown} className="truncate text-sm font-medium">
              {shown}
            </p>
            <div className="flex min-w-0 flex-wrap items-center gap-x-1 text-xs text-muted-foreground">
              <span className="tabular-nums">{quantity} ×</span>
              <LinePrice unitPrice={line?.unitPrice ?? unitPrice} shelfPrice={unitPrice} />
            </div>
          </div>
          <Count item={item} />
          <span className={cn(CART_COLUMNS.total, 'text-sm font-semibold tabular-nums')}>
            {toMajor(lineTotal, currency).toLocaleString()}
          </span>
          <Collapsible.Trigger
            render={
              <Button
                variant="ghost"
                size="icon"
                tone="muted"
                aria-label="Нэмэлт мэдээлэл"
                title="Нэмэлт мэдээлэл"
                className={cn(CART_COLUMNS.more, 'size-6')}
              />
            }
          >
            <Collapsible.TriggerIcon />
          </Collapsible.Trigger>
        </div>
        <ItemNote item={item} />
      </m.div>
    </Collapsible>
  );
};
