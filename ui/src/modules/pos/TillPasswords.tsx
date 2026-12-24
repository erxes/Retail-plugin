import { memberQueries } from '@erxes/core-contract/client';
import { IconLock } from '@tabler/icons-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Badge, Button, Input, MemberInline, toast, useFormat } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PERMISSIONS } from '@retail/api/permissions';
import { SettingsCard } from '~/components/settings.tsx';
import { useCan } from '~/components/useCan.ts';
import { orpc } from '~/orpc.ts';
import { type Pos, useTillPasswords } from './usePos.ts';

const PasswordRow = ({ userId, since }: { userId: string; since: Date | undefined }) => {
  const { t } = useTranslation('retail');
  const { date } = useFormat();
  const queryClient = useQueryClient();
  const manages = useCan()(PERMISSIONS.settingsManage);
  const [password, setPassword] = useState('');

  const set = useMutation(
    orpc.tillCredentials.setPassword.mutationOptions({
      onSuccess: () => {
        setPassword('');
        void queryClient.invalidateQueries({ queryKey: orpc.pos.key() });
        toast({ variant: 'success', description: t('till-password-set', 'Till password set') });
      },
      onError: (error) => toast({ variant: 'destructive', description: error.message }),
    }),
  );

  return (
    <li className="flex flex-wrap items-center gap-2 py-2 text-sm">
      <span className="min-w-40 flex-1">
        <MemberInline memberId={userId} members={memberQueries} />
      </span>
      <Badge variant={since ? 'success' : 'warning'}>
        {since
          ? t('password-since', 'Since {{at}}', { at: date(since) })
          : t('no-password', 'No password')}
      </Badge>
      {manages && (
        <form
          noValidate
          className="flex items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            set.mutate({ userId, password });
          }}
        >
          <Input
            type="password"
            value={password}
            minLength={8}
            className="w-40"
            aria-label={t('new-till-password', 'New till password')}
            placeholder={t('new-till-password', 'New till password')}
            onChange={(event) => setPassword(event.target.value)}
          />
          <Button type="submit" variant="secondary" disabled={password.length < 8 || set.isPending}>
            <IconLock />
            {t('set', 'Set')}
          </Button>
        </form>
      )}
    </li>
  );
};

/** The POS's cashiers and admins, with whether each has a till password to sign in with. */
export const TillPasswords = ({ pos }: { pos: Pos }) => {
  const { t } = useTranslation('retail');
  const { userIds, since } = useTillPasswords(pos);

  return (
    <SettingsCard
      title={t('till-passwords', 'Till passwords')}
      description={t(
        'till-passwords-hint',
        'Each cashier and admin signs in at the till with their email and this password, offline too. It has 8 characters or more.',
      )}
    >
      {userIds.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {t('no-till-staff', 'Pick the cashiers and admins above, then save.')}
        </p>
      ) : (
        <ul className="divide-y">
          {userIds.map((userId) => (
            <PasswordRow key={userId} userId={userId} since={since?.get(userId)} />
          ))}
        </ul>
      )}
    </SettingsCard>
  );
};
