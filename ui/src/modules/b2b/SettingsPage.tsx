import type { InferClientInputs } from '@orpc/client';
import { IconSettings } from '@tabler/icons-react';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  AppBreadcrumb,
  Button,
  PageContainer,
  PageHeader,
  ScrollArea,
  Spinner,
  Switch,
  toast,
} from 'erxes-ui';
import type { ReactNode } from 'react';
import { type Control, Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import type { Client } from '@retail/api';
import { PERMISSIONS } from '@retail/api/permissions';
import { useCan } from '~/components/useCan.ts';
import { orpc } from '~/orpc.ts';
import { useB2bRefresh } from './useB2bSteps.ts';

type SettingsValues = InferClientInputs<Client>['settings']['set'];

const SettingsCard = ({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) => (
  <section className="space-y-4 rounded-lg border bg-background p-5">
    <div>
      <h2 className="text-base font-semibold">{title}</h2>
      <p className="text-sm text-muted-foreground">{description}</p>
    </div>
    {children}
  </section>
);

const SettingSwitch = ({
  control,
  name,
  label,
  hint,
  disabled,
}: {
  control: Control<SettingsValues>;
  name: keyof SettingsValues;
  label: string;
  hint: string;
  disabled: boolean;
}) => (
  <Controller
    control={control}
    name={name}
    render={({ field }) => (
      <div className="flex items-start gap-3">
        <Switch
          id={`setting-${name}`}
          checked={field.value}
          disabled={disabled}
          onCheckedChange={(checked) => field.onChange(checked)}
        />
        <label htmlFor={`setting-${name}`} className="flex flex-col gap-0.5">
          <span className="text-sm font-medium">{label}</span>
          <span className="text-sm text-muted-foreground">{hint}</span>
        </label>
      </div>
    )}
  />
);

const SaveBar = ({
  dirty,
  disabled,
  onDiscard,
}: {
  dirty: boolean;
  disabled: boolean;
  onDiscard: () => void;
}) => {
  const { t } = useTranslation('retail');

  return (
    <div className="sticky bottom-0 flex justify-end gap-2 border-t bg-background/95 py-3 backdrop-blur">
      <Button type="button" variant="ghost" disabled={!dirty} onClick={onDiscard}>
        {t('discard', 'Discard')}
      </Button>
      <Button type="submit" disabled={disabled}>
        {t('save', 'Save')}
      </Button>
    </div>
  );
};

const SettingsForm = ({ saved }: { saved: SettingsValues }) => {
  const { t } = useTranslation('retail');
  const can = useCan();
  const refresh = useB2bRefresh();
  const form = useForm<SettingsValues>({ defaultValues: saved });
  const locked = !can(PERMISSIONS.settingsManage);

  const set = useMutation(
    orpc.settings.set.mutationOptions({
      onSuccess: (next) => {
        form.reset(next);
        refresh();
        toast({ variant: 'success', description: t('settings-saved', 'Settings saved') });
      },
      onError: (error) => toast({ variant: 'destructive', description: error.message }),
    }),
  );

  const save = form.handleSubmit((values) => set.mutate(values));

  return (
    <form
      className="mx-auto flex w-full max-w-3xl flex-col gap-4 p-6"
      onSubmit={(event) => void save(event)}
    >
      <SettingsCard
        title={t('settings-delivery', 'Delivery')}
        description={t(
          'settings-delivery-hint',
          'How an order is counted as delivered and its credit taken.',
        )}
      >
        <SettingSwitch
          control={form.control}
          name="requireTwoPartyReceipt"
          disabled={locked}
          label={t('two-party-receipt', 'Both driver and store confirm a delivery')}
          hint={t(
            'two-party-receipt-hint',
            'An order is delivered once the driver and the store agree on what arrived; a difference opens a dispute.',
          )}
        />
      </SettingsCard>
      <SettingsCard
        title={t('settings-credit', 'Credit')}
        description={t('settings-credit-hint', 'When stores may buy on credit.')}
      >
        <SettingSwitch
          control={form.control}
          name="blockOverdueCredit"
          disabled={locked}
          label={t('block-overdue', 'Close credit for an overdue debt')}
          hint={t(
            'block-overdue-hint',
            'A store with a payment past its terms orders for cash only until it pays.',
          )}
        />
        <SettingSwitch
          control={form.control}
          name="creditAuditMode"
          disabled={locked}
          label={t('audit-mode', 'Audit mode')}
          hint={t(
            'audit-mode-hint',
            'Credit is paused: new stores are approved for cash and no limit is raised.',
          )}
        />
      </SettingsCard>
      <SaveBar
        dirty={form.formState.isDirty}
        disabled={locked || set.isPending}
        onDiscard={() => form.reset()}
      />
    </form>
  );
};

export const SettingsPage = () => {
  const { t } = useTranslation('retail');
  const settings = useQuery(orpc.settings.get.queryOptions({ input: {} }));

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <AppBreadcrumb
            items={[{ label: t('b2b-settings', 'B2B settings'), icon: IconSettings }]}
          />
        </PageHeader.Start>
      </PageHeader>
      <ScrollArea className="min-h-0 flex-1">
        {settings.isError && (
          <p role="alert" className="p-6 text-sm text-destructive">
            {settings.error.message}
          </p>
        )}
        {settings.isPending && <Spinner area="lg" />}
        {settings.data && <SettingsForm saved={settings.data} />}
      </ScrollArea>
    </PageContainer>
  );
};
