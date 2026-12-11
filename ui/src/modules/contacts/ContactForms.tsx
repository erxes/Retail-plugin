import {
  IconBuilding,
  IconHash,
  IconLabel,
  IconMail,
  IconMapPin,
  IconNotes,
  IconPhone,
  IconUser,
} from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import { Input, PanelFormLayout, PanelFormRow, SelectCompany, Textarea } from 'erxes-ui';
import type { ReactNode } from 'react';
import { type Control, Controller, useForm, type UseFormRegister } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { orpc } from '~/orpc.ts';
import { contactSearchQueries } from './contactQueries.ts';
import type { Company, Customer } from './useContacts.ts';
import { useContactsRefresh } from './useContactSteps.ts';

const ErrorLine = ({ error }: { error: Error | null }) =>
  error && (
    <p role="alert" className="text-xs text-destructive">
      {error.message}
    </p>
  );

const pickedId = (value: string | string[] | null | undefined) =>
  typeof value === 'string' ? value : '';

interface CustomerValues {
  firstName: string;
  lastName: string;
  primaryPhone: string;
  primaryEmail: string;
  companyId: string;
  note: string;
}

const customerDefaults = (customer?: Customer): CustomerValues => ({
  firstName: customer?.firstName ?? '',
  lastName: customer?.lastName ?? '',
  primaryPhone: customer?.primaryPhone ?? '',
  primaryEmail: customer?.primaryEmail ?? '',
  companyId: customer?.companyId ?? '',
  note: customer?.note ?? '',
});

const CustomerRows = ({
  control,
  register,
}: {
  control: Control<CustomerValues>;
  register: UseFormRegister<CustomerValues>;
}) => {
  const { t } = useTranslation('retail');

  return (
    <>
      <Controller
        control={control}
        name="firstName"
        rules={{ validate: (value) => value.trim() !== '' }}
        render={({ field, fieldState }) => (
          <PanelFormRow
            label={t('first-name', 'First name')}
            icon={IconUser}
            required
            htmlFor="customer-first-name"
            error={fieldState.error ? t('required', 'Required') : undefined}
          >
            <Input id="customer-first-name" {...field} />
          </PanelFormRow>
        )}
      />
      <PanelFormRow label={t('last-name', 'Last name')} icon={IconLabel} htmlFor="customer-last">
        <Input id="customer-last" {...register('lastName')} />
      </PanelFormRow>
      <PanelFormRow label={t('phone', 'Phone')} icon={IconPhone} htmlFor="customer-phone">
        <Input id="customer-phone" type="tel" {...register('primaryPhone')} />
      </PanelFormRow>
      <PanelFormRow label={t('email', 'Email')} icon={IconMail} htmlFor="customer-email">
        <Input id="customer-email" type="email" {...register('primaryEmail')} />
      </PanelFormRow>
      <Controller
        control={control}
        name="companyId"
        render={({ field }) => (
          <PanelFormRow label={t('company', 'Company')} icon={IconBuilding}>
            <SelectCompany.Field
              contacts={contactSearchQueries}
              value={field.value}
              onValueChange={(value) => field.onChange(pickedId(value))}
              placeholder={t('pick-company', 'Pick a company')}
            />
          </PanelFormRow>
        )}
      />
      <PanelFormRow label={t('note', 'Note')} icon={IconNotes} htmlFor="customer-note">
        <Textarea id="customer-note" {...register('note')} />
      </PanelFormRow>
    </>
  );
};

