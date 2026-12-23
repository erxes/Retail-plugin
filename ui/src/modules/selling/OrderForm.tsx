import {
  IconBuilding,
  IconBuildingStore,
  IconFileInvoice,
  IconNote,
  IconStar,
  IconTicket,
  IconUser,
} from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import {
  Input,
  PanelFormLayout,
  PanelFormRow,
  Select,
  SelectCompany,
  SelectCustomer,
  Textarea,
  toIsoDay,
} from 'erxes-ui';
import type { ReactNode } from 'react';
import { type Control, Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { contactSearchQueries } from '@/contacts/contactQueries.ts';
import { FormError } from '~/components/FormError.tsx';
import { orpc } from '~/orpc.ts';
import { DeliveryRows, ToPlaceRow } from './DeliveryRows.tsx';
import { type LineValues, linesInput, linesOf } from './orderLineValues.ts';
import { OrderLinesEditor } from './OrderLinesEditor.tsx';
import { type Order, type OrderKind, useSellingRefresh } from './useOrders.ts';
import { PlaceSelect } from '~/components/places.tsx';

export interface OrderValues {
  lines: LineValues[];
  branchId: string;
  toBranchId: string;
  customerId: string;
  companyId: string;
  billType: Order['billType'];
  deliveryDate: Date | null;
  payment: NonNullable<Order['payment']> | '';
  couponCode: string;
  pointsSpent: number | '';
  note: string;
}

/** The kinds members start here; a shop's own orders come through its portal. */
export type FormKind = Exclude<OrderKind, 'portal'>;

const defaultsOf = (order?: Order): OrderValues => ({
  branchId: order?.branchId ?? '',
  toBranchId: order?.toBranchId ?? '',
  deliveryDate: order?.deliveryDate ? new Date(`${order.deliveryDate}T00:00:00`) : null,
  payment: order?.payment ?? '',
  customerId: order?.customerId ?? '',
  companyId: order?.companyId ?? '',
  billType: order?.billType ?? 'person',
  couponCode: order?.couponCode ?? '',
  pointsSpent: order && order.pointsSpent > 0 ? order.pointsSpent : '',
  note: order?.note ?? '',
  lines: linesOf(order),
});

const pickedId = (value: string | string[] | null | undefined) =>
  typeof value === 'string' ? value : '';

const orderInput = ({ lines, pointsSpent, deliveryDate, ...values }: OrderValues) => ({
  ...values,
  toBranchId: values.toBranchId || null,
  deliveryDate: deliveryDate ? toIsoDay(deliveryDate) : null,
  payment: values.payment || null,
  customerId: values.customerId || null,
  companyId: values.companyId || null,
  couponCode: values.couponCode || null,
  pointsSpent: Number(pointsSpent) || 0,
  lines: linesInput(lines),
});

const BillTypeRow = ({ control }: { control: Control<OrderValues> }) => {
  const { t } = useTranslation('retail');
  const labels = { person: t('bill-person', 'A person'), company: t('bill-company', 'A company') };

  return (
    <Controller
      control={control}
      name="billType"
      render={({ field }) => (
        <PanelFormRow label={t('bill-to', 'Bill to')} icon={IconFileInvoice}>
          <Select
            value={field.value}
            onValueChange={(next) => field.onChange(next === 'company' ? 'company' : 'person')}
          >
            <Select.Trigger aria-label={t('bill-to', 'Bill to')}>
              <Select.Value>{labels[field.value]}</Select.Value>
            </Select.Trigger>
            <Select.Content>
              <Select.Item value="person">{labels.person}</Select.Item>
              <Select.Item value="company">{labels.company}</Select.Item>
            </Select.Content>
          </Select>
        </PanelFormRow>
      )}
    />
  );
};

const BranchRow = ({ control, kind }: { control: Control<OrderValues>; kind: FormKind }) => {
  const { t } = useTranslation('retail');

  return (
    <Controller
      control={control}
      name="branchId"
      rules={{ required: true }}
      render={({ field, fieldState }) => (
        <PanelFormRow
          label={kind === 'transfer' ? t('from-place', 'From') : t('branch', 'Branch')}
          icon={IconBuildingStore}
          required
          error={fieldState.error ? t('required', 'Required') : undefined}
        >
          <PlaceSelect
            value={field.value}
            onValueChange={field.onChange}
            kinds={['warehouse', 'store']}
          />
        </PanelFormRow>
      )}
    />
  );
};

const PartiesRows = ({
  control,
  onCompany,
}: {
  control: Control<OrderValues>;
  onCompany: (companyId: string) => void;
}) => {
  const { t } = useTranslation('retail');

  return (
    <>
      <Controller
        control={control}
        name="customerId"
        render={({ field }) => (
          <PanelFormRow label={t('customer', 'Customer')} icon={IconUser}>
            <SelectCustomer.Field
              contacts={contactSearchQueries}
              value={field.value}
              onValueChange={(value) => field.onChange(pickedId(value))}
              placeholder={t('pick-customer', 'Pick a customer')}
            />
          </PanelFormRow>
        )}
      />
      <Controller
        control={control}
        name="companyId"
        render={({ field }) => (
          <PanelFormRow label={t('company', 'Company')} icon={IconBuilding}>
            <SelectCompany.Field
              contacts={contactSearchQueries}
              value={field.value}
              onValueChange={(value) => {
                field.onChange(pickedId(value));
                onCompany(pickedId(value));
              }}
              placeholder={t('pick-company', 'Pick a company')}
            />
          </PanelFormRow>
        )}
      />
      <BillTypeRow control={control} />
    </>
  );
};

const DiscountRows = ({ control }: { control: Control<OrderValues> }) => {
  const { t } = useTranslation('retail');

  return (
    <>
      <Controller
        control={control}
        name="couponCode"
        render={({ field }) => (
          <PanelFormRow label={t('coupon-code', 'Coupon code')} icon={IconTicket} htmlFor="coupon">
            <Input id="coupon" {...field} />
          </PanelFormRow>
        )}
      />
      <Controller
        control={control}
        name="pointsSpent"
        render={({ field }) => (
          <PanelFormRow label={t('points-spent', 'Points spent')} icon={IconStar}>
            <Input.Number
              aria-label={t('points-spent', 'Points spent')}
              value={field.value === '' ? undefined : field.value}
              onChange={(next) => field.onChange(next ?? '')}
            />
          </PanelFormRow>
        )}
      />
    </>
  );
};

export const OrderForm = ({
  kind,
  order,
  before,
  onSaved,
  onCancel,
}: {
  kind: FormKind;
  order?: Order;
  before?: ReactNode;
  onSaved?: (order: Order) => void;
  onCancel?: () => void;
}) => {
  const { t } = useTranslation('retail');
  const refresh = useSellingRefresh();
  const form = useForm<OrderValues>({ defaultValues: defaultsOf(order) });

  const onSuccess = (saved: Order) => {
    refresh();
    onSaved?.(saved);
  };

  const create = useMutation(orpc.orders.create.mutationOptions({ onSuccess }));
  const update = useMutation(orpc.orders.update.mutationOptions({ onSuccess }));
  const { error, isPending } = order ? update : create;

  const save = form.handleSubmit((values) => {
    const input = orderInput(values);

    if (order) update.mutate({ id: order.id, ...input });
    else create.mutate({ kind, ...input });
  });

  return (
    <form
      noValidate
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(event) => void save(event)}
    >
      <PanelFormLayout
        onCancel={onCancel ?? (() => form.reset())}
        saving={isPending}
        saveLabel={order ? t('save', 'Save') : t('create-order', 'Create order')}
      >
        {before}
        <BranchRow control={form.control} kind={kind} />
        {kind === 'transfer' && <ToPlaceRow control={form.control} />}
        {kind !== 'transfer' && (
          <PartiesRows
            control={form.control}
            // Who buys gets the bill: a shop's names it, a person's does not.
            onCompany={(companyId) => form.setValue('billType', companyId ? 'company' : 'person')}
          />
        )}
        {kind !== 'pos' && <DeliveryRows control={form.control} withPayment={kind === 'rep'} />}
        {kind !== 'transfer' && <DiscountRows control={form.control} />}
        <PanelFormRow label={t('note', 'Note')} icon={IconNote} htmlFor="order-note">
          <Textarea id="order-note" {...form.register('note')} />
        </PanelFormRow>
        <OrderLinesEditor control={form.control} order={order} priced={kind !== 'transfer'} />
        <FormError error={error} />
      </PanelFormLayout>
    </form>
  );
};
