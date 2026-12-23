import { IconExternalLink, IconNotes, IconStar } from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import {
  Button,
  customerTitle,
  Input,
  PanelFormLayout,
  PanelFormRow,
  PanelSection,
  Skeleton,
  type TRecordSlotProps,
  useFormat,
  useMoney,
  useOpenRecord,
} from 'erxes-ui';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { PERMISSIONS } from '@retail/api/permissions';
import { CUSTOMER_TYPE, useCustomer } from '@/contacts/useContacts.ts';
import { PanelActions } from '~/components/PanelActions.tsx';
import { DetailScroll } from '~/components/DetailScroll.tsx';
import { FormError } from '~/components/FormError.tsx';
import { useCan } from '~/components/useCan.ts';
import { orpc } from '~/orpc.ts';
import { useLoyaltyRefresh, usePointBalance, usePointMoves } from './useLoyalty.ts';
import { CURRENCY } from '~/components/currency.ts';
import { NotLoaded } from '~/components/LoadError.tsx';

export const MemberTitle = ({ contentId }: TRecordSlotProps) => {
  const customer = useCustomer(contentId);

  if (customer.isPending) return <Skeleton className="h-4 w-32" />;

  if (!customer.data) return <NotLoaded />;

  return <span className="truncate">{customerTitle(customer.data)}</span>;
};

const Balance = ({ customerId }: { customerId: string }) => {
  const { t } = useTranslation('retail');
  const { number } = useFormat();
  const money = useMoney();
  const balance = usePointBalance(customerId).data;

  return (
    <PanelSection title={t('points', 'Points')}>
      <p className="flex items-baseline justify-between px-2 py-1 text-xs">
        <span className="text-base font-semibold tabular-nums">
          {number(balance?.balance ?? 0)}
        </span>
        {balance && balance.pointValue > 0 && (
          <span className="text-muted-foreground tabular-nums">
            {t('worth', {
              amount: money(balance.balance * balance.pointValue, CURRENCY),
              defaultValue: 'worth {{amount}}',
            })}
          </span>
        )}
      </p>
    </PanelSection>
  );
};

const Moves = ({ customerId }: { customerId: string }) => {
  const { t } = useTranslation('retail');
  const { number, dateTime } = useFormat();
  const moves = usePointMoves(customerId);
  const rows = moves.data?.pages.flatMap((page) => page.data) ?? [];

  const reasons = {
    earned: t('points-earned', 'Earned'),
    spent: t('points-spent', 'Points spent'),
    returned: t('points-returned', 'Taken back on a return'),
    adjusted: t('points-adjusted', 'Set by hand'),
  };

  return (
    <PanelSection title={t('point-moves', 'Point moves')}>
      <ul className="flex flex-col divide-y text-xs">
        {rows.map((move) => (
          <li key={move.id} className="flex items-center gap-3 py-2">
            <span className="min-w-0 flex-1 truncate">
              {reasons[move.reason]}
              {move.note && <span className="text-muted-foreground"> · {move.note}</span>}
            </span>
            <span className="text-muted-foreground">{dateTime(move.createdAt)}</span>
            <span className="w-16 text-right font-medium tabular-nums">
              {move.points > 0 ? `+${number(move.points)}` : number(move.points)}
            </span>
          </li>
        ))}
      </ul>
      {moves.hasNextPage && (
        <Button variant="ghost" size="sm" onClick={() => void moves.fetchNextPage()}>
          {t('load-more', 'Load more')}
        </Button>
      )}
    </PanelSection>
  );
};

interface AdjustValues {
  points: number | '';
  note: string;
}

const AdjustForm = ({ customerId: contentId }: { customerId: string }) => {
  const { t } = useTranslation('retail');
  const refresh = useLoyaltyRefresh();
  const form = useForm<AdjustValues>({ defaultValues: { points: '', note: '' } });

  const adjust = useMutation(
    orpc.points.adjust.mutationOptions({
      onSuccess: () => {
        form.reset();
        refresh();
      },
    }),
  );

  const save = form.handleSubmit(({ points, note }) =>
    adjust.mutate({ customerId: contentId, points: Number(points), note }),
  );

  return (
    <form
      noValidate
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(event) => void save(event)}
    >
      <PanelFormLayout
        onCancel={() => form.reset()}
        saving={adjust.isPending}
        saveLabel={t('adjust-points', 'Adjust points')}
      >
        <Balance customerId={contentId} />
        <Controller
          control={form.control}
          name="points"
          rules={{ validate: (value) => Number(value) !== 0 }}
          render={({ field, fieldState }) => (
            <PanelFormRow
              label={t('points', 'Points')}
              icon={IconStar}
              hint={t('adjust-points-hint', 'Plus gives points, minus takes them.')}
              error={fieldState.error ? t('required', 'Required') : undefined}
            >
              <Input.Number
                aria-label={t('points', 'Points')}
                value={field.value === '' ? undefined : field.value}
                onChange={(next) => field.onChange(next ?? '')}
              />
            </PanelFormRow>
          )}
        />
        <Controller
          control={form.control}
          name="note"
          rules={{ validate: (value) => value.trim() !== '' }}
          render={({ field, fieldState }) => (
            <PanelFormRow
              label={t('why', 'Why')}
              icon={IconNotes}
              htmlFor="adjust-note"
              error={fieldState.error ? t('required', 'Required') : undefined}
            >
              <Input id="adjust-note" {...field} />
            </PanelFormRow>
          )}
        />
        <FormError error={adjust.error} />
        <Moves customerId={contentId} />
      </PanelFormLayout>
    </form>
  );
};

export const MemberDetail = ({ contentId }: TRecordSlotProps) =>
  useCan()(PERMISSIONS.loyaltyManage) ? (
    <AdjustForm customerId={contentId} />
  ) : (
    <DetailScroll>
      <Balance customerId={contentId} />
      <Moves customerId={contentId} />
    </DetailScroll>
  );

export const MemberActions = ({ contentId }: TRecordSlotProps) => {
  const { t } = useTranslation('retail');
  const { open } = useOpenRecord();

  return (
    <PanelActions
      actions={[
        {
          value: 'customer',
          label: t('open-customer', 'Open customer'),
          icon: IconExternalLink,
          onSelect: () => open({ contentType: CUSTOMER_TYPE, contentId }),
        },
      ]}
    />
  );
};
