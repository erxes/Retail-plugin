import { IconReceipt } from '@tabler/icons-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Badge, Button, Spinner, toast } from 'erxes-ui';
import { useConfig } from '@/hooks/useConfig';
import { formatMoney } from '@/lib/money';
import { orpc } from '@/lib/orpc';
import type { Receipt } from '@/lib/types';
import type { BadgeTone } from './OrderBadges';
import { PanelEmpty } from '@/modules/records/SidePanel';

const STATUS = {
  pending: { label: 'Илгээж байна', tone: 'warning' },
  success: { label: 'Амжилттай', tone: 'success' },
  failed: { label: 'Алдаатай', tone: 'destructive' },
} as const satisfies Record<Receipt['status'], { label: string; tone: BadgeTone }>;

const KIND: Record<Receipt['kind'], string> = { put: 'Баримт', return: 'Буцаалт' };

const failed = (description: string) => toast({ variant: 'destructive', description });

const Retry = ({ receipt }: { receipt: Receipt }) => {
  const queryClient = useQueryClient();

  const retry = useMutation(
    orpc.receipts.retry.mutationOptions({
      onSuccess: async (after) => {
        await queryClient.invalidateQueries({ queryKey: orpc.receipts.key() });

        if (after.status === 'failed') failed(after.error ?? 'И-баримт дахин гарсангүй');
      },
      onError: ({ message }) => failed(message),
    }),
  );

  return (
    <Button
      size="sm"
      variant="outline"
      disabled={retry.isPending}
      onClick={() => retry.mutate({ id: receipt.id })}
    >
      {retry.isPending && <Spinner size="sm" />}
      Дахин илгээх
    </Button>
  );
};

const ReceiptLine = ({ receipt }: { receipt: Receipt }) => {
  const { currency } = useConfig();
  const inactive = Boolean(receipt.inactiveAt) && receipt.kind === 'put';
  const status = STATUS[receipt.status];

  return (
    <div className="flex items-start gap-3 py-2.5">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5 text-sm font-medium">
          {KIND[receipt.kind]}
          {inactive ? (
            <Badge variant="secondary">Идэвхгүй</Badge>
          ) : (
            <Badge variant={status.tone}>{status.label}</Badge>
          )}
        </div>
        <div className="mt-1 break-all text-xs tabular-nums text-muted-foreground">
          ДДТД: {receipt.billId ?? '—'}
        </div>
        {receipt.error && <p className="mt-1 text-xs text-destructive-text">{receipt.error}</p>}
      </div>
      <div className="flex flex-col items-end gap-1.5">
        <span className="text-sm font-semibold tabular-nums">
          {formatMoney(receipt.totalAmount, currency)}
        </span>
        {receipt.status === 'failed' && !receipt.inactiveAt && <Retry receipt={receipt} />}
      </div>
    </div>
  );
};

export const OrderReceipts = ({ receipts }: { receipts: Receipt[] }) => {
  if (!receipts.length) return <PanelEmpty icon={IconReceipt}>И-баримт алга</PanelEmpty>;

  return (
    <div className="divide-y px-4 pb-3">
      {receipts.map((receipt) => (
        <ReceiptLine key={receipt.id} receipt={receipt} />
      ))}
    </div>
  );
};
