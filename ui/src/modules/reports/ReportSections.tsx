import { productQueries } from '@/products/productQueries.ts';
import type { InferClientOutputs } from '@orpc/client';
import { ProductsInline, ReportTable, useFormat } from 'erxes-ui';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { Client } from '@retail/api';
import { CURRENCY } from '~/components/currency.ts';

export type MonthlyReport = InferClientOutputs<Client>['reports']['monthly'];

export const percent = (part: number, whole: number) =>
  whole > 0 ? `${Math.round((part / whole) * 100)}%` : '—';

export const Kpi = ({ label, value, note }: { label: string; value: string; note: string }) => (
  <div className="flex min-w-0 break-inside-avoid flex-col gap-1 rounded-md border p-3">
    <span className="text-xs font-semibold uppercase text-muted-foreground">{label}</span>
    <span className="text-lg font-bold wrap-break-word tabular-nums">{value}</span>
    <span className="text-xs text-muted-foreground">{note}</span>
  </div>
);

export const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="flex flex-col gap-2">
    <h3 className="text-sm font-semibold">{title}</h3>
    {children}
  </section>
);

export const Kpis = ({ report }: { report: MonthlyReport }) => {
  const { t } = useTranslation('retail');
  const { currency, number } = useFormat();
  const { issued, previousIssued, received, shrinkage, visits } = report;
  const change = previousIssued > 0 ? Math.round((issued.value / previousIssued - 1) * 100) : null;

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 print:grid-cols-2">
      <Kpi
        label={t('report-issued', 'Goods out (at cost)')}
        value={currency(issued.value, CURRENCY)}
        note={
          change === null
            ? t('report-units', { units: number(issued.units), defaultValue: '{{units}} units' })
            : t('report-change', {
                change: `${change > 0 ? '+' : ''}${change}%`,
                defaultValue: '{{change}} on last month',
              })
        }
      />
      <Kpi
        label={t('report-received', 'Received from suppliers')}
        value={currency(received.value, CURRENCY)}
        note={t('report-receipts', {
          count: received.receipts,
          defaultValue: '{{count}} receipts',
        })}
      />
      <Kpi
        label={t('report-shrinkage', 'Losses')}
        value={currency(shrinkage, CURRENCY)}
        note={t('report-of-out', {
          share: percent(shrinkage, issued.value),
          defaultValue: '{{share}} of goods out',
        })}
      />
      <Kpi
        label={t('report-visits', 'Store visits done')}
        value={visits ? percent(visits.done, visits.planned) : '—'}
        note={
          visits
            ? t('report-visits-note', {
                done: visits.done,
                planned: visits.planned,
                missed: visits.missed,
                defaultValue: '{{done}} of {{planned}}, {{missed}} missed',
              })
            : ''
        }
      />
    </div>
  );
};

const share = (value: number, top: number) => `${Math.round((value / Math.max(top, 1)) * 100)}%`;

export const WeeksChart = ({ weeks }: { weeks: MonthlyReport['weeks'] }) => {
  const { currency } = useFormat();
  const top = Math.max(0, ...weeks.map((week) => week.value));

  return (
    <div className="flex flex-col gap-1">
      <div className="flex h-40 break-inside-avoid items-end gap-1.5 border-b">
        {weeks.map((week) => (
          <div
            key={week.week}
            className="flex h-full flex-1 items-end justify-center"
            title={`${week.week}: ${currency(week.value, CURRENCY)}`}
          >
            <div
              data-retail-report-chart-bar
              className="h-(--bar) w-full max-w-6 rounded-t bg-primary"
              style={{ '--bar': share(week.value, top) }}
            />
          </div>
        ))}
      </div>
      <div className="flex gap-1.5 text-xs text-muted-foreground">
        {weeks.map((week, index) => (
          <span key={week.week} className="flex-1 text-center tabular-nums">
            {index % 2 === 1 ? week.week.slice(5).replace('-', '/') : ''}
          </span>
        ))}
      </div>
    </div>
  );
};

