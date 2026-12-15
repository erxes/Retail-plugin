import { IconArrowRight, IconHistory } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { Badge } from 'erxes-ui';
import { useConfig } from '@/hooks/useConfig';
import { formatDate } from '@/lib/dates';
import { orpc } from '@/lib/orpc';
import { ORDER_LOG_ACTIONS, type OrderLog } from '@/modules/logs/orderLogUtils';
import { useLogFormat, useUserLabel } from '@/modules/logs/useUserLabel';
import { type ChangeLine, changeLines } from './changeLines';
import { PanelEmpty } from '@/modules/records/SidePanel';

const Line = ({ line }: { line: ChangeLine }) => (
  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-sm">
    <span className="min-w-0 flex-1 truncate text-muted-foreground">{line.label}</span>
    <span className="flex min-w-0 items-center gap-1.5 font-medium">
      {line.before !== undefined && (
        <>
          <span className="break-all text-muted-foreground line-through decoration-muted-foreground/50">
            {line.before}
          </span>
          <IconArrowRight
            className="size-3.5 flex-none text-muted-foreground"
            aria-label="болсон"
          />
        </>
      )}
      {line.tone ? (
        <Badge variant={line.tone === 'added' ? 'success' : 'destructive'}>{line.after}</Badge>
      ) : (
        <span className="break-all">{line.after}</span>
      )}
    </span>
  </div>
);

const LogEntry = ({ log, author, last }: { log: OrderLog; author: string; last: boolean }) => {
  const format = useLogFormat();
  const lines = changeLines(log, format);

  return (
    <li className="flex gap-3">
      <div className="flex flex-none flex-col items-center">
        <span className="mt-1 size-2.5 flex-none rounded-full bg-primary" aria-hidden />
        {!last && <span className="w-px flex-1 bg-border" aria-hidden />}
      </div>
      <div className="min-w-0 flex-1 pb-5">
        <div className="mb-2 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
          <span className="font-medium tabular-nums text-foreground">
            {formatDate(log.occurredAt)}
          </span>
          <span>· {author}</span>
          <span>· {ORDER_LOG_ACTIONS[log.action].label}</span>
        </div>
        {lines.length ? (
          <div className="divide-y rounded-lg border bg-background">
            {lines.map((line) => (
              <Line key={line.key} line={line} />
            ))}
          </div>
        ) : (
          <div className="text-xs text-muted-foreground">Харагдах өөрчлөлт алга</div>
        )}
      </div>
    </li>
  );
};

export const OrderChangeLogs = ({ orderId }: { orderId: string }) => {
  const { isAdmin } = useConfig();
  const userLabel = useUserLabel();

  const { data } = useQuery({
    ...orpc.logs.list.queryOptions({ input: { orderId, perPage: 200 } }),
    enabled: isAdmin,
  });

  const logs = data?.logs ?? [];

  if (!logs.length) return <PanelEmpty icon={IconHistory}>Өөрчлөлт бүртгэгдээгүй</PanelEmpty>;

  return (
    <ol className="flex flex-col px-4 py-3">
      {logs.map((log, index) => (
        <LogEntry
          key={log.id}
          log={log}
          author={userLabel(log.userId)}
          last={index === logs.length - 1}
        />
      ))}
    </ol>
  );
};
