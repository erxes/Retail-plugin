import { IconCash, IconPackageOff } from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import {
  amountStep,
  fromAmountInput,
  Input,
  PanelFormLayout,
  PanelFormRow,
  PanelSection,
  ProductsInline,
  Select,
} from 'erxes-ui';
import { type Control, Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { productQueries } from '@/products/productQueries.ts';
import { RETURN_REASONS, type ReturnReason, useReturnLabels } from '@/returns/useReturns.ts';
import { orpc } from '~/orpc.ts';
import { CURRENCY } from '~/components/currency.ts';
import { type Order, useSellingRefresh } from './useOrders.ts';

interface DeliverValues {
  collected: string;
  refused: { lineId: string; quantity: number | ''; reason: ReturnReason }[];
}

const RefusedRow = ({
  control,
  order,
  index,
}: {
  control: Control<DeliverValues>;
  order: Order;
  index: number;
}) => {
  const { t } = useTranslation('retail');
  const { reasons } = useReturnLabels();
  const line = order.lines[index];

  if (!line) return null;

  return (
    <div className="flex items-center gap-2 text-xs">
      <ProductsInline
        productIds={[line.productId]}
        productQueries={productQueries}
        className="min-w-0 flex-1"
      />
      <Controller
        control={control}
        name={`refused.${index}.quantity`}
        render={({ field }) => (
          <Input.Number
            scale={3}
            aria-label={t('refused-quantity', 'Refused')}
            className="w-20 text-right"
            value={field.value === '' ? undefined : field.value}
            onChange={(next) => field.onChange(next ?? '')}
          />
        )}
      />
      <Controller
        control={control}
        name={`refused.${index}.reason`}
        render={({ field }) => (
          <Select
            value={field.value}
            onValueChange={(next) =>
              field.onChange(RETURN_REASONS.find((one) => one === next) ?? 'other')
            }
          >
            <Select.Trigger className="w-32" aria-label={t('reason', 'Reason')}>
              <Select.Value>{reasons[field.value]}</Select.Value>
            </Select.Trigger>
            <Select.Content>
              {RETURN_REASONS.map((reason) => (
                <Select.Item key={reason} value={reason}>
                  {reasons[reason]}
                </Select.Item>
              ))}
            </Select.Content>
          </Select>
        )}
      />
    </div>
  );
};

/**
 * Delivering a shipped order: the cash the shop paid (it pays its debt back) and the goods it
 * refused (they come back to stock). A transfer only arrives.
 */
export const DeliverForm = ({ order }: { order: Order }) => {
  const { t } = useTranslation('retail');
  const refresh = useSellingRefresh();
  const sale = order.kind !== 'transfer';

  const form = useForm<DeliverValues>({
    defaultValues: {
      collected: '',
      refused: order.lines.map((line) => ({ lineId: line.id, quantity: '', reason: 'unwanted' })),
    },
  });

  const deliver = useMutation(orpc.orders.deliver.mutationOptions({ onSuccess: refresh }));

  const save = form.handleSubmit(({ collected, refused }) =>
    deliver.mutate({
      id: order.id,
      collected: sale && collected !== '' ? fromAmountInput(collected, CURRENCY) : undefined,
      refused: refused
        .filter((line) => Number(line.quantity) > 0)
        .map((line) => ({ ...line, quantity: Number(line.quantity) })),
    }),
  );

  return (
    <form className="flex min-h-0 flex-1 flex-col" onSubmit={(event) => void save(event)}>
      <PanelFormLayout
        onCancel={() => form.reset()}
        saving={deliver.isPending}
        saveLabel={t('deliver', 'Delivered')}
      >
        {sale && (
          <PanelFormRow
            label={t('collected', 'Cash taken')}
            icon={IconCash}
            htmlFor="deliver-collected"
            hint={t('collected-hint', 'It pays the shop’s debt back, the oldest first.')}
          >
            <Input
              id="deliver-collected"
              type="number"
              min={0}
              step={amountStep(CURRENCY)}
              className="text-right"
              {...form.register('collected')}
            />
          </PanelFormRow>
        )}
        {sale && (
          <PanelSection title={t('refused-lines', 'Refused at the door')} icon={IconPackageOff}>
            <div className="flex flex-col gap-2">
              {order.lines.map((line, index) => (
                <RefusedRow key={line.id} control={form.control} order={order} index={index} />
              ))}
            </div>
          </PanelSection>
        )}
        {deliver.error && (
          <p role="alert" className="text-xs text-destructive">
            {deliver.error.message}
          </p>
        )}
      </PanelFormLayout>
    </form>
  );
};
