import { contactSearchQueries } from '@/contacts/contactQueries.ts';
import { CURRENCY } from '@/purchases/usePurchaseOrders.ts';
import {
  IconBuildingStore,
  IconCalendarDollar,
  IconCash,
  IconCircleDot,
  IconGavel,
  IconGlassFull,
  IconMap2,
  IconPlus,
} from '@tabler/icons-react';
import {
  AppBreadcrumb,
  Button,
  DisplayMenu,
  Empty,
  ListFilter,
  PageContainer,
  PageHeader,
  type TListFilterField,
  useListDisplay,
  useOpenRecord,
  ViewBar,
} from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { sticky } from '~/components/columns.tsx';
import { CursorTable } from '~/components/CursorTable.tsx';
import {
  B2B_STORE_TYPE,
  CREDIT_DAYS,
  STORE_STATUS_INFO,
  STORE_STATUSES,
  useStoreCompanies,
  useStores,
  useTermsText,
  useZones,
} from './useB2b.tsx';
import { useB2bSteps } from './useB2bSteps.ts';
import { columnsOf } from './storeColumns.tsx';
import { STORES_DISPLAY, StoresBoard } from './StoresBoard.tsx';

const useFields = (pending: boolean): TListFilterField[] => {
  const { t } = useTranslation('retail');
  const terms = useTermsText();
  const zones = useZones().data?.items ?? [];

  const fields: TListFilterField[] = [
    {
      path: 'subject.zoneId',
      label: t('zone', 'Zone'),
      type: 'select',
      icon: IconMap2,
      options: zones.map((zone) => ({ value: zone.id, label: `${zone.code} · ${zone.name}` })),
    },
    { path: 'subject.companyId', label: t('store', 'Store'), type: 'company' },
    {
      path: 'subject.creditDays',
      label: t('terms', 'Terms'),
      type: 'select',
      icon: IconCalendarDollar,
      options: CREDIT_DAYS.map((days) => ({ value: String(days), label: terms(days) })),
    },
    {
      path: 'subject.creditLimit',
      label: t('credit-limit', 'Credit limit'),
      type: 'number',
      currency: CURRENCY,
      icon: IconCash,
    },
    {
      path: 'subject.alcoholLicensed',
      label: t('alcohol-licence', 'Alcohol licence'),
      type: 'boolean',
      icon: IconGlassFull,
    },
    { path: 'subject.createdAt', label: t('applied-on', 'Applied on'), type: 'date' },
  ];

  if (pending) return fields;

  return [
    {
      path: 'subject.status',
      label: t('status', 'Status'),
      type: 'select',
      icon: IconCircleDot,
      options: STORE_STATUSES.map((status) => ({
        value: status,
        label: t(STORE_STATUS_INFO[status].key, STORE_STATUS_INFO[status].label),
      })),
    },
    ...fields,
  ];
};

const AddStore = () => {
  const { t } = useTranslation('retail');
  const { openNew } = useOpenRecord();

  return (
    <Button onClick={() => openNew(B2B_STORE_TYPE)}>
      <IconPlus />
      {t('register-store', 'Register store')}
    </Button>
  );
};

const StoresTable = ({
  pending,
  query,
}: {
  pending: boolean;
  query: ReturnType<typeof useStores>;
}) => {
  const { t } = useTranslation('retail');
  const { open } = useOpenRecord();
  const steps = useB2bSteps();
  const { data, isPending, error, hasNextPage, fetchNextPage } = query;
  const rows = data?.pages.flatMap((page) => page.items) ?? [];
  const companies = useStoreCompanies(rows.map((store) => store.companyId)).data;

  return (
    <CursorTable
      tableId={pending ? 'retail_b2b_approvals' : 'retail_b2b_stores'}
      columns={columnsOf(
        t,
        pending ? steps.decide : (contentId) => open({ contentType: B2B_STORE_TYPE, contentId }),
        companies,
      )}
      stickyColumns={sticky('store')}
      rows={rows}
      loading={isPending}
      error={error}
      hasNextPage={hasNextPage}
      fetchNextPage={() => void fetchNextPage()}
      empty={
        <Empty>
          <Empty.Header>
            <Empty.Title>
              {pending
                ? t('approvals-empty', 'No applications waiting')
                : t('stores-empty', 'No B2B stores yet')}
            </Empty.Title>
            <Empty.Description>
              {t(
                'stores-empty-hint',
                'Register a store from Contacts to let it order on B2B terms once approved.',
              )}
            </Empty.Description>
          </Empty.Header>
          <AddStore />
        </Empty>
      }
    />
  );
};

export const StoresPage = ({ pending = false }: { pending?: boolean }) => {
  const { t } = useTranslation('retail');
  const [display] = useListDisplay(STORES_DISPLAY);
  const fields = useFields(pending);
  const query = useStores(pending ? 'pending' : undefined);
  const count = query.data?.pages.reduce((sum, page) => sum + page.items.length, 0);

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <AppBreadcrumb
            items={[
              pending
                ? { label: t('approvals', 'Approvals'), icon: IconGavel }
                : { label: t('b2b-stores', 'B2B stores'), icon: IconBuildingStore },
            ]}
          />
        </PageHeader.Start>
        <PageHeader.End>
          <AddStore />
        </PageHeader.End>
      </PageHeader>
      <ViewBar
        recordType={B2B_STORE_TYPE}
        allLabel={
          pending ? t('all-applications', 'All applications') : t('all-stores', 'All stores')
        }
      >
        <ListFilter
          id={pending ? 'retail-b2b-approvals' : 'retail-b2b-stores'}
          recordType={B2B_STORE_TYPE}
          fields={fields}
          contacts={contactSearchQueries}
          totalCount={query.isPending ? undefined : count}
          totalCapped={query.hasNextPage}
        >
          {!pending && <DisplayMenu list={STORES_DISPLAY} />}
        </ListFilter>
      </ViewBar>
      {display === 'board' && !pending ? (
        <StoresBoard />
      ) : (
        <StoresTable pending={pending} query={query} />
      )}
    </PageContainer>
  );
};
