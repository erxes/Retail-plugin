import {
  IconBuildingBank,
  IconCash,
  IconCreditCard,
  IconGift,
  IconPackageOff,
} from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import {
  amountStep,
  fromAmountInput,
  Input,
  PanelFormLayout,
  PanelFormRow,
  PanelSection,
  Select,
  Spinner,
  useMoney,
} from 'erxes-ui';
import { type Control, Controller, useForm, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { usePlaceDetail } from '@/places/usePlaces.ts';
import { RETURN_REASONS, type ReturnReason, useReturnLabels } from '@/returns/useReturns.ts';
import { FormError } from '~/components/FormError.tsx';
import { orpc } from '~/orpc.ts';
import { CURRENCY } from '~/components/currency.ts';
import { ProductName } from '~/components/products.tsx';
import { QuantityInput, useQuantityText } from '~/components/quantity.tsx';
import { ReceiveForm } from './ReceiveForm.tsx';
import { type Order, useSellingRefresh } from './useOrders.ts';

interface DeliverValues {
  cash: string;
  points: string;
  credit: string;
  /** What came in to each of the place's accounts, and the bank's number when it shows. */
  transfers: { type: string; amount: string; reference: string }[];
  refused: { lineId: string; quantity: number | ''; reason: ReturnReason }[];
}

const amountOf = (text: string) => (text.trim() === '' ? 0 : fromAmountInput(text, CURRENCY));

const RefusedRow = ({
  control,
  order,
  index,
}: {
  control: Control<DeliverValues>;
  order: Order;
  index: number;
}) => {
  const { t } = useTranslation('retail');
  const { reasons } = useReturnLabels();
  const quantityText = useQuantityText();
  const refused = useWatch({ control, name: `refused.${index}.quantity` });
  const line = order.lines[index];

  if (!line) return null;

  return (
    <li className="flex flex-col gap-2 rounded-lg border p-2">
      <span className="flex items-start justify-between gap-2">
        <ProductName name={line.name} code={line.code} />
        <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
          {quantityText(line.quantity, line)}
        </span>
      </span>
      <div className="flex flex-wrap items-center gap-2">
        <Controller
          control={control}
          name={`refused.${index}.quantity`}
          render={({ field }) => (
            <QuantityInput
              value={field.value}
              onChange={field.onChange}
              counted={line}
              label={t('refused-quantity', 'Refused')}
            />
          )}
        />
        {Number(refused) > 0 && (
          <Controller
            control={control}
            name={`refused.${index}.reason`}
            render={({ field }) => (
              <Select
                value={field.value}
                onValueChange={(next) =>
                  field.onChange(RETURN_REASONS.find((one) => one === next) ?? 'other')
                }
              >
                <Select.Trigger className="w-32" aria-label={t('reason', 'Reason')}>
                  <Select.Value>{reasons[field.value]}</Select.Value>
                </Select.Trigger>
                <Select.Content>
                  {RETURN_REASONS.map((reason) => (
                    <Select.Item key={reason} value={reason}>
                      {reasons[reason]}
                    </Select.Item>
                  ))}
                </Select.Content>
              </Select>
            )}
          />
        )}
      </div>
    </li>
  );
};

const AmountRow = ({
  control,
  name,
  label,
  icon,
  hint,
}: {
  control: Control<DeliverValues>;
  name: 'cash' | 'points' | 'credit' | `transfers.${number}.amount`;
  label: string;
  icon: typeof IconCash;
  hint?: string;
}) => (
  <Controller
    control={control}
    name={name}
    render={({ field }) => (
      <PanelFormRow label={label} icon={icon} htmlFor={`deliver-${name}`} hint={hint}>
        <Input
          id={`deliver-${name}`}
          type="number"
          min={0}
          step={amountStep(CURRENCY)}
          className="text-right"
          value={field.value}
          onChange={field.onChange}
        />
      </PanelFormRow>
    )}
  />
);

/** What the shop keeps, roughly as the server prices it: the total less the refused share. */
const useDue = (control: Control<DeliverValues>, order: Order) => {
  const values = useWatch({ control });

  const refused = (values.refused ?? []).reduce((sum, line, index) => {
    const ordered = order.lines[index];
    const quantity = Number(line?.quantity ?? 0);

    return ordered && ordered.quantity > 0 && quantity > 0
      ? sum + Math.round((ordered.amount * quantity) / ordered.quantity)
      : sum;
  }, 0);

  const ratio = order.subtotal > 0 ? order.total / order.subtotal : 1;
  const due = Math.round(order.total - refused * ratio);

  const paid =
    amountOf(values.cash ?? '') +
    amountOf(values.points ?? '') +
    amountOf(values.credit ?? '') +
    (values.transfers ?? []).reduce((sum, row) => sum + amountOf(row?.amount ?? ''), 0);

  return { due, left: due - paid };
};

const Totals = ({ control, order }: { control: Control<DeliverValues>; order: Order }) => {
  const { t } = useTranslation('retail');
  const money = useMoney();
  const { due, left } = useDue(control, order);

  return (
    <p className="px-1 text-xs text-muted-foreground" aria-live="polite">
      {t('deliver-due', {
        due: money(due, CURRENCY),
        left: money(left, CURRENCY),
        defaultValue: 'The shop owes {{due}} for what it keeps; {{left}} not split yet',
      })}
    </p>
  );
};

/** How the shop paid, split as at a till, and what is left to split. */
const PaymentRows = ({
  control,
  order,
  accounts,
}: {
  control: Control<DeliverValues>;
  order: Order;
  accounts: { type: string; title: string }[];
}) => {
  const { t } = useTranslation('retail');

  return (
    <PanelSection title={t('payment-split', 'How the shop paid')}>
      <AmountRow
        control={control}
        name="cash"
        label={t('pay-cash', 'Cash')}
        icon={IconCash}
        hint={t('pay-cash-hint', 'The driver hands it over at the trip’s end')}
      />
      {accounts.map((account, index) => (
        <div key={account.type} className="flex flex-col gap-1">
          <AmountRow
            control={control}
            name={`transfers.${index}.amount`}
            label={account.title}
            icon={IconBuildingBank}
          />
          <Controller
            control={control}
            name={`transfers.${index}.reference`}
            render={({ field }) => (
              <PanelFormRow
                label={t('bank-reference', 'Bank transaction')}
                icon={IconBuildingBank}
                hint={t('bank-reference-hint', 'Left empty, it waits to be matched to the account')}
              >
                <Input {...field} />
              </PanelFormRow>
            )}
          />
        </div>
      ))}
      <AmountRow
        control={control}
        name="points"
        label={t('pay-points', 'Points')}
        icon={IconGift}
        hint={t('pay-points-hint', 'The customer’s points, worth this much off, once')}
      />
      <AmountRow
        control={control}
        name="credit"
        label={t('pay-credit', 'Left on credit')}
        icon={IconCreditCard}
        hint={t('pay-credit-hint', 'Falls due after the shop’s credit days, within its limit')}
      />
      <Totals control={control} order={order} />
    </PanelSection>
  );
};

/**
 * Delivering a shipped sale, paid as at a till: cash the driver takes, transfers to the place's
 * accounts, the customer's points and what the shop leaves on credit; and the goods it refused,
 * which ride back to be counted in. Nothing moves to credit by itself.
 */
const SaleForm = ({
  order,
  accounts,
}: {
  order: Order;
  accounts: { type: string; title: string }[];
}) => {
  const { t } = useTranslation('retail');
  const refresh = useSellingRefresh();

  const form = useForm<DeliverValues>({
    defaultValues: {
      cash: '',
      points: '',
      credit: '',
      transfers: accounts.map((account) => ({ type: account.type, amount: '', reference: '' })),
      refused: order.lines.map((line) => ({ lineId: line.id, quantity: '', reason: 'unwanted' })),
    },
  });

  const deliver = useMutation(orpc.orders.deliver.mutationOptions({ onSuccess: refresh }));

  const save = form.handleSubmit(({ cash, points, credit, transfers, refused }) =>
    deliver.mutate({
      id: order.id,
      payments: [
        { method: 'cash' as const, amount: amountOf(cash) },
        { method: 'points' as const, amount: amountOf(points) },
        { method: 'credit' as const, amount: amountOf(credit) },
        ...transfers.map((row) => ({
          method: 'transfer' as const,
          type: row.type,
          amount: amountOf(row.amount),
          reference: row.reference.trim() || undefined,
        })),
      ].filter((line) => line.amount > 0),
      refused: refused
        .filter((line) => Number(line.quantity) > 0)
        .map((line) => ({ ...line, quantity: Number(line.quantity) })),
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
        saving={deliver.isPending}
        saveLabel={t('deliver', 'Delivered')}
      >
        <PaymentRows control={form.control} order={order} accounts={accounts} />
        <PanelSection title={t('refused-lines', 'Refused at the door')} icon={IconPackageOff}>
          <ul className="flex flex-col gap-2">
            {order.lines.map((line, index) => (
              <RefusedRow key={line.id} control={form.control} order={order} index={index} />
            ))}
          </ul>
        </PanelSection>
        <FormError error={deliver.error} />
      </PanelFormLayout>
    </form>
  );
};

/** A sale's form once the accounts its place takes transfers to are known. */
const PaidSale = ({ order }: { order: Order }) => {
  const place = usePlaceDetail(order.branchId);

  if (place.isPending) return <Spinner area="lg" />;

  return <SaleForm order={order} accounts={place.data?.paymentTypes ?? []} />;
};

/** A shipped order's last step: a sale is delivered and paid, a transfer received where it went. */
export const DeliverForm = ({ order }: { order: Order }) =>
  order.kind === 'transfer' ? <ReceiveForm order={order} /> : <PaidSale order={order} />;
