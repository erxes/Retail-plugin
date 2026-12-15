import { unitQueries } from '@erxes/core-contract/client';
import {
  IconBuildingStore,
  IconCalendarEvent,
  IconCalendarOff,
  IconLabel,
  IconPlus,
  IconTrash,
} from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import {
  amountStep,
  Button,
  DatePicker,
  fromAmountInput,
  Input,
  PanelFormLayout,
  PanelFormRow,
  PanelSection,
  SelectBranches,
  SelectProduct,
  toAmountInput,
} from 'erxes-ui';
import type { ReactNode } from 'react';
import { type Control, Controller, useFieldArray, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { productQueries } from '@/products/productQueries.ts';
import { orpc } from '~/orpc.ts';
import { type PriceList, useSellingRefresh } from './useOrders.ts';
import { afterDay, dayBefore } from '~/components/days.ts';
import { CURRENCY } from '~/components/currency.ts';

interface ItemValues {
  productId: string;
  minQuantity: number | '';
  price: string;
}

interface PriceListValues {
  name: string;
  branchId: string;
  startsAt: Date | null;
  endsAt: Date | null;
  items: ItemValues[];
}

const EMPTY_ITEM: ItemValues = { productId: '', minQuantity: 1, price: '' };

const defaultsOf = (list?: PriceList): PriceListValues => ({
  name: list?.name ?? '',
  branchId: list?.branchId ?? '',
  startsAt: list?.startsAt ?? null,
  endsAt: dayBefore(list?.endsAt ?? null),
  items: list
    ? list.items.map((item) => ({
        productId: item.productId,
        minQuantity: item.minQuantity,
        price: toAmountInput(item.price, CURRENCY),
      }))
    : [EMPTY_ITEM],
});

const ItemRow = ({
  control,
  index,
  onRemove,
}: {
  control: Control<PriceListValues>;
  index: number;
  onRemove: () => void;
}) => {
  const { t } = useTranslation('retail');

  return (
    <div className="flex items-center gap-2">
      <Controller
        control={control}
        name={`items.${index}.productId`}
        render={({ field }) => (
          <SelectProduct.Field
            products={productQueries}
            value={field.value}
            onValueChange={(value) => field.onChange(typeof value === 'string' ? value : '')}
            placeholder={t('pick-product', 'Pick a product')}
            className="min-w-0 flex-1"
          />
        )}
      />
      <Controller
        control={control}
        name={`items.${index}.minQuantity`}
        render={({ field }) => (
          <Input.Number
            scale={3}
            aria-label={t('from-quantity', 'From quantity')}
            placeholder={t('from-quantity', 'From quantity')}
            className="w-20 text-right"
            value={field.value === '' ? undefined : field.value}
            onChange={(next) => field.onChange(next ?? '')}
          />
        )}
      />
      <Controller
        control={control}
        name={`items.${index}.price`}
        render={({ field }) => (
          <Input
            type="number"
            min={0}
            step={amountStep(CURRENCY)}
            aria-label={t('price', 'Price')}
            placeholder={t('price', 'Price')}
            className="w-28 text-right"
            {...field}
          />
        )}
      />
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

const ItemsEditor = ({ control }: { control: Control<PriceListValues> }) => {
  const { t } = useTranslation('retail');
  const { fields, append, remove } = useFieldArray({ control, name: 'items' });

  return (
    <PanelSection title={t('prices', 'Prices')}>
      <div className="flex flex-col gap-3">
        {fields.map((field, index) => (
          <ItemRow key={field.id} control={control} index={index} onRemove={() => remove(index)} />
        ))}
        <Button
          type="button"
          variant="secondary"
          className="self-start"
          onClick={() => append(EMPTY_ITEM)}
        >
          <IconPlus />
          {t('add-price', 'Add a price')}
        </Button>
      </div>
    </PanelSection>
  );
};

const WhenRow = ({
  control,
  name,
  label,
  icon,
}: {
  control: Control<PriceListValues>;
  name: 'startsAt' | 'endsAt';
  label: string;
  icon: typeof IconCalendarEvent;
}) => (
  <PanelFormRow label={label} icon={icon}>
    <Controller
      control={control}
      name={name}
      render={({ field }) => (
        <DatePicker
          mode="single"
          variant="ghost"
          value={field.value ?? undefined}
          onChange={(next) => field.onChange(next instanceof Date ? next : null)}
        />
      )}
    />
  </PanelFormRow>
);

const ListRows = ({ control }: { control: Control<PriceListValues> }) => {
  const { t } = useTranslation('retail');

  return (
    <>
      <Controller
        control={control}
        name="name"
        rules={{ validate: (value) => value.trim() !== '' }}
        render={({ field, fieldState }) => (
          <PanelFormRow
            label={t('name', 'Name')}
            icon={IconLabel}
            required
            htmlFor="price-list-name"
            error={fieldState.error ? t('required', 'Required') : undefined}
          >
            <Input id="price-list-name" {...field} />
          </PanelFormRow>
        )}
      />
      <Controller
        control={control}
        name="branchId"
        render={({ field }) => (
          <PanelFormRow
            label={t('branch', 'Branch')}
            icon={IconBuildingStore}
            hint={t('price-list-branch-hint', 'Left empty, it holds in every branch.')}
          >
            <SelectBranches.Field
              units={unitQueries}
              value={field.value}
              onValueChange={(value) => field.onChange(typeof value === 'string' ? value : '')}
              placeholder={t('all-branches', 'All branches')}
            />
          </PanelFormRow>
        )}
      />
      <WhenRow
        control={control}
        name="startsAt"
        label={t('starts', 'Starts')}
        icon={IconCalendarEvent}
      />
      <WhenRow control={control} name="endsAt" label={t('ends', 'Ends')} icon={IconCalendarOff} />
    </>
  );
};

export const PriceListForm = ({
  list,
  before,
  onSaved,
  onCancel,
}: {
  list?: PriceList;
  before?: ReactNode;
  onSaved?: (list: PriceList) => void;
  onCancel?: () => void;
}) => {
  const { t } = useTranslation('retail');
  const refresh = useSellingRefresh();
  const form = useForm<PriceListValues>({ defaultValues: defaultsOf(list) });

  const onSuccess = (saved: PriceList) => {
    refresh();
    onSaved?.(saved);
  };

  const create = useMutation(orpc.priceLists.create.mutationOptions({ onSuccess }));
  const update = useMutation(orpc.priceLists.update.mutationOptions({ onSuccess }));
  const { error, isPending } = list ? update : create;

  const save = form.handleSubmit(({ branchId, items, ...values }) => {
    const input = {
      ...values,
      endsAt: afterDay(values.endsAt),
      branchId: branchId || null,
      items: items
        .filter((item) => item.productId && item.price !== '')
        .map((item) => ({
          productId: item.productId,
          minQuantity: Number(item.minQuantity) || 1,
          price: fromAmountInput(item.price, CURRENCY),
        })),
    };

    if (list) update.mutate({ id: list.id, ...input });
    else create.mutate(input);
  });

  return (
    <form className="flex min-h-0 flex-1 flex-col" onSubmit={(event) => void save(event)}>
      <PanelFormLayout
        onCancel={onCancel ?? (() => form.reset())}
        saving={isPending}
        saveLabel={list ? t('save', 'Save') : t('add-price-list', 'Add price list')}
      >
        {before}
        <ListRows control={form.control} />
        <ItemsEditor control={form.control} />
        {error && (
          <p role="alert" className="text-xs text-destructive">
            {error.message}
          </p>
        )}
      </PanelFormLayout>
    </form>
  );
};
