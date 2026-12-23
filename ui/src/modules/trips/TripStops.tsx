import { unitQueries } from '@erxes/core-contract/client';
import {
  IconArrowDown,
  IconArrowUp,
  IconBuildingWarehouse,
  IconTruckDelivery,
  IconX,
} from '@tabler/icons-react';
import {
  Badge,
  BranchesInline,
  Button,
  CompaniesInline,
  PanelSection,
  Select,
  useFormat,
  useMoney,
  useOpenRecord,
} from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { PERMISSIONS } from '@retail/api/permissions';
import { contactSearchQueries } from '@/contacts/contactQueries.ts';
import { STATUS_INFO } from '@/selling/status.tsx';
import { CURRENCY } from '~/components/currency.ts';
import { DELIVERY_TAB, ORDER_TYPE } from '@/selling/useOrders.ts';
import { useCan } from '~/components/useCan.ts';
import {
  FAIL_INFO,
  FAIL_REASONS,
  type FailReason,
  GRAMS_PER_KG,
  type Trip,
  type TripStop,
} from './useTrips.ts';

import { useTripSteps } from './useTripSteps.ts';

/** A picker shows its placeholder until a reason is picked, and goes back to it after. */
const NOTHING: FailReason | '' = '';

/** Where a stop's order is: on the road, delivered, failed, or still being picked or ready. */
const StopBadge = ({ stop }: { stop: TripStop }) => {
  const { t } = useTranslation('retail');

  if (stop.failReason) {
    const { key, label } = FAIL_INFO[stop.failReason];

    return (
      <Badge variant={stop.backAt ? 'secondary' : 'warning'}>
        {t(key, label)}
        {stop.backAt ? ` · ${t('taken-back', 'back in')}` : ''}
      </Badge>
    );
  }

  if (stop.orderStatus === 'shipped' && stop.deliveredAt)
    return <Badge variant="secondary">{t('handed-over', 'Handed over')}</Badge>;

  if (stop.orderStatus !== 'accepted') {
    const { key, label, variant } = STATUS_INFO[stop.orderStatus];

    return <Badge variant={variant}>{t(key, label)}</Badge>;
  }

  return stop.ready ? (
    <Badge variant="success">{t('order-ready', 'Ready')}</Badge>
  ) : (
    <Badge variant="secondary">{t('pick-picking', 'Picking')}</Badge>
  );
};

const Where = ({ stop }: { stop: TripStop }) => {
  if (stop.companyId)
    return <CompaniesInline companyIds={[stop.companyId]} contacts={contactSearchQueries} />;

  if (stop.toBranchId) return <BranchesInline units={unitQueries} branchIds={[stop.toBranchId]} />;

  return <span>{stop.orderNumber}</span>;
};

/** While a trip is planned: move a stop up or down its route, or take it off. */
const PlanButtons = ({ trip, stop }: { trip: Trip; stop: TripStop }) => {
  const { t } = useTranslation('retail');
  const steps = useTripSteps();

  return (
    <>
      <Button
        size="icon"
        variant="ghost"
        aria-label={t('move-up', 'Move up')}
        disabled={steps.pending || stop.position === 1}
        onClick={() => steps.moveStop(trip.id, stop.id, stop.position - 1)}
      >
        <IconArrowUp />
      </Button>
      <Button
        size="icon"
        variant="ghost"
        aria-label={t('move-down', 'Move down')}
        disabled={steps.pending || stop.position === trip.stops.length}
        onClick={() => steps.moveStop(trip.id, stop.id, stop.position + 1)}
      >
        <IconArrowDown />
      </Button>
      <Button
        size="icon"
        variant="ghost"
        aria-label={t('take-off-trip', 'Take off the trip')}
        disabled={steps.pending}
        onClick={() => steps.removeOrder(trip.id, stop.orderId)}
      >
        <IconX />
      </Button>
    </>
  );
};

