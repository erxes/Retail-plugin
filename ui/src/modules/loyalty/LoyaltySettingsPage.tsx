import { IconStar } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  amountStep,
  AppBreadcrumb,
  Button,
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
import { useForm, type UseFormRegister } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { PERMISSIONS } from '@retail/api/permissions';
import { useCan } from '~/components/useCan.ts';
import { orpc } from '~/orpc.ts';
import { CURRENCY } from './useLoyalty.ts';
import { SettingsNav } from '~/components/settings.tsx';

interface RateValues {
  spendPerPoint: string;
  pointValue: string;
}

const typed = (amount: number) => (amount ? toAmountInput(amount, CURRENCY) : '');

const stored = (value: string) => (value === '' ? 0 : fromAmountInput(value, CURRENCY));

const RateField = ({
  name,
  label,
  hint,
  locked,
  register,
}: {
  name: keyof RateValues;
  label: string;
  hint: string;
  locked: boolean;
  register: UseFormRegister<RateValues>;
}) => (
  <Form.Item>
    <Form.Label htmlFor={`loyalty-${name}`}>{label}</Form.Label>
    <Input
      id={`loyalty-${name}`}
      type="number"
      min={0}
      step={amountStep(CURRENCY)}
      disabled={locked}
      {...register(name)}
    />
    <p className="text-sm text-muted-foreground">{hint}</p>
  </Form.Item>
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
    <form
      className="mx-auto flex w-full max-w-3xl flex-col gap-4 p-6"
      onSubmit={(event) => void save(event)}
    >
      <section className="space-y-4 rounded-lg border bg-background p-5">
        <div>
          <h2 className="text-base font-semibold">{t('loyalty-points', 'Loyalty points')}</h2>
          <p className="text-sm text-muted-foreground">
            {t(
              'loyalty-points-hint',
              'How customers earn points on paid orders and what a point is worth.',
            )}
          </p>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <RateField
            name="spendPerPoint"
            label={t('spend-per-point', 'Spend for one point')}
            hint={t('spend-per-point-hint', 'Empty or 0: orders earn no points.')}
            locked={locked}
            register={form.register}
          />
          <RateField
            name="pointValue"
            label={t('point-value', 'A point is worth')}
            hint={t('point-value-hint', 'Empty or 0: points are not spent at the till.')}
            locked={locked}
            register={form.register}
          />
        </div>
      </section>
      <div className="sticky bottom-0 flex justify-end gap-2 border-t bg-background/95 py-3 backdrop-blur">
        <Button
          type="button"
          variant="ghost"
          disabled={!form.formState.isDirty}
          onClick={() => form.reset()}
        >
          {t('discard', 'Discard')}
        </Button>
        <Button type="submit" disabled={locked || set.isPending}>
          {t('save', 'Save')}
        </Button>
      </div>
    </form>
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
