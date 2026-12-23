import { IconNote } from '@tabler/icons-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { PanelFormLayout, PanelFormRow, Textarea } from 'erxes-ui';
import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { PERMISSIONS } from '@retail/api/permissions';
import { FormError } from '~/components/FormError.tsx';
import {
  LinesEditor,
  linesInput,
  type QuantityRule,
  useLinesForm,
} from '~/components/LinesEditor.tsx';
import { useWorkingPlace } from '~/components/places.tsx';
import { useCan } from '~/components/useCan.ts';
import { orpc } from '~/orpc.ts';
import { DateRow, type DocumentValues, KindRow, PlacesRows, PostBox } from './documentRows.tsx';
import type { StockKind } from './kinds.ts';
import { useDocumentSteps } from './useDocumentSteps.ts';
import type { StockDocument } from './useStockDocuments.ts';

const defaultsOf = (document?: StockDocument, workingPlace?: string): DocumentValues => ({
  branchId: document?.branchId ?? workingPlace ?? '',
  toBranchId: document?.toBranchId ?? '',
  supplierId: document?.supplierId ?? '',
  documentDate: document?.documentDate ?? new Date(),
  note: document?.note ?? '',
});

const withCost = (kind: StockKind) => kind === 'receipt' || kind === 'adjustment';

const withLot = (kind: StockKind) => withCost(kind) || kind === 'count';

const QUANTITY_RULES: Record<StockKind, QuantityRule> = {
  receipt: 'positive',
  issue: 'positive',
  transfer: 'positive',
  adjustment: 'nonZero',
  count: 'zeroOrMore',
  correction: 'nonZero',
};

const inputOf = (
  kind: StockKind,
  values: DocumentValues,
  lines: ReturnType<typeof linesInput>,
) => ({
  ...values,
  toBranchId: kind === 'transfer' ? values.toBranchId || null : null,
  supplierId: kind === 'receipt' ? values.supplierId || null : null,
  lines: lines.map((line) => ({
    ...line,
    unitCost: withCost(kind) ? line.unitCost : 0,
    lotNumber: withLot(kind) ? line.lotNumber : null,
    expiresAt: withLot(kind) ? line.expiresAt : null,
  })),
});

/** Saves a draft, a new one or the one opened. */
const useSaveDraft = (
  document: StockDocument | undefined,
  onSaved: ((document: StockDocument) => void) | undefined,
) => {
  const queryClient = useQueryClient();

  const onSuccess = (saved: StockDocument) => {
    void queryClient.invalidateQueries({ queryKey: orpc.stockDocuments.key() });
    onSaved?.(saved);
  };

  const create = useMutation(orpc.stockDocuments.create.mutationOptions({ onSuccess }));
  const update = useMutation(orpc.stockDocuments.update.mutationOptions({ onSuccess }));
  const { error, isPending } = document ? update : create;

  return {
    error,
    isPending,
    save: (kind: StockKind, input: ReturnType<typeof inputOf>) =>
      document
        ? update.mutateAsync({ id: document.id, ...input })
        : create.mutateAsync({ kind, ...input }),
  };
};

export const DocumentForm = ({
  document,
  onSaved,
  onCancel,
}: {
  document?: StockDocument;
  onSaved?: (document: StockDocument) => void;
  onCancel?: () => void;
}) => {
  const { t } = useTranslation('retail');
  const [kind, setKind] = useState<StockKind>(document?.kind ?? 'receipt');
  // A new document starts where the member works now; switching places later leaves it be.
  const form = useForm<DocumentValues>({ defaultValues: defaultsOf(document, useWorkingPlace()) });
  const lines = useLinesForm(document?.lines);
  const placeId = useWatch({ control: form.control, name: 'branchId' });
  const steps = useDocumentSteps();
  const posts = useCan()(PERMISSIONS.stockPost);
  const { save, error, isPending } = useSaveDraft(document, onSaved);

  /** Saves what is on the screen; posting goes on with it, so what was typed is what counts. */
  const submit = (post: boolean) =>
    form.handleSubmit((values) =>
      lines.handleSubmit((picked) =>
        // A refusal shows under the form, from the mutation.
        save(kind, inputOf(kind, values, linesInput(picked))).then(
          (saved) => post && steps.post(saved.id),
          () => undefined,
        ),
      )(),
    )();

  return (
    <form
      noValidate
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(event) => {
        event.preventDefault();
        void submit(false);
      }}
    >
      <PanelFormLayout
        onCancel={
          onCancel ??
          (() => {
            form.reset();
            lines.reset();
          })
        }
        saving={isPending}
        saveLabel={t('save-draft', 'Save the draft')}
      >
        {!document && <KindRow kind={kind} onChange={setKind} />}
        <PlacesRows kind={kind} control={form.control} />
        <DateRow control={form.control} />
        <PanelFormRow label={t('note', 'Note')} icon={IconNote} htmlFor="stock-note">
          <Textarea id="stock-note" {...form.register('note')} />
        </PanelFormRow>
        <LinesEditor
          form={lines}
          placeId={placeId}
          quantityLabel={kind === 'count' ? t('counted', 'Counted') : t('quantity', 'Quantity')}
          quantityRule={QUANTITY_RULES[kind]}
          withCost={withCost(kind)}
          withLot={withLot(kind)}
        />
        <FormError error={error} />
        {posts && <PostBox pending={isPending || steps.pending} onPost={() => void submit(true)} />}
      </PanelFormLayout>
    </form>
  );
};
