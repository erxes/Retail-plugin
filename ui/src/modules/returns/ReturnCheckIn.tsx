import { IconPackageImport } from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import { PanelFormLayout, PanelSection, Spinner, type TRecordSlotProps } from 'erxes-ui';
import { type Control, Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { DetailScroll } from '~/components/DetailScroll.tsx';
import { FormError } from '~/components/FormError.tsx';
import { ProductName, useProductsNamed } from '~/components/products.tsx';
import { QuantityInput, useQuantityText } from '~/components/quantity.tsx';
import { orpc } from '~/orpc.ts';
import { type Return, useReturn, useReturnRefresh } from './useReturns.ts';
import { LoadError } from '~/components/LoadError.tsx';

interface CountedValues {
  lines: { lineId: string; restocked: number | ''; damaged: number | ''; missing: number | '' }[];
}

const numberOf = (value: number | '') => (value === '' ? 0 : value);

/** One line of the return: how much of it is fit, broken, or not there. */
const CountLine = ({
  control,
  index,
  line,
}: {
  control: Control<CountedValues>;
  index: number;
  line: Return['lines'][number];
}) => {
  const { t } = useTranslation('retail');
  const quantityText = useQuantityText();
  const { byId, loading } = useProductsNamed([line.productId]);
  const product = byId.get(line.productId);

  const counts = [
    { field: 'restocked', label: t('for-sale', 'For sale') },
    { field: 'damaged', label: t('damaged', 'Damaged') },
    { field: 'missing', label: t('missing', 'Missing') },
  ] as const;

  return (
    <li className="flex flex-col gap-2 rounded-lg border p-2">
      <span className="flex items-start justify-between gap-2">
        <ProductName name={product?.name} code={product?.code} loading={loading} />
        <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
          {quantityText(line.quantity, product ?? { unit: 'pcs', packSize: null })}
        </span>
      </span>
      {counts.map(({ field, label }) => (
        <span key={field} className="flex items-center gap-2">
          <span className="w-20 shrink-0 text-xs text-muted-foreground">{label}</span>
          <Controller
            control={control}
            name={`lines.${index}.${field}`}
            render={({ field: input }) => (
              <QuantityInput
                // Boxes and pieces are told apart once the product is known.
                key={product?.id}
                value={input.value}
                onChange={input.onChange}
                counted={product}
                label={label}
              />
            )}
          />
        </span>
      ))}
    </li>
  );
};

/**
 * A keeper counts a settled return's goods in: what is fit goes back on sale, damaged or missing
 * stays out with why. Until then the goods are on their way back and nobody sells them.
 */
const CheckInForm = ({ value }: { value: Return }) => {
  const { t } = useTranslation('retail');
  const refresh = useReturnRefresh();

  const form = useForm<CountedValues>({
    defaultValues: {
      lines: value.lines.map((line) => ({
        lineId: line.id,
        restocked: line.restock ? line.quantity : 0,
        damaged: line.restock ? 0 : line.quantity,
        missing: 0,
      })),
    },
  });

  const checkIn = useMutation(orpc.returns.checkIn.mutationOptions({ onSuccess: refresh }));

  const save = form.handleSubmit(({ lines }) =>
    checkIn.mutate({
      id: value.id,
      lines: lines.map((line) => ({
        lineId: line.lineId,
        restocked: numberOf(line.restocked),
        damaged: numberOf(line.damaged),
        missing: numberOf(line.missing),
      })),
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
        saving={checkIn.isPending}
        saveLabel={t('count-in', 'Count goods in')}
      >
        <PanelSection title={t('counted-in', 'Counted in')} icon={IconPackageImport}>
          <ul className="flex flex-col gap-2">
            {value.lines.map((line, index) => (
              <CountLine key={line.id} control={form.control} index={index} line={line} />
            ))}
          </ul>
        </PanelSection>
        <FormError error={checkIn.error} />
      </PanelFormLayout>
    </form>
  );
};

export const ReturnCheckIn = ({ contentId }: TRecordSlotProps) => {
  const { t } = useTranslation('retail');
  const found = useReturn(contentId);

  if (found.isPending) return <Spinner area="lg" />;

  if (!found.data) return found.error ? <LoadError error={found.error} className="p-3" /> : null;

  if (found.data.status !== 'received' || found.data.checkedAt)
    return (
      <DetailScroll>
        <p className="p-3 text-xs text-muted-foreground">
          {found.data.checkedAt
            ? t('counted-in-already', 'Counted in already')
            : t('check-in-after', 'Goods are counted in once the return is settled')}
        </p>
      </DetailScroll>
    );

  return <CheckInForm key={found.data.updatedAt.toISOString()} value={found.data} />;
};
