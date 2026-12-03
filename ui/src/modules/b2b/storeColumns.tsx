import { contactSearchQueries } from '@erxes/core-contract/client';
import {
  IconBuildingStore,
  IconCalendar,
  IconCalendarDollar,
  IconCash,
  IconCircleDot,
  IconGavel,
  IconGlassFull,
  IconId,
  IconMap2,
  IconPhone,
  IconTrash,
  IconUserCheck,
} from '@tabler/icons-react';
import {
  CompaniesInline,
  PhoneDisplay,
  type RecordTableColumnDef,
  RecordTableInlineCell,
  useOpenRecord,
} from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { PERMISSIONS } from '@retail/api/permissions';
import { CURRENCY } from '@/purchases/usePurchaseOrders.ts';
import {
  AnchorCell,
  DateCell,
  head,
  MoneyCell,
  moreColumn,
  RowMenu,
  TextCell,
  useEditAction,
} from '~/components/columns.tsx';
import { useCan } from '~/components/useCan.ts';
import {
  B2B_STORE_TYPE,
  type B2bStore,
  StoreStatusBadge,
  type useStoreCompanies,
  useTermsText,
} from './useB2b.tsx';
import { useB2bSteps } from './useB2bSteps.ts';

type Translate = ReturnType<typeof useTranslation<'retail'>>['t'];

const StoreMenu = ({ row }: { row: B2bStore }) => {
  const { t } = useTranslation('retail');
  const can = useCan();
  const { open } = useOpenRecord();
  const steps = useB2bSteps();
  const undecided = row.status === 'pending' || row.status === 'rejected';

  const edit = useEditAction(can(PERMISSIONS.b2bManage), () =>
    open({ contentType: B2B_STORE_TYPE, contentId: row.id }),
  );

  return (
    <RowMenu
      actions={[
        edit,
        can(PERMISSIONS.b2bApprove) && {
          value: 'decide',
          icon: IconGavel,
          label: t('decide', 'Decide'),
          onSelect: () => steps.decide(row.id),
        },
        undecided &&
          can(PERMISSIONS.b2bManage) && {
            value: 'delete',
            icon: IconTrash,
            label: t('delete', 'Delete'),
            onSelect: () => steps.removeStore(row.id),
            destructive: true,
          },
      ]}
    />
  );
};

const StoreCell = ({ store, onOpen }: { store: B2bStore; onOpen: () => void }) => (
  <AnchorCell onOpen={onOpen}>
    <CompaniesInline companyIds={[store.companyId]} contacts={contactSearchQueries} />
  </AnchorCell>
);

const TermsCell = ({ days }: { days: number }) => <TextCell muted>{useTermsText()(days)}</TextCell>;

type Companies = ReturnType<typeof useStoreCompanies>['data'];

const PhoneCell = ({ companyId, companies }: { companyId: string; companies: Companies }) => {
  const company = companies?.get(companyId);

  return (
    <RecordTableInlineCell>
      {company && (
        <PhoneDisplay
          maxVisible={1}
          primaryPhone={company.primaryPhone ?? ''}
          phones={company.phones}
        />
      )}
    </RecordTableInlineCell>
  );
};

const creditColumns = (t: Translate): RecordTableColumnDef<B2bStore>[] => [
  {
    id: 'requestedCreditLimit',
    header: head(IconCash, t('requested-credit', 'Requested credit')),
    size: 150,
    cell: ({ row }) => <MoneyCell value={row.original.requestedCreditLimit} currency={CURRENCY} />,
  },
  {
    id: 'creditLimit',
    header: head(IconCash, t('credit-limit', 'Credit limit')),
    size: 150,
    cell: ({ row }) => <MoneyCell value={row.original.creditLimit} currency={CURRENCY} />,
  },
  {
    id: 'creditDays',
    header: head(IconCalendarDollar, t('terms', 'Terms')),
    size: 100,
    cell: ({ row }) => <TermsCell days={row.original.creditDays} />,
  },
];

export const columnsOf = (
  t: Translate,
  open: (id: string) => void,
  companies: Companies,
): RecordTableColumnDef<B2bStore>[] => [
  moreColumn<B2bStore>(StoreMenu),
  {
    id: 'store',
    header: head(IconBuildingStore, t('store', 'Store')),
    size: 240,
    cell: ({ row }) => <StoreCell store={row.original} onOpen={() => open(row.original.id)} />,
  },
  {
    id: 'phone',
    header: head(IconPhone, t('phone', 'Phone')),
    size: 170,
    cell: ({ row }) => <PhoneCell companyId={row.original.companyId} companies={companies} />,
  },
  {
    id: 'registerNumber',
    header: head(IconId, t('register-number', 'Register number')),
    size: 140,
    cell: ({ row }) => <TextCell>{row.original.registerNumber}</TextCell>,
  },
  {
    id: 'zone',
    header: head(IconMap2, t('zone', 'Zone')),
    size: 110,
    cell: ({ row }) => <TextCell>{row.original.zoneCode ?? ''}</TextCell>,
  },
  {
    id: 'status',
    header: head(IconCircleDot, t('status', 'Status')),
    size: 170,
    cell: ({ row }) => (
      <RecordTableInlineCell>
        <StoreStatusBadge status={row.original.status} />
      </RecordTableInlineCell>
    ),
  },
  ...creditColumns(t),
  {
    id: 'alcoholLicensed',
    header: head(IconGlassFull, t('alcohol-licence', 'Alcohol licence')),
    size: 120,
    cell: ({ row }) => (
      <TextCell muted={!row.original.alcoholLicensed}>
        {row.original.alcoholLicensed ? t('yes', 'Yes') : t('no', 'No')}
      </TextCell>
    ),
  },
  {
    id: 'decidedAt',
    header: head(IconUserCheck, t('decided-on', 'Decided on')),
    size: 130,
    cell: ({ row }) => <DateCell value={row.original.decidedAt} />,
  },
  {
    id: 'createdAt',
    header: head(IconCalendar, t('applied-on', 'Applied on')),
    size: 130,
    cell: ({ row }) => <DateCell value={row.original.createdAt} />,
  },
];
