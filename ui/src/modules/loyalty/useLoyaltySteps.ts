import { useMutation } from '@tanstack/react-query';
import { toast, useOpenRecord } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { useAsk } from '~/components/useAsk.ts';
import { orpc } from '~/orpc.ts';
import { COUPON_TYPE, useLoyaltyRefresh, type Voucher } from './useLoyalty.ts';

const onError = (error: Error) => toast({ variant: 'destructive', description: error.message });

export const useLoyaltySteps = () => {
  const { t } = useTranslation('retail');
  const { ask, askDelete } = useAsk();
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
      askDelete(t('coupon-delete-confirm', 'Delete this coupon?'), () =>
        removeCoupon.mutate({ id }),
      ),
    voidVoucher: ({ id, heldBy }: Voucher) =>
      ask(
        {
          message: heldBy
            ? t('voucher-void-held', {
                till: heldBy,
                defaultValue:
                  '{{till}} has it on an order that may be paid already. Void it all the same?',
              })
            : t('voucher-void-confirm', 'Void this voucher? It no longer pays.'),
          act: t('void-voucher', 'Void'),
          destructive: true,
        },
        () => voucherStatus.mutate({ id, status: 'void' }),
      ),
    issueVoucher: (id: string) => voucherStatus.mutate({ id, status: 'issued' }),
    pending: couponStatus.isPending || voucherStatus.isPending || removeCoupon.isPending,
  };
};
