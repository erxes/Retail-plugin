import type { PERMISSIONS } from '@retail/api/permissions';
import { usePermissionCheck } from 'erxes-ui';

export const useCan = () => {
  const { hasActionPermission } = usePermissionCheck();

  return (action: (typeof PERMISSIONS)[keyof typeof PERMISSIONS]) => hasActionPermission(action);
};
