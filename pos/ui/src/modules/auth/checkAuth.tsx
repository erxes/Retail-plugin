import { Spinner } from 'erxes-ui';
import { useAtomValue } from 'jotai';
import type { ReactNode } from 'react';
import { configsAtom, configsStateAtom, currentUserAtom } from '@/store/config.store';
import { ConnectScreen } from './Connect';
import { LoginPage } from './LoginPage';
import { TillOff } from './TillOff';

export const CheckAuth = ({ children }: { children: ReactNode }) => {
  const configs = useAtomValue(configsAtom);
  const state = useAtomValue(configsStateAtom);
  const currentUser = useAtomValue(currentUserAtom);

  if (state === 'error') return <TillOff />;

  if (state === 'loading')
    return (
      <div className="flex h-screen flex-col items-center justify-center gap-3 text-sm text-muted-foreground">
        <Spinner size="lg" containerClassName="h-auto flex-none" />
        Уншиж байна...
      </div>
    );

  if (!configs?.length) return <ConnectScreen />;

  if (!currentUser) return <LoginPage />;

  return children;
};
