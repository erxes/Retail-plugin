import { unitQueries } from '@erxes/core-contract/client';
import {
  type Icon,
  IconBuildingStore,
  IconCalendar,
  IconCategory,
  IconNote,
  IconTruckDelivery,
} from '@tabler/icons-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  DatePicker,
  PanelFormLayout,
  PanelFormRow,
  Select,
  SelectBranches,
  Textarea,
} from 'erxes-ui';
import { useState } from 'react';
import { type Control, Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import {
  LinesEditor,
  linesInput,
  type QuantityRule,
  useLinesForm,
} from '~/components/LinesEditor.tsx';
import { orpc } from '~/orpc.ts';
import { KIND_INFO, STOCK_KINDS, type StockKind } from './kinds.ts';
import type { StockDocument } from './useStockDocuments.ts';

interface DocumentValues {
  branchId: string;
  toBranchId: string;
  documentDate: Date;
  note: string;
}

const defaultsOf = (document?: StockDocument): DocumentValues => ({
  branchId: document?.branchId ?? '',
  toBranchId: document?.toBranchId ?? '',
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
};

const inputOf = (
  kind: StockKind,
  values: DocumentValues,
  lines: ReturnType<typeof linesInput>,
) => ({
  ...values,
  toBranchId: kind === 'transfer' ? values.toBranchId || null : null,
  lines: lines.map((line) => ({
    ...line,
    unitCost: withCost(kind) ? line.unitCost : 0,
    lotNumber: withLot(kind) ? line.lotNumber : null,
    expiresAt: withLot(kind) ? line.expiresAt : null,
  })),
});

const pickedId = (value: string | string[] | undefined) => (typeof value === 'string' ? value : '');

const KindRow = ({ kind, onChange }: { kind: StockKind; onChange: (kind: StockKind) => void }) => {
  const { t } = useTranslation('retail');

  return (
    <PanelFormRow label={t('kind', 'Kind')} icon={IconCategory} htmlFor="stock-kind">
      <Select<StockKind> value={kind} onValueChange={(value) => value && onChange(value)}>
        <Select.Trigger id="stock-kind" variant="bordered">
          <Select.Value />
        </Select.Trigger>
        <Select.Content>
          {STOCK_KINDS.map((one) => (
            <Select.Item key={one} value={one}>
              {t(KIND_INFO[one].key, KIND_INFO[one].label)}
            </Select.Item>
          ))}
        </Select.Content>
      </Select>
    </PanelFormRow>
  );
};

const BranchRow = ({
  name,
  label,
  icon,
  control,
  invalid,
}: {
  name: 'branchId' | 'toBranchId';
  label: string;
  icon: Icon;
  control: Control<DocumentValues>;
  invalid: boolean;
}) => {
  const { t } = useTranslation('retail');

  return (
    <PanelFormRow
      label={label}
      icon={icon}
      required
      error={invalid ? t('required', 'Required') : undefined}
    >
      <Controller
        control={control}
        name={name}
        rules={{ required: true }}
        render={({ field }) => (
          <SelectBranches.Field
            units={unitQueries}
            value={field.value}
            onValueChange={(value) => field.onChange(pickedId(value))}
            placeholder={t('pick-branch', 'Pick a branch')}
          />
        )}
      />
    </PanelFormRow>
  );
};

const DateRow = ({ control }: { control: Control<DocumentValues> }) => {
  const { t } = useTranslation('retail');

  return (
    <PanelFormRow label={t('date', 'Date')} icon={IconCalendar}>
      <Controller
        control={control}
        name="documentDate"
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
  );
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
  const queryClient = useQueryClient();
  const [kind, setKind] = useState<StockKind>(document?.kind ?? 'receipt');
  const form = useForm<DocumentValues>({ defaultValues: defaultsOf(document) });
  const lines = useLinesForm(document?.lines);
  const { errors } = form.formState;

  const onSuccess = (saved: StockDocument) => {
    void queryClient.invalidateQueries({ queryKey: orpc.stockDocuments.key() });
    onSaved?.(saved);
  };

  const create = useMutation(orpc.stockDocuments.create.mutationOptions({ onSuccess }));
  const update = useMutation(orpc.stockDocuments.update.mutationOptions({ onSuccess }));
  const { error, isPending } = document ? update : create;

  const save = form.handleSubmit((values) =>
    lines.handleSubmit((picked) => {
      const input = inputOf(kind, values, linesInput(picked));

      if (document) update.mutate({ id: document.id, ...input });
      else create.mutate({ kind, ...input });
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
        saveLabel={document ? t('save', 'Save') : t('create-document', 'Create document')}
      >
        {!document && <KindRow kind={kind} onChange={setKind} />}
        <BranchRow
          name="branchId"
          label={kind === 'transfer' ? t('from-branch', 'From branch') : t('branch', 'Branch')}
          icon={IconBuildingStore}
          control={form.control}
          invalid={Boolean(errors.branchId)}
        />
        {kind === 'transfer' && (
          <BranchRow
            name="toBranchId"
            label={t('to-branch', 'To branch')}
            icon={IconTruckDelivery}
            control={form.control}
            invalid={Boolean(errors.toBranchId)}
          />
        )}
        <DateRow control={form.control} />
        <PanelFormRow label={t('note', 'Note')} icon={IconNote} htmlFor="stock-note">
          <Textarea id="stock-note" {...form.register('note')} />
        </PanelFormRow>
        <LinesEditor
          form={lines}
          quantityLabel={kind === 'count' ? t('counted', 'Counted') : t('quantity', 'Quantity')}
          quantityRule={QUANTITY_RULES[kind]}
          withCost={withCost(kind)}
          withLot={withLot(kind)}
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
