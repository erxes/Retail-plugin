import { memberQueries, unitQueries } from '@erxes/core-contract/client';
import {
  IconBuilding,
  IconBuildingStore,
  IconCash,
  IconCircleCheck,
  IconCircleDot,
  IconGift,
  IconNote,
  IconPackageImport,
  IconReceipt,
  IconTrash,
  IconUser,
  IconX,
} from '@tabler/icons-react';
import {
  BranchesInline,
  Button,
  CompaniesInline,
  CustomersInline,
  MemberInline,
  PanelField,
  PanelFormLayout,
  PanelFormRow,
  PanelSection,
  Skeleton,
  Spinner,
  Textarea,
  type TRecordDraftProps,
  type TRecordSlotProps,
  useFormat,
  useOpenRecord,
  useRecordPanel,
} from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PERMISSIONS } from '@retail/api/permissions';
import { contactSearchQueries } from '@/contacts/contactQueries.ts';
import { ORDER_TYPE } from '@/selling/useOrders.ts';
import { DetailScroll } from '~/components/DetailScroll.tsx';
import { useCan } from '~/components/useCan.ts';
import { ReturnForm } from './ReturnForm.tsx';
import { ReturnLinesView } from './ReturnLines.tsx';
import { ReturnStatusBadge } from './status.tsx';
import { REJECT_TAB, type Return, useReturn, useReturnLabels } from './useReturns.ts';
import { useReturnSteps } from './useReturnSteps.ts';

export const ReturnNew = ({ defaults, onCreated, onCancel }: TRecordDraftProps) => (
  <ReturnForm
    orderId={typeof defaults['orderId'] === 'string' ? defaults['orderId'] : undefined}
    onSaved={(saved) => onCreated(saved.id)}
    onCancel={onCancel}
  />
);

export const ReturnTitle = ({ contentId }: TRecordSlotProps) => {
  const found = useReturn(contentId);

  if (found.isPending) return <Skeleton className="h-4 w-32" />;

  if (!found.data) return <span className="truncate">{found.error?.message}</span>;

  return (
    <span className="flex min-w-0 items-center gap-2 truncate">
      <span className="truncate">{found.data.number}</span>
      <ReturnStatusBadge status={found.data.status} />
    </span>
  );
};

const Who = ({ memberId, at }: { memberId: string; at: Date | null }) => {
  const { dateTime } = useFormat();

  return (
    <span className="flex items-center gap-2 px-2 text-xs">
      <MemberInline memberId={memberId} members={memberQueries} />
      {at && dateTime(at)}
    </span>
  );
};

const BuyerFields = ({ value }: { value: Return }) => {
  const { t } = useTranslation('retail');

  return (
    <>
      {value.customerId && (
        <PanelField icon={IconUser} label={t('customer', 'Customer')}>
          <span className="px-2 text-xs">
            <CustomersInline customerIds={[value.customerId]} contacts={contactSearchQueries} />
          </span>
        </PanelField>
      )}
      {value.companyId && (
        <PanelField icon={IconBuilding} label={t('company', 'Company')}>
          <span className="px-2 text-xs">
            <CompaniesInline companyIds={[value.companyId]} contacts={contactSearchQueries} />
          </span>
        </PanelField>
      )}
    </>
  );
};

const ReturnFacts = ({ value }: { value: Return }) => {
  const { t } = useTranslation('retail');
  const { methods } = useReturnLabels();
  const { open } = useOpenRecord();

  return (
    <PanelSection title={t('return', 'Return')}>
      <PanelField icon={IconCircleDot} label={t('status', 'Status')}>
        <span className="px-2">
          <ReturnStatusBadge status={value.status} />
        </span>
      </PanelField>
      <PanelField icon={IconReceipt} label={t('order', 'Order')}>
        <Button
          variant="link"
          size="sm"
          onClick={() => open({ contentType: ORDER_TYPE, contentId: value.orderId })}
        >
          {value.orderNumber}
        </Button>
      </PanelField>
      <PanelField icon={IconBuildingStore} label={t('branch', 'Branch')}>
        <span className="px-2 text-xs">
          <BranchesInline units={unitQueries} branchIds={[value.branchId]} />
        </span>
      </PanelField>
      <BuyerFields value={value} />
      <PanelField icon={IconCash} label={t('refund-to', 'Refund to')}>
        <span className="px-2 text-xs">{methods[value.refundMethod]}</span>
      </PanelField>
      {value.pointsTaken > 0 && (
        <PanelField icon={IconGift} label={t('points-taken-back', 'Points taken back')}>
          <span className="px-2 text-xs tabular-nums">{value.pointsTaken}</span>
        </PanelField>
      )}
      {value.note && (
        <PanelField icon={IconNote} label={t('note', 'Note')}>
          <span className="px-2 text-xs">{value.note}</span>
        </PanelField>
      )}
    </PanelSection>
  );
};

