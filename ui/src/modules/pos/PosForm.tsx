import { memberQueries } from '@erxes/core-contract/client';
import { useMutation } from '@tanstack/react-query';
import { Input, Label, SelectMember, toast, ToggleGroup } from 'erxes-ui';
import { type Control, Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { PERMISSIONS } from '@retail/api/permissions';
import { SaveBar, SettingSwitch, SettingsCard } from '~/components/settings.tsx';
import { useCan } from '~/components/useCan.ts';
import { orpc } from '~/orpc.ts';
import { PosPayments } from './PosPayments.tsx';
import {
  DEFAULT_EBARIMT,
  ORDER_TYPES,
  type OrderType,
  type Pos,
  type PosValues,
  usePosRefresh,
} from './usePos.ts';

const valuesOf = (pos: Pos): PosValues => ({
  name: pos.name,
  allowTypes: pos.allowTypes,
  cashierIds: pos.cashierIds,
  adminIds: pos.adminIds,
  paymentTypes: pos.paymentTypes,
  gatewayIds: pos.gatewayIds,
  issueEbarimt: pos.issueEbarimt,
  ebarimtId: pos.ebarimtId ?? DEFAULT_EBARIMT,
  showRemainder: pos.showRemainder,
  checkRemainder: pos.checkRemainder,
  banFractions: pos.banFractions,
  cashierDiscountLimit: pos.cashierDiscountLimit,
  adminDiscountLimit: pos.adminDiscountLimit,
  cashierSeesReport: pos.cashierSeesReport,
  orderPassword: pos.orderPassword ?? '',
});

const useOrderTypeName = () => {
  const { t } = useTranslation('retail');

  return (type: OrderType) =>
    ({
      take: t('till-take', 'Carried out'),
      save: t('till-save', 'Kept to pay later'),
      delivery: t('till-delivery', 'Delivered'),
    })[type];
};

const Staff = ({ control, locked }: { control: Control<PosValues>; locked: boolean }) => {
  const { t } = useTranslation('retail');

  const members = (name: 'cashierIds' | 'adminIds', label: string) => (
    <Controller
      control={control}
      name={name}
      render={({ field }) => (
        <div className="flex flex-col gap-2">
          <Label>{label}</Label>
          <SelectMember
            members={memberQueries}
            mode="multiple"
            disabled={locked}
            value={field.value}
            placeholder={label}
            onValueChange={(next) => field.onChange(Array.isArray(next) ? next : [])}
          />
        </div>
      )}
    />
  );

  return (
    <SettingsCard
      title={t('till-staff', 'Who works the tills')}
      description={t(
        'till-staff-hint',
        'Cashiers sell and count their cash; admins also take sales back and see every change. Each signs in with a till password.',
      )}
    >
      {members('cashierIds', t('cashiers', 'Cashiers'))}
      {members('adminIds', t('till-admins', 'Admins'))}
    </SettingsCard>
  );
};

const General = ({ control, locked }: { control: Control<PosValues>; locked: boolean }) => {
  const { t } = useTranslation('retail');
  const typeName = useOrderTypeName();

  return (
    <SettingsCard
      title={t('pos-general', 'The POS')}
      description={t('pos-general-hint', 'Its name on the till and how a sale may be taken.')}
    >
      <Controller
        control={control}
        name="name"
        rules={{ validate: (value) => value.trim() !== '' }}
        render={({ field }) => (
          <Input {...field} disabled={locked} aria-label={t('name', 'Name')} />
        )}
      />
      <Controller
        control={control}
        name="allowTypes"
        render={({ field }) => (
          <ToggleGroup
            multiple
            variant="outline"
            size="sm"
            disabled={locked}
            value={field.value}
            onValueChange={(next) => {
              const picked = ORDER_TYPES.filter((type) => next.includes(type));

              // A till sells at least one way.
              if (picked.length > 0) field.onChange(picked);
            }}
          >
            {ORDER_TYPES.map((type) => (
              <ToggleGroup.Item key={type} value={type}>
                {typeName(type)}
              </ToggleGroup.Item>
            ))}
          </ToggleGroup>
        )}
      />
    </SettingsCard>
  );
};

const LimitField = ({
  control,
  name,
  label,
  locked,
}: {
  control: Control<PosValues>;
  name: 'cashierDiscountLimit' | 'adminDiscountLimit';
  label: string;
  locked: boolean;
}) => (
  <Controller
    control={control}
    name={name}
    render={({ field }) => (
      <label className="flex items-center justify-between gap-3 text-sm">
        {label}
        <Input.Number
          className="w-24 text-right"
          disabled={locked}
          value={field.value}
          onChange={(next) =>
            field.onChange(Math.min(100, Math.max(0, typeof next === 'number' ? next : 0)))
          }
        />
      </label>
    )}
  />
);

const Controls = ({ control, locked }: { control: Control<PosValues>; locked: boolean }) => {
  const { t } = useTranslation('retail');

  return (
    <SettingsCard
      title={t('till-controls', 'Stock, discounts and checks')}
      description={t(
        'till-controls-hint',
        'What the till shows and refuses, offline too, and how much a cashier may take off.',
      )}
    >
      <SettingSwitch
        control={control}
        name="showRemainder"
        disabled={locked}
        label={t('show-remainder', 'Show the store’s stock')}
        hint={t('show-remainder-hint', 'Each product shows what is free at the store.')}
      />
      <SettingSwitch
        control={control}
        name="checkRemainder"
        disabled={locked}
        label={t('check-remainder', 'Sell no more than the stock')}
        hint={t('check-remainder-hint', 'A line past what is free is refused.')}
      />
      <SettingSwitch
        control={control}
        name="banFractions"
        disabled={locked}
        label={t('ban-fractions', 'Whole quantities only')}
        hint={t('ban-fractions-hint', 'Off for goods sold by weight.')}
      />
      <LimitField
        control={control}
        name="cashierDiscountLimit"
        locked={locked}
        label={t('cashier-discount-limit', 'Most a cashier takes off, %')}
      />
      <LimitField
        control={control}
        name="adminDiscountLimit"
        locked={locked}
        label={t('admin-discount-limit', 'Most an admin takes off, %')}
      />
      <SettingSwitch
        control={control}
        name="cashierSeesReport"
        disabled={locked}
        label={t('cashier-sees-report', 'Cashiers see the day’s report')}
        hint={t('cashier-sees-report-hint', 'Admins always do.')}
      />
      <Controller
        control={control}
        name="orderPassword"
        render={({ field }) => (
          <Input
            {...field}
            type="password"
            disabled={locked}
            aria-label={t('order-password', 'Password to delete an order')}
            placeholder={t('order-password', 'Password to delete an order')}
          />
        )}
      />
    </SettingsCard>
  );
};

/** A POS's settings, saved together; its tills pull them within a minute. */
export const PosForm = ({ pos }: { pos: Pos }) => {
  const { t } = useTranslation('retail');
  const refresh = usePosRefresh();
  const locked = !useCan()(PERMISSIONS.settingsManage);
  const form = useForm<PosValues>({ defaultValues: valuesOf(pos) });

  const update = useMutation(
    orpc.pos.update.mutationOptions({
      onSuccess: (saved) => {
        form.reset(valuesOf(saved));
        refresh();
        toast({ variant: 'success', description: t('settings-saved', 'Settings saved') });
      },
      onError: (error) => toast({ variant: 'destructive', description: error.message }),
    }),
  );

  const save = form.handleSubmit(({ ebarimtId, orderPassword, ...values }) =>
    update.mutate({
      ...values,
      id: pos.id,
      ebarimtId: ebarimtId === DEFAULT_EBARIMT ? null : ebarimtId,
      orderPassword: orderPassword || null,
    }),
  );

  return (
    <form noValidate className="flex flex-col gap-4" onSubmit={(event) => void save(event)}>
      <General control={form.control} locked={locked} />
      <Staff control={form.control} locked={locked} />
      <PosPayments control={form.control} locked={locked} />
      <Controls control={form.control} locked={locked} />
      {!locked && (
        <SaveBar
          dirty={form.formState.isDirty}
          disabled={!form.formState.isDirty || update.isPending}
          onDiscard={() => form.reset(valuesOf(pos))}
        />
      )}
    </form>
  );
};
