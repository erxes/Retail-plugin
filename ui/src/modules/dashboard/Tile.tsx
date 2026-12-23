import type { Icon } from '@tabler/icons-react';
import { IconArrowDownRight, IconArrowUpRight, IconChevronRight } from '@tabler/icons-react';
import { cn } from 'erxes-ui';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

export type Tone = 'default' | 'success' | 'warning' | 'destructive';

const TONES: Record<Tone, { icon: string; value: string }> = {
  default: { icon: 'bg-primary/10 text-primary-text', value: '' },
  success: { icon: 'bg-success/10 text-(--success-text)', value: '' },
  warning: { icon: 'bg-warning/10 text-warning-text', value: 'text-warning-text' },
  destructive: { icon: 'bg-destructive/10 text-destructive-text', value: 'text-destructive-text' },
};

const Delta = ({ change, label }: { change: number; label: string }) => {
  const Arrow = change < 0 ? IconArrowDownRight : IconArrowUpRight;

  return (
    <span
      className={cn(
        'flex shrink-0 items-center font-medium tabular-nums',
        change < 0 ? 'text-destructive-text' : 'text-(--success-text)',
      )}
    >
      <Arrow className="size-3.5" />
      {label}
    </span>
  );
};

export const Figure = ({
  icon: FigureIcon,
  title,
  value,
  note,
  to,
  tone = 'default',
  delta,
  trend,
}: {
  icon: Icon;
  title: string;
  value: string;
  note: string;
  to: string;
  tone?: Tone;
  delta?: { change: number; label: string };
  trend?: ReactNode;
}) => (
  <Link
    to={to}
    className="group flex flex-col gap-3 rounded-lg border bg-background p-4 shadow-xs transition-colors hover:border-primary/40"
  >
    <div className="flex items-center gap-2">
      <span className={cn('flex size-8 items-center justify-center rounded-md', TONES[tone].icon)}>
        <FigureIcon className="size-4" />
      </span>
      <span className="min-w-0 flex-1 text-xs font-medium text-muted-foreground">{title}</span>
      <IconChevronRight className="size-4 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
    </div>
    <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-2">
      <span className={cn('text-2xl font-semibold tabular-nums', TONES[tone].value)}>{value}</span>
      {trend}
    </div>
    <span className="flex min-w-0 items-start gap-1.5 text-xs text-muted-foreground">
      {delta && <Delta {...delta} />}
      <span className="min-w-0">{note}</span>
    </span>
  </Link>
);

export const Tile = ({
  title,
  badge,
  to,
  more,
  children,
  className,
}: {
  title: string;
  badge?: ReactNode;
  to?: string;
  more?: string;
  children: ReactNode;
  className?: string;
}) => (
  <section className={cn('flex flex-col rounded-lg border bg-background shadow-xs', className)}>
    <header className="flex h-11 items-center gap-2 border-b px-4">
      <h3 className="text-sm font-medium">{title}</h3>
      {badge}
      {to && more && (
        <Link to={to} className="ml-auto text-xs text-primary-text hover:underline">
          {more}
        </Link>
      )}
    </header>
    <div className="flex flex-1 flex-col p-4">{children}</div>
  </section>
);

export const Nothing = ({ children }: { children: ReactNode }) => (
  <p className="flex flex-1 items-center justify-center py-6 text-xs text-muted-foreground">
    {children}
  </p>
);