const HistorySection = ({ value }: { value: Return }) => {
  const { t } = useTranslation('retail');
  const rejected = value.status === 'rejected';

  return (
    <PanelSection title={t('history', 'History')}>
      <PanelField icon={IconUser} label={t('requested-by', 'Requested by')}>
        <Who memberId={value.createdBy} at={value.createdAt} />
      </PanelField>
      {value.decidedBy && (
        <PanelField
          icon={rejected ? IconX : IconCircleCheck}
          label={rejected ? t('rejected-by', 'Rejected by') : t('approved-by', 'Approved by')}
        >
          <Who memberId={value.decidedBy} at={value.decidedAt} />
        </PanelField>
      )}
      {value.rejectNote && (
        <PanelField icon={IconNote} label={t('reject-reason', 'Why rejected')}>
          <span className="px-2 text-xs">{value.rejectNote}</span>
        </PanelField>
      )}
      {value.receivedBy && (
        <PanelField icon={IconPackageImport} label={t('received-by', 'Received by')}>
          <Who memberId={value.receivedBy} at={value.receivedAt} />
        </PanelField>
      )}
    </PanelSection>
  );
};

const useLoadedReturn = (contentId: string) => {
  const found = useReturn(contentId);

  if (found.isPending) return { view: <Spinner area="lg" /> };

  if (found.isError)
    return {
      view: (
        <p role="alert" className="p-3 text-xs text-destructive">
          {found.error.message}
        </p>
      ),
    };

  return { value: found.data };
};

export const ReturnDetail = ({ contentId }: TRecordSlotProps) => {
  const { value, view } = useLoadedReturn(contentId);
  const canSell = useCan()(PERMISSIONS.orderSell);

  if (!value) return view;

  if (value.status === 'requested' && canSell)
    return <ReturnForm key={value.updatedAt.toISOString()} existing={value} />;

  return (
    <DetailScroll>
      <ReturnFacts value={value} />
      <ReturnLinesView value={value} />
      <HistorySection value={value} />
    </DetailScroll>
  );
};

export const ReturnReject = ({ contentId }: TRecordSlotProps) => {
  const { t } = useTranslation('retail');
  const { value, view } = useLoadedReturn(contentId);
  const steps = useReturnSteps();
  const panel = useRecordPanel();
  const [note, setNote] = useState('');

  if (!value) return view;

  if (value.status !== 'requested' && value.status !== 'approved')
    return (
      <p className="p-3 text-xs text-muted-foreground">
        {t('return-decided', 'This return has been decided.')}
      </p>
    );

  return (
    <form
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(event) => {
        event.preventDefault();
        steps.reject.mutate(
          { id: contentId, rejectNote: note },
          { onSuccess: () => panel?.setTab('detail') },
        );
      }}
    >
      <PanelFormLayout
        onCancel={() => panel?.setTab('detail')}
        saving={steps.reject.isPending}
        saveLabel={t('reject', 'Reject')}
      >
        <PanelFormRow label={t('reject-reason', 'Why rejected')} icon={IconNote} htmlFor="reject">
          <Textarea id="reject" value={note} onChange={(event) => setNote(event.target.value)} />
        </PanelFormRow>
      </PanelFormLayout>
    </form>
  );
};

export const ReturnActions = ({ contentId }: TRecordSlotProps) => {
  const { t } = useTranslation('retail');
  const value = useReturn(contentId).data;
  const steps = useReturnSteps();
  const panel = useRecordPanel();
  const can = useCan();
  const decides = can(PERMISSIONS.orderReturn);
  const requested = value?.status === 'requested';

  return (
    <>
      {requested && decides && (
        <Button size="sm" disabled={steps.pending} onClick={() => steps.approve(contentId)}>
          <IconCircleCheck />
          {t('approve', 'Approve')}
        </Button>
      )}
      {value?.status === 'approved' && decides && (
        <Button size="sm" disabled={steps.pending} onClick={() => steps.receive(contentId)}>
          <IconPackageImport />
          {t('receive-goods', 'Receive goods')}
        </Button>
      )}
      {(requested || value?.status === 'approved') && decides && (
        <Button size="sm" variant="secondary" onClick={() => panel?.setTab(REJECT_TAB)}>
          <IconX />
          {t('reject', 'Reject')}
        </Button>
      )}
      {requested && can(PERMISSIONS.orderSell) && (
        <Button
          size="icon"
          variant="ghost"
          aria-label={t('delete', 'Delete')}
          disabled={steps.pending}
          onClick={() => steps.remove(contentId)}
        >
          <IconTrash />
        </Button>
      )}
    </>
  );
};
