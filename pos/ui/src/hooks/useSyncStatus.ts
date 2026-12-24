import { useQuery } from '@tanstack/react-query';
import { orpc } from '@/lib/orpc';

export const useSyncStatus = () =>
  useQuery({ ...orpc.sync.status.queryOptions(), refetchInterval: 10_000 });

/** What keeps the till from what needs erxes now: a buyer, an online payment; null when nothing does. */
export const useErxesOff = () => {
  const connection = useSyncStatus().data?.connection ?? 'online';

  if (connection === 'online') return null;

  return connection === 'offline' ? 'Интернэтгүй байна' : 'Кассаа дахин холбоно уу';
};
