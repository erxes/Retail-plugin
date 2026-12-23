import { IconPackageImport } from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import { PanelFormLayout, PanelSection } from 'erxes-ui';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { FormError } from '~/components/FormError.tsx';
import { ProductName } from '~/components/products.tsx';
import { QuantityInput, useQuantityText } from '~/components/quantity.tsx';
import { orpc } from '~/orpc.ts';
import { type Order, useSellingRefresh } from './useOrders.ts';

/**
 * A transfer received at its destination: what was counted comes in for sale there, in the lots it
 * left in; less than shipped was lost on the way.
 */
export const ReceiveForm = ({ order }: { order: Order }) => {
  const { t } = useTranslation('retail');
  const quantityText = useQuantityText();
  const refresh = useSellingRefresh();

  const form = useForm<{ lines: { lineId: string; quantity: number | '' }[] }>({
    defaultValues: {
      lines: order.lines.map((line) => ({ lineId: line.id, quantity: line.quantity })),
    },
  });

  const receive = useMutation(orpc.orders.receive.mutationOptions({ onSuccess: refresh }));

  const save = form.handleSubmit(({ lines }) =>
    receive.mutate({
      id: order.id,
      lines: lines.map((line) => ({ lineId: line.lineId, quantity: Number(line.quantity) })),
    }),
  );

  return (
    <form
      noValidate
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(event) => void save(event)}
    >
      <PanelFormLayout
        onCancel={() => form.reset()}
        saving={receive.isPending}
        saveLabel={t('receive-transfer', 'Received')}
      >
        <PanelSection title={t('received-lines', 'Counted in')} icon={IconPackageImport}>
          <ul className="flex flex-col gap-2">
            {order.lines.map((line, index) => (
              <li key={line.id} className="flex flex-col gap-2 rounded-lg border p-2">
                <span className="flex items-start justify-between gap-2">
                  <ProductName name={line.name} code={line.code} />
                  <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                    {t('was-sent', {
                      sent: quantityText(line.quantity, line),
                      defaultValue: 'Sent {{sent}}',
                    })}
                  </span>
                </span>
                <Controller
                  control={form.control}
                  name={`lines.${index}.quantity`}
                  render={({ field }) => (
                    <QuantityInput
                      value={field.value}
                      onChange={field.onChange}
                      counted={line}
                      label={t('received-quantity', 'Received')}
                    />
                  )}
                />
              </li>
            ))}
          </ul>
        </PanelSection>
        <FormError error={receive.error} />
      </PanelFormLayout>
    </form>
  );
};
