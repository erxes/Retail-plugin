import { useQuery } from '@tanstack/react-query';
import { orpc } from '@/lib/orpc';

export const useSyncStatus = () =>
  useQuery({ ...orpc.sync.status.queryOptions(), refetchInterval: 10_000 });

export const useOnline = () => useSyncStatus().data?.online ?? true;

export const OFFLINE_HINT = 'erxes-тэй холбогдоогүй';
