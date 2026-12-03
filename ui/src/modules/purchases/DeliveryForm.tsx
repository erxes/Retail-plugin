import { productQueries } from '@erxes/core-contract/client';
import { IconCalendar, IconReceiptTax } from '@tabler/icons-react';
import { isDefinedError } from '@orpc/client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  DatePicker,
  Input,
  PanelFormLayout,
  PanelFormRow,
  PanelSection,
  ProductsInline,
  toast,
  useFormat,
} from 'erxes-ui';
import type { ReactNode } from 'react';
import { Controller, useForm, type UseFormReturn } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { LotFields } from '~/components/LinesEditor.tsx';
import { orpc } from '~/orpc.ts';
import type { PurchaseOrder } from './usePurchaseOrders.ts';

interface DeliveryValues {
  receivedAt: Date;
  extraCost: number | '';
  lines: { productId: string; quantity: number | ''; lotNumber: string; expiresAt: Date | null }[];
}

const outstandingOf = (order: PurchaseOrder) =>
  order.lines
    .filter((line) => line.receivedQuantity < line.quantity)
    .map((line) => ({ ...line, outstanding: line.quantity - line.receivedQuantity }));

type Outstanding = ReturnType<typeof outstandingOf>;

const defaultsOf = (outstanding: Outstanding): DeliveryValues => ({
  receivedAt: new Date(),
  extraCost: '',
  lines: outstanding.map((line) => ({
    productId: line.productId,
    quantity: line.outstanding,
    lotNumber: '',
    expiresAt: null,
  })),
});

const DeliveryRows = ({ form }: { form: UseFormReturn<DeliveryValues> }) => {
  const { t } = useTranslation('retail');

  return (
    <>
      <PanelFormRow label={t('received-on', 'Received on')} icon={IconCalendar}>
        <Controller
          control={form.control}
          name="receivedAt"
          render={({ field }) => (
            <DatePicker
              mode="single"
              variant="ghost"
              value={field.value}
              clearable={false}
              onChange={(next) => next instanceof Date && field.onChange(next)}
            />
          )}
        />
      </PanelFormRow>
      <PanelFormRow
        label={t('extra-cost', 'Extra cost')}
        icon={IconReceiptTax}
        htmlFor="delivery-extra-cost"
        hint={t('extra-cost-hint', 'Transport, customs: shared over the goods by their value')}
      >
        <Controller
          control={form.control}
          name="extraCost"
          render={({ field }) => (
            <Input.Number
              id="delivery-extra-cost"
              min={0}
              value={field.value === '' ? undefined : field.value}
              onChange={(next) => field.onChange(next ?? '')}
            />
          )}
        />
      </PanelFormRow>
    </>
  );
};

const DeliveryLines = ({
  outstanding,
  form,
}: {
  outstanding: Outstanding;
  form: UseFormReturn<DeliveryValues>;
}) => {
  const { t } = useTranslation('retail');
  const { number } = useFormat();

  return (
    <ul className="flex flex-col divide-y text-xs">
      {outstanding.map((line, index) => (
        <li key={line.id} className="flex flex-col gap-1 py-2">
          <div className="flex items-center gap-3">
            <ProductsInline
              productIds={[line.productId]}
              productQueries={productQueries}
              className="min-w-0 flex-1"
            />
            <span className="text-muted-foreground tabular-nums">
              {t('to-come', 'To come')} {number(line.outstanding)}
            </span>
            <Controller
              control={form.control}
              name={`lines.${index}.quantity`}
              render={({ field }) => (
                <Input.Number
                  min={0}
                  scale={3}
                  aria-label={t('arrived', 'Arrived')}
                  className="w-24 text-right"
                  value={field.value === '' ? undefined : field.value}
                  onChange={(next) => field.onChange(next ?? '')}
                />
              )}
            />
          </div>
          <Controller
            control={form.control}
            name={`lines.${index}.expiresAt`}
            render={({ field }) => (
              <LotFields lot={form.register(`lines.${index}.lotNumber`)} expiry={field} />
            )}
          />
        </li>
      ))}
    </ul>
  );
};

const useReceive = () => {
  const { t } = useTranslation('retail');
  const queryClient = useQueryClient();

  return useMutation(
    orpc.purchaseOrders.receive.mutationOptions({
      onSuccess: () => {
        toast({ variant: 'success', description: t('received-toast', 'Received into stock') });
        void queryClient.invalidateQueries({ queryKey: orpc.purchaseOrders.key() });
        void queryClient.invalidateQueries({ queryKey: orpc.stockDocuments.key() });
        void queryClient.invalidateQueries({ queryKey: orpc.stock.key() });
      },
    }),
  );
};

export const DeliveryForm = ({ order, before }: { order: PurchaseOrder; before?: ReactNode }) => {
  const { t } = useTranslation('retail');
  const outstanding = outstandingOf(order);
  const form = useForm<DeliveryValues>({ defaultValues: defaultsOf(outstanding) });
  const receive = useReceive();
  const { error } = receive;

  const save = form.handleSubmit((values) =>
    receive.mutate({
      id: order.id,
      receivedAt: values.receivedAt,
      extraCost: Number(values.extraCost) || 0,
      lines: values.lines
        .map((line) => ({
          productId: line.productId,
          quantity: Number(line.quantity),
          lotNumber: line.lotNumber.trim() || null,
          expiresAt: line.expiresAt,
        }))
        .filter((line) => line.quantity > 0),
    }),
  );

  return (
    <form className="flex min-h-0 flex-1 flex-col" onSubmit={(event) => void save(event)}>
      <PanelFormLayout
        onCancel={() => form.reset()}
        saving={receive.isPending}
        saveLabel={t('receive', 'Receive into stock')}
      >
        {before}
        <PanelSection title={t('receive-goods', 'Receive goods')}>
          <DeliveryRows form={form} />
          <DeliveryLines outstanding={outstanding} form={form} />
          {error && (
            <p role="alert" className="text-xs text-destructive">
              {isDefinedError(error) && error.code === 'TOO_MANY'
                ? t('too-many', 'More arrived than the order waits for: {{count}} products', {
                    count: error.data.excess.length,
                  })
                : error.message}
            </p>
          )}
        </PanelSection>
      </PanelFormLayout>
    </form>
  );
};
