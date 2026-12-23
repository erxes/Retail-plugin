import { memberQueries } from '@erxes/core-contract/client';
import type { InferClientOutputs } from '@orpc/client';
import type { Client } from '@retail/api';
import { useQuery } from '@tanstack/react-query';
import { ReportPageContainer, ReportTable, Spinner, useMembersById } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router-dom';
import { orpc } from '~/orpc.ts';
import { QuantityCells, QuantityHeads } from './QuantityCells.tsx';

type LoadingList = InferClientOutputs<Client>['trips']['loadingList'];

type Stop = LoadingList['stops'][number];

/** One stop's lines as picked: the gate each was picked at, boxes and pieces. */
const StopTable = ({ stop }: { stop: Stop }) => {
  const { t } = useTranslation('retail');

  return (
    <section className="flex flex-col gap-1">
      <h2 className="text-sm font-semibold">
        {stop.position}. {stop.companyName ?? stop.orderNumber} · {stop.orderNumber}
        {stop.address ? ` · ${stop.address}` : ''} ·{' '}
        {t('packages-count', { count: stop.packages, defaultValue: '{{count}} packages' })}
      </h2>
      <ReportTable>
        <ReportTable.Header>
          <ReportTable.Row>
            <ReportTable.Head>{t('gate', 'Gate')}</ReportTable.Head>
            <ReportTable.Head>{t('code', 'Code')}</ReportTable.Head>
            <ReportTable.Head>{t('product', 'Product')}</ReportTable.Head>
            <QuantityHeads />
          </ReportTable.Row>
        </ReportTable.Header>
        <ReportTable.Body>
          {stop.lines.map((line) => (
            <ReportTable.Row key={`${line.productId}/${line.gateName ?? ''}`}>
              <ReportTable.Cell>
                {line.gateName ?? t('general-list', 'General list')}
              </ReportTable.Cell>
              <ReportTable.Cell>{line.code}</ReportTable.Cell>
              <ReportTable.Cell>{line.name}</ReportTable.Cell>
              <QuantityCells quantity={line.quantity} packSize={line.packSize} />
            </ReportTable.Row>
          ))}
        </ReportTable.Body>
      </ReportTable>
    </section>
  );
};

/** The whole load by product: what the driver checks against each stop. */
const LoadTotals = ({ trip }: { trip: LoadingList }) => {
  const { t } = useTranslation('retail');
  const lines = trip.stops.flatMap((stop) => stop.lines);

  const totals = [...Map.groupBy(lines, (line) => line.productId).values()].flatMap((same) => {
    const [first] = same;

    return first
      ? [{ ...first, quantity: same.reduce((sum, line) => sum + line.quantity, 0) }]
      : [];
  });

  return (
    <section className="flex flex-col gap-1">
      <h2 className="text-sm font-semibold">{t('load-by-product', 'The load by product')}</h2>
      <ReportTable>
        <ReportTable.Header>
          <ReportTable.Row>
            <ReportTable.Head>{t('code', 'Code')}</ReportTable.Head>
            <ReportTable.Head>{t('product', 'Product')}</ReportTable.Head>
            <QuantityHeads />
          </ReportTable.Row>
        </ReportTable.Header>
        <ReportTable.Body>
          {totals.map((line) => (
            <ReportTable.Row key={line.productId}>
              <ReportTable.Cell>{line.code}</ReportTable.Cell>
              <ReportTable.Cell>{line.name}</ReportTable.Cell>
              <QuantityCells quantity={line.quantity} packSize={line.packSize} />
            </ReportTable.Row>
          ))}
        </ReportTable.Body>
      </ReportTable>
    </section>
  );
};

const ListHead = ({ trip }: { trip: LoadingList }) => {
  const { t } = useTranslation('retail');
  const people = useMembersById(trip.driverId ? [trip.driverId] : [], memberQueries);
  const driver = people.get(trip.driverId ?? '')?.fullName ?? t('no-driver', 'No driver');

  return (
    <header className="flex flex-col gap-1">
      <h1 className="text-lg font-semibold">
        {t('loading-list-title', 'LOADING LIST')} № {trip.number}
      </h1>
      <span className="text-xs">
        {[
          trip.date,
          trip.vehicleName ? `${trip.plate} (${trip.vehicleName})` : trip.plate,
          driver,
          t('packages-count', { count: trip.packages, defaultValue: '{{count}} packages' }),
        ].join(' · ')}
      </span>
    </header>
  );
};

/**
 * «Ачилтын жагсаалт»: a trip's truck and driver, then each stop in route order with its lines as
 * picked, and the load by product. Printing it again changes nothing.
 */
export const LoadingListPage = () => {
  const { t } = useTranslation('retail');
  const id = useParams().id ?? '';
  const list = useQuery(orpc.trips.loadingList.queryOptions({ input: { id } }));

  if (list.isPending) return <Spinner area="lg" />;

  if (!list.data) return <p className="p-6 text-sm text-destructive">{list.error?.message}</p>;

  return (
    <ReportPageContainer title={`${t('loading-list', 'Loading list')} ${list.data.number}`}>
      <div className="flex flex-col gap-4 p-6">
        <ListHead trip={list.data} />
        {list.data.stops.map((stop) => (
          <StopTable key={stop.id} stop={stop} />
        ))}
        <LoadTotals trip={list.data} />
        <footer className="grid grid-cols-2 gap-6 pt-6 text-xs">
          <span className="border-b border-dashed pb-6">{t('loaded-by', 'Loaded: keeper')}</span>
          <span className="border-b border-dashed pb-6">
            {t('taken-by-driver', 'Taken: driver')}
          </span>
        </footer>
      </div>
    </ReportPageContainer>
  );
};
