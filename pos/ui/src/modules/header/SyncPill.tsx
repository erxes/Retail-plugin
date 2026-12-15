import { badgeVariants, cn } from 'erxes-ui';
import { Link } from 'react-router';
import { OFFLINE_HINT, useSyncStatus } from '@/hooks/useSyncStatus';

type Tone = 'success' | 'warning' | 'destructive';

const dots: Record<Tone, string> = {
  success: 'bg-success',
  warning: 'bg-warning',
  destructive: 'bg-destructive',
};

export const SyncPill = () => {
  const { data, isError } = useSyncStatus();

  if (!data && !isError) return null;

  const refused = data?.refused.length ?? 0;
  const pending = data?.pending ?? 0;

  const state: { tone: Tone; text: string } = isError
    ? { tone: 'destructive', text: 'Хаб хариулахгүй байна' }
    : data && !data.online
      ? {
          tone: 'warning',
          text: pending ? `${OFFLINE_HINT} · ${pending} захиалга хүлээгдэж байна` : OFFLINE_HINT,
        }
      : refused
        ? { tone: 'destructive', text: `${refused} захиалга буцаагдсан` }
        : pending
          ? { tone: 'warning', text: `${pending} захиалга илгээгдээгүй` }
          : { tone: 'success', text: 'Бүгд илгээгдсэн' };

  return (
    <Link
      to="/settings"
      title="Захиалгын илгээлт: тохиргоонд дахин илгээнэ"
      className={cn(
        badgeVariants({ variant: state.tone, size: 'lg' }),
        'hidden flex-none lg:inline-flex',
      )}
    >
      <span className={cn('size-1.5 rounded-full', dots[state.tone])} aria-hidden />
      {state.text}
    </Link>
  );
};
