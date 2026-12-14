import { unitQueries } from '@erxes/core-contract/client';
import { IconBuildingWarehouse, IconCalendar, IconWallet } from '@tabler/icons-react';
import { DatePicker, PanelFormRow, Select, SelectBranches } from 'erxes-ui';
import { type Control, Controller } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import type { OrderValues } from './OrderForm.tsx';
import { PAYMENT_INFO, PAYMENTS } from './status.tsx';

const pickedId = (value: string | string[] | null | undefined) =>
  typeof value === 'string' ? value : '';

export const ToPlaceRow = ({ control }: { control: Control<OrderValues> }) => {
  const { t } = useTranslation('retail');

  return (
    <Controller
      control={control}
      name="toBranchId"
      rules={{ required: true }}
      render={({ field, fieldState }) => (
        <PanelFormRow
          label={t('to-place', 'To')}
          icon={IconBuildingWarehouse}
          required
          hint={t('to-place-hint', 'The store or warehouse that asks for the goods')}
          error={fieldState.error ? t('required', 'Required') : undefined}
        >
          <SelectBranches.Field
            units={unitQueries}
            value={field.value}
            onValueChange={(value) => field.onChange(pickedId(value))}
            placeholder={t('pick-branch', 'Pick a branch')}
          />
        </PanelFormRow>
      )}
    />
  );
};

const PaymentSelect = ({
  value,
  onChange,
}: {
  value: OrderValues['payment'];
  onChange: (payment: OrderValues['payment']) => void;
}) => {
  const { t } = useTranslation('retail');

  const label = (payment: (typeof PAYMENTS)[number]) =>
    t(PAYMENT_INFO[payment].key, PAYMENT_INFO[payment].label);

  return (
    <Select
      value={value}
      onValueChange={(next) => onChange(PAYMENTS.find((payment) => payment === next) ?? '')}
    >
      <Select.Trigger aria-label={t('payment', 'Payment')}>
        <Select.Value>
          {value ? label(value) : t('payment-default', 'Cash on delivery, unless set')}
        </Select.Value>
      </Select.Trigger>
      <Select.Content>
        {PAYMENTS.map((payment) => (
          <Select.Item key={payment} value={payment}>
            {label(payment)}
          </Select.Item>
        ))}
      </Select.Content>
    </Select>
  );
};

/** When the goods go and how a shop pays for them. */
export const DeliveryRows = ({
  control,
  withPayment,
}: {
  control: Control<OrderValues>;
  withPayment: boolean;
}) => {
  const { t } = useTranslation('retail');

  return (
    <>
      <Controller
        control={control}
        name="deliveryDate"
        render={({ field }) => (
          <PanelFormRow
            label={t('delivery-date', 'Delivery day')}
            icon={IconCalendar}
            hint={t('delivery-date-hint', 'Empty: the zone’s next delivery day')}
          >
            <DatePicker
              mode="single"
              variant="ghost"
              value={field.value ?? undefined}
              onChange={(next) => field.onChange(next instanceof Date ? next : null)}
            />
          </PanelFormRow>
        )}
      />
      {withPayment && (
        <Controller
          control={control}
          name="payment"
          render={({ field }) => (
            <PanelFormRow
              label={t('payment', 'Payment')}
              icon={IconWallet}
              hint={t('payment-hint', 'Cash on delivery is credit due on the delivery day')}
            >
              <PaymentSelect value={field.value} onChange={field.onChange} />
            </PanelFormRow>
          )}
        />
      )}
    </>
  );
};
