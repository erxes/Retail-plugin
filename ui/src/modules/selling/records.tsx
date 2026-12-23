import {
  IconChecklist,
  IconReceipt,
  IconRoute,
  IconTags,
  IconTruckDelivery,
} from '@tabler/icons-react';
import type { TPanelRecordType } from 'erxes-ui';
import { lazy } from 'react';
import { paths } from '~/layout/paths.ts';
import {
  ACCEPT_TAB,
  ATTEMPTS_TAB,
  DELIVERY_TAB,
  ORDER_TYPE,
  PRICE_LIST_TYPE,
} from './useOrders.ts';

const orderPanel = () => import('./OrderPanel.tsx');

const orderSlot = <K extends keyof Awaited<ReturnType<typeof orderPanel>>>(name: K) =>
  lazy(async () => ({ default: (await orderPanel())[name] }));

const OrderAttempts = lazy(async () => ({
  default: (await import('./OrderAttempts.tsx')).OrderAttempts,
}));

const listPanel = () => import('./PriceListPanel.tsx');

const listSlot = <K extends keyof Awaited<ReturnType<typeof listPanel>>>(name: K) =>
  lazy(async () => ({ default: (await listPanel())[name] }));

export const sellingRecordTypes: TPanelRecordType[] = [
  {
    contentType: ORDER_TYPE,
    title: 'Order',
    icon: IconReceipt,
    detailPath: paths.order,
    Title: orderSlot('OrderTitle'),
    Detail: orderSlot('OrderDetail'),
    Actions: orderSlot('OrderActions'),
    New: orderSlot('OrderNew'),
    tabs: [
      {
        value: ACCEPT_TAB,
        label: 'Accept',
        icon: IconChecklist,
        component: orderSlot('OrderAccept'),
      },
      {
        value: DELIVERY_TAB,
        label: 'Delivery',
        icon: IconTruckDelivery,
        component: orderSlot('OrderDelivery'),
      },
      { value: ATTEMPTS_TAB, label: 'Trips', icon: IconRoute, component: OrderAttempts },
    ],
  },
  {
    contentType: PRICE_LIST_TYPE,
    title: 'Price list',
    icon: IconTags,
    detailPath: paths.priceList,
    Title: listSlot('PriceListTitle'),
    Detail: listSlot('PriceListDetail'),
    Actions: listSlot('PriceListActions'),
    New: listSlot('PriceListNew'),
  },
];
