import { IconBuilding, IconCheck, IconPlus, IconUserCircle, IconX } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { Button, Command, cn, Kbd, Popover } from 'erxes-ui';
import { useAtom, useSetAtom } from 'jotai';
import { useState } from 'react';
import { useDebounce } from 'use-debounce';
import { useHotkey } from '@/hooks/useHotkey';
import { useErxesOff } from '@/hooks/useSyncStatus';
import { orpc } from '@/lib/orpc';
import { cartChangedAtom } from '@/store/cart.store';
import { type Buyer, buyerAtom } from '@/store/order.store';
import { BuyerAdd } from './BuyerAdd';

type Kind = Buyer['kind'];

const KIND_LABELS: Record<Kind, string> = { customer: 'Хэрэглэгч', company: 'Байгууллага' };

const ADD = 'add';

const useBuyerSearch = (kind: Kind, query: string) => {
  const [term] = useDebounce(query.trim(), 300);

  const { data, error, isFetching } = useQuery({
    ...orpc.buyers.search.queryOptions({ input: { kind, search: term } }),
    enabled: term.length > 0,
    retry: false,
  });

  const searching = isFetching || term !== query.trim();

  return { buyers: term && !searching ? (data ?? []) : [], searching, error };
};

const useActiveRow = (rows: string, first: string) => {
  const [moved, setMoved] = useState({ rows: '', value: '' });

  return [
    moved.rows === rows ? moved.value : first,
    (value: string) => setMoved({ rows, value }),
  ] as const;
};

const BuyerOptions = ({
  kind,
  pickedId,
  onPick,
  onAdd,
}: {
  kind: Kind;
  pickedId?: string;
  onPick: (buyer: Buyer) => void;
  onAdd: (search: string) => void;
}) => {
  const [query, setQuery] = useState('');
  const { buyers, searching, error } = useBuyerSearch(kind, query);
  const label = KIND_LABELS[kind];

  const [active, setActive] = useActiveRow(
    `${kind}:${buyers.map((one) => one.id).join()}`,
    buyers[0]?.id ?? ADD,
  );

  return (
    <Command shouldFilter={false} value={active} onValueChange={setActive}>
      <Command.Input placeholder={`${label} хайх`} value={query} onValueChange={setQuery} />
      <Command.List>
        {(searching || !buyers.length) && (
          <div
            className={cn(
              'py-6 text-center text-sm text-muted-foreground',
              error && !searching && 'text-destructive-text',
            )}
          >
            {searching ? 'Хайж байна...' : (error?.message ?? `${label} олдсонгүй`)}
          </div>
        )}
        {buyers.length > 0 && (
          <Command.Group>
            {buyers.map((buyer) => (
              <Command.Item
                key={buyer.id}
                value={buyer.id}
                checked={buyer.id === pickedId}
                onSelect={() => onPick(buyer)}
              >
                <IconCheck className={buyer.id === pickedId ? 'opacity-100' : 'opacity-0'} />
                <span className="truncate">{buyer.name}</span>
                <span className="ml-auto pl-2 text-muted-foreground">
                  {buyer.phone ?? buyer.email ?? buyer.code}
                </span>
              </Command.Item>
            ))}
          </Command.Group>
        )}
        {kind === 'customer' && (
          <>
            <Command.Separator />
            <Command.Group>
              <Command.Item value={ADD} onSelect={() => onAdd(query)}>
                <IconPlus />
                Хэрэглэгч нэмэх
              </Command.Item>
            </Command.Group>
          </>
        )}
      </Command.List>
    </Command>
  );
};

const KindSwitch = ({ kind, onSwitch }: { kind: Kind; onSwitch: () => void }) => (
  <Button
    onClick={onSwitch}
    variant="outline"
    size="icon"
    tone="muted"
    aria-label="Хэрэглэгч, байгууллага солих"
    className="size-8 flex-none"
  >
    {kind === 'company' ? <IconBuilding /> : <IconUserCircle />}
  </Button>
);

const FieldText = ({
  buyer,
  label,
  off,
}: {
  buyer: Buyer | null;
  label: string;
  /** Why no buyer can be looked up now. */
  off: string | null;
}) => {
  if (buyer) return <span className="truncate">{buyer.name}</span>;

  return (
    <span className="flex min-w-0 items-center gap-2 text-muted-foreground">
      <span className="truncate">
        {off ? `${label} сонгох боломжгүй · ${off}` : `${label} сонгох`}
      </span>
      {!off && (
        <Kbd variant="foreground" className="pointer-coarse:hidden">
          F9
        </Kbd>
      )}
    </span>
  );
};

export const BuyerPicker = () => {
  const off = useErxesOff();
  const [buyer, setBuyer] = useAtom(buyerAtom);
  const setChanged = useSetAtom(cartChangedAtom);
  const [searchKind, setSearchKind] = useState<Kind>('customer');
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState<string | null>(null);
  const kind = buyer?.kind ?? searchKind;
  const label = KIND_LABELS[kind];

  useHotkey('F9', () => setOpen(off === null));

  const choose = (next: Buyer | null) => {
    setBuyer(next && { id: next.id, kind: next.kind, name: next.name, code: next.code });
    setChanged(true);
    setOpen(false);
    setAdding(null);
  };

  const switchKind = () => {
    setSearchKind(kind === 'customer' ? 'company' : 'customer');

    if (buyer) choose(null);
  };

  return (
    <>
      <div className="relative flex items-center gap-2">
        <KindSwitch kind={kind} onSwitch={switchKind} />
        <Popover open={open} onOpenChange={setOpen}>
          <Popover.Trigger
            disabled={off !== null}
            render={
              <Button
                variant="outline"
                role="combobox"
                aria-expanded={open}
                aria-label={`${label} хайх`}
                className="h-8 w-full min-w-0 justify-start"
              />
            }
          >
            <FieldText buyer={buyer} label={label} off={off} />
          </Popover.Trigger>
          {buyer && (
            <Button
              variant="secondary"
              size="icon"
              aria-label={`${label} хасах`}
              className="absolute right-2 top-1/2 size-5 -translate-y-1/2"
              onClick={() => choose(null)}
            >
              <IconX />
            </Button>
          )}
          <Popover.Content variant="flush" align="start" className="w-(--anchor-width)">
            <BuyerOptions
              kind={kind}
              pickedId={buyer?.id}
              onPick={(next) => choose(next.id === buyer?.id ? null : next)}
              onAdd={(search) => {
                setOpen(false);
                setAdding(search);
              }}
            />
          </Popover.Content>
        </Popover>
      </div>
      <BuyerAdd search={adding} onAdded={choose} onClose={() => setAdding(null)} />
    </>
  );
};
