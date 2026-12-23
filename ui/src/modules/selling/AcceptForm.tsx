import { ORPCError } from '@orpc/client';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Button, PanelFormLayout, PanelSection } from 'erxes-ui';
import { type Control, Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { FormError } from '~/components/FormError.tsx';
import { ProductName } from '~/components/products.tsx';
import { QuantityInput, useQuantityText } from '~/components/quantity.tsx';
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

/** What the place has of each product for this order: free there, its own hold counted back. */
const useOnShelf = (order: Order) => {
  const stock = useQuery(
    orpc.catalog.list.queryOptions({
      input: {
        branchId: order.branchId,
        productIds: [...new Set(order.lines.map((line) => line.productId))],
        limit: Math.max(1, order.lines.length),
      },
    }),
  );

  return new Map(
    (stock.data?.items ?? []).map((item) => [
      item.productId,
      item.free +
        order.lines
          .filter((line) => line.productId === item.productId)
          .reduce((sum, line) => sum + line.quantity, 0),
    ]),
  );
};

const AcceptLine = ({
  control,
  line,
  index,
  free,
  onShelf,
}: {
  control: Control<AcceptValues>;
  line: Order['lines'][number];
  index: number;
  /** What the server said is free, once it refused the line. */
  free: number | undefined;
  onShelf: number | undefined;
}) => {
  const { t } = useTranslation('retail');
  const quantityText = useQuantityText();
  const has = free ?? onShelf;
  const short = has !== undefined && line.quantity > has;

  return (
    <li className="flex flex-col gap-2 rounded-lg border p-2">
      <ProductName name={line.name} code={line.code} />
      <Controller
        control={control}
        name={`lines.${index}.quantity`}
        render={({ field }) => (
          <QuantityInput
            value={field.value}
            onChange={field.onChange}
            counted={line}
            label={t('quantity', 'Quantity')}
            invalid={free !== undefined && Number(field.value) > free}
          />
        )}
      />
      <span className="flex flex-wrap gap-x-3 text-xs text-muted-foreground tabular-nums">
        <span>
          {t('asked', {
            asked: quantityText(line.requestedQuantity, line),
            defaultValue: 'Asked {{asked}}',
          })}
        </span>
        {has !== undefined && (
          <span role={short ? 'alert' : undefined} className={short ? 'text-destructive' : ''}>
            {t('here-free', {
              free: quantityText(Math.max(has, 0), line),
              defaultValue: '{{free}} in stock',
            })}
          </span>
        )}
      </span>
    </li>
  );
};

/**
 * The warehouse manager's check of a new order: what each line keeps, 0 dropping it, beside what
 * is in stock. A line asking more than is free shows it, and one click cuts every such line to it.
 */
export const AcceptForm = ({ order }: { order: Order }) => {
  const { t } = useTranslation('retail');
  const refresh = useSellingRefresh();
  const onShelf = useOnShelf(order);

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
    <form
      noValidate
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(event) => void save(event)}
    >
      <PanelFormLayout
        onCancel={() => form.reset()}
        saving={accept.isPending}
        saveLabel={t('accept', 'Accept')}
      >
        <PanelSection title={t('accept-lines', 'What goes out')}>
          <ul className="flex flex-col gap-2">
            {order.lines.map((line, index) => (
              <AcceptLine
                key={line.id}
                control={form.control}
                line={line}
                index={index}
                free={short.get(line.id)}
                onShelf={onShelf.get(line.productId)}
              />
            ))}
          </ul>
        </PanelSection>
        {short.size > 0 && (
          <Button type="button" variant="secondary" className="self-start" onClick={cutToFree}>
            {t('cut-to-free', 'Cut short lines to what is free')}
          </Button>
        )}
        <FormError error={accept.error} />
      </PanelFormLayout>
    </form>
  );
};
