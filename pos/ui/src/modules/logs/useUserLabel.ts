import { useConfig } from '@/hooks/useConfig';
import { paymentLabel } from '@/modules/payment/labels';
import type { LogFormat } from './orderLogUtils';

export const useUserLabel = () => {
  const { config } = useConfig();

  return (userId: string) => {
    const user = config.users.find((one) => one.id === userId);

    return user?.fullName?.trim() || user?.email || userId || 'Тодорхойгүй хэрэглэгч';
  };
};

export const useLogFormat = (): LogFormat => {
  const { config, currency } = useConfig();
  const userName = useUserLabel();

  return { currency, userName, paymentName: (type) => paymentLabel(config, type) };
};
