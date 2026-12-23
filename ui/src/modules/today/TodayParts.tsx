import { memberQueries } from '@erxes/core-contract/client';
import { IconCash, IconChevronRight, IconDoorEnter, IconTruckDelivery } from '@tabler/icons-react';
import { Badge, Card, listFilterQuery, MemberInline, useMoney, useOpenRecord } from 'erxes-ui';
import { createSerializer } from 'nuqs';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import type { OrderStep } from '@/selling/status.tsx';
import { SETTLE_TAB, TRIP_TYPE } from '@/trips/useTrips.ts';
import { CURRENCY } from '~/components/currency.ts';
import { paths } from '~/layout/paths.ts';
import type { Board, BoardTrip } from './useToday.ts';

const filterUrl = createSerializer(listFilterQuery);

/** The orders behind one of Today's counts: every kind, leaving this place, at this step. */
const ordersAt = (branchId: string, step: OrderStep, day: string) =>
  filterUrl(paths.orders, {
    advanced: {
      match: 'all',
      rules: [
        { path: 'subject.branchId', op: 'eq', value: branchId },
        { path: 'subject.step', op: 'eq', value: step },
        ...(step === 'delivered'
          ? [{ path: 'subject.deliveredAt', op: 'eq' as const, value: day }]
          : []),
      ],
    },
  });

export const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <Card>
    <Card.Header>
      <Card.Title>{title}</Card.Title>
    </Card.Header>
    <Card.Content>
      <div className="flex flex-col gap-3">{children}</div>
    </Card.Content>
  </Card>
);

/**
 * «Шинэ → Хянасан → Бэлтгэж буй → Бэлэн → Замд → Хүргэсэн», drawn as the path an order takes:
 * each count opens those orders of this place in the orders list.
 */
export const Steps = ({ board, branchId }: { board: Board; branchId: string }) => {
  const { t } = useTranslation('retail');

  const steps: { step: OrderStep; label: string; count: number }[] = [
    { step: 'draft', label: t('step-new', 'New'), count: board.draft },
    { step: 'accepted', label: t('step-accepted', 'Accepted'), count: board.accepted },
    { step: 'picking', label: t('step-picking', 'Picking'), count: board.picking },
    { step: 'ready', label: t('step-ready', 'Ready'), count: board.ready },
    { step: 'shipped', label: t('step-shipped', 'On the road'), count: board.shipped },
    { step: 'delivered', label: t('step-delivered', 'Delivered today'), count: board.delivered },
  ];

  return (
    <ol className="grid grid-cols-2 gap-2 @md:grid-cols-3 @2xl:grid-cols-6">
      {steps.map(({ step, label, count }, index) => (
        <li key={step} className="relative">
          <Link
            to={ordersAt(branchId, step, board.date)}
            className="flex h-full flex-col gap-1 rounded-lg border bg-background p-3 transition-colors hover:border-primary/40"
          >
            <span className="text-xs text-muted-foreground">
              {index + 1}. {label}
            </span>
            <span className="text-2xl font-semibold tabular-nums">{count}</span>
          </Link>
          {index < steps.length - 1 && (
            <IconChevronRight
              aria-hidden
              className="absolute -right-2.5 top-1/2 z-10 hidden size-4 -translate-y-1/2 rounded-full bg-background text-muted-foreground @2xl:block"
            />
          )}
        </li>
      ))}
    </ol>
  );
};

/** Each gate's lists today: how many are done, how many lines are left, and who picks them. */
export const Gates = ({ board }: { board: Board }) => {
  const { t } = useTranslation('retail');

  return (
    <Section title={t('today-gates', 'Gates')}>
      {board.gates.length === 0 && (
        <p className="text-xs text-muted-foreground">{t('today-no-lists', 'Nothing to pick')}</p>
      )}
      <ul className="flex flex-col divide-y text-xs">
        {board.gates.map((gate) => {
          const stuck = gate.linesLeft > 0 && gate.done < gate.total;

          return (
            <li key={gate.gateId ?? 'general'} className="flex items-center gap-3 py-2">
              <IconDoorEnter className="size-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1 truncate font-medium">
                {gate.name ?? t('general-list', 'General list')}
              </span>
              {gate.keeperId && (
                <MemberInline memberId={gate.keeperId} members={memberQueries} size="sm" />
              )}
              <span className="tabular-nums text-muted-foreground">
                {gate.done} / {gate.total}
              </span>
              {stuck && (
                <Badge variant="warning">
                  {t('lines-left', { count: gate.linesLeft, defaultValue: '{{count}} lines left' })}
                </Badge>
              )}
            </li>
          );
        })}
      </ul>
    </Section>
  );
};

