import type { InferClientOutputs } from '@orpc/client';
import { IconPrinter, IconSend } from '@tabler/icons-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { printHtml, toast } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import type { Client } from '@retail/api';
import { PERMISSIONS } from '@retail/api/permissions';
import { RowMenu } from '~/components/columns.tsx';
import { useAsk } from '~/components/useAsk.ts';
import { useCan } from '~/components/useCan.ts';
import { whyInMemberWords } from '~/i18n/refusals.ts';
import { orpc } from '~/orpc.ts';

export type Receipt = InferClientOutputs<Client>['receipts']['list']['data'][number];

const fail = (error: Error) => toast({ title: error.message, variant: 'destructive' });

/**
 * Sends a receipt again, once its member has read why it failed: one PosAPI never answered for may be
 * out already, and would make two of one sale.
 */
const useResend = (row: Receipt) => {
  const { t } = useTranslation('retail');
  const queryClient = useQueryClient();
  const { ask } = useAsk();

  const resend = useMutation(
    orpc.receipts.resend.mutationOptions({
      onSuccess: ({ status, error }) => {
        void queryClient.invalidateQueries({ queryKey: orpc.receipts.key() });
        void queryClient.invalidateQueries({ queryKey: orpc.dashboard.key() });

        if (error && status !== 'success') fail(new Error(whyInMemberWords(error)));
      },
      onError: fail,
    }),
  );

  const send = () => resend.mutate({ id: row.id });

  const why = [
    row.error && whyInMemberWords(row.error),
    row.status === 'unanswered' &&
      t(
        'receipt-look-first',
        'Look it up in eBarimt first: if it is there, don’t send it again, or this sale gets two receipts.',
      ),
  ].filter(Boolean);

  return () =>
    why.length > 0
      ? ask({ message: why.join('. '), act: t('receipt-resend', 'Send again') }, send)
      : send();
};

const RESENT: Receipt['status'][] = ['pending', 'unanswered', 'failed'];

export const ReceiptMenu = ({ row }: { row: Receipt }) => {
  const { t } = useTranslation('retail');
  const queryClient = useQueryClient();
  const canSell = useCan()(PERMISSIONS.orderSell);
  const resend = useResend(row);

  const print = useMutation({
    mutationFn: () =>
      queryClient.query(orpc.receipts.print.queryOptions({ input: { id: row.id } })),
    onSuccess: ({ html }) => printHtml(html),
    onError: fail,
  });

  return (
    <RowMenu
      actions={[
        row.status === 'success' &&
          row.kind === 'put' &&
          !row.inactiveAt && {
            value: 'print',
            icon: IconPrinter,
            label: t('print', 'Print'),
            onSelect: () => print.mutate(),
          },
        canSell &&
          RESENT.includes(row.status) &&
          !row.inactiveAt && {
            value: 'resend',
            icon: IconSend,
            label: t('receipt-resend', 'Send again'),
            onSelect: resend,
          },
      ]}
    />
  );
};
