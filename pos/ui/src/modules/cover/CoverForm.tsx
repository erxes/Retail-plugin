import {
  IconBuildingBank,
  IconCheck,
  IconCircleCheck,
  IconCreditCard,
  IconInfoCircle,
} from '@tabler/icons-react';
import { Button, cn, Spinner, Tabs } from 'erxes-ui';
import type { ReactNode } from 'react';
import { useConfig } from '@/hooks/useConfig';
import { formatNum } from '@/lib/money';
import type { Cover } from '@/lib/types';
import { CoverCash } from './CoverCash';
import { CoverDescription } from './CoverDescription';
import { type PaymentRow, paymentRows } from './coverDetails';
import { CoverPayments } from './CoverPayments';
import { CoverPeriod } from './CoverPeriod';
import { Difference } from './coverUi';
import { CoverTerminals } from './CoverTerminals';
import { CoverTotals } from './CoverTotals';
import { settlingBanks } from './settled';
import type { AutosaveState } from './useAutosave';
import { type CoverFormState, TERMINALS_TAB, useCoverForm } from './useCoverForm';
import { SidePanelTabStrip, type SidePanelTab } from '@/modules/records/SidePanel';

const AUTOSAVE_LABEL: Record<AutosaveState, string> = {
  idle: 'Тоолсон нь шууд хадгалагдана: дараа үргэлжлүүлж болно',
  saving: 'Хадгалж байна…',
  saved: 'Хадгалагдсан',
};

/**
 * What the count comes to against the sales, always in sight, and the button that ends the shift:
 * finished, the cash-up goes to the office. Closing the panel keeps it to go on with later.
 */
const CoverFooter = ({ form, rows }: { form: CoverFormState; rows: PaymentRow[] }) => {
  const system = rows.reduce((sum, row) => sum + row.system, 0);
  const counted = rows.reduce((sum, row) => sum + row.counted, 0);

  return (
    <div className="flex flex-none flex-col gap-1.5 border-t bg-background p-2">
      <dl className="grid grid-cols-3 gap-2 px-1 text-xs">
        {[
          { label: 'Байх ёстой', value: formatNum(system) },
          { label: 'Тоолсон', value: formatNum(counted) },
        ].map(({ label, value }) => (
          <div key={label}>
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="text-sm font-medium tabular-nums">{value}</dd>
          </div>
        ))}
        <div className="text-right">
          <dt className="text-muted-foreground">Зөрүү</dt>
          <dd className="text-sm">
            <Difference value={system - counted} pending={counted === 0 && system > 0} />
          </dd>
        </div>
      </dl>
      <Button
        size="lg"
        className="w-full"
        disabled={form.locked || form.saving}
        onClick={() => form.onFinish(rows)}
      >
        {form.saving ? <Spinner size="sm" /> : <IconCircleCheck />}
        Хаалт дуусгах
      </Button>
      <div role="status" className="flex items-center gap-1.5 px-1 text-xs text-muted-foreground">
        {form.autosaveState === 'saving' ? (
          <Spinner size="sm" />
        ) : (
          <IconCheck className="size-3.5" aria-hidden="true" />
        )}
        {AUTOSAVE_LABEL[form.autosaveState]}
      </div>
    </div>
  );
};

const CoverOverview = ({
  cover,
  form,
  rows,
}: {
  cover: Cover;
  form: CoverFormState;
  rows: PaymentRow[];
}) => (
  <>
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="border-b px-3 pb-2">
        <CoverPeriod
          beginAt={cover.beginAt}
          endAt={cover.endAt}
          locked={form.locked}
          loading={form.amounts.isPending}
          onFetch={form.amounts.mutate}
        />
        <fieldset disabled={form.locked} className="min-w-0">
          <CoverCash
            counts={form.counting.counts}
            onCounts={(counts) => form.onCounting({ ...form.counting, counts })}
          />
        </fieldset>
        <CoverTotals rows={rows} />
      </div>
      <div className="px-3 py-2">
        <CoverDescription
          value={form.counting.description}
          onChange={(description) => form.onCounting({ ...form.counting, description })}
          disabled={form.locked}
          terminal={form.terminal}
        />
      </div>
    </div>
    {cover.status !== 'confirm' && <CoverFooter form={form} rows={rows} />}
  </>
);