export const SourcesTable = ({ issued }: { issued: MonthlyReport['issued'] }) => {
  const { t } = useTranslation('retail');
  const { currency } = useFormat();

  const rows = [
    { key: 'pos', label: t('report-pos', 'POS sales'), value: issued.pos },
    { key: 'deals', label: t('rep-orders', 'Sales rep orders'), value: issued.deals },
    { key: 'manual', label: t('report-manual', 'Other issues'), value: issued.manual },
  ];

  return (
    <ReportTable>
      <ReportTable.Header>
        <ReportTable.Row>
          <ReportTable.Head>{t('report-source', 'Where it went')}</ReportTable.Head>
          <ReportTable.Head className="text-right">{t('value', 'Value')}</ReportTable.Head>
          <ReportTable.Head className="text-right">{t('share', 'Share')}</ReportTable.Head>
        </ReportTable.Row>
      </ReportTable.Header>
      <ReportTable.Body>
        {rows.map((row) => (
          <ReportTable.Row key={row.key}>
            <ReportTable.Cell>{row.label}</ReportTable.Cell>
            <ReportTable.Cell className="text-right whitespace-nowrap break-normal">
              {currency(row.value, CURRENCY)}
            </ReportTable.Cell>
            <ReportTable.Cell className="text-right whitespace-nowrap break-normal">
              {percent(row.value, issued.value)}
            </ReportTable.Cell>
          </ReportTable.Row>
        ))}
      </ReportTable.Body>
    </ReportTable>
  );
};

export const ProductsTable = ({ products }: { products: MonthlyReport['products'] }) => {
  const { t } = useTranslation('retail');
  const { currency, number } = useFormat();

  return (
    <ReportTable>
      <ReportTable.Header>
        <ReportTable.Row>
          <ReportTable.Head>{t('product', 'Product')}</ReportTable.Head>
          <ReportTable.Head className="text-right">{t('units', 'Units')}</ReportTable.Head>
          <ReportTable.Head className="text-right">{t('value', 'Value')}</ReportTable.Head>
        </ReportTable.Row>
      </ReportTable.Header>
      <ReportTable.Body>
        {products.map((product) => (
          <ReportTable.Row key={product.productId}>
            <ReportTable.Cell>
              <ProductsInline productIds={[product.productId]} productQueries={productQueries} />
            </ReportTable.Cell>
            <ReportTable.Cell className="text-right whitespace-nowrap break-normal">
              {number(product.units)}
            </ReportTable.Cell>
            <ReportTable.Cell className="text-right whitespace-nowrap break-normal">
              {currency(product.value, CURRENCY)}
            </ReportTable.Cell>
          </ReportTable.Row>
        ))}
      </ReportTable.Body>
    </ReportTable>
  );
};

export const ZonesTable = ({ zones }: { zones: MonthlyReport['zones'] }) => {
  const { t } = useTranslation('retail');

  return (
    <ReportTable>
      <ReportTable.Header>
        <ReportTable.Row>
          <ReportTable.Head>{t('zone', 'Zone')}</ReportTable.Head>
          <ReportTable.Head className="text-right">{t('stores', 'Stores')}</ReportTable.Head>
          <ReportTable.Head className="text-right">{t('store-active', 'Active')}</ReportTable.Head>
        </ReportTable.Row>
      </ReportTable.Header>
      <ReportTable.Body>
        {zones.map((zone) => (
          <ReportTable.Row key={zone.id}>
            <ReportTable.Cell>
              {zone.code} · {zone.name}
            </ReportTable.Cell>
            <ReportTable.Cell className="text-right">
              {zone.storesActive}/{zone.storesTotal}
            </ReportTable.Cell>
            <ReportTable.Cell className="text-right">
              {percent(zone.storesActive, zone.storesTotal)}
            </ReportTable.Cell>
          </ReportTable.Row>
        ))}
      </ReportTable.Body>
    </ReportTable>
  );
};
