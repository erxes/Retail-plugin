import { Badge, cn, useFormat } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { GRAMS_PER_KG, type Trip, TRIP_STATUS_INFO } from './useTrips.ts';

export const TripStatusBadge = ({ status }: { status: Trip['status'] }) => {
  const { t } = useTranslation('retail');
  const { key, label, variant } = TRIP_STATUS_INFO[status];

  return <Badge variant={variant}>{t(key, label)}</Badge>;
};

const PERCENT = 100;

/** What a trip's orders weigh against what its vehicle carries: red once past it. */
export const LoadMeter = ({
  trip,
}: {
  trip: Pick<Trip, 'loadGrams' | 'capacityKg' | 'unweighedLines'>;
}) => {
  const { t } = useTranslation('retail');
  const { number } = useFormat();
  const kg = trip.loadGrams / GRAMS_PER_KG;
  const over = kg > trip.capacityKg;
  const share = trip.capacityKg > 0 ? Math.min(PERCENT, (kg / trip.capacityKg) * PERCENT) : PERCENT;

  return (
    <div className="flex min-w-0 flex-1 flex-col gap-1">
      <span className={cn('text-xs tabular-nums', over && 'text-destructive')}>
        {trip.unweighedLines > 0 && trip.loadGrams === 0
          ? t('load-unknown', {
              capacity: number(trip.capacityKg),
              defaultValue: 'Weight unknown / {{capacity}} kg',
            })
          : t('load-of', {
              load: number(Math.round(kg)),
              capacity: number(trip.capacityKg),
              defaultValue: '{{load}} / {{capacity}} kg',
            })}
      </span>
      {trip.unweighedLines > 0 && (
        <span className="text-xs text-warning-text">
          {t('load-unweighed', {
            count: trip.unweighedLines,
            defaultValue: '{{count}} lines have no weight in the catalog',
          })}
        </span>
      )}
      <div className="h-1.5 rounded-full bg-muted">
        <div
          className={cn('h-full w-(--bar) rounded-full', over ? 'bg-destructive' : 'bg-primary')}
          style={{ '--bar': `${share}%` }}
        />
      </div>
    </div>
  );
};
