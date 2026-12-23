import { memberQueries } from '@erxes/core-contract/client';
import type { InferClientOutputs } from '@orpc/client';
import type { Client } from '@retail/api';
import {
  IconArrowRight,
  IconBuildingStore,
  IconBuildingWarehouse,
  IconCashRegister,
  IconDoorEnter,
  IconListDetails,
} from '@tabler/icons-react';
import {
  Badge,
  Button,
  cn,
  listFilterQuery,
  MemberInline,
  Spinner,
  useFormat,
  useOpenRecord,
} from 'erxes-ui';
import { createSerializer } from 'nuqs';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { LoadError } from '~/components/LoadError.tsx';
import { paths } from '~/layout/paths.ts';
import { GATE_TYPE, PLACE_TYPE, useStructure } from './usePlaces.ts';

type Structure = InferClientOutputs<Client>['places']['structure'];

type Warehouse = Structure['warehouses'][number];

type Store = Structure['stores'][number];

const filterUrl = createSerializer(listFilterQuery);

/** A warehouse's products at one gate, or on its general list, in the placement page. */
const placedAt = (branchId: string, gateId: string) =>
  filterUrl(paths.placement(branchId), {
    advanced: { match: 'all', rules: [{ path: 'subject.gateId', op: 'eq', value: gateId }] },
  });

/**
 * One pick list's corner of the warehouse: a gate, or the general list. Its name and its keeper
 * open it, to rename it or hand it to someone else; its count opens the products picked there.
 */
const Corner = ({
  to,
  onOpen,
  icon: Icon,
  name,
  products,
  keeperId,
  wide,
}: {
  to: string;
  onOpen: () => void;
  icon: typeof IconDoorEnter;
  name: string;
  products: number;
  keeperId: string | null;
  wide?: boolean;
}) => {
  const { t } = useTranslation('retail');
  const { number } = useFormat();

  return (
    <div
      className={cn(
        'flex min-w-0 flex-col items-start gap-1 rounded-md border bg-muted/40 p-2',
        wide && 'col-span-full',
      )}
    >
      <button
        type="button"
        className="flex max-w-full items-start gap-1.5 text-left text-sm font-medium hover:underline"
        onClick={onOpen}
      >
        <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
        <span className="min-w-0 wrap-break-word">{name}</span>
      </button>
      <button
        type="button"
        className="flex max-w-full items-center gap-1.5 text-left text-xs hover:underline"
        onClick={onOpen}
      >
        {keeperId ? (
          <MemberInline memberId={keeperId} members={memberQueries} size="sm" />
        ) : (
          <span className="text-destructive">{t('no-keeper', 'No keeper')}</span>
        )}
      </button>
      <Link to={to} className="text-xs tabular-nums text-muted-foreground hover:underline">
        {t('product-count', {
          count: products,
          value: number(products),
          defaultValue: '{{value}} products',
        })}
        {' →'}
      </Link>
    </div>
  );
};

const Till = () => {
  const { t } = useTranslation('retail');

  return (
    <Badge variant="secondary">
      <IconCashRegister />
      {t('till', 'Till')}
    </Badge>
  );
};

const PlaceHead = ({
  place,
  icon: Icon,
  kind,
}: {
  place: Warehouse | Store;
  icon: typeof IconBuildingWarehouse;
  kind: string;
}) => {
  const { open } = useOpenRecord();

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
      <Button
        variant="ghost"
        onClick={() => open({ contentType: PLACE_TYPE, contentId: place.branchId })}
      >
        <Icon />
        <span className="truncate font-semibold">{place.name}</span>
      </Button>
      <span className="text-xs text-muted-foreground">
        {[kind, place.code].filter(Boolean).join(' · ')}
      </span>
      {place.till && <Till />}
    </div>
  );
};

