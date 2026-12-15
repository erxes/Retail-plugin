import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useAtomValue, useSetAtom } from 'jotai';
import { useState } from 'react';
import { orpc } from '@/lib/orpc';
import { currentPosIdAtom } from '@/store/config.store';
import { sessionTokenAtom } from '@/store/session.store';
import { LoginForm, type LoginValues } from './components/login';

export const LoginContainer = () => {
  const [error, setError] = useState<string>();
  const posId = useAtomValue(currentPosIdAtom);
  const setToken = useSetAtom(sessionTokenAtom);
  const queryClient = useQueryClient();

  const login = useMutation(
    orpc.auth.login.mutationOptions({
      onError: ({ message }) => setError(message),
      onSuccess: async ({ token }) => {
        setToken(token);
        await queryClient.invalidateQueries({ queryKey: orpc.auth.key() });
      },
    }),
  );

  const handleLogin = (values: LoginValues) => {
    if (!posId) return;

    setError(undefined);
    login.mutate({ ...values, posId });
  };

  return <LoginForm loading={login.isPending} error={error} login={handleLogin} />;
};