type CoverTab = SidePanelTab;

const TabBody = ({ locked, children }: { locked: boolean; children: ReactNode }) => (
  <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 md:px-6">
    <fieldset disabled={locked} className="flex w-full max-w-3xl flex-col gap-6">
      {children}
    </fieldset>
  </div>
);

const CoverTabs = ({
  tabs,
  value,
  onValueChange,
}: {
  tabs: CoverTab[];
  value: string;
  onValueChange: (value: string) => void;
}) => (
  <Tabs value={value} onValueChange={onValueChange} className="flex min-h-0 flex-1 flex-col">
    <SidePanelTabStrip tabs={tabs} />
    {tabs.map((tab) => (
      <Tabs.Content key={tab.value} value={tab.value} className="flex min-h-0 flex-1 flex-col">
        {tab.content}
      </Tabs.Content>
    ))}
  </Tabs>
);

const useOtherTabs = (cover: Cover, form: CoverFormState, rows: PaymentRow[]): CoverTab[] => {
  const { config } = useConfig();
  const others = rows.filter((row) => row.type !== 'cash');
  const banks = settlingBanks(config, form.types);

  const onCounted = (type: string, counted: number) =>
    form.onCounting({ ...form.counting, counted: { ...form.counting.counted, [type]: counted } });

  return [
    ...(others.length
      ? [
          {
            value: 'payments',
            label: 'Бусад төлбөр',
            icon: IconCreditCard,
            count: others.length,
            content: (
              <TabBody locked={form.locked}>
                <CoverPayments rows={others} onCounted={onCounted} />
              </TabBody>
            ),
          },
        ]
      : []),
    ...(banks.length
      ? [
          {
            value: TERMINALS_TAB,
            label: 'Терминал',
            icon: IconBuildingBank,
            count: banks.length,
            content: (
              <TabBody locked={cover.status === 'confirm'}>
                <CoverTerminals
                  banks={banks}
                  cover={cover}
                  checked={form.checked}
                  locked={form.locked}
                  terminal={form.terminal}
                />
              </TabBody>
            ),
          },
        ]
      : []),
  ];
};

export const CoverForm = ({
  cover,
  isPage,
  onDone,
}: {
  cover: Cover;
  isPage: boolean;
  onDone: () => void;
}) => {
  const { config, currency } = useConfig();
  const form = useCoverForm(cover, onDone);
  const rows = paymentRows(config, cover, form.counting, currency);
  const tabs = useOtherTabs(cover, form, rows);
  const overview = <CoverOverview cover={cover} form={form} rows={rows} />;
  const first = tabs[0];

  if (!first)
    return (
      <div
        className={cn('flex min-h-0 w-full flex-1 flex-col', isPage && 'mx-auto max-w-xl border-x')}
      >
        {overview}
      </div>
    );

  if (isPage)
    return (
      <div className="flex min-h-0 w-full flex-1">
        <div className="flex min-h-0 w-md flex-none flex-col border-r">{overview}</div>
        <CoverTabs
          tabs={tabs}
          value={tabs.some((tab) => tab.value === form.tab) ? form.tab : first.value}
          onValueChange={form.setTab}
        />
      </div>
    );

  return (
    <CoverTabs
      tabs={[
        {
          value: 'detail',
          label: 'Дэлгэрэнгүй',
          icon: IconInfoCircle,
          content: overview,
        },
        ...tabs,
      ]}
      value={form.tab}
      onValueChange={form.setTab}
    />
  );
};
