import {
  IconCalendarDollar,
  IconCash,
  IconCircleDot,
  IconGavel,
  IconMessage,
} from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import {
  Input,
  PanelField,
  PanelFormLayout,
  PanelFormRow,
  PanelSection,
  Textarea,
  ToggleGroup,
  useMoney,
} from 'erxes-ui';
import { useState } from 'react';
import { type Control, Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { CURRENCY } from '@/purchases/usePurchaseOrders.ts';
import { orpc } from '~/orpc.ts';
import { TermsSelect } from './StoreForm.tsx';
import {
  type B2bStore,
  majorOf,
  minorOf,
  type StoreStatus,
  StoreStatusBadge,
  useTermsText,
} from './useB2b.tsx';
import { useB2bRefresh } from './useB2bSteps.ts';

type Decision = 'approve' | 'credit' | 'reject' | 'block';

const DECISIONS: Record<StoreStatus, Decision[]> = {
  pending: ['approve', 'reject'],
  active: ['credit', 'block'],
  blocked: ['approve'],
  rejected: ['approve'],
};

const DECISION_TEXT: Record<Decision, { key: string; label: string }> = {
  approve: { key: 'approve', label: 'Approve' },
  credit: { key: 'change-credit', label: 'Change credit' },
  reject: { key: 'reject', label: 'Reject' },
  block: { key: 'block', label: 'Block' },
};

interface DecisionValues {
  creditLimit: number | '';
  creditDays: string;
  note: string;
}

const Standing = ({ store }: { store: B2bStore }) => {
  const { t } = useTranslation('retail');
  const money = useMoney();
  const terms = useTermsText();

  return (
    <PanelSection title={t('credit', 'Credit')}>
      <PanelField label={t('status', 'Status')} icon={IconCircleDot}>
        <span className="px-2">
          <StoreStatusBadge status={store.status} />
        </span>
      </PanelField>
      <PanelField label={t('requested-credit', 'Requested credit')} icon={IconCash}>
        <span className="px-2 text-xs tabular-nums">
          {money(store.requestedCreditLimit, CURRENCY)}
        </span>
      </PanelField>
      <PanelField label={t('credit-limit', 'Credit limit')} icon={IconCash}>
        <span className="px-2 text-xs tabular-nums">
          {money(store.creditLimit, CURRENCY)} · {terms(store.creditDays)}
        </span>
      </PanelField>
    </PanelSection>
  );
};

const ReasonRow = ({ control }: { control: Control<DecisionValues> }) => {
  const { t } = useTranslation('retail');

  return (
    <Controller
      control={control}
      name="note"
      rules={{ validate: (note) => note.trim() !== '' }}
      render={({ field, fieldState }) => (
        <PanelFormRow
          label={t('reason', 'Reason')}
          icon={IconMessage}
          required
          htmlFor="decision-reason"
          error={fieldState.error ? t('required', 'Required') : undefined}
        >
          <Textarea id="decision-reason" {...field} />
        </PanelFormRow>
      )}
    />
  );
};

const CreditRows = ({ control }: { control: Control<DecisionValues> }) => {
  const { t } = useTranslation('retail');

  return (
    <>
      <Controller
        control={control}
        name="creditLimit"
        render={({ field }) => (
          <PanelFormRow
            label={t('credit-limit', 'Credit limit')}
            icon={IconCash}
            htmlFor="decision-limit"
            hint={t('credit-limit-hint', '0 sells for cash on delivery only')}
          >
            <Input.Number
              id="decision-limit"
              min={0}
              scale={2}
              value={field.value === '' ? undefined : field.value}
              onChange={(next) => field.onChange(next ?? '')}
            />
          </PanelFormRow>
        )}
      />
      <Controller
        control={control}
        name="creditDays"
        render={({ field }) => (
          <PanelFormRow
            label={t('terms', 'Terms')}
            icon={IconCalendarDollar}
            htmlFor="decision-terms"
          >
            <TermsSelect id="decision-terms" value={field.value} onChange={field.onChange} />
          </PanelFormRow>
        )}
      />
    </>
  );
};

export const DecisionForm = ({ store }: { store: B2bStore }) => {
  const { t } = useTranslation('retail');
  const refresh = useB2bRefresh();
  const choices = DECISIONS[store.status];
  const [decision, setDecision] = useState<Decision>(choices[0] ?? 'approve');
  const withReason = decision === 'reject' || decision === 'block';

  const form = useForm<DecisionValues>({
    defaultValues: {
      creditLimit: majorOf(
        store.status === 'pending' ? store.requestedCreditLimit : store.creditLimit,
      ),
      creditDays: String(store.creditDays),
      note: '',
    },
  });

  const options = { onSuccess: () => refresh() };
  const approve = useMutation(orpc.b2bStores.approve.mutationOptions(options));
  const setCredit = useMutation(orpc.b2bStores.setCredit.mutationOptions(options));
  const reject = useMutation(orpc.b2bStores.reject.mutationOptions(options));
  const block = useMutation(orpc.b2bStores.block.mutationOptions(options));
  const running = { approve, credit: setCredit, reject, block }[decision];

  const save = form.handleSubmit(({ creditLimit, creditDays, note }) => {
    const credit = {
      id: store.id,
      creditLimit: minorOf(creditLimit),
      creditDays: Number(creditDays),
    };

    if (decision === 'approve') approve.mutate(credit);
    else if (decision === 'credit') setCredit.mutate(credit);
    else if (decision === 'reject') reject.mutate({ id: store.id, note });
    else block.mutate({ id: store.id, note });
  });

  return (
    <form className="flex min-h-0 flex-1 flex-col" onSubmit={(event) => void save(event)}>
      <PanelFormLayout
        onCancel={() => form.reset()}
        saving={running.isPending}
        saveLabel={t(DECISION_TEXT[decision].key, DECISION_TEXT[decision].label)}
      >
        <Standing store={store} />
        {choices.length > 1 && (
          <PanelFormRow label={t('decision', 'Decision')} icon={IconGavel}>
            <ToggleGroup
              variant="outline"
              size="sm"
              value={[decision]}
              onValueChange={([next]) => {
                const picked = choices.find((choice) => choice === next);

                if (picked) setDecision(picked);
              }}
            >
              {choices.map((choice) => (
                <ToggleGroup.Item key={choice} value={choice}>
                  {t(DECISION_TEXT[choice].key, DECISION_TEXT[choice].label)}
                </ToggleGroup.Item>
              ))}
            </ToggleGroup>
          </PanelFormRow>
        )}
        {withReason ? <ReasonRow control={form.control} /> : <CreditRows control={form.control} />}
        {running.error && (
          <p role="alert" className="text-xs text-destructive">
            {running.error.message}
          </p>
        )}
      </PanelFormLayout>
    </form>
  );
};
