import { zodResolver } from '@hookform/resolvers/zod';
import {
  IconArrowBackUp,
  IconCash,
  IconCreditCard,
  IconFileAlert,
  IconMessage,
} from '@tabler/icons-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Input, PanelFormLayout, PanelFormRow, PanelSection, Textarea, toast } from 'erxes-ui';
import { type Control, useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { useConfig } from '@/hooks/useConfig';
import { formatMoney, toMajor, toMinor } from '@/lib/money';
import { orpc, refreshOrders } from '@/lib/orpc';
import { shortNumber } from '@/lib/utils';
import type { Order, Receipt } from '@/lib/types';
import { paidByType, paymentLabel } from '@/modules/payment/labels';
import { useOrderDetail } from './OrderDetail';
import { PanelEmpty, PanelLoading, SidePanelHeader } from '@/modules/records/SidePanel';

const FormSchema = z.object({
  cashAmount: z.string(),
  amounts: z.array(z.object({ type: z.string(), amount: z.string() })),
  description: z.string().trim().min(1, 'Буцаалтын тайлбар оруулна уу'),
});

type Values = z.infer<typeof FormSchema>;

const minorOf = (value: string, currency: string) => toMinor(Number(value) || 0, currency);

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

const useReturnForm = (order: Order) => {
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
      description: '',
    },
  });

  return { form, types };
};

/** The return is saved either way; a tax receipt that didn't go back is the cashier's to see to. */
const tellReturned = (receipts: Receipt[]) => {
  const left = receipts.find((receipt) => receipt.kind === 'return' && receipt.status === 'failed');

  if (left)
    toast({
      variant: 'warning',
      title: 'Буцаалт хадгалагдлаа, и-баримт нь буцаагдсангүй',
      description: left.error ?? 'Захиалгын «И-баримт» хэсгээс дахин илгээнэ үү.',
    });
  else toast({ variant: 'success', description: 'Буцаалт амжилттай хадгалагдлаа' });
};

const useReturn = (onDone: () => void) => {
  const queryClient = useQueryClient();

  return useMutation(
    orpc.orders.return.mutationOptions({
      onSuccess: async ({ id }) => {
        onDone();
        await Promise.all([
          refreshOrders(queryClient),
          queryClient.invalidateQueries({ queryKey: orpc.receipts.key() }),
          queryClient.invalidateQueries({ queryKey: orpc.logs.key() }),
        ]);
        tellReturned(
          await queryClient.query(orpc.receipts.ofOrder.queryOptions({ input: { orderId: id } })),
        );
      },
      onError: ({ message }) => toast({ description: message, variant: 'destructive' }),
    }),
  );
};

const ReturnForm = ({ order, onDone }: { order: Order; onDone: () => void }) => {
  const { config, currency } = useConfig();
  const { form, types } = useReturnForm(order);
  const back = useReturn(onDone);
  const reason = form.formState.errors.description?.message;

  const submit = ({ cashAmount, amounts: typed, description }: Values) =>
    back.mutate({
      id: order.id,
      cashAmount: minorOf(cashAmount, currency),
      paidAmounts: typed
        .map((one) => ({ type: one.type, amount: minorOf(one.amount, currency) }))
        .filter((one) => one.amount > 0),
      description,
    });

  return (
    <form
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(event) => void form.handleSubmit(submit)(event)}
    >
      <PanelFormLayout onCancel={onDone} saving={back.isPending} saveLabel="Буцаалт хадгалах">
        <PanelSection title="Буцаах дүн" nested>
          <PanelFormRow icon={IconCash} label="Бэлэн мөнгө" htmlFor="return-cash">
            <Input
              id="return-cash"
              type="number"
              inputMode="decimal"
              min={0}
              step="any"
              className="tabular-nums"
              {...form.register('cashAmount')}
            />
          </PanelFormRow>
          {types.map((type, index) => (
            <PanelFormRow
              key={type}
              icon={IconCreditCard}
              label={paymentLabel(config, type)}
              htmlFor={`return-${type}`}
            >
              <Input
                id={`return-${type}`}
                type="number"
                inputMode="decimal"
                min={0}
                step="any"
                className="tabular-nums"
                {...form.register(`amounts.${index}.amount`)}
              />
            </PanelFormRow>
          ))}
        </PanelSection>
        <PanelSection title="Тайлбар" nested>
          <PanelFormRow
            icon={IconMessage}
            label="Шалтгаан"
            htmlFor="return-description"
            required
            error={reason}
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

const refusal = (order: Order) => {
  if (!order.paidAt) return 'Төлөгдөөгүй захиалгыг буцаах боломжгүй';

  if (order.status === 'return') return 'Захиалга буцаагдсан байна';

  return undefined;
};

const ReturnBody = ({ order, onDone }: { order: Order; onDone: () => void }) => {
  const why = refusal(order);

  if (why) return <PanelEmpty icon={IconFileAlert}>{why}</PanelEmpty>;

  return <ReturnForm key={order.id} order={order} onDone={onDone} />;
};

export const OrderReturn = ({ id, onClose }: { id: string; onClose: () => void }) => {
  const { data: order, error } = useOrderDetail(id);

  const body = () => {
    if (error) return <PanelEmpty icon={IconFileAlert}>{error.message}</PanelEmpty>;

    if (!order) return <PanelLoading />;

    return <ReturnBody order={order} onDone={onClose} />;
  };

  return (
    <>
      <SidePanelHeader
        icon={IconArrowBackUp}
        title={
          <>
            Буцаалт хийх
            <span className="truncate text-xs font-normal tabular-nums text-muted-foreground">
              {order && shortNumber(order.number)}
            </span>
          </>
        }
        onClose={onClose}
      />
      {body()}
    </>
  );
};
