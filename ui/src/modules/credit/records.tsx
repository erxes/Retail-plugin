import { IconAdjustments, IconWallet } from '@tabler/icons-react';
import type { TPanelRecordType } from 'erxes-ui';
import { lazy } from 'react';
import { paths } from '~/layout/paths.ts';
import { ADJUST_TAB, CREDIT_ACCOUNT_TYPE } from './useCredit.ts';

const account = () => import('./AccountPanel.tsx');

const slot = <K extends keyof Awaited<ReturnType<typeof account>>>(name: K) =>
  lazy(async () => ({ default: (await account())[name] }));

export const creditRecordTypes: TPanelRecordType[] = [
  {
    contentType: CREDIT_ACCOUNT_TYPE,
    title: 'Credit account',
    icon: IconWallet,
    detailPath: paths.creditAccount,
    Title: slot('AccountTitle'),
    Detail: slot('AccountDetail'),
    Actions: slot('AccountActions'),
    tabs: [
      {
        value: ADJUST_TAB,
        label: 'Adjust',
        icon: IconAdjustments,
        component: slot('AccountAdjust'),
      },
    ],
  },
];
