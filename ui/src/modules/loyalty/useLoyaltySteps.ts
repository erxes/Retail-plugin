import { useMutation } from '@tanstack/react-query';
import { toast, useConfirm, useOpenRecord } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { orpc } from '~/orpc.ts';
import { COUPON_TYPE, useLoyaltyRefresh } from './useLoyalty.ts';

const onError = (error: Error) => toast({ variant: 'destructive', description: error.message });

export const useLoyaltySteps = () => {
  const { t } = useTranslation('retail');
  const { confirm } = useConfirm();
  const { dismiss } = useOpenRecord();
  const refresh = useLoyaltyRefresh();
  const moved = { onSuccess: refresh, onError };

  const couponStatus = useMutation(orpc.coupons.setStatus.mutationOptions(moved));
  const voucherStatus = useMutation(orpc.vouchers.setStatus.mutationOptions(moved));

  const removeCoupon = useMutation(
    orpc.coupons.remove.mutationOptions({
      onSuccess: ({ id }) => {
        dismiss({ contentType: COUPON_TYPE, contentId: id });
        refresh();
      },
      onError,
    }),
  );

  return {
    archiveCoupon: (id: string) => couponStatus.mutate({ id, status: 'archived' }),
    restoreCoupon: (id: string) => couponStatus.mutate({ id, status: 'active' }),
    removeCoupon: (id: string) =>
      void confirm({ message: t('coupon-delete-confirm', 'Delete this coupon?') }).then(() =>
        removeCoupon.mutate({ id }),
      ),
    voidVoucher: (id: string) =>
      void confirm({
        message: t('voucher-void-confirm', 'Void this voucher? It no longer pays.'),
      }).then(() => voucherStatus.mutate({ id, status: 'void' })),
    issueVoucher: (id: string) => voucherStatus.mutate({ id, status: 'issued' }),
    pending: couponStatus.isPending || voucherStatus.isPending || removeCoupon.isPending,
  };
};
