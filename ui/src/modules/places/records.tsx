import { IconBuildingWarehouse, IconCashRegister } from '@tabler/icons-react';
import type { TPanelRecordType } from 'erxes-ui';
import { lazy } from 'react';
import { paths } from '~/layout/paths.ts';
import { PLACE_TYPE } from './usePlaces.ts';

const placePanel = () => import('./PlacePanel.tsx');

const placeSlot = <K extends keyof Awaited<ReturnType<typeof placePanel>>>(name: K) =>
  lazy(async () => ({ default: (await placePanel())[name] }));

const PlacePos = lazy(async () => ({ default: (await import('@/pos/PlacePos.tsx')).PlacePos }));

export const placeRecordTypes: TPanelRecordType[] = [
  {
    contentType: PLACE_TYPE,
    title: 'Place',
    icon: IconBuildingWarehouse,
    detailPath: paths.place,
    Title: placeSlot('PlaceTitle'),
    Detail: placeSlot('PlaceDetail'),
    Actions: placeSlot('PlaceActions'),
    New: placeSlot('PlaceNew'),
    tabs: [{ value: 'pos', label: 'Tills', icon: IconCashRegister, component: PlacePos }],
  },
];