export const CustomerForm = ({
  customer,
  before,
  onSaved,
  onCancel,
}: {
  customer?: Customer;
  before?: ReactNode;
  onSaved?: (customer: Customer) => void;
  onCancel?: () => void;
}) => {
  const { t } = useTranslation('retail');
  const refresh = useContactsRefresh();
  const form = useForm<CustomerValues>({ defaultValues: customerDefaults(customer) });

  const onSuccess = (saved: Customer) => {
    refresh();
    onSaved?.(saved);
  };

  const create = useMutation(orpc.customers.create.mutationOptions({ onSuccess }));
  const update = useMutation(orpc.customers.update.mutationOptions({ onSuccess }));
  const { error, isPending } = customer ? update : create;

  const save = form.handleSubmit(({ companyId, ...values }) => {
    const fields = { ...values, companyId: companyId || null };

    if (customer) update.mutate({ id: customer.id, ...fields });
    else create.mutate(fields);
  });

  return (
    <form className="flex min-h-0 flex-1 flex-col" onSubmit={(event) => void save(event)}>
      <PanelFormLayout
        onCancel={onCancel ?? (() => form.reset())}
        saving={isPending}
        saveLabel={customer ? t('save', 'Save') : t('add-customer', 'Add customer')}
      >
        {before}
        <CustomerRows control={form.control} register={form.register} />
        <ErrorLine error={error} />
      </PanelFormLayout>
    </form>
  );
};

interface CompanyValues {
  primaryName: string;
  registerNumber: string;
  primaryPhone: string;
  primaryEmail: string;
  address: string;
  note: string;
}

const companyDefaults = (company?: Company): CompanyValues => ({
  primaryName: company?.primaryName ?? '',
  registerNumber: company?.registerNumber ?? '',
  primaryPhone: company?.primaryPhone ?? '',
  primaryEmail: company?.primaryEmail ?? '',
  address: company?.address ?? '',
  note: company?.note ?? '',
});

export const CompanyForm = ({
  company,
  before,
  onSaved,
  onCancel,
}: {
  company?: Company;
  before?: ReactNode;
  onSaved?: (company: Company) => void;
  onCancel?: () => void;
}) => {
  const { t } = useTranslation('retail');
  const refresh = useContactsRefresh();
  const form = useForm<CompanyValues>({ defaultValues: companyDefaults(company) });

  const onSuccess = (saved: Company) => {
    refresh();
    onSaved?.(saved);
  };

  const create = useMutation(orpc.companies.create.mutationOptions({ onSuccess }));
  const update = useMutation(orpc.companies.update.mutationOptions({ onSuccess }));
  const { error, isPending } = company ? update : create;

  const save = form.handleSubmit((fields) => {
    if (company) update.mutate({ id: company.id, ...fields });
    else create.mutate(fields);
  });

  return (
    <form className="flex min-h-0 flex-1 flex-col" onSubmit={(event) => void save(event)}>
      <PanelFormLayout
        onCancel={onCancel ?? (() => form.reset())}
        saving={isPending}
        saveLabel={company ? t('save', 'Save') : t('add-company', 'Add company')}
      >
        {before}
        <Controller
          control={form.control}
          name="primaryName"
          rules={{ validate: (value) => value.trim() !== '' }}
          render={({ field, fieldState }) => (
            <PanelFormRow
              label={t('name', 'Name')}
              icon={IconLabel}
              required
              htmlFor="company-name"
              error={fieldState.error ? t('required', 'Required') : undefined}
            >
              <Input id="company-name" {...field} />
            </PanelFormRow>
          )}
        />
        <PanelFormRow
          label={t('register-number', 'Register number')}
          icon={IconHash}
          htmlFor="company-register"
          hint={t('register-number-hint', 'eBarimt bills the company by it.')}
        >
          <Input id="company-register" {...form.register('registerNumber')} />
        </PanelFormRow>
        <PanelFormRow label={t('phone', 'Phone')} icon={IconPhone} htmlFor="company-phone">
          <Input id="company-phone" type="tel" {...form.register('primaryPhone')} />
        </PanelFormRow>
        <PanelFormRow label={t('email', 'Email')} icon={IconMail} htmlFor="company-email">
          <Input id="company-email" type="email" {...form.register('primaryEmail')} />
        </PanelFormRow>
        <PanelFormRow label={t('address', 'Address')} icon={IconMapPin} htmlFor="company-address">
          <Textarea id="company-address" {...form.register('address')} />
        </PanelFormRow>
        <PanelFormRow label={t('note', 'Note')} icon={IconNotes} htmlFor="company-note">
          <Textarea id="company-note" {...form.register('note')} />
        </PanelFormRow>
        <ErrorLine error={error} />
      </PanelFormLayout>
    </form>
  );
};
