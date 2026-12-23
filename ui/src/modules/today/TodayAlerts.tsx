import { memberQueries } from '@erxes/core-contract/client';
import { IconBox, IconBuildingBank, IconCash, IconTruckDelivery } from '@tabler/icons-react';
import { cn, MemberInline, useOpenRecord } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { ORDER_TYPE } from '@/selling/useOrders.ts';
import { SETTLE_TAB, TRIP_TYPE } from '@/trips/useTrips.ts';
import { Section } from './TodayParts.tsx';
import type { Board, BoardAlert } from './useToday.ts';

const ALERT_ICONS = {
  shortage: IconBox,
  overdue: IconCash,
  transfer_waiting: IconBuildingBank,
  overload: IconTruckDelivery,
  goods_out: IconBox,
  cash_due: IconCash,
  cash_short: IconCash,
} as const;

const AlertLine = ({ alert, driverId }: { alert: BoardAlert; driverId: string | undefined }) => {
  const { t } = useTranslation('retail');
  const { open } = useOpenRecord();
  const AlertIcon = ALERT_ICONS[alert.kind];

  const labels = {
    shortage: t('alert-shortage', 'Asks more than is free'),
    overdue: t('alert-overdue', 'Debt past due'),
    transfer_waiting: t('alert-transfer-waiting', 'Transfer to match'),
    overload: t('alert-overload', 'Loaded past its capacity'),
    goods_out: t('alert-goods-out', 'Goods not back yet'),
    cash_due: t('alert-cash-due', 'Cash to take in'),
    cash_short: t('alert-cash-short', 'Cash short'),
  };

  const go = () => {
    if (alert.orderId) open({ contentType: ORDER_TYPE, contentId: alert.orderId });
    else if (alert.tripId)
      open({
        contentType: TRIP_TYPE,
        contentId: alert.tripId,
        tab: alert.kind === 'overload' ? undefined : SETTLE_TAB,
      });
  };

  return (
    <li>
      <button
        type="button"
        className={cn(
          'flex w-full items-center gap-3 py-2 text-left',
          (alert.orderId || alert.tripId) && 'hover:bg-muted/50',
        )}
        onClick={go}
      >
        <AlertIcon className="size-4 shrink-0 text-warning-text" />
        <span className="w-48 shrink-0 text-muted-foreground">{labels[alert.kind]}</span>
        <span className="min-w-0 flex-1 truncate font-medium">{alert.title}</span>
        {driverId && <MemberInline memberId={driverId} members={memberQueries} size="sm" />}
        <span className="shrink-0 tabular-nums">
          {alert.kind === 'goods_out'
            ? t('n-units', { count: Number(alert.detail), defaultValue: '{{count}} units' })
            : alert.detail}
        </span>
      </button>
    </li>
  );
};

export const Alerts = ({ board }: { board: Board }) => {
  const { t } = useTranslation('retail');

  if (board.alerts.length === 0) return null;

  return (
    <Section title={t('today-alerts', 'Needs a look')}>
      <ul className="flex flex-col divide-y text-xs">
        {board.alerts.map((alert) => (
          <AlertLine
            key={`${alert.kind}/${alert.orderId ?? alert.tripId ?? alert.companyId}`}
            alert={alert}
            driverId={
              board.trips.find((trip) => trip.tripId === alert.tripId)?.driverId ?? undefined
            }
          />
        ))}
      </ul>
    </Section>
  );
};
