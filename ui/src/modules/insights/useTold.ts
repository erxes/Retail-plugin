import type { Icon } from '@tabler/icons-react';
import {
  IconArrowBackUp,
  IconCalendarClock,
  IconHourglassLow,
  IconWallet,
  IconZzz,
} from '@tabler/icons-react';
import { useFormat, useMoney } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { paths } from '~/layout/paths.ts';
import { CURRENCY } from '~/components/currency.ts';
import { useReturnLabels } from '@/returns/useReturns.ts';
import type { Insight } from './useInsights.ts';

export type Told = {
  icon: Icon;
  title: string;
  value: string;
  note: string;
  action: string;
  to: string;
};

type Words = {
  t: ReturnType<typeof useTranslation>['t'];
  number: (value: number) => string;
  amount: string;
  days: string;
  reason: string;
};

const stockTold = (insight: Insight, { t, number, amount, days }: Words): Told | undefined => {
  switch (insight.kind) {
    case 'runout':
      return {
        icon: IconHourglassLow,
        title: t('insight-runout', 'Running out'),
        value: insight.count > 0 ? days : t('insight-out', 'Out of stock'),
        note:
          insight.count > 0
            ? t('insight-runout-note', {
                left: number(insight.count),
                defaultValue: '{{left}} left, at the last two weeks’ rate',
              })
            : insight.count < 0
              ? t('insight-out-note', {
                  short: number(-insight.count),
                  defaultValue: 'None left, {{short}} sold beyond the stock',
                })
              : t('insight-none-left', 'None left, and it sold in the last two weeks'),
        action: t('stock-balances', 'Stock balances'),
        to: paths.balances,
      };
    case 'expiring_lots':
      return {
        icon: IconCalendarClock,
        title: t('insight-expiring', 'Lots expiring'),
        value: insight.value <= 0 ? t('insight-expired', 'Expired') : days,
        note: t('insight-expiring-note', {
          count: insight.count,
          amount,
          defaultValue: '{{count}} lots worth {{amount}} within a week',
        }),
        action: t('lots-expiry', 'Lots and expiry'),
        to: paths.lots,
      };
    case 'slow_movers':
      return {
        icon: IconZzz,
        title: t('insight-slow', 'Not selling'),
        value: amount,
        note: t('insight-slow-note', {
          count: insight.count,
          days: insight.value,
          defaultValue: '{{count}} products held, no sale in {{days}} days',
        }),
        action: t('stock-balances', 'Stock balances'),
        to: paths.balances,
      };
    default:
      return undefined;
  }
};

const sellingTold = (insight: Insight, { t, number, amount, reason }: Words): Told => {
  switch (insight.kind) {
    case 'return_reason':
      return {
        icon: IconArrowBackUp,
        title: t('insight-returns', 'Why goods come back'),
        value: `${number(insight.value)}%`,
        note: t('insight-returns-note', {
          reason,
          count: insight.count,
          defaultValue: '“{{reason}}” in {{count}} returned lines this month',
        }),
        action: t('returns', 'Returns'),
        to: paths.returns,
      };
    default:
      return {
        icon: IconWallet,
        title: t('insight-overdue', 'Overdue debt'),
        value: amount,
        note: t('insight-overdue-note', {
          share: insight.value,
          defaultValue: '{{share}}% of the store’s debt is past due',
        }),
        action: t('receivables', 'Receivables'),
        to: paths.creditAccounts,
      };
  }
};

export const useTold = (insight: Insight): Told => {
  const { t } = useTranslation('retail');
  const { number } = useFormat();
  const money = useMoney();
  const { reasons } = useReturnLabels();

  const words: Words = {
    t,
    number: (value) => number(value),
    amount: money(insight.amount, CURRENCY),
    days: t('insight-days', { count: insight.value, defaultValue: '{{count}} days' }),
    reason: insight.reason ? reasons[insight.reason] : '',
  };

  return stockTold(insight, words) ?? sellingTold(insight, words);
};
