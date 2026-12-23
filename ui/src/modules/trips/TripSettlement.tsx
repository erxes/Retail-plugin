import { memberQueries } from '@erxes/core-contract/client';
import type { InferClientOutputs } from '@orpc/client';
import type { Client } from '@retail/api';
import { IconBox, IconCash, IconNote, IconReceiptOff } from '@tabler/icons-react';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  amountStep,
  Badge,
  Button,
  fromAmountInput,
  Input,
  MemberInline,
  PanelField,
  PanelFormRow,
  PanelSection,
  Spinner,
  type TRecordSlotProps,
  useFormat,
  useMoney,
} from 'erxes-ui';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { PERMISSIONS } from '@retail/api/permissions';
import { FormError } from '~/components/FormError.tsx';
import { CURRENCY } from '~/components/currency.ts';
import { DetailScroll } from '~/components/DetailScroll.tsx';
import { useCan } from '~/components/useCan.ts';
import { orpc } from '~/orpc.ts';
import { useTripsRefresh } from './useTrips.ts';
import { LoadError } from '~/components/LoadError.tsx';

interface CountValues {
  amount: string;
  note: string;
}

/** Counting the driver's cash in, or writing a shortfall off: one entry, sent once. */
const EntryForm = ({
  tripId,
  entries,
  writeOff,
}: {
  tripId: string;
  entries: number;
  writeOff: boolean;
}) => {
  const { t } = useTranslation('retail');
  const refresh = useTripsRefresh();
  const form = useForm<CountValues>({ defaultValues: { amount: '', note: '' } });

  const done = {
    onSuccess: () => {
      refresh();
      form.reset();
    },
  };

  const handover = useMutation(orpc.trips.handover.mutationOptions(done));
  const off = useMutation(orpc.trips.writeOff.mutationOptions(done));
  const failed = handover.error ?? off.error;

  const save = form.handleSubmit(({ amount, note }) => {
    const minor = fromAmountInput(amount, CURRENCY);

    if (writeOff) off.mutate({ id: tripId, amount: minor, note });
    // The count's key is where the trip stood: sent again after a lost answer, it counts once.
    else
      handover.mutate({
        id: tripId,
        amount: minor,
        note,
        clientKey: `${tripId}:${entries}:${minor}`,
      });
  });

  return (
    <form noValidate className="flex flex-col gap-2" onSubmit={(event) => void save(event)}>
      <PanelFormRow
        label={writeOff ? t('write-off', 'Write off') : t('count-cash', 'Cash counted in')}
        icon={writeOff ? IconReceiptOff : IconCash}
        htmlFor={`trip-${writeOff ? 'off' : 'cash'}`}
        error={form.formState.errors.amount && t('required', 'Required')}
      >
        <Input
          id={`trip-${writeOff ? 'off' : 'cash'}`}
          type="number"
          min={0}
          step={amountStep(CURRENCY)}
          className="text-right"
          {...form.register('amount', { required: true })}
        />
      </PanelFormRow>
      <PanelFormRow
        label={t('note', 'Note')}
        icon={IconNote}
        htmlFor={`trip-${writeOff ? 'off' : 'cash'}-note`}
        hint={writeOff ? t('write-off-hint', 'Why it is written off: who decided') : undefined}
        error={form.formState.errors.note && t('required', 'Required')}
      >
        <Input
          id={`trip-${writeOff ? 'off' : 'cash'}-note`}
          {...form.register('note', { required: writeOff })}
        />
      </PanelFormRow>
      <Button
        type="submit"
        size="sm"
        variant={writeOff ? 'secondary' : 'default'}
        className="self-end"
        disabled={handover.isPending || off.isPending}
      >
        {writeOff ? t('write-off', 'Write off') : t('take-cash', 'Take in')}
      </Button>
      <FormError error={failed} />
    </form>
  );
};

type Settlement = InferClientOutputs<Client>['trips']['settlement'];

const Money = ({ amount }: { amount: number }) => (
  <span className="px-2 text-xs tabular-nums">{useMoney()(amount, CURRENCY)}</span>
);

