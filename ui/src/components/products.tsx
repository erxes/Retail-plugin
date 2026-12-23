import { IconTrash } from '@tabler/icons-react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import {
  Button,
  cn,
  Combobox,
  EntityPicker,
  Popover,
  ProductsInline,
  Skeleton,
  useMoney,
} from 'erxes-ui';
import { useDeferredValue, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { productQueries } from '@/products/productQueries.ts';
import type { Product } from '@/products/useProducts.ts';
import { CURRENCY } from '~/components/currency.ts';
import { type Counted, useQuantityText } from '~/components/quantity.tsx';
import { orpc } from '~/orpc.ts';

/** What a form knows of a product it names. */
interface NamedProduct extends Counted {
  id: string;
  name: string;
  code: string | null;
}

/** Products by id, archived ones too: each one's name, code, unit and box. */
export const useProductsNamed = (ids: string[]) => {
  const wanted = [...new Set(ids.filter(Boolean))].toSorted();

  const query = useQuery({
    ...orpc.products.byIds.queryOptions({ input: { ids: wanted } }),
    enabled: wanted.length > 0,
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  });

  return {
    byId: new Map(
      (query.data?.data ?? []).map((product): [string, Product] => [product.id, product]),
    ),
    // A failed answer, or the one for other ids, does not say a product is gone.
    loading: wanted.length > 0 && (!query.data || query.isPlaceholderData),
  };
};

/** What stands for the name of a product the catalog no longer has: never its id. */
export const useGoneProduct = () => useTranslation('retail').t('product-gone', 'Removed product');

/** A product's name in full, over two lines when it is long, and its code under it. */
export const ProductName = ({
  name,
  code,
  loading,
  className,
}: {
  name: string | undefined;
  code?: string | null;
  /** Its name is still being read. */
  loading?: boolean;
  className?: string;
}) => {
  const gone = useGoneProduct();

  if (!name && loading) return <Skeleton className="h-4 w-32" />;

  return (
    <span className={cn('flex min-w-0 flex-col whitespace-normal text-left', className)}>
      <span
        className={cn('line-clamp-2 text-xs font-medium', !name && 'text-muted-foreground')}
        title={name}
      >
        {name || gone}
      </span>
      {code && <span className="truncate font-mono text-2xs text-muted-foreground">{code}</span>}
    </span>
  );
};

/** A product by its id, its name in full. */
export const ProductById = ({ id }: { id: string }) => {
  const { byId, loading } = useProductsNamed([id]);

  return <ProductName name={byId.get(id)?.name} code={byId.get(id)?.code} loading={loading} />;
};

/** A product by its id on one line, its code before its name: a table's cell, a chart's row. */
export const ProductInline = ({ id }: { id: string }) => {
  const { byId, loading } = useProductsNamed([id]);
  const gone = useGoneProduct();
  const product = byId.get(id);

  if (product) return <ProductsInline products={[product]} productQueries={productQueries} />;

  if (loading) return <Skeleton className="h-4 w-24" />;

  return <span className="truncate text-muted-foreground">{gone}</span>;
};

const PICKER_ROWS = 30;

/** A product in the picker's list: its price and, at a place, what is free there. */
interface Choice extends NamedProduct {
  price: number | null;
  free: number | undefined;
}

/** The products a search finds: at a place, what it sells with its stock, the goods it has first. */
const useChoices = (placeId: string, search: string) => {
  const term = search.trim() || undefined;

  const sold = useQuery({
    ...orpc.catalog.list.queryOptions({
      input: { branchId: placeId, search: term, limit: PICKER_ROWS },
    }),
    enabled: placeId !== '',
    placeholderData: keepPreviousData,
  });

  const known = useQuery({
    ...orpc.products.list.queryOptions({
      input: { search: term, status: 'active', limit: PICKER_ROWS },
    }),
    enabled: placeId === '',
    placeholderData: keepPreviousData,
  });

  const query = placeId === '' ? known : sold;

  const items: Choice[] =
    placeId === ''
      ? (known.data?.data ?? []).map((product) => ({ ...product, free: undefined }))
      : (sold.data?.items ?? []).map((product) => ({
          ...product,
          id: product.productId,
          price: product.unitPrice,
        }));

  return { items, loading: query.isPending, error: query.error };
};

const ChoiceRow = ({ choice }: { choice: Choice }) => {
  const { t } = useTranslation('retail');
  const money = useMoney();
  const quantityText = useQuantityText();

  return (
    <span className="flex min-w-0 flex-1 items-start gap-2">
      <ProductName name={choice.name} code={choice.code} className="flex-1" />
      <span className="flex shrink-0 flex-col items-end text-2xs tabular-nums">
        <span className="text-xs">
          {choice.price === null ? t('no-price', 'No price') : money(choice.price, CURRENCY)}
        </span>
        {choice.free !== undefined && (
          <span className={choice.free > 0 ? 'text-success-text' : 'text-muted-foreground'}>
            {choice.free > 0
              ? t('free-here', {
                  free: quantityText(choice.free, choice),
                  defaultValue: '{{free}} free',
                })
              : t('sold-out', 'Sold out')}
          </span>
        )}
      </span>
    </span>
  );
};

const Choices = ({
  value,
  placeId,
  onPick,
}: {
  value: string;
  placeId: string;
  onPick: (productId: string) => void;
}) => {
  const { t } = useTranslation('retail');
  const [search, setSearch] = useState('');
  const { items, loading, error } = useChoices(placeId, useDeferredValue(search));

  return (
    <EntityPicker
      items={items}
      itemKey={(choice) => ({ id: choice.id, label: `${choice.code ?? ''} ${choice.name}` })}
      renderItem={(choice) => <ChoiceRow choice={choice} />}
      value={value ? [value] : []}
      onValueChange={(ids) => onPick(ids[0] ?? '')}
      keepOrder
      loading={loading}
      error={error}
      onSearchChange={setSearch}
      searchPlaceholder={t('search-product', 'Name, code or barcode')}
    />
  );
};

/**
 * Picks a product by its name, code or barcode. Given the place it leaves from, each row says its
 * price and what is free there, and the goods the place has come first.
 */
const ProductPicker = ({
  value,
  onValueChange,
  placeId = '',
  invalid,
  className,
}: {
  value: string;
  onValueChange: (productId: string) => void;
  placeId?: string;
  invalid?: boolean;
  className?: string;
}) => {
  const { t } = useTranslation('retail');
  const [open, setOpen] = useState(false);
  const { byId, loading } = useProductsNamed([value]);
  const picked = byId.get(value);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Combobox.Trigger
        aria-label={t('pick-product', 'Pick a product')}
        aria-invalid={invalid}
        className={cn('h-auto min-h-9 w-full', className)}
      >
        <Combobox.Value
          value={picked && <ProductName name={picked.name} code={picked.code} />}
          loading={loading}
          placeholder={t('pick-product', 'Pick a product')}
        />
      </Combobox.Trigger>
      <Combobox.Content className="w-96">
        {open && (
          <Choices
            value={value}
            placeId={placeId}
            onPick={(productId) => {
              onValueChange(productId);
              setOpen(false);
            }}
          />
        )}
      </Combobox.Content>
    </Popover>
  );
};

/**
 * A line's product, picked among what the place has, with the trash that takes the line off. A line
 * with a number and no product says so: it is never dropped without a word.
 */
export const LineProduct = ({
  value,
  onValueChange,
  placeId,
  invalid,
  onRemove,
}: {
  value: string;
  onValueChange: (productId: string) => void;
  placeId: string;
  invalid: boolean;
  onRemove: () => void;
}) => {
  const { t } = useTranslation('retail');

  return (
    <div className="flex items-start gap-2">
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <ProductPicker
          value={value}
          onValueChange={onValueChange}
          placeId={placeId}
          invalid={invalid}
        />
        {invalid && (
          <span role="alert" className="text-xs text-destructive">
            {t('line-no-product', 'Pick the product, or take the line off')}
          </span>
        )}
      </span>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={t('remove-line', 'Remove the product')}
        onClick={onRemove}
      >
        <IconTrash />
      </Button>
    </div>
  );
};