/** «Машин 02 · 7 захиалгын 6 бэлэн · Хөргүүрт 1 мөр үлдсэн»: a trip opens on a click. */
const TripLine = ({ trip }: { trip: BoardTrip }) => {
  const { t } = useTranslation('retail');
  const { open } = useOpenRecord();

  const waiting = trip.waitingOn
    .map((gate) =>
      t('waiting-at', {
        gate: gate.name ?? t('general-list', 'General list'),
        count: gate.lines,
        defaultValue: '{{count}} lines left at {{gate}}',
      }),
    )
    .join(', ');

  return (
    <li>
      <button
        type="button"
        className="flex w-full items-center gap-3 py-2 text-left hover:bg-muted/50"
        onClick={() => open({ contentType: TRIP_TYPE, contentId: trip.tripId })}
      >
        <IconTruckDelivery className="size-4 shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1 truncate">
          <span className="font-medium">{trip.plate}</span>
          {' · '}
          {t('ready-of', {
            ready: trip.ready,
            count: trip.stops,
            defaultValue: '{{ready}} of {{count}} orders ready',
          })}
          {waiting && <span className="text-warning-text"> · {waiting}</span>}
        </span>
        {trip.driverId && (
          <MemberInline memberId={trip.driverId} members={memberQueries} size="sm" />
        )}
        <IconChevronRight className="size-4 text-muted-foreground" />
      </button>
    </li>
  );
};

export const Trips = ({ board }: { board: Board }) => {
  const { t } = useTranslation('retail');
  const out = board.trips.filter((trip) => trip.status !== 'done');

  return (
    <Section title={t('today-trips', 'Trips')}>
      {out.length === 0 && (
        <p className="text-xs text-muted-foreground">{t('today-no-trips', 'No trip out today')}</p>
      )}
      <ul className="flex flex-col divide-y text-xs">
        {out.map((trip) => (
          <TripLine key={trip.tripId} trip={trip} />
        ))}
      </ul>
    </Section>
  );
};

/** Tonight's handover: from whom how many goods and how much money come back. */
export const Evening = ({ board }: { board: Board }) => {
  const { t } = useTranslation('retail');
  const money = useMoney();
  const { open } = useOpenRecord();
  const owing = board.trips.filter((trip) => trip.status !== 'planned');

  return (
    <Section title={t('today-evening', 'Tonight’s handover')}>
      {owing.length === 0 && (
        <p className="text-xs text-muted-foreground">
          {t('today-nothing-owed', 'No driver owes goods or cash')}
        </p>
      )}
      <ul className="flex flex-col divide-y text-xs">
        {owing.map((trip) => (
          <li key={trip.tripId}>
            <button
              type="button"
              className="flex w-full items-center gap-3 py-2 text-left hover:bg-muted/50"
              onClick={() =>
                open({ contentType: TRIP_TYPE, contentId: trip.tripId, tab: SETTLE_TAB })
              }
            >
              <IconCash className="size-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1 truncate">
                <span className="font-medium">{trip.plate}</span>
                {' · '}
                {t('cash-handed-of', {
                  handed: money(trip.cashHanded, CURRENCY),
                  expected: money(trip.cashExpected, CURRENCY),
                  defaultValue: '{{handed}} of {{expected}} in cash',
                })}
                {trip.goodsOut > 0 && (
                  <span className="text-warning-text">
                    {' · '}
                    {t('goods-out', {
                      count: trip.goodsOut,
                      defaultValue: '{{count}} units to come back',
                    })}
                  </span>
                )}
              </span>
              {trip.driverId && (
                <MemberInline memberId={trip.driverId} members={memberQueries} size="sm" />
              )}
              {trip.settledAt ? (
                <Badge variant="success">{t('settled', 'Settled')}</Badge>
              ) : (
                trip.difference > 0 && (
                  // Nothing handed over yet is not short: it is still to come.
                  <Badge variant={trip.cashHanded > 0 ? 'destructive' : 'warning'}>
                    {trip.cashHanded > 0
                      ? t('short-by', {
                          amount: money(trip.difference, CURRENCY),
                          defaultValue: '{{amount}} short',
                        })
                      : t('to-hand-over', {
                          amount: money(trip.difference, CURRENCY),
                          defaultValue: '{{amount}} to hand over',
                        })}
                  </Badge>
                )
              )}
            </button>
          </li>
        ))}
      </ul>
    </Section>
  );
};
