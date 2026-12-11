import { IconCash, IconReceipt, IconTags } from '@tabler/icons-react';
import type { TPanelRecordType } from 'erxes-ui';
import { lazy } from 'react';
import { paths } from '~/layout/paths.ts';
import { ORDER_TYPE, PAYMENT_TAB, PRICE_LIST_TYPE } from './useOrders.ts';

const orderPanel = () => import('./OrderPanel.tsx');

const orderSlot = <K extends keyof Awaited<ReturnType<typeof orderPanel>>>(name: K) =>
  lazy(async () => ({ default: (await orderPanel())[name] }));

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
        value: PAYMENT_TAB,
        label: 'Payment',
        icon: IconCash,
        component: orderSlot('OrderPayment'),
      },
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
