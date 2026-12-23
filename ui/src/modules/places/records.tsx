import { IconBuildingWarehouse, IconCashRegister, IconDoorEnter } from '@tabler/icons-react';
import type { TPanelRecordType } from 'erxes-ui';
import { lazy } from 'react';
import { paths } from '~/layout/paths.ts';
import { GATE_TYPE, PLACE_TYPE } from './usePlaces.ts';

const placePanel = () => import('./PlacePanel.tsx');

const placeSlot = <K extends keyof Awaited<ReturnType<typeof placePanel>>>(name: K) =>
  lazy(async () => ({ default: (await placePanel())[name] }));

const gatePanel = () => import('./GatePanel.tsx');

const gateSlot = <K extends keyof Awaited<ReturnType<typeof gatePanel>>>(name: K) =>
  lazy(async () => ({ default: (await gatePanel())[name] }));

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
  {
    contentType: GATE_TYPE,
    title: 'Gate',
    icon: IconDoorEnter,
    detailPath: paths.gate,
    Title: gateSlot('GateTitle'),
    Detail: gateSlot('GateDetail'),
    New: gateSlot('GateNew'),
  },
];
