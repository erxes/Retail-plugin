import {
  IconAlertTriangle,
  IconCalendarDollar,
  IconCash,
  IconCreditCard,
  IconExternalLink,
  IconReceipt,
  IconTrash,
  IconWallet,
} from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import {
  Button,
  PanelField,
  PanelSection,
  Skeleton,
  Spinner,
  toast,
  type TRecordSlotProps,
  useFormat,
  useMoney,
  useOpenRecord,
} from 'erxes-ui';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { PERMISSIONS } from '@retail/api/permissions';
import { useTermsText } from '@/b2b/useB2b.tsx';
import { COMPANY_TYPE } from '@/contacts/useContacts.ts';
import { ORDER_TYPE } from '@/selling/useOrders.ts';
import { PanelActions } from '~/components/PanelActions.tsx';
import { useCan } from '~/components/useCan.ts';
import { useAsk } from '~/components/useAsk.ts';
import { orpc } from '~/orpc.ts';
import { AdjustForm, RepayForm } from './CreditForms.tsx';
import { WaitingTransfers } from './WaitingTransfers.tsx';
import {
  type CreditAccount,
  type CreditMove,
  useCreditAccount,
  useCreditLabels,
  useCreditMoves,
  useCreditRefresh,
} from './useCredit.ts';
import { CURRENCY } from '~/components/currency.ts';
import { LoadError, NotLoaded } from '~/components/LoadError.tsx';

export const AccountTitle = ({ contentId }: TRecordSlotProps) => {
  const account = useCreditAccount(contentId);

  if (account.isPending) return <Skeleton className="h-4 w-32" />;

  if (!account.data) return <NotLoaded />;

  return <span className="truncate">{account.data.primaryName}</span>;
};

const Amount = ({ value, warn }: { value: number; warn?: boolean }) => (
  <span className={`px-2 text-xs tabular-nums ${warn ? 'font-semibold text-destructive' : ''}`}>
    {useMoney()(value, CURRENCY)}
  </span>
);

const Standing = ({ account }: { account: CreditAccount }) => {
  const { t } = useTranslation('retail');
  const terms = useTermsText();

  return (
    <PanelSection title={t('credit', 'On credit')}>
      {account.balance < 0 ? (
        <PanelField label={t('credit-in-favour', 'Their credit')} icon={IconWallet}>
          <Amount value={-account.balance} />
        </PanelField>
      ) : (
        <PanelField label={t('owed', 'Owed')} icon={IconWallet}>
          <Amount value={account.balance} />
        </PanelField>
      )}
      <PanelField label={t('overdue', 'Overdue')} icon={IconAlertTriangle}>
        <Amount value={account.overdue} warn={account.overdue > 0} />
      </PanelField>
      <PanelField label={t('available-credit', 'Available')} icon={IconCreditCard}>
        <Amount value={account.available} warn={account.available < 0} />
      </PanelField>
      <PanelField label={t('credit-limit', 'Credit limit')} icon={IconCash}>
        <Amount value={account.creditLimit} />
      </PanelField>
      <PanelField label={t('terms', 'Terms')} icon={IconCalendarDollar}>
        <span className="px-2 text-xs">{terms(account.creditDays)}</span>
      </PanelField>
    </PanelSection>
  );
};

const useRemoveMove = () => {
  const { t } = useTranslation('retail');
  const { askDelete } = useAsk();
  const refresh = useCreditRefresh();

  const remove = useMutation(
    orpc.credit.removeMove.mutationOptions({
      onSuccess: refresh,
      onError: (error) => toast({ variant: 'destructive', description: error.message }),
    }),
  );

  return (id: string) =>
    askDelete(t('credit-move-delete-confirm', 'Delete this move?'), () => remove.mutate({ id }));
};

