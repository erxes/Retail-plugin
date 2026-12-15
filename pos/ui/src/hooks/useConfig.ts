import { useAtomValue } from 'jotai';
import { configAtom, currentUserAtom } from '@/store/config.store';

/** The device's POS config and cashier; the till shows only once both are there. */
export const useConfig = () => {
  const config = useAtomValue(configAtom);
  const user = useAtomValue(currentUserAtom);

  if (!config || !user) throw new Error('useConfig runs inside CheckAuth');

  const isAdmin = config.pos.adminIds.includes(user.id);

  return { config, user, isAdmin, currency: config.currency };
};
