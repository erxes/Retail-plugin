import { IconBuilding, IconUser } from '@tabler/icons-react';
import type { TPanelRecordType } from 'erxes-ui';
import { lazy } from 'react';
import { paths } from '~/layout/paths.ts';
import { COMPANY_TYPE, CUSTOMER_TYPE } from './useContacts.ts';

const panel = () => import('./ContactPanel.tsx');

const slot = <K extends keyof Awaited<ReturnType<typeof panel>>>(name: K) =>
  lazy(async () => ({ default: (await panel())[name] }));

export const contactRecordTypes: TPanelRecordType[] = [
  {
    contentType: CUSTOMER_TYPE,
    title: 'Customer',
    icon: IconUser,
    detailPath: paths.customer,
    Title: slot('CustomerTitle'),
    Detail: slot('CustomerDetail'),
    Actions: slot('CustomerActions'),
    New: slot('CustomerNew'),
  },
  {
    contentType: COMPANY_TYPE,
    title: 'Company',
    icon: IconBuilding,
    detailPath: paths.company,
    Title: slot('CompanyTitle'),
    Detail: slot('CompanyDetail'),
    Actions: slot('CompanyActions'),
    New: slot('CompanyNew'),
  },
];
