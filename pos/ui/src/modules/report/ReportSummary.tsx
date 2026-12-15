import {
  type Icon,
  IconPackage,
  IconReceipt,
  IconTrendingUp,
  IconWallet,
} from '@tabler/icons-react';
import { Empty, InfoCard } from 'erxes-ui';
import { useConfig } from '@/hooks/useConfig';
import { formatMoney, formatNum } from '@/lib/money';
import type { ReportPart } from '@/lib/types';
import { percent, ReportBreakdown } from './ReportBreakdown';
import { ReportProductsTable } from './ReportProductsTable';
import { reportTotals } from './reportTotals';

const StatTile = ({
  icon: StatIcon,
  label,
  value,
  hint,
}: {
  icon: Icon;
  label: string;
  value: string;
  hint?: string;
}) => (
  <InfoCard title={label}>
    <InfoCard.Content>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate text-lg font-semibold tabular-nums">{value}</div>
          {Boolean(hint) && (
            <div className="mt-0.5 truncate text-xs text-muted-foreground">{hint}</div>
          )}
        </div>
        <StatIcon className="size-4 flex-none text-muted-foreground" aria-hidden />
      </div>
    </InfoCard.Content>
  </InfoCard>
);

const NoOrders = () => (
  <Empty variant="outline">
    <Empty.Header>
      <Empty.Media variant="icon">
        <IconReceipt />
      </Empty.Media>
      <Empty.Title>Захиалга олдсонгүй</Empty.Title>
      <Empty.Description>Сонгосон хугацаанд гүйлгээ хийгдээгүй байна</Empty.Description>
    </Empty.Header>
  </Empty>
);

export const ReportSummary = ({ report }: { report: ReportPart[] }) => {
  const { config, currency } = useConfig();
  const money = (amount: number) => formatMoney(amount, currency);

  if (!report.length) return <NoOrders />;

  const totals = reportTotals(config, report);
  const topPayment = totals.payments[0];

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile
          icon={IconTrendingUp}
          label="Нийт борлуулалт"
          value={money(totals.total)}
          hint={`${totals.cashiers.length} ажилтан`}
        />
        <StatTile icon={IconReceipt} label="Баримтын тоо" value={formatNum(totals.count)} />
        <StatTile
          icon={IconWallet}
          label="Дундаж баримт"
          value={money(totals.count ? Math.round(totals.total / totals.count) : 0)}
          hint={
            topPayment
              ? `${topPayment.label} · ${percent(topPayment.amount, totals.total).toFixed(0)}%`
              : ''
          }
        />
        <StatTile
          icon={IconPackage}
          label="Борлуулсан бараа"
          value={`${formatNum(totals.productCount)} ш`}
          hint={`${totals.products.length} төрөл`}
        />
      </div>
      <ReportBreakdown totals={totals} money={money} />
      <InfoCard title={`Борлуулсан бараа · ${totals.products.length}`}>
        <ReportProductsTable products={totals.products} />
      </InfoCard>
    </div>
  );
};
