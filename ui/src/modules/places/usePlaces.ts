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

export type PlaceKind = Place['kind'];

export const PLACE_TYPE = `${PLUGIN}:place`;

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

/** A place's gates, in their order. */
export const gatesOf = (places: Place[], branchId: string) =>
  places.filter((place) => place.parentBranchId === branchId);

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
