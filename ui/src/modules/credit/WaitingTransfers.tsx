import { IconBuildingBank, IconReceipt } from '@tabler/icons-react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Alert, Button, Input, toast, useFormat, useMoney, useOpenRecord } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PERMISSIONS } from '@retail/api/permissions';
import { ORDER_TYPE, useSellingRefresh } from '@/selling/useOrders.ts';
import { CURRENCY } from '~/components/currency.ts';
import { useAsk } from '~/components/useAsk.ts';
import { useCan } from '~/components/useCan.ts';
import { orpc } from '~/orpc.ts';

/**
 * A transfer a driver wrote down, matched to the account by its bank transaction: it pays the debt
 * then, once. One that never came in is turned down, and the shop still owes it.
 */
export const MatchTransfer = ({ id }: { id: string }) => {
  const { t } = useTranslation('retail');
  const { ask } = useAsk();
  const refresh = useSellingRefresh();
  const [reference, setReference] = useState('');

  const options = {
    onSuccess: refresh,
    onError: (error: Error) => toast({ variant: 'destructive', description: error.message }),
  };

  const confirm = useMutation(orpc.payments.confirm.mutationOptions(options));
  const reject = useMutation(orpc.payments.reject.mutationOptions(options));
  const pending = confirm.isPending || reject.isPending;

  return (
    <span className="flex flex-wrap items-center gap-1">
      <Input
        className="h-7 w-40"
        aria-label={t('bank-reference', 'Bank transaction')}
        placeholder={t('bank-reference', 'Bank transaction')}
        value={reference}
        onChange={(event) => setReference(event.target.value)}
      />
      <Button
        type="button"
        size="sm"
        disabled={reference.trim() === '' || pending}
        onClick={() => confirm.mutate({ id, reference: reference.trim() })}
      >
        {t('match-transfer', 'It came in')}
      </Button>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        disabled={pending}
        onClick={() =>
          ask(
            {
              message: t(
                'transfer-missing-confirm',
                'Did this transfer never come in? The shop goes on owing it.',
              ),
              act: t('transfer-missing', 'It never came'),
              destructive: true,
            },
            () => reject.mutate({ id }),
          )
        }
      >
        {t('transfer-missing', 'It never came')}
      </Button>
    </span>
  );
};

/**
 * What the shop says it transferred and the account has not shown yet, before any repayment is
 * taken by hand: the same money is never entered twice.
 */
export const WaitingTransfers = ({ companyId }: { companyId: string }) => {
  const { t } = useTranslation('retail');
  const money = useMoney();
  const { date } = useFormat();
  const { open } = useOpenRecord();
  const matches = useCan()(PERMISSIONS.creditManage);

  const waiting = useQuery(
    orpc.payments.list.queryOptions({ input: { companyId, status: 'pending' } }),
  );

  const items = waiting.data?.items ?? [];

  if (items.length === 0) return null;

  return (
    <Alert variant="warning" className="my-2">
      <IconBuildingBank />
      <Alert.Title>
        {t('waiting-transfers', 'The shop says it transferred: check the account')}
      </Alert.Title>
      <ul className="col-span-2 flex flex-col gap-3 pt-2">
        {items.map((line) => (
          <li key={line.id} className="flex flex-col gap-1.5 text-xs">
            <span className="flex flex-wrap items-center gap-x-2">
              <span className="font-semibold tabular-nums">{money(line.amount, CURRENCY)}</span>
              <span className="text-muted-foreground">
                {line.title} · {date(line.createdAt, 'yyyy.MM.dd')}
              </span>
              <Button
                type="button"
                size="flush"
                variant="link"
                onClick={() => open({ contentType: ORDER_TYPE, contentId: line.orderId })}
              >
                <IconReceipt />
                {line.orderNumber}
              </Button>
            </span>
            {matches && <MatchTransfer id={line.id} />}
          </li>
        ))}
      </ul>
    </Alert>
  );
};