const MoveLine = ({ move, onRemove }: { move: CreditMove; onRemove?: () => void }) => {
  const { t } = useTranslation('retail');
  const { reasons, methods } = useCreditLabels();
  const { date } = useFormat();
  const money = useMoney();
  const { open } = useOpenRecord();
  const { orderId } = move;

  return (
    <li className="flex items-center gap-2 py-2">
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate">
          {reasons[move.reason]}
          {move.method && <span className="text-muted-foreground"> · {methods[move.method]}</span>}
          {move.note && <span className="text-muted-foreground"> · {move.note}</span>}
        </span>
        <span className="text-muted-foreground">
          {date(move.occurredAt)}
          {move.dueAt && ` → ${date(move.dueAt)}`}
        </span>
      </span>
      <span className="w-28 shrink-0 text-right font-medium tabular-nums">
        {move.amount > 0 ? '+' : ''}
        {money(move.amount, CURRENCY)}
      </span>
      {orderId && (
        <Button
          variant="ghost"
          size="icon"
          aria-label={t('open-order', 'Open order')}
          onClick={() => open({ contentType: ORDER_TYPE, contentId: orderId })}
        >
          <IconReceipt />
        </Button>
      )}
      {onRemove && (
        <Button variant="ghost" size="icon" aria-label={t('delete', 'Delete')} onClick={onRemove}>
          <IconTrash />
        </Button>
      )}
    </li>
  );
};

const Moves = ({ companyId }: { companyId: string }) => {
  const { t } = useTranslation('retail');
  const canManage = useCan()(PERMISSIONS.creditManage);
  const remove = useRemoveMove();
  const moves = useCreditMoves(companyId);
  const rows = moves.data?.pages.flatMap((page) => page.data) ?? [];

  return (
    <PanelSection title={t('credit-moves', 'Credit moves')}>
      <ul className="flex flex-col divide-y text-xs">
        {rows.map((move) => (
          <MoveLine
            key={move.id}
            move={move}
            onRemove={
              canManage &&
              !move.paymentId &&
              (move.reason === 'repayment' || move.reason === 'adjustment')
                ? () => remove(move.id)
                : undefined
            }
          />
        ))}
      </ul>
      {moves.hasNextPage && (
        <Button variant="ghost" size="sm" onClick={() => void moves.fetchNextPage()}>
          {t('load-more', 'Load more')}
        </Button>
      )}
    </PanelSection>
  );
};

const useLoaded = (companyId: string): { account?: CreditAccount; fallback: ReactNode } => {
  const account = useCreditAccount(companyId);

  if (account.isPending) return { fallback: <Spinner area="lg" /> };

  if (account.isError)
    return {
      fallback: <LoadError error={account.error} className="p-3" />,
    };

  return { account: account.data, fallback: null };
};

export const AccountDetail = ({ contentId }: TRecordSlotProps) => {
  const canManage = useCan()(PERMISSIONS.creditManage);
  const { account, fallback } = useLoaded(contentId);

  if (!account) return fallback;

  if (!canManage)
    return (
      <div className="flex flex-col gap-2 p-2">
        <Standing account={account} />
        <WaitingTransfers companyId={contentId} />
        <Moves companyId={contentId} />
      </div>
    );

  return (
    <RepayForm
      account={account}
      before={
        <>
          <Standing account={account} />
          <WaitingTransfers companyId={contentId} />
        </>
      }
      after={<Moves companyId={contentId} />}
    />
  );
};

export const AccountAdjust = ({ contentId }: TRecordSlotProps) => {
  const { t } = useTranslation('retail');
  const canManage = useCan()(PERMISSIONS.creditManage);
  const { account, fallback } = useLoaded(contentId);

  if (!account) return fallback;

  if (!canManage)
    return (
      <p className="p-3 text-xs text-muted-foreground">
        {t('credit-manage-needed', 'Only a credit controller adjusts debt.')}
      </p>
    );

  return <AdjustForm account={account} />;
};

export const AccountActions = ({ contentId }: TRecordSlotProps) => {
  const { t } = useTranslation('retail');
  const { open } = useOpenRecord();

  return (
    <PanelActions
      actions={[
        {
          value: 'company',
          label: t('open-company', 'Open company'),
          icon: IconExternalLink,
          onSelect: () => open({ contentType: COMPANY_TYPE, contentId }),
        },
      ]}
    />
  );
};