/** On the road: delivered (a sale is paid on its order), handed over (a transfer), or failed. */
const RoadButtons = ({ trip, stop }: { trip: Trip; stop: TripStop }) => {
  const { t } = useTranslation('retail');
  const steps = useTripSteps();
  const { open } = useOpenRecord();
  const transfer = stop.toBranchId !== null;

  return (
    <>
      {transfer ? (
        <Button
          size="sm"
          variant="secondary"
          disabled={steps.pending}
          onClick={() => steps.handOver(trip.id, stop.id)}
        >
          <IconTruckDelivery />
          {t('handed-over', 'Handed over')}
        </Button>
      ) : (
        <Button
          size="sm"
          variant="secondary"
          onClick={() =>
            open({ contentType: ORDER_TYPE, contentId: stop.orderId, tab: DELIVERY_TAB })
          }
        >
          <IconTruckDelivery />
          {t('deliver', 'Delivered')}
        </Button>
      )}
      <Select<FailReason>
        value={NOTHING}
        onValueChange={(reason) => reason && steps.fail(trip.id, stop.id, reason)}
      >
        <Select.Trigger
          className="h-7 w-auto"
          aria-label={t('could-not-deliver', 'Could not deliver')}
        >
          <Select.Value placeholder={t('could-not-deliver', 'Could not deliver')} />
        </Select.Trigger>
        <Select.Content>
          {FAIL_REASONS.map((reason) => (
            <Select.Item key={reason} value={reason}>
              {t(FAIL_INFO[reason].key, FAIL_INFO[reason].label)}
            </Select.Item>
          ))}
        </Select.Content>
      </Select>
    </>
  );
};

const StopButtons = ({ trip, stop }: { trip: Trip; stop: TripStop }) => {
  const { t } = useTranslation('retail');
  const can = useCan();
  const steps = useTripSteps();
  const plans = can(PERMISSIONS.tripManage) && trip.status === 'planned';

  const onRoad =
    trip.status === 'loaded' &&
    stop.orderStatus === 'shipped' &&
    !stop.deliveredAt &&
    !stop.failedAt &&
    (can(PERMISSIONS.tripManage) || can(PERMISSIONS.tripDrive));

  const takesBack =
    stop.failedAt !== null &&
    stop.backAt === null &&
    (can(PERMISSIONS.pickWork) || can(PERMISSIONS.orderAccept) || can(PERMISSIONS.tripManage));

  return (
    <>
      {plans && <PlanButtons trip={trip} stop={stop} />}
      {onRoad && <RoadButtons trip={trip} stop={stop} />}
      {takesBack && (
        <Button
          size="sm"
          variant="secondary"
          disabled={steps.pending}
          onClick={() => steps.takeBack(trip.id, stop.id)}
        >
          <IconBuildingWarehouse />
          {t('taken-back-in', 'Taken back in')}
        </Button>
      )}
    </>
  );
};

/** A trip's stops in route order: each shop, its order's weight and sum, and where it is. */
export const TripStops = ({ trip }: { trip: Trip }) => {
  const { t } = useTranslation('retail');
  const money = useMoney();
  const { number } = useFormat();
  const { open } = useOpenRecord();

  return (
    <PanelSection title={t('stops', 'Stops')}>
      {trip.stops.length === 0 && (
        <p className="py-2 text-xs text-muted-foreground">
          {t('stops-empty', 'No orders on this trip yet: add accepted orders or fill it by zone.')}
        </p>
      )}
      <ul className="flex flex-col divide-y text-xs">
        {trip.stops.map((stop) => (
          <li key={stop.id} className="flex flex-col gap-1.5 py-2">
            <div className="flex items-center gap-3">
              <span className="w-5 shrink-0 text-center font-medium tabular-nums text-muted-foreground">
                {stop.position}
              </span>
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <Where stop={stop} />
                <Button
                  variant="link"
                  size="flush"
                  tone="muted"
                  className="max-w-full self-start"
                  onClick={() => open({ contentType: ORDER_TYPE, contentId: stop.orderId })}
                >
                  <span className="truncate tabular-nums">
                    {stop.orderNumber} ·{' '}
                    {stop.weightGrams > 0
                      ? t('kg-of', {
                          kg: number(Math.round(stop.weightGrams / GRAMS_PER_KG)),
                          defaultValue: '{{kg}} kg',
                        })
                      : t('weight-unknown', 'weight unknown')}{' '}
                    · {money(stop.total, CURRENCY)}
                  </span>
                </Button>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1 pl-8">
              <StopBadge stop={stop} />
              <StopButtons trip={trip} stop={stop} />
            </div>
          </li>
        ))}
      </ul>
    </PanelSection>
  );
};
