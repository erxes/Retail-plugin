import { unitQueries } from '@erxes/core-contract/client';
import { useMutation } from '@tanstack/react-query';
import {
  IconArrowBackUp,
  IconBuildingStore,
  IconBuildingWarehouse,
  IconCalendar,
  IconCash,
  IconCircleDot,
  IconClock,
  IconNote,
  IconTruckDelivery,
  IconUser,
  IconWallet,
} from '@tabler/icons-react';
import {
  Badge,
  BranchesInline,
  Button,
  PanelField,
  PanelSection,
  toast,
  useFormat,
  useMoney,
} from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { PERMISSIONS } from '@retail/api/permissions';
import { BuyerFields } from '@/contacts/BuyerFields.tsx';
import { useAsk } from '~/components/useAsk.ts';
import { useCan } from '~/components/useCan.ts';
import { orpc } from '~/orpc.ts';
import { OrderStatusBadge, PAYMENT_INFO } from './status.tsx';
import { TakenBy } from './TakenBy.tsx';
import { type Order, usePickLists, useSellingRefresh } from './useOrders.ts';

const Branch = ({ id }: { id: string }) => (
  <span className="px-2 text-xs">
    <BranchesInline units={unitQueries} branchIds={[id]} />
  </span>
);

const Stamp = ({ at, by }: { at: Date | null; by?: string | null }) => {
  const { dateTime } = useFormat();

  return (
    <span className="flex items-center gap-2 px-2 text-xs">
      {by && <TakenBy id={by} />}
      {at && dateTime(at)}
    </span>
  );
};

export const OrderFacts = ({ order }: { order: Order }) => {
  const { t } = useTranslation('retail');

  return (
    <PanelSection title={t('order', 'Order')}>
      <PanelField icon={IconCircleDot} label={t('status', 'Status')}>
        <span className="px-2">
          <OrderStatusBadge order={order} />
        </span>
      </PanelField>
      <PanelField
        icon={IconBuildingStore}
        label={order.kind === 'transfer' ? t('from-place', 'From') : t('branch', 'Branch')}
      >
        <Branch id={order.branchId} />
      </PanelField>
      {order.toBranchId && (
        <PanelField icon={IconBuildingWarehouse} label={t('to-place', 'To')}>
          <Branch id={order.toBranchId} />
        </PanelField>
      )}
      <BuyerFields customerId={order.customerId} companyId={order.companyId} />
      <PanelField icon={IconUser} label={t('taken-by', 'Taken by')}>
        <Stamp at={order.createdAt} by={order.createdBy} />
      </PanelField>
      {order.note && (
        <PanelField icon={IconNote} label={t('note', 'Note')}>
          <span className="px-2 text-xs">{order.note}</span>
        </PanelField>
      )}
    </PanelSection>
  );
};

export const DeliveryFacts = ({ order }: { order: Order }) => {
  const { t } = useTranslation('retail');
  const { date } = useFormat();

  const steps: [string, Date | null, string | null][] = [
    [t('accepted-at', 'Accepted'), order.acceptedAt, order.acceptedBy],
    [t('ready-at', 'Ready'), order.readyAt, null],
    [t('shipped-at', 'Shipped'), order.shippedAt, null],
    [t('delivered-at', 'Delivered'), order.deliveredAt, null],
  ];

  return (
    <PanelSection title={t('delivery', 'Delivery')}>
      {order.deliveryDate && (
        <PanelField icon={IconCalendar} label={t('delivery-date', 'Delivery day')}>
          <span className="px-2 text-xs">{date(order.deliveryDate)}</span>
        </PanelField>
      )}
      {order.payment && (
        <PanelField icon={IconWallet} label={t('payment', 'Payment')}>
          <span className="px-2 text-xs">
            {t(PAYMENT_INFO[order.payment].key, PAYMENT_INFO[order.payment].label)}
          </span>
        </PanelField>
      )}
      {steps
        .filter(([, at]) => at)
        .map(([label, at, by]) => (
          <PanelField key={label} icon={IconClock} label={label}>
            <Stamp at={at} by={by} />
          </PanelField>
        ))}
    </PanelSection>
  );
};

export const PaymentsSection = ({ order }: { order: Order }) => {
  const { t } = useTranslation('retail');
  const money = useMoney();

  const paid: [string, number][] = [
    [t('cash', 'Cash'), order.cashAmount],
    [t('card', 'Card'), order.cardAmount],
    [t('mobile', 'Transfer or QPay'), order.mobileAmount],
    [t('credit', 'On credit'), order.creditAmount],
    [t('voucher-code', 'Gift voucher'), order.voucherAmount],
  ];

  if (!order.paidAt) return null;

  return (
    <PanelSection title={t('payment', 'Payment')}>
      {paid
        .filter(([, amount]) => amount > 0)
        .map(([label, amount]) => (
          <PanelField key={label} icon={IconCash} label={label}>
            <span className="px-2 text-xs tabular-nums">{money(amount, order.currency)}</span>
          </PanelField>
        ))}
    </PanelSection>
  );
};

const PICK_INFO = {
  open: { key: 'pick-open', label: 'Waiting' },
  picking: { key: 'pick-picking', label: 'Picking' },
  done: { key: 'pick-done', label: 'Done' },
};

/** The order's pick lists, a row per gate: how far its keeper is. */
export const PickingSection = ({ order }: { order: Order }) => {
  const { t } = useTranslation('retail');
  const lists = usePickLists(order.id).data?.items ?? [];
  const { ask } = useAsk();
  const reopens = useCan()(PERMISSIONS.orderAccept);

  const reopen = useMutation(
    orpc.pickLists.reopen.mutationOptions({
      onSuccess: useSellingRefresh(),
      onError: (error) => toast({ variant: 'destructive', description: error.message }),
    }),
  );

  if (lists.length === 0) return null;

  return (
    <PanelSection title={t('picking', 'Picking')}>
      {lists.map((list) => (
        <PanelField
          key={list.id}
          icon={IconTruckDelivery}
          label={
            <span className="block min-w-0 truncate">
              {list.gateName ?? t('general-list', 'General list')}
            </span>
          }
        >
          <span className="flex shrink-0 items-center gap-2 px-2 text-xs tabular-nums">
            <Badge variant={list.status === 'done' ? 'success' : 'secondary'}>
              {t(PICK_INFO[list.status].key, PICK_INFO[list.status].label)}
            </Badge>
            {list.linesPicked} / {list.linesTotal}
            {list.status === 'done' && order.status === 'accepted' && reopens && (
              <Button
                size="sm"
                variant="ghost"
                disabled={reopen.isPending}
                onClick={() =>
                  ask(
                    {
                      message: t(
                        'reopen-list-confirm',
                        'Open this pick list again? The order is not ready until it is finished once more.',
                      ),
                      act: t('reopen-list', 'Open again'),
                    },
                    () => reopen.mutate({ id: list.id }),
                  )
                }
              >
                <IconArrowBackUp />
                {t('reopen-list', 'Open again')}
              </Button>
            )}
          </span>
        </PanelField>
      ))}
    </PanelSection>
  );
};
