import { useMutation, useQueryClient } from '@tanstack/react-query';
import { parseISO, subDays } from 'date-fns';
import { Alert, Button, cn, Input, Spinner, toast, toIsoDay } from 'erxes-ui';
import { useState } from 'react';
import { useSyncStatus } from '@/hooks/useSyncStatus';
import { orpc } from '@/lib/orpc';

const showError = ({ message }: Error) => toast({ variant: 'destructive', title: message });

export const SyncOrders = () => {
  const queryClient = useQueryClient();

  const send = useMutation(
    orpc.sync.now.mutationOptions({
      onSuccess: async () => {
        toast({ variant: 'success', title: 'Захиалгыг erxes рүү илгээлээ' });
        await queryClient.invalidateQueries({ queryKey: orpc.sync.key() });
      },
      onError: showError,
    }),
  );

  return (
    <Button variant="outline" disabled={send.isPending} onClick={() => send.mutate({})}>
      {send.isPending && <Spinner size="sm" />}
      Захиалга илгээх
    </Button>
  );
};

const Stat = ({ label, value, alert }: { label: string; value: number; alert?: boolean }) => (
  <div className={cn('rounded-lg border px-3 py-2', alert && 'border-destructive/40')}>
    <div className="text-xs text-muted-foreground">{label}</div>
    <div className={cn('text-base font-semibold tabular-nums', alert && 'text-destructive-text')}>
      {value}
    </div>
  </div>
);

export const SyncState = () => {
  const { data } = useSyncStatus();
  const refused = data?.refused ?? [];

  return (
    <div className="flex flex-col gap-2">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label="Илгээгдээгүй" value={data?.pending ?? 0} />
        <Stat label="Илгээгдсэн" value={data?.synced ?? 0} />
        <Stat label="Татгалзсан" value={refused.length} alert={refused.length > 0} />
        <Stat label="Илгээгдээгүй хаалт" value={data?.coversWaiting ?? 0} />
      </div>
      {refused.length > 0 && (
        <Alert variant="destructive">
          <Alert.Title>erxes эдгээр захиалгаас татгалзсан</Alert.Title>
          <Alert.Description>
            <p>Шалтгааныг менежертээ хэлж засуулаад «Захиалга илгээх» дарна уу.</p>
            <ul className="flex flex-col gap-1">
              {refused.map((one) => (
                <li key={one.id}>
                  <span className="font-semibold tabular-nums">{one.number}</span>: {one.error}
                </li>
              ))}
            </ul>
          </Alert.Description>
        </Alert>
      )}
    </div>
  );
};

export const DeleteOrders = () => {
  const [before, setBefore] = useState(() => toIsoDay(subDays(new Date(), 30)));

  const remove = useMutation(
    orpc.sync.deleteOrders.mutationOptions({
      onSuccess: ({ deleted }) =>
        toast({ variant: 'success', title: `${deleted} захиалга устгалаа` }),
      onError: showError,
    }),
  );

  return (
    <>
      <Input
        id="delete-before"
        type="date"
        className="w-40"
        value={before}
        onChange={(event) => setBefore(event.target.value)}
      />
      <Button
        variant="outline"
        tone="destructive"
        disabled={!before || remove.isPending}
        onClick={() => remove.mutate({ before: parseISO(before) })}
      >
        {remove.isPending && <Spinner size="sm" />}
        Захиалга цэвэрлэх
      </Button>
    </>
  );
};
