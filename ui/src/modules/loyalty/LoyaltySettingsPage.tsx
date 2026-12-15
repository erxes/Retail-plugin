import { IconStar } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  amountStep,
  AppBreadcrumb,
  Form,
  fromAmountInput,
  Input,
  PageContainer,
  PageHeader,
  ScrollArea,
  Spinner,
  toAmountInput,
  toast,
} from 'erxes-ui';
import { type Control, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { PERMISSIONS } from '@retail/api/permissions';
import { useCan } from '~/components/useCan.ts';
import { orpc } from '~/orpc.ts';
import { SaveBar, SettingsCard, SettingsNav } from '~/components/settings.tsx';
import { CURRENCY } from '~/components/currency.ts';

interface RateValues {
  spendPerPoint: string;
  pointValue: string;
}

const typed = (amount: number) => (amount ? toAmountInput(amount, CURRENCY) : '');

const stored = (value: string) => (value === '' ? 0 : fromAmountInput(value, CURRENCY));

const RateField = ({
  control,
  name,
  label,
  hint,
  locked,
}: {
  control: Control<RateValues>;
  name: keyof RateValues;
  label: string;
  hint: string;
  locked: boolean;
}) => (
  <Form.Field
    control={control}
    name={name}
    render={({ field }) => (
      <Form.Item>
        <Form.Label>{label}</Form.Label>
        <Form.Control>
          <Input type="number" min={0} step={amountStep(CURRENCY)} disabled={locked} {...field} />
        </Form.Control>
        <Form.Description>{hint}</Form.Description>
      </Form.Item>
    )}
  />
);

const RatesForm = ({ saved }: { saved: { spendPerPoint: number; pointValue: number } }) => {
  const { t } = useTranslation('retail');
  const locked = !useCan()(PERMISSIONS.settingsManage);
  const queryClient = useQueryClient();

  const form = useForm<RateValues>({
    defaultValues: {
      spendPerPoint: typed(saved.spendPerPoint),
      pointValue: typed(saved.pointValue),
    },
  });

  const set = useMutation(
    orpc.settings.set.mutationOptions({
      onSuccess: (next) => {
        form.reset({
          spendPerPoint: typed(next.spendPerPoint),
          pointValue: typed(next.pointValue),
        });
        void queryClient.invalidateQueries({ queryKey: orpc.settings.key() });
        void queryClient.invalidateQueries({ queryKey: orpc.points.key() });
        toast({ variant: 'success', description: t('settings-saved', 'Settings saved') });
      },
      onError: (error) => toast({ variant: 'destructive', description: error.message }),
    }),
  );

  const save = form.handleSubmit((values) =>
    set.mutate({
      spendPerPoint: stored(values.spendPerPoint),
      pointValue: stored(values.pointValue),
    }),
  );

  return (
    <Form {...form}>
      <form
        className="mx-auto flex w-full max-w-3xl flex-col gap-4 p-6"
        onSubmit={(event) => void save(event)}
      >
        <SettingsCard
          title={t('loyalty-points', 'Loyalty points')}
          description={t(
            'loyalty-points-hint',
            'How customers earn points on paid orders and what a point is worth.',
          )}
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <RateField
              control={form.control}
              name="spendPerPoint"
              label={t('spend-per-point', 'Spend for one point')}
              hint={t('spend-per-point-hint', 'Empty or 0: orders earn no points.')}
              locked={locked}
            />
            <RateField
              control={form.control}
              name="pointValue"
              label={t('point-value', 'A point is worth')}
              hint={t('point-value-hint', 'Empty or 0: points are not spent at the till.')}
              locked={locked}
            />
          </div>
        </SettingsCard>
        <SaveBar
          dirty={form.formState.isDirty}
          disabled={locked || set.isPending}
          onDiscard={() => form.reset()}
        />
      </form>
    </Form>
  );
};

export const LoyaltySettingsPage = () => {
  const { t } = useTranslation('retail');
  const rules = useQuery(orpc.points.rules.queryOptions({ input: {} }));

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <AppBreadcrumb
            items={[{ label: t('loyalty-points', 'Loyalty points'), icon: IconStar }]}
          />
        </PageHeader.Start>
        <PageHeader.End>
          <SettingsNav />
        </PageHeader.End>
      </PageHeader>
      <ScrollArea className="min-h-0 flex-1">
        {rules.isError && (
          <p role="alert" className="p-6 text-sm text-destructive">
            {rules.error.message}
          </p>
        )}
        {rules.isPending && <Spinner area="lg" />}
        {rules.data && <RatesForm saved={rules.data} />}
      </ScrollArea>
    </PageContainer>
  );
};
