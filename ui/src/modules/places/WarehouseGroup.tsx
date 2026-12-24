import {
  IconBuildingWarehouse,
  IconCategory,
  IconDoorEnter,
  IconListDetails,
  IconPlus,
} from '@tabler/icons-react';
import { useFormat, useOpenRecord } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router-dom';
import { PERMISSIONS } from '@retail/api/permissions';
import { useCan } from '~/components/useCan.ts';
import { paths } from '~/layout/paths.ts';
import { KeeperPick } from './KeeperPick.tsx';
import { GroupAction, PlaceGroup, PlaceLine } from './PlaceGroup.tsx';
import { placedAt } from './placeLinks.ts';
import { PlaceTills } from './PlaceTills.tsx';
import { GATE_TYPE, PLACE_TYPE, type Structure } from './usePlaces.ts';
import { useWhere } from './useWhere.ts';

type Warehouse = Structure['warehouses'][number];

/** What one keeper picks: the products of a gate, or those at none. */
interface PickedList {
  id: string;
  name: string;
  /** None for the warehouse's general list. */
  gateId: string | null;
  keeperId: string | null;
  products: number;
}

/** How many products the list has, and, beside others, how much of the warehouse's that is. */
const Products = ({
  to,
  products,
  share,
}: {
  to: string;
  products: number;
  /** Of 1; none where the list has them all. */
  share: number | null;
}) => {
  const { t } = useTranslation('retail');
  const { number } = useFormat();

  return (
    <Link to={to} className="flex w-full min-w-0 items-center gap-3 px-3 hover:underline">
      <span className="truncate tabular-nums @4xl:w-24 @4xl:shrink-0">
        {t('product-count', {
          count: products,
          value: number(products),
          defaultValue: '{{value}} products',
        })}
      </span>
      {share !== null && (
        <span className="hidden h-1.5 max-w-28 min-w-0 flex-1 overflow-hidden rounded-full bg-border @4xl:block">
          <span
            className="block h-full w-(--bar) rounded-full bg-primary"
            style={{ '--bar': `${share * 100}%` }}
          />
        </span>
      )}
    </Link>
  );
};

const WarehouseActions = ({ warehouse }: { warehouse: Warehouse }) => {
  const { t } = useTranslation('retail');
  const navigate = useNavigate();
  const { openNew } = useOpenRecord();
  const manages = useCan()(PERMISSIONS.placeManage);
  const { branchId, tills } = warehouse;

  return (
    <>
      <PlaceTills branchId={branchId} tills={tills} />
      <GroupAction
        icon={IconCategory}
        label={t('place-products', 'Place products')}
        onSelect={() => void navigate(paths.placement(branchId))}
      />
      {manages && (
        <GroupAction
          icon={IconPlus}
          label={t('add-gate', 'Add a gate')}
          onSelect={() => openNew(GATE_TYPE, { warehouseBranchId: branchId })}
        />
      )}
    </>
  );
};

/** A warehouse: a line per gate and one for the goods at none, with who picks each. */
export const WarehouseGroup = ({ warehouse }: { warehouse: Warehouse }) => {
  const { t } = useTranslation('retail');
  const { open } = useOpenRecord();
  const where = useWhere();
  const { branchId, name, gates, keeperId, general } = warehouse;
  const products = gates.reduce((sum, gate) => sum + gate.products, general);

  const lists: PickedList[] = [
    ...gates.map((gate) => ({ ...gate, gateId: gate.id })),
    {
      id: `${branchId}/general`,
      name: t('general-list', 'General list'),
      gateId: null,
      keeperId,
      products: general,
    },
  ];

  const generalNote = gates.length
    ? t('general-list-note', 'the goods at no gate')
    : t('general-list-all', 'no gates: one keeper picks all the goods');

  return (
    <PlaceGroup
      id={branchId}
      icon={IconBuildingWarehouse}
      name={name}
      onOpen={() => open({ contentType: PLACE_TYPE, contentId: branchId })}
      note={where(warehouse)}
      actions={<WarehouseActions warehouse={warehouse} />}
      lines={lists}
      renderLine={(list) => {
        const { gateId } = list;

        return (
          <PlaceLine
            icon={gateId ? IconDoorEnter : IconListDetails}
            name={list.name}
            onOpen={gateId ? () => open({ contentType: GATE_TYPE, contentId: gateId }) : undefined}
            note={gateId ? undefined : generalNote}
            goesWith={<KeeperPick branchId={branchId} gateId={gateId} keeperId={list.keeperId} />}
            amount={
              <Products
                to={placedAt(branchId, gateId)}
                products={list.products}
                share={gates.length && products ? list.products / products : null}
              />
            }
          />
        );
      }}
    />
  );
};
