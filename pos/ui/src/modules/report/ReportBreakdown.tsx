import { type Icon, IconCash, IconDeviceMobile, IconWallet } from '@tabler/icons-react';
import { Avatar, InfoCard } from 'erxes-ui';
import type { CSSProperties, ReactNode } from 'react';
import { formatNum } from '@/lib/money';
import type { reportTotals } from './reportTotals';

type Totals = ReturnType<typeof reportTotals>;

const PAYMENT_ICONS: Record<string, Icon> = { cash: IconCash, mobile: IconDeviceMobile };

export const percent = (part: number, whole: number) =>
  whole ? Math.min((part / whole) * 100, 100) : 0;

const initials = (text: string) =>
  text
    .replace(/@.*/, '')
    .split(/[\s._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase())
    .join('') || '?';

const BarRow = ({
  rank,
  lead,
  label,
  value,
  meta,
  share,
}: {
  rank?: number;
  lead: ReactNode;
  label: string;
  value: string;
  meta: string;
  share: number;
}) => {
  const width: CSSProperties & Record<'--share', string> = { '--share': `${share}%` };

  return (
    <div className="flex items-center gap-3 py-1">
      {rank !== undefined && (
        <span className="w-4 flex-none text-right text-xs tabular-nums text-muted-foreground">
          {rank}
        </span>
      )}
      <div className="flex-none">{lead}</div>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-3 text-sm">
          <span className="truncate font-medium">{label}</span>
          <span className="flex-none font-semibold tabular-nums">{value}</span>
        </div>
        <div className="mt-1.5 flex items-center gap-3">
          <div className="h-1 flex-1 overflow-hidden rounded-full bg-muted">
            <div className="h-full w-(--share) rounded-full bg-primary" style={width} />
          </div>
          <span className="flex-none text-2xs tabular-nums text-muted-foreground">{meta}</span>
        </div>
      </div>
    </div>
  );
};

const PaymentIcon = ({ type }: { type: string }) => {
  const PaymentGlyph = PAYMENT_ICONS[type] ?? IconWallet;

  return (
    <span className="flex size-6 items-center justify-center rounded-md bg-muted text-muted-foreground">
      <PaymentGlyph className="size-3.5" aria-hidden />
    </span>
  );
};

export const ReportBreakdown = ({
  totals,
  money,
}: {
  totals: Totals;
  money: (amount: number) => string;
}) => {
  const top = totals.cashiers[0]?.amount ?? 0;

  return (
    <div className="grid gap-4 @2xl:grid-cols-2">
      <InfoCard title="Төлбөрийн хэлбэр">
        <InfoCard.Content>
          {totals.payments.map(({ type, label, amount }) => (
            <BarRow
              key={type}
              lead={<PaymentIcon type={type} />}
              label={label}
              value={money(amount)}
              meta={`${percent(amount, totals.total).toFixed(0)}%`}
              share={percent(amount, totals.total)}
            />
          ))}
        </InfoCard.Content>
      </InfoCard>
      <InfoCard title="Ажилчдаар">
        <InfoCard.Content>
          {totals.cashiers.map(({ id, name, amount, count }, index) => (
            <BarRow
              key={id}
              rank={index + 1}
              lead={
                <Avatar size="sm">
                  <Avatar.Fallback>{initials(name)}</Avatar.Fallback>
                </Avatar>
              }
              label={name}
              value={money(amount)}
              meta={`${formatNum(count)} баримт`}
              share={percent(amount, top)}
            />
          ))}
        </InfoCard.Content>
      </InfoCard>
    </div>
  );
};
