import { IconBuildingWarehouse, IconPlus } from '@tabler/icons-react';
import {
  AppBreadcrumb,
  Button,
  Empty,
  ListFilter,
  PageContainer,
  PageHeader,
  RecordList,
  useListFilterParams,
  useOpenRecord,
  ViewBar,
} from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { PERMISSIONS } from '@retail/api/permissions';
import { LoadError } from '~/components/LoadError.tsx';
import { useCan } from '~/components/useCan.ts';
import { StoresGroup } from './StoresGroup.tsx';
import { PLACE_TYPE, type Structure, useStructure } from './usePlaces.ts';
import { WarehouseGroup } from './WarehouseGroup.tsx';

/** What a search finds: places by their name or code, a warehouse by its gates' names too. */
const foundIn = ({ warehouses, stores }: Structure, search: string | undefined) => {
  const needle = search?.trim().toLocaleLowerCase() ?? '';
  const says = (text: string | null) => text?.toLocaleLowerCase().includes(needle) ?? false;
  const named = ({ name, code }: Structure['stores'][number]) => says(name) || says(code);

  return {
    warehouses: warehouses.filter((one) => named(one) || one.gates.some(({ name }) => says(name))),
    stores: stores.filter(named),
  };
};

const NOTHING: Structure = { warehouses: [], stores: [] };

/**
 * Every warehouse as a group of the lists its keepers pick, one per gate and a general one, then the
 * stores. Not a table: a gate, a general list and a store have no column in common but their name.
 */
export const PlacesPage = () => {
  const { t } = useTranslation('retail');
  const { openNew } = useOpenRecord();
  const { search } = useListFilterParams();
  const { data = NOTHING, isPending, error } = useStructure();
  const manages = useCan()(PERMISSIONS.placeManage);
  const { warehouses, stores } = foundIn(data, search);
  const count = warehouses.length + stores.length;

  const add = manages && (
    <Button onClick={() => openNew(PLACE_TYPE, { kind: 'warehouse' })}>
      <IconPlus />
      {t('open-warehouse', 'Open a warehouse')}
    </Button>
  );

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <AppBreadcrumb
            items={[{ label: t('places', 'Warehouses and stores'), icon: IconBuildingWarehouse }]}
          />
        </PageHeader.Start>
        <PageHeader.End>{add}</PageHeader.End>
      </PageHeader>
      <ViewBar allLabel={t('all-places', 'All places')}>
        <ListFilter id="retail-places" fields={[]} totalCount={isPending ? undefined : count} />
      </ViewBar>
      {isPending && <RecordList.Skeleton />}
      {error && <LoadError error={error} className="m-3" />}
      {!isPending && !error && count === 0 && (
        <Empty>
          <Empty.Header>
            <Empty.Title>
              {search
                ? t('no-matches', 'Nothing matches these filters')
                : t('places-empty', 'No warehouses or stores yet')}
            </Empty.Title>
            {!search && (
              <Empty.Description>
                {t(
                  'places-empty-hint',
                  'Open a warehouse or store at a branch and the department whose stock it keeps; a warehouse’s gates are retail’s own.',
                )}
              </Empty.Description>
            )}
          </Empty.Header>
          {!search && add}
        </Empty>
      )}
      {count > 0 && (
        <RecordList.Provider listId="retail-places">
          <div className="@container min-h-0 flex-1 overflow-y-auto">
            {warehouses.map((warehouse) => (
              <WarehouseGroup key={warehouse.branchId} warehouse={warehouse} />
            ))}
            {(stores.length > 0 || (manages && !search)) && <StoresGroup stores={stores} />}
          </div>
        </RecordList.Provider>
      )}
    </PageContainer>
  );
};
