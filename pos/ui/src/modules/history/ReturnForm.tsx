import { zodResolver } from '@hookform/resolvers/zod';
import {
  type Icon,
  IconCash,
  IconCreditCard,
  IconMessage,
  IconTicket,
  IconUser,
} from '@tabler/icons-react';
import { Input, PanelFormLayout, PanelFormRow, PanelSection, Select, Textarea } from 'erxes-ui';
import {
  type Control,
  Controller,
  useForm,
  type UseFormRegisterReturn,
  type UseFormReturn,
  useWatch,
} from 'react-hook-form';
import { z } from 'zod';
import { useConfig } from '@/hooks/useConfig';
import { formatMoney, toMajor, toMinor } from '@/lib/money';
import type { Order } from '@/lib/types';
import { useUserLabel } from '@/modules/logs/useUserLabel';
import { GIFT_VOUCHER, paidByType, paymentLabel } from '@/modules/payment/labels';
import { useReturn } from './useReturn';

const FormSchema = z.object({
  cashAmount: z.string(),
  amounts: z.array(z.object({ type: z.string(), amount: z.string() })),
  givenBy: z.string(),
  description: z.string().trim().min(1, 'Буцаалтын тайлбар оруулна уу'),
});

type Values = z.infer<typeof FormSchema>;

const minorOf = (value: string, currency: string) => toMinor(Number(value) || 0, currency);

const AmountRow = ({
  id,
  icon,
  label,
  field,
}: {
  id: string;
  icon: Icon;
  label: string;
  field: UseFormRegisterReturn;
}) => (
  <PanelFormRow icon={icon} label={label} htmlFor={id}>
    <Input
      id={id}
      type="number"
      inputMode="decimal"
      min={0}
      step="any"
      className="tabular-nums"
      {...field}
    />
  </PanelFormRow>
);

/** Whose cash gives the money back: the return comes off that cashier's next cash-up. */
const GiverRow = ({ control }: { control: Control<Values> }) => {
  const { config } = useConfig();
  const nameOf = useUserLabel();
  const sellers = [...new Set([...config.pos.cashierIds, ...config.pos.adminIds])];

  // Nobody to pick between.
  if (sellers.length < 2) return null;

  return (
    <PanelFormRow
      icon={IconUser}
      label="Мөнгө өгсөн"
      hint="Энэ кассчны дараагийн хаалтаас хасагдана"
    >
      <Controller
        control={control}
        name="givenBy"
        render={({ field }) => (
          <Select value={field.value} onValueChange={field.onChange}>
            <Select.Trigger ref={field.ref} aria-label="Мөнгө өгсөн">
              <Select.Value className="truncate" />
            </Select.Trigger>
            <Select.Content>
              {sellers.map((id) => (
                <Select.Item key={id} value={id}>
                  {nameOf(id)}
                </Select.Item>
              ))}
            </Select.Content>
          </Select>
        )}
      />
    </PanelFormRow>
  );
};

/** What a gift voucher paid goes back on it, never as money: the buyer pays with it again. */
const VoucherRow = ({ amount }: { amount: number }) => {
  const { currency } = useConfig();

  return (
    <PanelFormRow icon={IconTicket} label="Ваучер" hint="Ваучер дахин хүчинтэй болно">
      <span className="px-2 text-xs font-medium tabular-nums">{formatMoney(amount, currency)}</span>
    </PanelFormRow>
  );
};

/** What goes back by each way of paying, and from whose cash. */
const BackSection = ({ form, types }: { form: UseFormReturn<Values>; types: string[] }) => {
  const { config, currency } = useConfig();

  return (
    <PanelSection title="Буцаах дүн" nested>
      <AmountRow
        id="return-cash"
        icon={IconCash}
        label="Бэлэн мөнгө"
        field={form.register('cashAmount')}
      />
      {types.map((type, index) =>
        type === GIFT_VOUCHER ? (
          <VoucherRow
            key={type}
            amount={minorOf(form.getValues(`amounts.${index}.amount`), currency)}
          />
        ) : (
          <AmountRow
            key={type}
            id={`return-${type}`}
            icon={IconCreditCard}
            label={paymentLabel(config, type)}
            field={form.register(`amounts.${index}.amount`)}
          />
        ),
      )}
      <GiverRow control={form.control} />
    </PanelSection>
  );
};

const ReturnOdd = ({ control, total }: { control: Control<Values>; total: number }) => {
  const { currency } = useConfig();
  const [cash, amounts] = useWatch({ control, name: ['cashAmount', 'amounts'] });

  const back = amounts.reduce(
    (sum, one) => sum + minorOf(one.amount, currency),
    minorOf(cash, currency),
  );

  return (
    <output className="px-1 pt-2 text-xs text-muted-foreground">
      Зөрүү:{' '}
      <span className="font-semibold tabular-nums text-foreground">
        {formatMoney(total - back, currency)}
      </span>
    </output>
  );
};

const useReturnForm = (order: Order, giver: string) => {
  const { config, currency } = useConfig();
  const paid = paidByType(order.paidAmounts);
  const major = (amount: number) => String(toMajor(amount, currency));

  const types = [
    ...new Set([
      ...config.pos.paymentTypes.map((type) => type.type),
      ...paid.map((one) => one.type),
    ]),
  ];

  const form = useForm<Values>({
    resolver: zodResolver(FormSchema),
    defaultValues: {
      cashAmount: major(order.cashAmount + order.mobileAmount),
      amounts: types.map((type) => ({
        type,
        amount: major(paid.find((one) => one.type === type)?.amount ?? 0),
      })),
      givenBy: giver,
      description: '',
    },
  });

  return { form, types };
};

export const ReturnForm = ({
  order,
  giver,
  onDone,
}: {
  order: Order;
  /** Who the money most likely comes from. */
  giver: string;
  onDone: () => void;
}) => {
  const { currency } = useConfig();
  const { form, types } = useReturnForm(order, giver);
  const back = useReturn(onDone);

  const submit = ({ cashAmount, amounts, givenBy, description }: Values) =>
    back.mutate({
      id: order.id,
      cashAmount: minorOf(cashAmount, currency),
      paidAmounts: amounts
        .map((one) => ({ type: one.type, amount: minorOf(one.amount, currency) }))
        .filter((one) => one.amount > 0),
      givenBy,
      description,
    });

  return (
    <form
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(event) => void form.handleSubmit(submit)(event)}
    >
      <PanelFormLayout onCancel={onDone} saving={back.isPending} saveLabel="Буцаалт хадгалах">
        <BackSection form={form} types={types} />
        <PanelSection title="Тайлбар" nested>
          <PanelFormRow
            icon={IconMessage}
            label="Шалтгаан"
            htmlFor="return-description"
            required
            error={form.formState.errors.description?.message}
          >
            <Textarea
              id="return-description"
              placeholder="Яагаад буцааж байгааг бичнэ үү"
              rows={3}
              {...form.register('description')}
            />
          </PanelFormRow>
        </PanelSection>
        <ReturnOdd control={form.control} total={order.totalAmount} />
      </PanelFormLayout>
    </form>
  );
};
