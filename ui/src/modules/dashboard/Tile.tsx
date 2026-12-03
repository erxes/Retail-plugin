import type { Icon } from '@tabler/icons-react';
import { IconChevronRight } from '@tabler/icons-react';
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

export const Figure = ({
  icon: FigureIcon,
  title,
  value,
  note,
  to,
  tone = 'default',
}: {
  icon: Icon;
  title: string;
  value: string;
  note: string;
  to: string;
  tone?: Tone;
}) => (
  <Link
    to={to}
    className="group flex flex-col gap-3 rounded-lg border bg-background p-4 shadow-xs transition-colors hover:border-primary/40"
  >
    <div className="flex items-center gap-2">
      <span className={cn('flex size-8 items-center justify-center rounded-md', TONES[tone].icon)}>
        <FigureIcon className="size-4" />
      </span>
      <span className="flex-1 truncate text-xs font-medium text-muted-foreground">{title}</span>
      <IconChevronRight className="size-4 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
    </div>
    <span className={cn('text-2xl font-semibold tabular-nums', TONES[tone].value)}>{value}</span>
    <span className="truncate text-xs text-muted-foreground">{note}</span>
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
