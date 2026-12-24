import { IconLogout, IconSettings } from '@tabler/icons-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Avatar, Button, DropdownMenu, Spinner, toast } from 'erxes-ui';
import { useAtomValue, useSetAtom } from 'jotai';
import { Link } from 'react-router';
import { orpc } from '@/lib/orpc';
import { initialsOf } from '@/lib/utils';
import { currentUserAtom, userLabelAtom } from '@/store/config.store';
import { sessionTokenAtom } from '@/store/session.store';

export const TillUser = () => {
  const label = useAtomValue(userLabelAtom);
  const user = useAtomValue(currentUserAtom);
  const setToken = useSetAtom(sessionTokenAtom);
  const queryClient = useQueryClient();
  const email = user?.email;

  const logout = useMutation(
    orpc.auth.logout.mutationOptions({
      onSuccess: async () => {
        setToken(null);
        await queryClient.resetQueries({ queryKey: orpc.auth.currentUser.key() });
      },
      onError: ({ message }) => toast({ variant: 'destructive', description: message }),
    }),
  );

  if (!label) return null;

  return (
    <DropdownMenu>
      <DropdownMenu.Trigger
        render={
          <Button
            variant="ghost"
            tone="muted"
            aria-label="Хэрэглэгчийн цэс"
            className="max-md:px-1"
          />
        }
      >
        <Avatar size="lg">
          <Avatar.Fallback>{initialsOf(label)}</Avatar.Fallback>
        </Avatar>
        <span className="hidden max-w-48 truncate md:block">{label}</span>
      </DropdownMenu.Trigger>
      <DropdownMenu.Content align="end" className="min-w-56">
        <DropdownMenu.Label>
          <span className="block truncate text-sm text-foreground">{label}</span>
          {email && email !== label && <span className="block truncate font-normal">{email}</span>}
        </DropdownMenu.Label>
        <DropdownMenu.Separator />
        <DropdownMenu.LinkItem render={<Link to="/settings" />}>
          <IconSettings />
          Тохиргоо
        </DropdownMenu.LinkItem>
        <DropdownMenu.Item
          disabled={logout.isPending}
          closeOnClick={false}
          onClick={() => logout.mutate({})}
        >
          {logout.isPending ? <Spinner containerClassName="w-auto flex-none" /> : <IconLogout />}
          Гарах
        </DropdownMenu.Item>
      </DropdownMenu.Content>
    </DropdownMenu>
  );
};
