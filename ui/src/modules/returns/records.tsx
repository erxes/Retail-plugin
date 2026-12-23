import { IconPackageImport, IconReceiptRefund, IconX } from '@tabler/icons-react';
import type { TPanelRecordType } from 'erxes-ui';
import { lazy } from 'react';
import { paths } from '~/layout/paths.ts';
import { CHECK_TAB, REJECT_TAB, RETURN_TYPE } from './useReturns.ts';

const ReturnCheckIn = lazy(async () => ({
  default: (await import('./ReturnCheckIn.tsx')).ReturnCheckIn,
}));

const panel = () => import('./ReturnPanel.tsx');

const slot = <K extends keyof Awaited<ReturnType<typeof panel>>>(name: K) =>
  lazy(async () => ({ default: (await panel())[name] }));

export const returnRecordTypes: TPanelRecordType[] = [
  {
    contentType: RETURN_TYPE,
    title: 'Return',
    icon: IconReceiptRefund,
    detailPath: paths.return,
    Title: slot('ReturnTitle'),
    Detail: slot('ReturnDetail'),
    Actions: slot('ReturnActions'),
    New: slot('ReturnNew'),
    tabs: [
      { value: REJECT_TAB, label: 'Reject', icon: IconX, component: slot('ReturnReject') },
      { value: CHECK_TAB, label: 'Count in', icon: IconPackageImport, component: ReturnCheckIn },
    ],
  },
];
