import {
  IconBan,
  IconCalendarOff,
  IconCashRegister,
  IconCircleDot,
  IconCurrencyDollar,
  IconNotes,
  IconReceipt,
  IconRefresh,
  IconRepeat,
  IconUser,
} from '@tabler/icons-react';
import {
  Badge,
  Button,
  CustomersInline,
  PanelField,
  PanelSection,
  Skeleton,
  Spinner,
  type TRecordDraftProps,
  type TRecordSlotProps,
  useFormat,
  useMoney,
  useOpenRecord,
} from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { contactSearchQueries } from '@/contacts/contactQueries.ts';
import { ORDER_TYPE } from '@/selling/useOrders.ts';
import { PERMISSIONS } from '@retail/api/permissions';
import { RecordTitle } from '~/components/RecordTitle.tsx';
import { PanelActions, useRecordActions } from '~/components/PanelActions.tsx';
import { dayBefore } from '~/components/days.ts';
import { DetailScroll } from '~/components/DetailScroll.tsx';
import { useCan } from '~/components/useCan.ts';
import { CouponForm } from './CouponForm.tsx';
import { useCoupon, useVoucher, type Voucher } from './useLoyalty.ts';
import { useLoyaltySteps } from './useLoyaltySteps.ts';
import { VoucherForm } from './VoucherForm.tsx';
import { CURRENCY } from '~/components/currency.ts';
import { NotLoaded } from '~/components/LoadError.tsx';

const Failed = ({ error }: { error: Error }) => (
  <p role="alert" className="p-3 text-xs text-destructive">
    {error.message}
  </p>
);

export const CouponNew = ({ onCreated, onCancel }: TRecordDraftProps) => (
  <CouponForm onSaved={(coupon) => onCreated(coupon.id)} onCancel={onCancel} />
);

export const CouponTitle = ({ contentId }: TRecordSlotProps) => {
  const { t } = useTranslation('retail');
  const coupon = useCoupon(contentId);

  if (coupon.isPending) return <Skeleton className="h-4 w-32" />;

  if (!coupon.data) return coupon.error ? <NotLoaded /> : <span className="truncate" />;

  return (
    <RecordTitle name={coupon.data.code}>
      {coupon.data.status === 'archived' && (
        <Badge variant="secondary">{t('archived', 'Archived')}</Badge>
      )}
    </RecordTitle>
  );
};

export const CouponDetail = ({ contentId }: TRecordSlotProps) => {
  const { t } = useTranslation('retail');
  const coupon = useCoupon(contentId);

  if (coupon.isPending) return <Spinner area="lg" />;

  if (coupon.isError) return <Failed error={coupon.error} />;

  const used = (
    <PanelSection title={t('use', 'Use')}>
      <PanelField icon={IconRepeat} label={t('uses', 'Uses')}>
        <span className="px-2 text-xs tabular-nums">
          {coupon.data.usageLimit === null
            ? coupon.data.used
            : `${coupon.data.used} / ${coupon.data.usageLimit}`}
        </span>
      </PanelField>
    </PanelSection>
  );

  return (
    <CouponForm key={coupon.data.updatedAt.toISOString()} coupon={coupon.data} before={used} />
  );
};

export const CouponActions = ({ contentId }: TRecordSlotProps) => {
  const coupon = useCoupon(contentId).data;
  const steps = useLoyaltySteps();
  const { archive, remove } = useRecordActions();
  const archived = coupon?.status === 'archived';

  if (!useCan()(PERMISSIONS.loyaltyManage)) return null;

  return (
    <PanelActions
      actions={[
        archive(
          archived,
          () => (archived ? steps.restoreCoupon(contentId) : steps.archiveCoupon(contentId)),
          steps.pending || !coupon,
        ),
        coupon?.used === 0 && remove(() => steps.removeCoupon(contentId), steps.pending),
      ]}
    />
  );
};

export const VoucherNew = ({ onCreated, onCancel }: TRecordDraftProps) => (
  <VoucherForm onSaved={(voucher) => onCreated(voucher.id)} onCancel={onCancel} />
);

