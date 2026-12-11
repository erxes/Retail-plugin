import { IconAward, IconGift, IconTicket } from '@tabler/icons-react';
import type { TPanelRecordType } from 'erxes-ui';
import { lazy } from 'react';
import { paths } from '~/layout/paths.ts';
import { COUPON_TYPE, MEMBER_TYPE, VOUCHER_TYPE } from './useLoyalty.ts';

const offers = () => import('./CouponVoucherPanel.tsx');

const offerSlot = <K extends keyof Awaited<ReturnType<typeof offers>>>(name: K) =>
  lazy(async () => ({ default: (await offers())[name] }));

const member = () => import('./MemberPanel.tsx');

const memberSlot = <K extends keyof Awaited<ReturnType<typeof member>>>(name: K) =>
  lazy(async () => ({ default: (await member())[name] }));

export const loyaltyRecordTypes: TPanelRecordType[] = [
  {
    contentType: COUPON_TYPE,
    title: 'Coupon',
    icon: IconTicket,
    detailPath: paths.coupon,
    Title: offerSlot('CouponTitle'),
    Detail: offerSlot('CouponDetail'),
    Actions: offerSlot('CouponActions'),
    New: offerSlot('CouponNew'),
  },
  {
    contentType: VOUCHER_TYPE,
    title: 'Gift voucher',
    icon: IconGift,
    detailPath: paths.voucher,
    Title: offerSlot('VoucherTitle'),
    Detail: offerSlot('VoucherDetail'),
    Actions: offerSlot('VoucherActions'),
    New: offerSlot('VoucherNew'),
  },
  {
    contentType: MEMBER_TYPE,
    title: 'Points',
    icon: IconAward,
    detailPath: paths.member,
    Title: memberSlot('MemberTitle'),
    Detail: memberSlot('MemberDetail'),
    Actions: memberSlot('MemberActions'),
  },
];
