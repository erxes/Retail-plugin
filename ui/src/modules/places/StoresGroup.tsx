import { IconBuildingStore, IconPlus, IconTruck } from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import { Combobox, Command, toast, useOpenRecord } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { PERMISSIONS } from '@retail/api/permissions';
import { useCan } from '~/components/useCan.ts';
import { orpc } from '~/orpc.ts';
import { PickInLine, StillToPick } from './PickInLine.tsx';
import { GroupAction, PlaceGroup, PlaceLine } from './PlaceGroup.tsx';
import { PlaceTills } from './PlaceTills.tsx';
import { PLACE_TYPE, type Structure, usePlacesRefresh, useWarehouses } from './usePlaces.ts';
import { useWhere } from './useWhere.ts';

type Store = Structure['stores'][number];

/** The warehouse the store asks for goods first, to pick another in place. */
const Source = ({ store }: { store: Store }) => {
  const { t } = useTranslation('retail');
  const manages = useCan()(PERMISSIONS.placeManage);
  const refresh = usePlacesRefresh();
  const warehouses = useWarehouses().data ?? [];
  const { branchId, sourceBranchId } = store;

  const update = useMutation(
    orpc.places.update.mutationOptions({
      onSuccess: refresh,
      onError: (error) => toast({ variant: 'destructive', description: error.message }),
    }),
  );

  const supplied = sourceBranchId ? (
    <span className="flex min-w-0 items-center gap-1.5">
      <IconTruck className="size-4 shrink-0 text-muted-foreground" />
      <span className="truncate">
        <span className="text-muted-foreground">{t('goods-from', 'Goods from')}</span>{' '}
        {warehouses.find((one) => one.branchId === sourceBranchId)?.name}
      </span>
    </span>
  ) : (
    <StillToPick
      icon={IconTruck}
      words={
        manages
          ? t('pick-source', 'Pick where it gets goods')
          : t('no-source', 'No warehouse supplies it')
      }
    />
  );

  if (!manages) return <span className="flex min-w-0 px-3 text-xs">{supplied}</span>;

  return (
    <PickInLine
      shown={supplied}
      renderPicker={(close) => (
        <Command>
          <Command.List>
            {warehouses.map((one) => (
              <Command.Item
                key={one.branchId}
                value={one.branchId}
                keywords={[one.name]}
                onSelect={() => {
                  update.mutate({ branchId, sourceBranchId: one.branchId });
                  close();
                }}
              >
                <span className="truncate">{one.name}</span>
                <Combobox.Check checked={one.branchId === sourceBranchId} />
              </Command.Item>
            ))}
          </Command.List>
        </Command>
      )}
    />
  );
};

/** Every store, with the warehouse that supplies it and its tills. */
export const StoresGroup = ({ stores }: { stores: Store[] }) => {
  const { t } = useTranslation('retail');
  const { open, openNew } = useOpenRecord();
  const where = useWhere();
  const manages = useCan()(PERMISSIONS.placeManage);

  return (
    <PlaceGroup
      id="stores"
      icon={IconBuildingStore}
      name={t('stores', 'Stores')}
      actions={
        manages && (
          <GroupAction
            icon={IconPlus}
            label={t('open-store', 'Open a store')}
            onSelect={() => openNew(PLACE_TYPE, { kind: 'store' })}
          />
        )
      }
      lines={stores.map((store) => ({ ...store, id: store.branchId }))}
      renderLine={(store) => (
        <PlaceLine
          icon={IconBuildingStore}
          name={store.name}
          onOpen={() => open({ contentType: PLACE_TYPE, contentId: store.branchId })}
          note={where(store)}
          goesWith={<Source store={store} />}
          amount={<PlaceTills branchId={store.branchId} tills={store.tills ?? 0} />}
        />
      )}
    />
  );
};