export const VoucherTitle = ({ contentId }: TRecordSlotProps) => {
  const { t } = useTranslation('retail');
  const voucher = useVoucher(contentId);

  if (voucher.isPending) return <Skeleton className="h-4 w-32" />;

  if (!voucher.data) return voucher.error ? <NotLoaded /> : <span className="truncate" />;

  return (
    <RecordTitle name={voucher.data.code}>
      {voucher.data.status === 'void' && <Badge variant="muted">{t('void', 'Void')}</Badge>}
      {voucher.data.orderId && <Badge variant="success">{t('spent', 'Spent')}</Badge>}
      {voucher.data.heldBy && <Badge variant="warning">{t('at-till', 'At a till')}</Badge>}
    </RecordTitle>
  );
};

const VoucherFacts = ({ voucher }: { voucher: Voucher }) => {
  const { t } = useTranslation('retail');
  const money = useMoney();
  const { date } = useFormat();
  const { open } = useOpenRecord();
  const { orderId } = voucher;
  const lastDay = dayBefore(voucher.expiresAt);

  return (
    <PanelSection title={t('voucher', 'Voucher')}>
      <PanelField icon={IconCurrencyDollar} label={t('amount', 'Amount')}>
        <span className="px-2 text-xs tabular-nums">{money(voucher.amount, CURRENCY)}</span>
      </PanelField>
      <PanelField icon={IconCircleDot} label={t('status', 'Status')}>
        <span className="px-2 text-xs">
          {voucher.status === 'void' ? t('void', 'Void') : t('issued', 'Issued')}
        </span>
      </PanelField>
      {voucher.customerId && (
        <PanelField icon={IconUser} label={t('customer', 'Customer')}>
          <span className="px-2 text-xs">
            <CustomersInline customerIds={[voucher.customerId]} contacts={contactSearchQueries} />
          </span>
        </PanelField>
      )}
      <PanelField icon={IconCalendarOff} label={t('expires', 'Expires')}>
        <span className="px-2 text-xs">{lastDay ? date(lastDay) : t('never', 'Never')}</span>
      </PanelField>
      {voucher.heldBy && (
        <PanelField icon={IconCashRegister} label={t('at-till', 'At a till')}>
          <span className="px-2 text-xs">{voucher.heldBy}</span>
        </PanelField>
      )}
      {orderId && (
        <PanelField icon={IconReceipt} label={t('spent-on', 'Spent on')}>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => open({ contentType: ORDER_TYPE, contentId: orderId })}
          >
            {t('open-order', 'Open the order')}
          </Button>
        </PanelField>
      )}
      {voucher.note && (
        <PanelField icon={IconNotes} label={t('note', 'Note')}>
          <span className="px-2 text-xs">{voucher.note}</span>
        </PanelField>
      )}
    </PanelSection>
  );
};

export const VoucherDetail = ({ contentId }: TRecordSlotProps) => {
  const voucher = useVoucher(contentId);

  if (voucher.isPending) return <Spinner area="lg" />;

  if (voucher.isError) return <Failed error={voucher.error} />;

  return (
    <DetailScroll>
      <VoucherFacts voucher={voucher.data} />
    </DetailScroll>
  );
};

export const VoucherActions = ({ contentId }: TRecordSlotProps) => {
  const { t } = useTranslation('retail');
  const voucher = useVoucher(contentId).data;
  const steps = useLoyaltySteps();
  const canManage = useCan()(PERMISSIONS.loyaltyManage);

  if (!voucher || voucher.orderId || !canManage) return null;

  return (
    <PanelActions
      actions={[
        voucher.status === 'void'
          ? {
              value: 'issue',
              label: t('issue-again', 'Issue again'),
              icon: IconRefresh,
              disabled: steps.pending,
              onSelect: () => steps.issueVoucher(contentId),
            }
          : {
              value: 'void',
              label: t('void-voucher', 'Void'),
              icon: IconBan,
              disabled: steps.pending,
              onSelect: () => steps.voidVoucher(voucher),
            },
      ]}
    />
  );
};
