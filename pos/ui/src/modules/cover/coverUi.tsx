import { cn, Input } from 'erxes-ui';
import type { ReactNode } from 'react';
import { formatNum } from '@/lib/money';

export const AmountInput = ({
  value,
  onChange,
  label,
  whole = false,
  className,
}: {
  value: number;
  onChange: (value: number) => void;
  label: string;
  whole?: boolean;
  className?: string;
}) => (
  <Input
    aria-label={label}
    type="number"
    variant="secondary"
    inputMode={whole ? 'numeric' : 'decimal'}
    min={0}
    step={whole ? 1 : 'any'}
    placeholder="0"
    value={value || ''}
    onFocus={(event) => event.target.select()}
    onChange={(event) => {
      const typed = event.target.valueAsNumber;
      const next = Number.isFinite(typed) && typed > 0 ? typed : 0;

      onChange(whole ? Math.trunc(next) : next);
    }}
    className={cn('text-right tabular-nums', className)}
  />
);

/**
 * A payment's count against what the system expected, as the cashier reads it on screen and on
 * the cover's receipt: −5,000 short, +3,000 over. `short` is the expected less the counted.
 */
export const differenceText = (short: number) =>
  `${short > 0 ? '−' : short < 0 ? '+' : ''}${formatNum(Math.abs(short))}`;

export const Difference = ({ value, pending = false }: { value: number; pending?: boolean }) => {
  if (pending) return <span className="text-muted-foreground">Тоолоогүй</span>;

  return (
    <span
      className={cn(
        'font-semibold tabular-nums',
        value === 0 && 'text-success-text',
        value > 0 && 'text-destructive-text',
        value < 0 && 'text-warning-text',
      )}
    >
      {differenceText(value)}
    </span>
  );
};

export const CoverBlock = ({
  title,
  description,
  action,
  children,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  children: ReactNode;
}) => (
  <section className="flex min-w-0 flex-col gap-2">
    <div className="flex min-h-7 items-center gap-3">
      <div className="flex min-w-0 flex-1 items-baseline gap-2">
        <h2 className="flex-none text-sm font-medium">{title}</h2>
        {description && <p className="truncate text-xs text-muted-foreground">{description}</p>}
      </div>
      {action && <div className="flex-none">{action}</div>}
    </div>
    {children}
  </section>
);
