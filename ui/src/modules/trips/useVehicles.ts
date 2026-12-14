import type { InferClientOutputs } from '@orpc/client';
import type { Client } from '@retail/api';
import { useQuery } from '@tanstack/react-query';
import { orpc } from '~/orpc.ts';

export type Vehicle = InferClientOutputs<Client>['vehicles']['list']['items'][number];

const allVehicles = () => orpc.vehicles.list.queryOptions({ input: {} });

export const useVehicles = () => useQuery(allVehicles());

/** One vehicle, read from the list every vehicle picker shares. */
export const useVehicle = (id: string) =>
  useQuery({
    ...allVehicles(),
    select: (data) => data.items.find((vehicle) => vehicle.id === id) ?? null,
  });

/** «УНА 12-34 · Портер», or the plate alone. */
export const vehicleLabel = (vehicle: Pick<Vehicle, 'plate' | 'name'>) =>
  vehicle.name ? `${vehicle.plate} · ${vehicle.name}` : vehicle.plate;
