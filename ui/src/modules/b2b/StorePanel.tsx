import { memberQueries } from '@erxes/core-contract/client';
import { contactSearchQueries } from '@/contacts/contactQueries.ts';
import { IconCash, IconCircleDot, IconGavel, IconTrash, IconUserCheck } from '@tabler/icons-react';
import {
  Button,
  CompaniesInline,
  MemberInline,
  PanelField,
  PanelSection,
  Skeleton,
  Spinner,
  type TRecordDraftProps,
  type TRecordSlotProps,
  useFormat,
  useMoney,
} from 'erxes-ui';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { PERMISSIONS } from '@retail/api/permissions';
import { CURRENCY } from '@/purchases/usePurchaseOrders.ts';
import { useCan } from '~/components/useCan.ts';
import { DecisionForm } from './DecisionForm.tsx';
import { StoreForm } from './StoreForm.tsx';
import { type B2bStore, StoreStatusBadge, useStore, useTermsText } from './useB2b.tsx';
import { useB2bSteps } from './useB2bSteps.ts';

export const StoreNew = ({ onCreated, onCancel }: TRecordDraftProps) => (
  <StoreForm onSaved={(store) => onCreated(store.id)} onCancel={onCancel} />
);

export const StoreTitle = ({ contentId }: TRecordSlotProps) => {
  const store = useStore(contentId);

  if (store.isPending) return <Skeleton className="h-4 w-32" />;

  if (!store.data) return <span className="truncate">{store.error?.message}</span>;

  return (
    <span className="truncate">
      <CompaniesInline companyIds={[store.data.companyId]} contacts={contactSearchQueries} />
    </span>
  );
};

const Account = ({ store }: { store: B2bStore }) => {
  const { t } = useTranslation('retail');
  const { dateTime } = useFormat();
  const money = useMoney();
  const terms = useTermsText();

  return (
    <PanelSection title={t('b2b-account', 'B2B account')}>
      <PanelField label={t('status', 'Status')} icon={IconCircleDot}>
        <span className="px-2">
          <StoreStatusBadge status={store.status} />
        </span>
      </PanelField>
      <PanelField label={t('credit-limit', 'Credit limit')} icon={IconCash}>
        <span className="px-2 text-xs tabular-nums">
          {money(store.creditLimit, CURRENCY)} · {terms(store.creditDays)}
        </span>
      </PanelField>
      {store.decidedBy && store.decidedAt && (
        <PanelField label={t('decided-by', 'Decided by')} icon={IconUserCheck}>
          <span className="flex items-center gap-2 px-2 text-xs">
            <MemberInline memberId={store.decidedBy} members={memberQueries} />
            <span className="text-muted-foreground">{dateTime(store.decidedAt)}</span>
          </span>
        </PanelField>
      )}
    </PanelSection>
  );
};

const useLoaded = (id: string): { store?: B2bStore; fallback: ReactNode } => {
  const store = useStore(id);

  if (store.isPending) return { fallback: <Spinner area="lg" /> };

  if (store.isError)
    return {
      fallback: (
        <p role="alert" className="p-3 text-xs text-destructive">
          {store.error.message}
        </p>
      ),
    };

  return { store: store.data, fallback: null };
};

export const StoreDetail = ({ contentId }: TRecordSlotProps) => {
  const { store, fallback } = useLoaded(contentId);

  if (!store) return fallback;

  return (
    <StoreForm
      key={store.updatedAt.toISOString()}
      store={store}
      before={<Account store={store} />}
    />
  );
};

export const StoreDecision = ({ contentId }: TRecordSlotProps) => {
  const { store, fallback } = useLoaded(contentId);

  if (!store) return fallback;

  return <DecisionForm key={store.updatedAt.toISOString()} store={store} />;
};

export const StoreActions = ({ contentId }: TRecordSlotProps) => {
  const { t } = useTranslation('retail');
  const can = useCan();
  const store = useStore(contentId);
  const steps = useB2bSteps();
  const status = store.data?.status;

  if (!status) return null;

  return (
    <>
      {status === 'pending' && can(PERMISSIONS.b2bApprove) && (
        <Button size="sm" onClick={() => steps.decide(contentId)}>
          <IconGavel />
          {t('decide', 'Decide')}
        </Button>
      )}
      {(status === 'pending' || status === 'rejected') && can(PERMISSIONS.b2bManage) && (
        <Button
          size="icon"
          variant="ghost"
          aria-label={t('delete', 'Delete')}
          disabled={steps.pending}
          onClick={() => steps.removeStore(contentId)}
        >
          <IconTrash />
        </Button>
      )}
    </>
  );
};
