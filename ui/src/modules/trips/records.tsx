import { IconCash, IconPlus, IconTruck, IconTruckDelivery } from '@tabler/icons-react';
import type { TPanelRecordType } from 'erxes-ui';
import { lazy } from 'react';
import { paths } from '~/layout/paths.ts';
import { ADD_TAB, SETTLE_TAB, TRIP_TYPE } from './useTrips.ts';
import { VEHICLE_TYPE } from './useVehicles.ts';

const tripPanel = () => import('./TripPanel.tsx');

const tripSlot = <K extends keyof Awaited<ReturnType<typeof tripPanel>>>(name: K) =>
  lazy(async () => ({ default: (await tripPanel())[name] }));

const TripSettlement = lazy(async () => ({
  default: (await import('./TripSettlement.tsx')).TripSettlement,
}));

const vehiclePanel = () => import('./VehiclePanel.tsx');

const vehicleSlot = <K extends keyof Awaited<ReturnType<typeof vehiclePanel>>>(name: K) =>
  lazy(async () => ({ default: (await vehiclePanel())[name] }));

export const tripRecordTypes: TPanelRecordType[] = [
  {
    contentType: TRIP_TYPE,
    title: 'Delivery trip',
    icon: IconTruckDelivery,
    detailPath: paths.trip,
    Title: tripSlot('TripTitle'),
    Detail: tripSlot('TripDetail'),
    Actions: tripSlot('TripActions'),
    New: tripSlot('TripNew'),
    tabs: [
      { value: ADD_TAB, label: 'Add orders', icon: IconPlus, component: tripSlot('TripAddOrders') },
      { value: SETTLE_TAB, label: 'Handover', icon: IconCash, component: TripSettlement },
    ],
  },
  {
    contentType: VEHICLE_TYPE,
    title: 'Vehicle',
    icon: IconTruck,
    detailPath: paths.vehicle,
    Title: vehicleSlot('VehicleTitle'),
    Detail: vehicleSlot('VehicleDetail'),
    Actions: vehicleSlot('VehicleActions'),
    New: vehicleSlot('VehicleNew'),
  },
];