const WarehouseBox = ({ warehouse }: { warehouse: Warehouse }) => {
  const { t } = useTranslation('retail');
  const { open } = useOpenRecord();

  return (
    <div className="@container flex min-w-0 flex-1 flex-col gap-3 rounded-lg border bg-background p-3">
      <PlaceHead
        place={warehouse}
        icon={IconBuildingWarehouse}
        kind={t('warehouse', 'Warehouse')}
      />
      <div className="grid gap-2 @sm:grid-cols-2 @xl:grid-cols-3">
        {warehouse.gates.map((gate) => (
          <Corner
            key={gate.id}
            to={placedAt(warehouse.branchId, gate.id)}
            onOpen={() => open({ contentType: GATE_TYPE, contentId: gate.id })}
            icon={IconDoorEnter}
            name={gate.name}
            products={gate.products}
            keeperId={gate.keeperId}
          />
        ))}
        <Corner
          to={placedAt(warehouse.branchId, 'unplaced')}
          onOpen={() => open({ contentType: PLACE_TYPE, contentId: warehouse.branchId })}
          icon={IconListDetails}
          name={t('general-list', 'General list')}
          products={warehouse.general}
          keeperId={warehouse.keeperId}
          wide
        />
      </div>
    </div>
  );
};

const StoreBox = ({ store }: { store: Store }) => {
  const { t } = useTranslation('retail');

  return (
    <div className="rounded-lg border bg-background p-3">
      <PlaceHead place={store} icon={IconBuildingStore} kind={t('store', 'Store')} />
    </div>
  );
};

/** The goods' way from a warehouse to the stores it supplies. */
const Supplies = () => {
  const { t } = useTranslation('retail');

  return (
    <span className="flex items-center gap-1 self-center text-xs text-muted-foreground">
      <IconArrowRight className="size-4 rotate-90 @4xl:rotate-0" />
      {t('supplies', 'supplies')}
    </span>
  );
};

/** How many pick lists nobody keeps: a gate's or a general list without a keeper. */
const keeperless = (warehouses: Warehouse[]) =>
  warehouses.reduce(
    (sum, one) => sum + one.gates.filter((gate) => !gate.keeperId).length + (one.keeperId ? 0 : 1),
    0,
  );

/**
 * The places drawn as they work: each warehouse with its gates (the products picked at each and
 * who keeps it), its general list, and the stores it supplies. It lays itself out by the room it
 * has, as a record open beside it takes a third of the page.
 */
export const PlacesMap = () => {
  const { t } = useTranslation('retail');
  const { number } = useFormat();
  const query = useStructure();

  if (query.isPending) return <Spinner area="lg" />;

  if (query.isError) return <LoadError error={query.error} className="m-3" />;

  const { warehouses, stores, products } = query.data;
  const unkept = keeperless(warehouses);

  const supplied = (branchId: string) =>
    stores.filter((store) => store.sourceBranchId === branchId);

  const alone = stores.filter(
    (store) => !warehouses.some((one) => one.branchId === store.sourceBranchId),
  );

  return (
    <div className="@container flex flex-col gap-3 overflow-y-auto p-3">
      <p className="text-sm text-muted-foreground">
        {t('places-map-summary', {
          products: number(products),
          warehouses: warehouses.length,
          stores: stores.length,
          defaultValue: '{{products}} products · {{warehouses}} warehouses · {{stores}} stores',
        })}
        {unkept > 0 && (
          <span className="text-destructive">
            {' · '}
            {t('places-map-unkept', {
              count: unkept,
              defaultValue: '{{count}} pick lists have no keeper',
            })}
          </span>
        )}
      </p>
      {warehouses.map((warehouse) => (
        <div key={warehouse.branchId} className="flex flex-col gap-2 @4xl:flex-row">
          <WarehouseBox warehouse={warehouse} />
          {supplied(warehouse.branchId).length > 0 && (
            <>
              <Supplies />
              <div className="flex flex-col justify-center gap-2 @4xl:w-64">
                {supplied(warehouse.branchId).map((store) => (
                  <StoreBox key={store.branchId} store={store} />
                ))}
              </div>
            </>
          )}
        </div>
      ))}
      {alone.length > 0 && (
        <div className="flex flex-col gap-2">
          <p className="text-xs text-muted-foreground">
            {t('stores-without-warehouse', 'Stores no warehouse supplies')}
          </p>
          <div className="grid gap-2 @xl:grid-cols-2 @4xl:grid-cols-3">
            {alone.map((store) => (
              <StoreBox key={store.branchId} store={store} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
