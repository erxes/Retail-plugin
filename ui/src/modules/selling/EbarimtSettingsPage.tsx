import { IconFileInvoice } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AppBreadcrumb,
  PageContainer,
  PageHeader,
  ReceiptPrintSettings,
  ScrollArea,
  Spinner,
  toast,
} from 'erxes-ui';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { PERMISSIONS } from '@retail/api/permissions';
import { SaveBar, SettingSwitch, SettingsCard, SettingsNav } from '~/components/settings.tsx';
import { useCan } from '~/components/useCan.ts';
import { orpc, PLUGIN } from '~/orpc.ts';

interface EbarimtValues {
  ebarimt: boolean;
}

const EbarimtForm = ({ saved }: { saved: EbarimtValues }) => {
  const { t } = useTranslation('retail');
  const queryClient = useQueryClient();
  const locked = !useCan()(PERMISSIONS.settingsManage);
  const form = useForm<EbarimtValues>({ defaultValues: saved });

  const set = useMutation(
    orpc.settings.set.mutationOptions({
      onSuccess: (next) => {
        form.reset({ ebarimt: next.ebarimt });
        void queryClient.invalidateQueries({ queryKey: orpc.settings.key() });
        toast({ variant: 'success', description: t('settings-saved', 'Settings saved') });
      },
      onError: (error) => toast({ variant: 'destructive', description: error.message }),
    }),
  );

  const save = form.handleSubmit((values) => set.mutate(values));

  return (
    <form className="flex flex-col gap-4" onSubmit={(event) => void save(event)}>
      <SettingsCard
        title={t('ebarimt', 'eBarimt')}
        description={t(
          'ebarimt-settings-hint',
          "Tax receipts go to the PosAPI of the default eBarimt config in core's Settings › eBarimt.",
        )}
      >
        <SettingSwitch
          control={form.control}
          name="ebarimt"
          disabled={locked}
          label={t('ebarimt-on', 'Issue eBarimt receipts')}
          hint={t(
            'ebarimt-on-hint',
            'Every paid order gets its receipt; a received return replaces it with one for what the buyer keeps, and a returned order takes it back.',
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

export const EbarimtSettingsPage = () => {
  const { t } = useTranslation('retail');
  const settings = useQuery(orpc.settings.get.queryOptions({ input: {} }));

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <AppBreadcrumb items={[{ label: t('ebarimt', 'eBarimt'), icon: IconFileInvoice }]} />
        </PageHeader.Start>
        <PageHeader.End>
          <SettingsNav />
        </PageHeader.End>
      </PageHeader>
      <ScrollArea className="min-h-0 flex-1">
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 p-6">
          {settings.isError && (
            <p role="alert" className="text-sm text-destructive">
              {settings.error.message}
            </p>
          )}
          {settings.isPending && <Spinner area="lg" />}
          {settings.data && (
            <EbarimtForm
              key={settings.data.updatedAt.toISOString()}
              saved={{ ebarimt: settings.data.ebarimt }}
            />
          )}
          <ReceiptPrintSettings plugin={PLUGIN} />
        </div>
      </ScrollArea>
    </PageContainer>
  );
};
