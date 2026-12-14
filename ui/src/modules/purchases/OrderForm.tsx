import { unitQueries } from '@erxes/core-contract/client';
import { contactSearchQueries } from '@/contacts/contactQueries.ts';
import { IconBuilding, IconBuildingStore, IconCalendar, IconNote } from '@tabler/icons-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  DatePicker,
  PanelFormLayout,
  PanelFormRow,
  SelectBranches,
  SelectCompany,
  Textarea,
} from 'erxes-ui';
import { type Control, Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { LinesEditor, linesInput, useLinesForm } from '~/components/LinesEditor.tsx';
import { orpc } from '~/orpc.ts';
import type { PurchaseOrder } from './usePurchaseOrders.ts';

interface OrderValues {
  supplierId: string;
  branchId: string;
  expectedAt: Date | null;
  note: string;
}

const defaultsOf = (order?: PurchaseOrder): OrderValues => ({
  supplierId: order?.supplierId ?? '',
  branchId: order?.branchId ?? '',
  expectedAt: order?.expectedAt ?? null,
  note: order?.note ?? '',
});

const pickedId = (value: string | string[] | undefined) => (typeof value === 'string' ? value : '');

const PartiesRows = ({ control }: { control: Control<OrderValues> }) => {
  const { t } = useTranslation('retail');

  return (
    <>
      <Controller
        control={control}
        name="supplierId"
        rules={{ required: true }}
        render={({ field, fieldState }) => (
          <PanelFormRow
            label={t('supplier', 'Supplier')}
            icon={IconBuilding}
            required
            error={fieldState.error ? t('required', 'Required') : undefined}
          >
            <SelectCompany.Field
              contacts={contactSearchQueries}
              value={field.value}
              onValueChange={(value) => field.onChange(pickedId(value))}
              placeholder={t('pick-supplier', 'Pick a supplier')}
            />
          </PanelFormRow>
        )}
      />
      <Controller
        control={control}
        name="branchId"
        rules={{ required: true }}
        render={({ field, fieldState }) => (
          <PanelFormRow
            label={t('arrives-at', 'Arrives at')}
            icon={IconBuildingStore}
            required
            error={fieldState.error ? t('required', 'Required') : undefined}
          >
            <SelectBranches.Field
              units={unitQueries}
              value={field.value}
              onValueChange={(value) => field.onChange(pickedId(value))}
              placeholder={t('pick-branch', 'Pick a branch')}
            />
          </PanelFormRow>
        )}
      />
    </>
  );
};

const ExpectedRow = ({ control }: { control: Control<OrderValues> }) => {
  const { t } = useTranslation('retail');

  return (
    <PanelFormRow label={t('expected', 'Expected')} icon={IconCalendar}>
      <Controller
        control={control}
        name="expectedAt"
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
};

export const OrderForm = ({
  order,
  onSaved,
  onCancel,
}: {
  order?: PurchaseOrder;
  onSaved?: (order: PurchaseOrder) => void;
  onCancel?: () => void;
}) => {
  const { t } = useTranslation('retail');
  const queryClient = useQueryClient();
  const form = useForm<OrderValues>({ defaultValues: defaultsOf(order) });
  const lines = useLinesForm(order?.lines);

  const onSuccess = (saved: PurchaseOrder) => {
    for (const queryKey of [
      orpc.purchaseOrders.key(),
      orpc.stockLevels.key(),
      orpc.dashboard.key(),
    ])
      void queryClient.invalidateQueries({ queryKey });

    onSaved?.(saved);
  };

  const create = useMutation(orpc.purchaseOrders.create.mutationOptions({ onSuccess }));
  const update = useMutation(orpc.purchaseOrders.update.mutationOptions({ onSuccess }));
  const { error, isPending } = order ? update : create;

  const save = form.handleSubmit((values) =>
    lines.handleSubmit((picked) => {
      const input = { ...values, lines: linesInput(picked) };

      if (order) update.mutate({ id: order.id, ...input });
      else create.mutate(input);
    })(),
  );

  return (
    <form className="flex min-h-0 flex-1 flex-col" onSubmit={(event) => void save(event)}>
      <PanelFormLayout
        onCancel={
          onCancel ??
          (() => {
            form.reset();
            lines.reset();
          })
        }
        saving={isPending}
        saveLabel={order ? t('save', 'Save') : t('create-order', 'Create order')}
      >
        <PartiesRows control={form.control} />
        <ExpectedRow control={form.control} />
        <PanelFormRow label={t('note', 'Note')} icon={IconNote} htmlFor="purchase-note">
          <Textarea id="purchase-note" {...form.register('note')} />
        </PanelFormRow>
        <LinesEditor
          form={lines}
          quantityLabel={t('quantity', 'Quantity')}
          quantityRule="positive"
          withCost
          withLot={false}
        />
        {error && (
          <p role="alert" className="text-xs text-destructive">
            {error.message}
          </p>
        )}
      </PanelFormLayout>
    </form>
  );
};
