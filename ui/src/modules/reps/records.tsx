import { IconUserStar } from '@tabler/icons-react';
import type { TPanelRecordType } from 'erxes-ui';
import { lazy } from 'react';
import { paths } from '~/layout/paths.ts';
import { REP_TYPE } from './useReps.ts';

const repPanel = () => import('./RepPanel.tsx');

const repSlot = <K extends keyof Awaited<ReturnType<typeof repPanel>>>(name: K) =>
  lazy(async () => ({ default: (await repPanel())[name] }));

export const repRecordTypes: TPanelRecordType[] = [
  {
    contentType: REP_TYPE,
    title: 'Sales rep',
    icon: IconUserStar,
    detailPath: paths.rep,
    Title: repSlot('RepTitle'),
    Detail: repSlot('RepDetail'),
    Actions: repSlot('RepActions'),
    New: repSlot('RepNew'),
  },
];
