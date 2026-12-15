import { IconRefresh, IconServerOff } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { Button, Empty, Spinner } from 'erxes-ui';
import { useAtomValue } from 'jotai';
import type { ReactNode } from 'react';
import { orpc } from '@/lib/orpc';
import { configsAtom, configsStateAtom, currentUserAtom } from '@/store/config.store';
import { ConfigsFetch } from './configsFetch';
import { LoginPage } from './LoginPage';

const ServerOff = () => {
  const retry = useQuery({ ...orpc.configs.list.queryOptions(), enabled: false });

  return (
    <main className="flex h-screen bg-muted p-4">
      <Empty>
        <Empty.Header>
          <Empty.Media variant="icon">
            <IconServerOff />
          </Empty.Media>
          <Empty.Title>Сервертэй холбогдож чадсангүй</Empty.Title>
          <Empty.Description>
            Сервер ажиллаж байгаа эсэх, интернэт холболтоо шалгаад дахин оролдоно уу
          </Empty.Description>
        </Empty.Header>
        <Empty.Content>
          <Button size="lg" disabled={retry.isFetching} onClick={() => void retry.refetch()}>
            {retry.isFetching ? <Spinner size="sm" /> : <IconRefresh />}
            Дахин оролдох
          </Button>
        </Empty.Content>
      </Empty>
    </main>
  );
};

export const CheckAuth = ({ children }: { children: ReactNode }) => {
  const configs = useAtomValue(configsAtom);
  const state = useAtomValue(configsStateAtom);
  const currentUser = useAtomValue(currentUserAtom);

  if (state === 'error') return <ServerOff />;

  if (state === 'loading')
    return (
      <div className="flex h-screen flex-col items-center justify-center gap-3 text-sm text-muted-foreground">
        <Spinner size="lg" containerClassName="h-auto flex-none" />
        Уншиж байна...
      </div>
    );

  if (!configs?.length) return <ConfigsFetch />;

  if (!currentUser) return <LoginPage />;

  return children;
};
