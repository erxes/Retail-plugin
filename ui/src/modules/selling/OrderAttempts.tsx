import { memberQueries } from '@erxes/core-contract/client';
import {
  IconBuildingBank,
  IconCalendar,
  IconCash,
  IconCoin,
  IconNote,
  IconTruckDelivery,
} from '@tabler/icons-react';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  amountStep,
  Badge,
  DatePicker,
  fromAmountInput,
  Input,
  MemberInline,
  PanelField,
  PanelFormLayout,
  PanelFormRow,
  PanelSection,
  Spinner,
  type TRecordSlotProps,
  toIsoDay,
  useFormat,
  useMoney,
} from 'erxes-ui';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { PERMISSIONS } from '@retail/api/permissions';
import { MatchTransfer } from '@/credit/WaitingTransfers.tsx';
import { FAIL_INFO } from '@/trips/useTrips.ts';
import { FormError } from '~/components/FormError.tsx';
import { CURRENCY } from '~/components/currency.ts';
import { DetailScroll } from '~/components/DetailScroll.tsx';
import { useCan } from '~/components/useCan.ts';
import { orpc } from '~/orpc.ts';
import { PaymentsSection } from './OrderFacts.tsx';
import { type Order, useSellingRefresh } from './useOrders.ts';

/**
 * How a delivered order was paid: each line as taken, a transfer until the bank shows it. An
 * order paid otherwise, at a till, shows what it was paid with.
 */
export const DeliveryPayments = ({ order }: { order: Order }) => {
  const { t } = useTranslation('retail');
  const money = useMoney();
  const confirms = useCan()(PERMISSIONS.creditManage);
  const lines = useQuery(orpc.payments.list.queryOptions({ input: { orderId: order.id } }));
  const items = lines.data?.items ?? [];

  if (lines.isPending) return null;

  if (items.length === 0) return <PaymentsSection order={order} />;

  const labels = {
    cash: t('pay-cash', 'Cash'),
    transfer: t('pay-transfer', 'Transfer'),
    points: t('pay-points', 'Points'),
    credit: t('pay-credit', 'Left on credit'),
  };

  return (
    <PanelSection title={t('payment-split', 'How the shop paid')}>
      {items.map((line) => (
        <PanelField
          key={line.id}
          icon={
            line.method === 'transfer'
              ? IconBuildingBank
              : line.method === 'points'
                ? IconCoin
                : IconCash
          }
          label={line.title || labels[line.method]}
        >
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1 px-2 text-xs tabular-nums">
            {money(line.amount, CURRENCY)}
            {line.status === 'pending' && (
              <Badge variant="warning">{t('being-matched', 'Being matched')}</Badge>
            )}
            {line.status === 'rejected' && (
              <Badge variant="destructive">{t('transfer-missing', 'It never came')}</Badge>
            )}
            {line.reference && <span className="text-muted-foreground">{line.reference}</span>}
            {line.status === 'pending' && confirms && <MatchTransfer id={line.id} />}
          </span>
        </PanelField>
      ))}
    </PanelSection>
  );
};

interface RescheduleValues {
  deliveryDate: Date | null;
  fee: string;
  note: string;
}

