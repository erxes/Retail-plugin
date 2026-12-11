import { IconCalendar, IconNote, IconReceiptTax } from '@tabler/icons-react';
import { isDefinedError } from '@orpc/client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { DatePicker, Input, PanelFormLayout, PanelFormRow, PanelSection, toast } from 'erxes-ui';
import type { ReactNode } from 'react';
import { Controller, useForm, type UseFormReturn } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { orpc } from '~/orpc.ts';
import {
  DeliveryLines,
  type DeliveryValues,
  type Outstanding,
  outstandingOf,
} from './DeliveryLines.tsx';
import type { PurchaseOrder } from './usePurchaseOrders.ts';

const defaultsOf = (outstanding: Outstanding): DeliveryValues => ({
  receivedAt: new Date(),
  extraCost: '',
  note: '',
  lines: outstanding.map((line) => ({
    productId: line.productId,
    quantity: line.outstanding,
    rejected: '',
    rejectReason: '',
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
      <PanelFormRow
        label={t('delivery-note', 'What was wrong')}
        icon={IconNote}
        htmlFor="delivery-note"
        hint={t('delivery-note-hint', 'Damage, shortages: kept on the stock receipt')}
      >
        <Input id="delivery-note" {...form.register('note')} />
      </PanelFormRow>
    </>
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
        void queryClient.invalidateQueries({ queryKey: orpc.stockLevels.key() });
        void queryClient.invalidateQueries({ queryKey: orpc.dashboard.key() });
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
      note: values.note,
      lines: values.lines
        .map((line) => ({
          productId: line.productId,
          quantity: Number(line.quantity) || 0,
          rejected: Number(line.rejected) || 0,
          rejectReason: line.rejectReason || undefined,
          lotNumber: line.lotNumber.trim() || null,
          expiresAt: line.expiresAt,
        }))
        .filter((line) => line.quantity + line.rejected > 0),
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
