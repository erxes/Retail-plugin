import { badgeVariants, cn } from 'erxes-ui';
import { useAtomValue, useSetAtom } from 'jotai';
import { Link } from 'react-router';
import { useSyncStatus } from '@/hooks/useSyncStatus';
import { clockWords } from '@/lib/clock';
import { connectAskAtom } from '@/store/connect.store';
import { onTillAtom } from '@/store/device.store';

type Tone = 'success' | 'warning' | 'destructive';

interface State {
  tone: Tone;
  text: string;
  /** The same on a screen with less room. */
  short: string;
  /** Pressed, it asks for a link or a code to connect with. */
  asks?: boolean;
}

const dots: Record<Tone, string> = {
  success: 'bg-success',
  warning: 'bg-warning',
  destructive: 'bg-destructive',
};

type Status = NonNullable<ReturnType<typeof useSyncStatus>['data']>;

const ALL_SENT: State = { tone: 'success', text: 'Бүгд илгээгдсэн', short: 'Бүгд илгээгдсэн' };

/** What the till has to say of itself, the worst first: what someone must see to, then what passes. */
const statesOf = ({
  clockOff,
  connection,
  refused,
  elsewhere,
  pending,
}: Status): (State | false)[] => [
  clockOff !== null && {
    tone: 'destructive',
    text: `Төхөөрөмжийн цаг ${clockWords(clockOff)} байна`,
    short: 'Цаг буруу',
  },
  connection === 'disconnected' && {
    tone: 'destructive',
    text: 'Кассаа дахин холбоно уу',
    short: 'Дахин холбох',
    asks: true,
  },
  refused.length > 0 && {
    tone: 'destructive',
    text: `erxes ${refused.length} захиалгаас татгалзсан`,
    short: `${refused.length} татгалзсан`,
  },
  // With no internet what another POS sold only waits, as everything does.
  connection === 'online' &&
    elsewhere.length > 0 && {
      tone: 'destructive',
      text: `${elsewhere.map(({ name }) => `«${name}»`).join(', ')} кассын борлуулалт илгээгдээгүй`,
      short: 'Өөр касс илгээгдээгүй',
    },
  connection === 'offline' && {
    tone: 'warning',
    text: pending
      ? `Интернэтгүй · ${pending} захиалга хүлээгдэж байна`
      : 'Интернэтгүй · борлуулалт үргэлжилнэ',
    short: 'Интернэтгүй',
  },
  pending > 0 && {
    tone: 'warning',
    text: `${pending} захиалга илгээгдээгүй`,
    short: `${pending} илгээгдээгүй`,
  },
];

const worstOf = (status: Status) => statesOf(status).find((one) => one !== false) ?? ALL_SENT;

const NO_ANSWER: State = {
  tone: 'destructive',
  text: 'Касс хариу өгөхгүй байна',
  short: 'Хариу алга',
};

/** Whether the till's sales reach erxes, and the way to what to do when they don't. */
export const SyncPill = () => {
  const setAsk = useSetAtom(connectAskAtom);
  const onTill = useAtomValue(onTillAtom);
  const { data, isError } = useSyncStatus();

  if (!data && !isError) return null;

  const { tone, text, short, asks } = data && !isError ? worstOf(data) : NO_ANSWER;

  const className = cn(
    badgeVariants({ variant: tone, size: 'lg' }),
    'min-w-0 flex-none cursor-pointer pointer-coarse:h-9',
    // All is well: a small screen needs no word of it.
    tone === 'success' && 'hidden lg:inline-flex',
  );

  const words = (
    <>
      <span className={cn('size-1.5 flex-none rounded-full', dots[tone])} aria-hidden />
      <span className="xl:hidden">{short}</span>
      <span className="hidden max-w-100 truncate xl:inline">{text}</span>
    </>
  );

  if (asks && onTill)
    return (
      <button type="button" title={text} className={className} onClick={() => setAsk('again')}>
        {words}
      </button>
    );

  return (
    <Link to="/settings?section=sync" title={text} className={className}>
      {words}
    </Link>
  );
};
