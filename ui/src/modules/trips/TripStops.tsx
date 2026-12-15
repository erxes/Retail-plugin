import { unitQueries } from '@erxes/core-contract/client';
import { IconArrowDown, IconArrowUp, IconTruckDelivery, IconX } from '@tabler/icons-react';
import {
  Badge,
  BranchesInline,
  Button,
  CompaniesInline,
  PanelSection,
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
import { GRAMS_PER_KG, type Trip, type TripStop } from './useTrips.ts';
import { useTripSteps } from './useTripSteps.ts';

/** Where a stop's order is: on the road, delivered, or still being picked or ready. */
const StopBadge = ({ stop }: { stop: TripStop }) => {
  const { t } = useTranslation('retail');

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

const StopButtons = ({ trip, stop }: { trip: Trip; stop: TripStop }) => {
  const { t } = useTranslation('retail');
  const can = useCan();
  const steps = useTripSteps();
  const { open } = useOpenRecord();
  const plans = can(PERMISSIONS.tripManage) && trip.status === 'planned';
  const last = trip.stops.length;

  const delivers =
    trip.status === 'loaded' &&
    stop.orderStatus === 'shipped' &&
    (can(PERMISSIONS.tripManage) || can(PERMISSIONS.tripDrive));

  return (
    <div className="flex shrink-0 items-center">
      {plans && (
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
            disabled={steps.pending || stop.position === last}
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
      )}
      {delivers && (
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
    </div>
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
          <li key={stop.id} className="flex items-center gap-3 py-2">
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
                  {t('kg-of', {
                    kg: number(Math.round(stop.weightGrams / GRAMS_PER_KG)),
                    defaultValue: '{{kg}} kg',
                  })}{' '}
                  · {money(stop.total, CURRENCY)}
                </span>
              </Button>
            </div>
            <StopBadge stop={stop} />
            <StopButtons trip={trip} stop={stop} />
          </li>
        ))}
      </ul>
    </PanelSection>
  );
};
