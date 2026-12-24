import type { InferClientOutputs } from '@orpc/client';
import type { Client } from '@retail/api';
import {
  type Icon,
  IconBuildingStore,
  IconBuildingWarehouse,
  IconDoorEnter,
} from '@tabler/icons-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { orpc, PLUGIN } from '~/orpc.ts';

export type Place = InferClientOutputs<Client>['places']['list']['items'][number];

export type PlaceWithGates = InferClientOutputs<Client>['places']['get'];

export type Structure = InferClientOutputs<Client>['places']['structure'];

export type Gate = PlaceWithGates['gates'][number];

export type PlaceKind = Place['kind'];

export const PLACE_TYPE = `${PLUGIN}:place`;

export const GATE_TYPE = `${PLUGIN}:gate`;

export const KIND_INFO: Record<PlaceKind, { key: string; label: string; icon: Icon }> = {
  warehouse: { key: 'place-warehouse', label: 'Warehouse', icon: IconBuildingWarehouse },
  store: { key: 'place-store', label: 'Store', icon: IconBuildingStore },
  gate: { key: 'place-gate', label: 'Gate', icon: IconDoorEnter },
};

const allPlaces = () => orpc.places.list.queryOptions({ input: {} });

export const usePlaces = () => useQuery(allPlaces());

/** One place by its branch, read from the list every place page shares. */
export const usePlace = (branchId: string) =>
  useQuery({
    ...allPlaces(),
    select: (data) => data.items.find((place) => place.branchId === branchId) ?? null,
  });

/** Every warehouse: a place may ask any of them for goods, not only those the member works at. */
export const useWarehouses = () =>
  useQuery({
    ...allPlaces(),
    select: (data) => data.items.filter((place) => place.kind === 'warehouse'),
  });

/** A place with its gates in their order, archived ones last. */
export const usePlaceDetail = (branchId: string) =>
  useQuery({
    ...orpc.places.get.queryOptions({ input: { branchId } }),
    enabled: branchId !== '',
  });

/** Every warehouse with its gates and the stores it supplies, as the places page draws them. */
export const useStructure = () =>
  useQuery(orpc.places.structure.queryOptions({ staleTime: 60_000 }));

/** A gate by its id, and the warehouse it is one of. */
export const useGate = (gateId: string) => {
  const structure = useStructure();

  const warehouse = structure.data?.warehouses.find((one) =>
    one.gates.some((gate) => gate.id === gateId),
  );

  const detail = usePlaceDetail(warehouse?.branchId ?? '');

  return {
    warehouseBranchId: warehouse?.branchId,
    gate: detail.data?.gates.find((one) => one.id === gateId),
    isPending: structure.isPending || (warehouse !== undefined && detail.isPending),
    error: structure.error ?? detail.error,
  };
};

export const usePlacesRefresh = () => {
  const queryClient = useQueryClient();

  return () => {
    for (const queryKey of [
      orpc.places.key(),
      orpc.productPlaces.key(),
      orpc.catalog.key(),
      orpc.pos.key(),
    ])
      void queryClient.invalidateQueries({ queryKey });
  };
};
