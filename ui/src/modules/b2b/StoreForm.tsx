import { contactSearchQueries } from '@/contacts/contactQueries.ts';
import {
  IconBuildingStore,
  IconCalendarDollar,
  IconCash,
  IconGlassFull,
  IconId,
  IconMap2,
  IconMapPin,
  IconNote,
} from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import {
  Input,
  PanelFormLayout,
  PanelFormRow,
  Select,
  SelectCompany,
  Switch,
  Textarea,
} from 'erxes-ui';
import type { ReactNode } from 'react';
import { type Control, Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { orpc } from '~/orpc.ts';
import { type B2bStore, CREDIT_DAYS, majorOf, minorOf, useTermsText, useZones } from './useB2b.tsx';
import { useB2bRefresh } from './useB2bSteps.ts';

interface StoreValues {
  companyId: string;
  registerNumber: string;
  zoneId: string;
  address: string;
  requestedCreditLimit: number | '';
  creditDays: string;
  alcoholLicensed: boolean;
  note: string;
}

const NO_ZONE = 'none';

const pickedId = (value: string | string[] | null | undefined) =>
  typeof value === 'string' ? value : '';

const ZoneSelect = ({
  value,
  onChange,
  id,
}: {
  value: string;
  onChange: (zoneId: string) => void;
  id?: string;
}) => {
  const { t } = useTranslation('retail');
  const zones = useZones().data?.items ?? [];
  const picked = zones.find((zone) => zone.id === value);

  return (
    <Select
      value={value || NO_ZONE}
      onValueChange={(next) => onChange(typeof next === 'string' && next !== NO_ZONE ? next : '')}
    >
      <Select.Trigger id={id}>
        <Select.Value>
          {picked ? `${picked.code} · ${picked.name}` : t('no-zone', 'No zone')}
        </Select.Value>
      </Select.Trigger>
      <Select.Content>
        <Select.Item value={NO_ZONE}>{t('no-zone', 'No zone')}</Select.Item>
        {zones.map((zone) => (
          <Select.Item key={zone.id} value={zone.id}>
            {zone.code} · {zone.name}
          </Select.Item>
        ))}
      </Select.Content>
    </Select>
  );
};

export const TermsSelect = ({
  value,
  onChange,
  id,
}: {
  value: string;
  onChange: (days: string) => void;
  id?: string;
}) => {
  const terms = useTermsText();

  return (
    <Select value={value} onValueChange={(next) => typeof next === 'string' && onChange(next)}>
      <Select.Trigger id={id}>
        <Select.Value>{terms(Number(value))}</Select.Value>
      </Select.Trigger>
      <Select.Content>
        {CREDIT_DAYS.map((days) => (
          <Select.Item key={days} value={String(days)}>
            {terms(days)}
          </Select.Item>
        ))}
      </Select.Content>
    </Select>
  );
};

const NewRows = ({ control }: { control: Control<StoreValues> }) => {
  const { t } = useTranslation('retail');

  return (
    <>
      <Controller
        control={control}
        name="companyId"
        rules={{ required: true }}
        render={({ field, fieldState }) => (
          <PanelFormRow
            label={t('store', 'Store')}
            icon={IconBuildingStore}
            required
            error={fieldState.error ? t('required', 'Required') : undefined}
            hint={t('store-company-hint', 'The company in Contacts this account is for')}
          >
            <SelectCompany.Field
              contacts={contactSearchQueries}
              value={field.value}
              onValueChange={(value) => field.onChange(pickedId(value))}
              placeholder={t('pick-store', 'Pick a store')}
            />
          </PanelFormRow>
        )}
      />
      <Controller
        control={control}
        name="creditDays"
        render={({ field }) => (
          <PanelFormRow
            label={t('requested-terms', 'Requested terms')}
            icon={IconCalendarDollar}
            htmlFor="store-terms"
          >
            <TermsSelect id="store-terms" value={field.value} onChange={field.onChange} />
          </PanelFormRow>
        )}
      />
    </>
  );
};

const DetailRows = ({ control }: { control: Control<StoreValues> }) => {
  const { t } = useTranslation('retail');

  return (
    <>
      <Controller
        control={control}
        name="registerNumber"
        render={({ field }) => (
          <PanelFormRow
            label={t('register-number', 'Register number')}
            icon={IconId}
            htmlFor="store-register"
          >
            <Input id="store-register" {...field} />
          </PanelFormRow>
        )}
      />
      <Controller
        control={control}
        name="zoneId"
        render={({ field }) => (
          <PanelFormRow label={t('zone', 'Zone')} icon={IconMap2} htmlFor="store-zone">
            <ZoneSelect id="store-zone" value={field.value} onChange={field.onChange} />
          </PanelFormRow>
        )}
      />
      <Controller
        control={control}
        name="address"
        render={({ field }) => (
          <PanelFormRow label={t('address', 'Address')} icon={IconMapPin} htmlFor="store-address">
            <Input id="store-address" {...field} />
          </PanelFormRow>
        )}
      />
      <Controller
        control={control}
        name="requestedCreditLimit"
        render={({ field }) => (
          <PanelFormRow
            label={t('requested-credit', 'Requested credit')}
            icon={IconCash}
            htmlFor="store-requested"
          >
            <Input.Number
              id="store-requested"
              min={0}
              scale={2}
              value={field.value === '' ? undefined : field.value}
              onChange={(next) => field.onChange(next ?? '')}
            />
          </PanelFormRow>
        )}
      />
      <Controller
        control={control}
        name="alcoholLicensed"
        render={({ field }) => (
          <PanelFormRow
            label={t('alcohol-licence', 'Alcohol licence')}
            icon={IconGlassFull}
            htmlFor="store-alcohol"
            hint={t('alcohol-licence-hint', 'Checked: the store may order beer')}
          >
            <Switch
              id="store-alcohol"
              checked={field.value}
              onCheckedChange={(checked) => field.onChange(checked)}
            />
          </PanelFormRow>
        )}
      />
    </>
  );
};

const valuesOf = (store?: B2bStore): StoreValues => ({
  companyId: store?.companyId ?? '',
  registerNumber: store?.registerNumber ?? '',
  zoneId: store?.zoneId ?? '',
  address: store?.address ?? '',
  requestedCreditLimit: store ? majorOf(store.requestedCreditLimit) : '',
  creditDays: String(store?.creditDays ?? 0),
  alcoholLicensed: store?.alcoholLicensed ?? false,
  note: store?.note ?? '',
});

export const StoreForm = ({
  store,
  before,
  onSaved,
  onCancel,
}: {
  store?: B2bStore;
  before?: ReactNode;
  onSaved?: (store: B2bStore) => void;
  onCancel?: () => void;
}) => {
  const { t } = useTranslation('retail');
  const refresh = useB2bRefresh();
  const form = useForm<StoreValues>({ defaultValues: valuesOf(store) });

  const onSuccess = (saved: B2bStore) => {
    refresh();
    onSaved?.(saved);
  };

  const create = useMutation(orpc.b2bStores.create.mutationOptions({ onSuccess }));
  const update = useMutation(orpc.b2bStores.update.mutationOptions({ onSuccess }));
  const { error, isPending } = store ? update : create;

  const save = form.handleSubmit(({ companyId, creditDays, zoneId, ...values }) => {
    const fields = {
      ...values,
      zoneId: zoneId || null,
      requestedCreditLimit: minorOf(values.requestedCreditLimit),
    };

    if (store) update.mutate({ id: store.id, ...fields });
    else create.mutate({ ...fields, companyId, creditDays: Number(creditDays) });
  });

  return (
    <form className="flex min-h-0 flex-1 flex-col" onSubmit={(event) => void save(event)}>
      <PanelFormLayout
        onCancel={onCancel ?? (() => form.reset())}
        saving={isPending}
        saveLabel={store ? t('save', 'Save') : t('register-store', 'Register store')}
      >
        {before}
        {!store && <NewRows control={form.control} />}
        <DetailRows control={form.control} />
        <PanelFormRow label={t('note', 'Note')} icon={IconNote} htmlFor="store-note">
          <Textarea id="store-note" {...form.register('note')} />
        </PanelFormRow>
        {error && (
          <p role="alert" className="text-xs text-destructive">
            {error.message}
          </p>
        )}
      </PanelFormLayout>
    </form>
  );
};
