import { IconCash, IconNote, IconReceipt } from '@tabler/icons-react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { PanelFormLayout, PanelFormRow, Select, Spinner, Textarea } from 'erxes-ui';
import { type ReactNode, useState } from 'react';
import { type Control, Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import type { Order } from '@/selling/useOrders.ts';
import { orpc } from '~/orpc.ts';
import { OrderPicker } from './OrderPicker.tsx';
import { lineValuesOf, linesInput, ReturnLinesEditor, type ReturnValues } from './ReturnLines.tsx';
import {
  REFUND_METHODS,
  type RefundMethod,
  type Return,
  type ReturnableLine,
  useReturnable,
  useReturnLabels,
  useReturnRefresh,
} from './useReturns.ts';

const methodsFor = (order?: Order) =>
  REFUND_METHODS.filter(
    (method) => method !== 'credit' || (order?.companyId && order.creditAmount > 0),
  );

const RefundRow = ({ control, order }: { control: Control<ReturnValues>; order?: Order }) => {
  const { t } = useTranslation('retail');
  const { methods } = useReturnLabels();
  const allowed = methodsFor(order);

  return (
    <Controller
      control={control}
      name="refundMethod"
      render={({ field }) => (
        <PanelFormRow label={t('refund-to', 'Refund to')} icon={IconCash} htmlFor="refund-method">
          <Select
            value={field.value}
            onValueChange={(next) => {
              const method = allowed.find((option) => option === next);

              if (method) field.onChange(method);
            }}
          >
            <Select.Trigger id="refund-method">
              <Select.Value>{methods[field.value]}</Select.Value>
            </Select.Trigger>
            <Select.Content>
              {allowed.map((method) => (
                <Select.Item key={method} value={method}>
                  {methods[method]}
                </Select.Item>
              ))}
            </Select.Content>
          </Select>
        </PanelFormRow>
      )}
    />
  );
};

const refundOf = (order?: Order): RefundMethod =>
  order?.companyId && order.creditAmount > 0 ? 'credit' : 'cash';

interface FieldsProps {
  orderRow: ReactNode;
  order?: Order;
  returnable?: ReturnableLine[];
  existing?: Return;
  onSaved?: (saved: Return) => void;
  onCancel?: () => void;
}

const ReturnFields = ({
  orderRow,
  order,
  returnable,
  existing,
  onSaved,
  onCancel,
}: FieldsProps) => {
  const { t } = useTranslation('retail');
  const refresh = useReturnRefresh();
  const [missing, setMissing] = useState('');

  const defaults: ReturnValues = {
    refundMethod: existing?.refundMethod ?? refundOf(order),
    note: existing?.note ?? '',
    lines: lineValuesOf(returnable ?? [], existing),
  };

  const form = useForm<ReturnValues>({ defaultValues: defaults });

  const onSuccess = (saved: Return) => {
    refresh();
    onSaved?.(saved);
  };

  const create = useMutation(orpc.returns.create.mutationOptions({ onSuccess }));
  const update = useMutation(orpc.returns.update.mutationOptions({ onSuccess }));
  const { error, isPending } = existing ? update : create;

  const save = form.handleSubmit((values) => {
    const lines = linesInput(values.lines);

    if (!order) return setMissing(t('pick-paid-order', 'Pick a paid order'));

    if (lines.length === 0)
      return setMissing(t('return-nothing', 'Say how much of a line comes back'));

    setMissing('');

    const input = { refundMethod: values.refundMethod, note: values.note, lines };

    if (existing) update.mutate({ id: existing.id, ...input });
    else create.mutate({ orderId: order.id, ...input });
  });

  return (
    <form className="flex min-h-0 flex-1 flex-col" onSubmit={(event) => void save(event)}>
      <PanelFormLayout
        onCancel={onCancel ?? (() => form.reset(defaults))}
        saving={isPending}
        saveLabel={existing ? t('save', 'Save') : t('request-return', 'Request return')}
      >
        {orderRow}
        <RefundRow control={form.control} order={order} />
        <PanelFormRow label={t('note', 'Note')} icon={IconNote} htmlFor="return-note">
          <Textarea id="return-note" {...form.register('note')} />
        </PanelFormRow>
        {returnable && <ReturnLinesEditor control={form.control} returnable={returnable} />}
        {(missing || error) && (
          <p role="alert" className="text-xs text-destructive">
            {missing || error?.message}
          </p>
        )}
      </PanelFormLayout>
    </form>
  );
};

export const ReturnForm = ({
  orderId: given,
  existing,
  onSaved,
  onCancel,
}: {
  orderId?: string;
  existing?: Return;
  onSaved?: (saved: Return) => void;
  onCancel?: () => void;
}) => {
  const { t } = useTranslation('retail');
  const [orderId, setOrderId] = useState(existing?.orderId ?? given ?? '');

  const order = useQuery({
    ...orpc.orders.get.queryOptions({ input: { id: orderId } }),
    enabled: orderId !== '',
  });

  const returnable = useReturnable(orderId, existing?.id);
  const loading = orderId !== '' && (order.isPending || returnable.isPending);

  const orderRow = (
    <PanelFormRow label={t('order', 'Order')} icon={IconReceipt} htmlFor="return-order" required>
      {existing ? (
        <span className="px-2 text-xs">{existing.orderNumber}</span>
      ) : (
        <OrderPicker id="return-order" number={order.data?.number} onPick={setOrderId} />
      )}
    </PanelFormRow>
  );

  if (loading) return <Spinner area="lg" />;

  return (
    <ReturnFields
      key={orderId}
      orderRow={orderRow}
      order={order.data}
      returnable={returnable.data}
      existing={existing}
      onSaved={onSaved}
      onCancel={onCancel}
    />
  );
};
