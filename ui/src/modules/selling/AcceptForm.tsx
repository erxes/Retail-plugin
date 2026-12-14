import { ORPCError } from '@orpc/client';
import { IconPackage } from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import { Button, Input, PanelFormLayout, PanelFormRow, ProductsInline, useFormat } from 'erxes-ui';
import { type Control, Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { productQueries } from '@/products/productQueries.ts';
import { orpc } from '~/orpc.ts';
import { type Order, useSellingRefresh } from './useOrders.ts';

const Shortage = z.object({
  lines: z.array(z.object({ lineId: z.string(), free: z.number() })),
});

interface AcceptValues {
  lines: { lineId: string; quantity: number | '' }[];
}

const shortOf = (error: Error | null) =>
  error instanceof ORPCError ? (Shortage.safeParse(error.data).data?.lines ?? []) : [];

const AcceptLine = ({
  control,
  line,
  index,
  free,
}: {
  control: Control<AcceptValues>;
  line: Order['lines'][number];
  index: number;
  free: number | undefined;
}) => {
  const { t } = useTranslation('retail');
  const { number } = useFormat();

  return (
    <Controller
      control={control}
      name={`lines.${index}.quantity`}
      render={({ field }) => (
        <PanelFormRow
          icon={IconPackage}
          label={<ProductsInline productIds={[line.productId]} productQueries={productQueries} />}
          error={
            free === undefined
              ? undefined
              : t('free-only', { free: number(free), defaultValue: 'Only {{free}} free' })
          }
          hint={t('asked', {
            asked: number(line.requestedQuantity),
            defaultValue: 'Asked {{asked}}',
          })}
        >
          <Input.Number
            scale={3}
            aria-label={t('quantity', 'Quantity')}
            className="text-right"
            value={field.value === '' ? undefined : field.value}
            onChange={(next) => field.onChange(next ?? '')}
          />
        </PanelFormRow>
      )}
    />
  );
};

/**
 * The warehouse manager's check of a new order: what each line keeps, 0 dropping it. A line
 * asking more than is free shows what is free, and one click cuts every such line to it.
 */
export const AcceptForm = ({ order }: { order: Order }) => {
  const { t } = useTranslation('retail');
  const refresh = useSellingRefresh();

  const form = useForm<AcceptValues>({
    defaultValues: {
      lines: order.lines.map((line) => ({ lineId: line.id, quantity: line.quantity })),
    },
  });

  const accept = useMutation(orpc.orders.accept.mutationOptions({ onSuccess: refresh }));
  const short = new Map(shortOf(accept.error).map((line) => [line.lineId, line.free]));

  const save = form.handleSubmit(({ lines }) =>
    accept.mutate({
      id: order.id,
      lines: lines.flatMap((line, index) => {
        const quantity = Number(line.quantity) || 0;

        return quantity === order.lines[index]?.quantity ? [] : [{ lineId: line.lineId, quantity }];
      }),
    }),
  );

  const cutToFree = () =>
    order.lines.forEach((line, index) => {
      const free = short.get(line.id);

      if (free !== undefined) form.setValue(`lines.${index}.quantity`, Math.max(0, free));
    });

  return (
    <form className="flex min-h-0 flex-1 flex-col" onSubmit={(event) => void save(event)}>
      <PanelFormLayout
        onCancel={() => form.reset()}
        saving={accept.isPending}
        saveLabel={t('accept', 'Accept')}
      >
        {order.lines.map((line, index) => (
          <AcceptLine
            key={line.id}
            control={form.control}
            line={line}
            index={index}
            free={short.get(line.id)}
          />
        ))}
        {short.size > 0 && (
          <Button type="button" variant="secondary" className="self-start" onClick={cutToFree}>
            {t('cut-to-free', 'Cut short lines to what is free')}
          </Button>
        )}
        {accept.error && (
          <p role="alert" className="text-xs text-destructive">
            {accept.error.message}
          </p>
        )}
      </PanelFormLayout>
    </form>
  );
};