/** The cash its stops took, what was counted in, and what is still to come. */
const Standing = ({ now }: { now: Settlement }) => {
  const { t } = useTranslation('retail');

  return (
    <PanelSection title={t('handover', 'Handover')}>
      <PanelField icon={IconCash} label={t('cash-taken', 'Cash its stops took')}>
        <Money amount={now.expected} />
      </PanelField>
      <PanelField icon={IconCash} label={t('cash-handed', 'Counted in')}>
        <Money amount={now.handed} />
      </PanelField>
      {now.writtenOff > 0 && (
        <PanelField icon={IconReceiptOff} label={t('written-off', 'Written off')}>
          <Money amount={now.writtenOff} />
        </PanelField>
      )}
      <PanelField icon={IconCash} label={t('difference', 'Still owed')}>
        <span className="flex items-center gap-2">
          <Money amount={now.difference} />
          {now.settledAt && <Badge variant="success">{t('settled', 'Settled')}</Badge>}
          {!now.settledAt &&
            now.difference > 0 &&
            // Nothing counted in yet is money to take, not money missing.
            (now.handed > 0 ? (
              <Badge variant="destructive">{t('short', 'Short')}</Badge>
            ) : (
              <Badge variant="warning">{t('not-handed-yet', 'Not handed over yet')}</Badge>
            ))}
        </span>
      </PanelField>
      {now.pendingTransfers > 0 && (
        <PanelField icon={IconCash} label={t('pending-transfers', 'Transfers being matched')}>
          <Money amount={now.pendingTransfers} />
        </PanelField>
      )}
      {now.goodsOut > 0 && (
        <PanelField icon={IconBox} label={t('goods-to-come', 'Goods to come back')}>
          <span className="px-2 text-xs tabular-nums text-warning-text">
            {t('n-units', { count: now.goodsOut, defaultValue: '{{count}} units' })}
          </span>
        </PanelField>
      )}
    </PanelSection>
  );
};

/** Each count and write-off: when, who, why, how much. */
const Entries = ({ entries }: { entries: Settlement['entries'] }) => {
  const { t } = useTranslation('retail');
  const money = useMoney();
  const { date } = useFormat();

  if (entries.length === 0) return null;

  return (
    <PanelSection title={t('handover-history', 'History')}>
      <ul className="flex flex-col divide-y text-xs">
        {entries.map((entry) => (
          <li key={entry.id} className="flex items-center gap-2 py-2">
            <span className="w-24 shrink-0 text-muted-foreground">
              {date(entry.createdAt, 'Pp')}
            </span>
            <MemberInline memberId={entry.createdBy} members={memberQueries} size="sm" />
            <span className="min-w-0 flex-1 truncate text-muted-foreground">{entry.note}</span>
            <span className="shrink-0 tabular-nums">
              {entry.kind === 'writeoff'
                ? `−${money(entry.amount, CURRENCY)}`
                : money(entry.amount, CURRENCY)}
            </span>
          </li>
        ))}
      </ul>
    </PanelSection>
  );
};

/**
 * What a trip's driver hands over at its end: the cash its stops took, what was counted in and
 * written off, and the goods still to come back. It stays open until nothing is owed.
 */
export const TripSettlement = ({ contentId }: TRecordSlotProps) => {
  const { t } = useTranslation('retail');
  const can = useCan();
  const settlement = useQuery(orpc.trips.settlement.queryOptions({ input: { id: contentId } }));
  const counts = can(PERMISSIONS.creditManage) || can(PERMISSIONS.tripManage);

  if (settlement.isPending) return <Spinner area="lg" />;

  if (!settlement.data)
    return settlement.error ? <LoadError error={settlement.error} className="p-3" /> : null;

  const now = settlement.data;

  return (
    <DetailScroll>
      <Standing now={now} />
      {counts && now.difference > 0 && (
        <PanelSection title={t('take-in', 'Take in')}>
          <EntryForm tripId={contentId} entries={now.entries.length} writeOff={false} />
          {can(PERMISSIONS.creditManage) && (
            <EntryForm tripId={contentId} entries={now.entries.length} writeOff />
          )}
        </PanelSection>
      )}
      <Entries entries={now.entries} />
    </DetailScroll>
  );
};
