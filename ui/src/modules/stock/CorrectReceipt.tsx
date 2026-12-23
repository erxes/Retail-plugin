import { memberQueries } from '@erxes/core-contract/client';
import { IconNote } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Input,
  MemberInline,
  PanelFormLayout,
  PanelFormRow,
  PanelSection,
  Spinner,
  type TRecordSlotProps,
  useFormat,
} from 'erxes-ui';
import { type Control, Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { PERMISSIONS } from '@retail/api/permissions';
import { DetailScroll } from '~/components/DetailScroll.tsx';
import { FormError } from '~/components/FormError.tsx';
import { ProductName, useProductsNamed } from '~/components/products.tsx';
import { QuantityInput, useQuantityText } from '~/components/quantity.tsx';
import { useCan } from '~/components/useCan.ts';
import { orpc } from '~/orpc.ts';
import { type StockDocument, useStockDocument } from './useStockDocuments.ts';

interface CorrectValues {
  reason: string;
  lines: { productId: string; lotNumber: string | null; quantity: number | '' }[];
}

/** Each line of a receipt as its corrections leave it. */
const standing = (receipt: StockDocument, corrections: StockDocument[]) => {
  const now = new Map(
    receipt.lines.map((line) => [`${line.productId}/${line.lotNumber ?? ''}`, line.quantity]),
  );

  for (const correction of corrections)
    for (const line of correction.lines) {
      const key = `${line.productId}/${line.lotNumber ?? ''}`;

      now.set(key, (now.get(key) ?? 0) + line.quantity);
    }

  return now;
};

/** One product a correction changed, and by how much. */
const CorrectedLine = ({ line }: { line: StockDocument['lines'][number] }) => {
  const quantityText = useQuantityText();
  const { byId, loading } = useProductsNamed([line.productId]);
  const product = byId.get(line.productId);

  return (
    <span className="flex items-start justify-between gap-2">
      <ProductName name={product?.name} code={product?.code} loading={loading} />
      <span className="shrink-0 tabular-nums">
        {line.quantity > 0 && '+'}
        {quantityText(line.quantity, product ?? { unit: 'pcs', packSize: null })}
      </span>
    </span>
  );
};

/** The corrections posted to a receipt: their number, why, who, when and what they changed. */
const CorrectionsList = ({ corrections }: { corrections: StockDocument[] }) => {
  const { t } = useTranslation('retail');
  const { date } = useFormat();

  if (corrections.length === 0) return null;

  return (
    <PanelSection title={t('corrections', 'Corrections')}>
      <ul className="flex flex-col divide-y text-xs">
        {corrections.map((correction) => (
          <li key={correction.id} className="flex flex-col gap-1 py-2">
            <span className="flex items-center gap-2">
              <span className="font-medium">{correction.number}</span>
              <span className="text-muted-foreground">
                {correction.postedAt ? date(correction.postedAt, 'Pp') : ''}
              </span>
              <MemberInline memberId={correction.createdBy} members={memberQueries} size="sm" />
            </span>
            <span className="text-muted-foreground">{correction.note}</span>
            {correction.lines.map((line) => (
              <CorrectedLine key={line.id} line={line} />
            ))}
          </li>
        ))}
      </ul>
    </PanelSection>
  );
};

/** Each line of the receipt, typed as it should have been. */
const CorrectLines = ({
  control,
  receipt,
}: {
  control: Control<CorrectValues>;
  receipt: StockDocument;
}) => {
  const { t } = useTranslation('retail');
  const { byId, loading } = useProductsNamed(receipt.lines.map((line) => line.productId));

  return (
    <PanelSection title={t('should-have-been', 'What it should have been')}>
      <ul className="flex flex-col gap-2">
        {receipt.lines.map((line, index) => {
          const product = byId.get(line.productId);

          return (
            <li key={line.id} className="flex flex-col gap-2 rounded-lg border p-2 text-xs">
              <ProductName name={product?.name} code={product?.code} loading={loading} />
              {line.lotNumber && <span className="text-muted-foreground">{line.lotNumber}</span>}
              <Controller
                control={control}
                name={`lines.${index}.quantity`}
                render={({ field }) => (
                  <QuantityInput
                    // Boxes and pieces are told apart once the product is known.
                    key={product?.id}
                    value={field.value}
                    onChange={field.onChange}
                    counted={product}
                    label={t('quantity', 'Quantity')}
                  />
                )}
              />
            </li>
          );
        })}
      </ul>
    </PanelSection>
  );
};

const CorrectForm = ({
  receipt,
  corrections,
}: {
  receipt: StockDocument;
  corrections: StockDocument[];
}) => {
  const { t } = useTranslation('retail');
  const queryClient = useQueryClient();
  const now = standing(receipt, corrections);

  const form = useForm<CorrectValues>({
    defaultValues: {
      reason: '',
      lines: receipt.lines.map((line) => ({
        productId: line.productId,
        lotNumber: line.lotNumber,
        quantity: now.get(`${line.productId}/${line.lotNumber ?? ''}`) ?? line.quantity,
      })),
    },
  });

  const correct = useMutation(
    orpc.stockDocuments.correct.mutationOptions({
      onSuccess: () => {
        void queryClient.invalidateQueries({ queryKey: orpc.stockDocuments.key() });
        void queryClient.invalidateQueries({ queryKey: orpc.stock.key() });
        form.reset();
      },
    }),
  );

  const save = form.handleSubmit(({ reason, lines }) =>
    correct.mutate({
      id: receipt.id,
      reason,
      lines: lines.map((line) => ({ ...line, quantity: line.quantity === '' ? 0 : line.quantity })),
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
        saving={correct.isPending}
        saveLabel={t('correct', 'Set right')}
      >
        <CorrectLines control={form.control} receipt={receipt} />
        <PanelFormRow
          label={t('reason', 'Reason')}
          icon={IconNote}
          required
          htmlFor="correct-reason"
        >
          <Input id="correct-reason" {...form.register('reason', { required: true })} />
        </PanelFormRow>
        <FormError error={correct.error} />
      </PanelFormLayout>
    </form>
  );
};

/**
 * A posted receipt set right: it stays as posted, and a correction of its own (number, reason,
 * who and when) changes each line to what it should have been. Sold or held goods stay.
 */
export const CorrectReceipt = ({ contentId }: TRecordSlotProps) => {
  const { t } = useTranslation('retail');
  const receipt = useStockDocument(contentId);

  const corrections = useQuery(
    orpc.stockDocuments.corrections.queryOptions({ input: { id: contentId } }),
  );

  const posts = useCan()(PERMISSIONS.stockPost);

  if (receipt.isPending || corrections.isPending) return <Spinner area="lg" />;

  if (!receipt.data || !corrections.data)
    return (
      <p className="p-3 text-xs text-destructive">
        {(receipt.error ?? corrections.error)?.message}
      </p>
    );

  if (receipt.data.kind !== 'receipt' || receipt.data.status !== 'posted')
    return (
      <DetailScroll>
        <p className="p-3 text-xs text-muted-foreground">
          {t('correct-receipts-only', 'A posted receipt is set right here')}
        </p>
      </DetailScroll>
    );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <CorrectionsList corrections={corrections.data.items} />
      {posts && (
        <CorrectForm
          key={corrections.data.items.length}
          receipt={receipt.data}
          corrections={corrections.data.items}
        />
      )}
    </div>
  );
};