/** A failed delivery put off: the next day its zone delivers, unless the manager picks another. */
const Reschedule = ({ order, suggested }: { order: Order; suggested: string }) => {
  const { t } = useTranslation('retail');
  const refresh = useSellingRefresh();
  const charges = useCan()(PERMISSIONS.creditManage);

  const form = useForm<RescheduleValues>({
    defaultValues: { deliveryDate: new Date(`${suggested}T00:00:00`), fee: '', note: '' },
  });

  const put = useMutation(orpc.orders.reschedule.mutationOptions({ onSuccess: refresh }));

  const save = form.handleSubmit(
    ({ deliveryDate, fee, note }) =>
      deliveryDate &&
      put.mutate({
        id: order.id,
        deliveryDate: toIsoDay(deliveryDate),
        fee: fee.trim() ? fromAmountInput(fee, CURRENCY) : 0,
        note,
      }),
  );

  return (
    <form
      noValidate
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(event) => void save(event)}
    >
      <PanelFormLayout
        onCancel={() => form.reset()}
        saving={put.isPending}
        saveLabel={t('put-off', 'Put off')}
      >
        <Controller
          control={form.control}
          name="deliveryDate"
          rules={{ required: true }}
          render={({ field }) => (
            <PanelFormRow
              label={t('next-delivery', 'Deliver on')}
              icon={IconCalendar}
              required
              hint={t(
                'next-delivery-hint',
                'The next day its zone delivers, unless agreed otherwise',
              )}
            >
              <DatePicker
                value={field.value ?? undefined}
                onChange={(day) => field.onChange(day ?? null)}
              />
            </PanelFormRow>
          )}
        />
        {charges && (
          <PanelFormRow
            label={t('redelivery-fee', 'Redelivery fee')}
            icon={IconCash}
            htmlFor="redelivery-fee"
            hint={t(
              'redelivery-fee-hint',
              '0 unless the contract names one; it goes on the shop’s credit',
            )}
          >
            <Input
              id="redelivery-fee"
              type="number"
              min={0}
              step={amountStep(CURRENCY)}
              className="text-right"
              {...form.register('fee')}
            />
          </PanelFormRow>
        )}
        <PanelFormRow label={t('note', 'Note')} icon={IconNote} htmlFor="redelivery-note">
          <Input id="redelivery-note" {...form.register('note')} />
        </PanelFormRow>
        <FormError error={put.error} />
      </PanelFormLayout>
    </form>
  );
};

/**
 * The trips an order went out on and how each went. A failed one is put off to another day and
 * waits for a trip; it stays billed once and its goods stay out of stock.
 */
export const OrderAttempts = ({ contentId }: TRecordSlotProps) => {
  const { t } = useTranslation('retail');
  const { date } = useFormat();
  const order = useQuery(orpc.orders.get.queryOptions({ input: { id: contentId } }));
  const attempts = useQuery(orpc.orders.attempts.queryOptions({ input: { id: contentId } }));
  const manages = useCan()(PERMISSIONS.orderAccept);

  if (order.isPending || attempts.isPending) return <Spinner area="lg" />;

  if (!order.data || !attempts.data)
    return (
      <p className="p-3 text-xs text-destructive">{(order.error ?? attempts.error)?.message}</p>
    );

  const last = attempts.data.items.at(-1);
  const failed = order.data.status === 'shipped' && last?.failedAt;

  return (
    <DetailScroll>
      <PanelSection title={t('delivery-attempts', 'Delivery attempts')}>
        {attempts.data.items.length === 0 && (
          <p className="px-2 text-xs text-muted-foreground">
            {t('no-attempts', 'Not on a trip yet')}
          </p>
        )}
        {attempts.data.items.map((attempt) => (
          <PanelField
            key={attempt.stopId}
            icon={IconTruckDelivery}
            label={`${attempt.tripNumber} · ${attempt.plate}`}
          >
            <span className="flex items-center gap-2 px-2 text-xs">
              {attempt.date}
              {attempt.driverId && (
                <MemberInline memberId={attempt.driverId} members={memberQueries} size="sm" />
              )}
              {attempt.failReason ? (
                <Badge variant="warning">
                  {t(FAIL_INFO[attempt.failReason].key, FAIL_INFO[attempt.failReason].label)}
                </Badge>
              ) : (
                attempt.deliveredAt && (
                  <Badge variant="success">{date(attempt.deliveredAt, 'Pp')}</Badge>
                )
              )}
              {attempt.failNote && (
                <span className="text-muted-foreground">{attempt.failNote}</span>
              )}
              {attempt.backAt && (
                <span className="text-muted-foreground">{t('taken-back', 'back in')}</span>
              )}
            </span>
          </PanelField>
        ))}
      </PanelSection>
      {failed && manages && (
        <Reschedule order={order.data} suggested={attempts.data.suggestedDate} />
      )}
    </DetailScroll>
  );
};
