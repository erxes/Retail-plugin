import { memberQueries } from '@erxes/core-contract/client';
import { IconCopy, IconKey, IconLock } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Badge, Button, Dialog, Input, MemberInline, toast, useFormat } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PERMISSIONS } from '@retail/api/permissions';
import { SettingsCard } from '~/components/settings.tsx';
import { useCan } from '~/components/useCan.ts';
import { orpc } from '~/orpc.ts';
import { type Pos, usePosRefresh } from './usePos.ts';

const failed = (error: Error) => toast({ variant: 'destructive', description: error.message });

/** The token shown once, with what to do with it in the store. */
const TokenDialog = ({ token, onClose }: { token: string; onClose: () => void }) => {
  const { t } = useTranslation('retail');

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <Dialog.Content className="max-w-lg">
        <Dialog.Header>
          <Dialog.Title>{t('hub-token', 'The hub’s token')}</Dialog.Title>
          <Dialog.Description>
            {t(
              'hub-token-hint',
              'Shown once. Open the till at the store’s hub and paste it on the first screen; the token before stops working.',
            )}
          </Dialog.Description>
        </Dialog.Header>
        <div className="flex items-center gap-2">
          <Input readOnly value={token} aria-label={t('hub-token', 'The hub’s token')} />
          <Button
            type="button"
            variant="secondary"
            size="icon"
            aria-label={t('copy', 'Copy')}
            onClick={() => void navigator.clipboard.writeText(token)}
          >
            <IconCopy />
          </Button>
        </div>
        <Dialog.Footer>
          <Button onClick={onClose}>{t('done', 'Done')}</Button>
        </Dialog.Footer>
      </Dialog.Content>
    </Dialog>
  );
};

/** Whether a hub is set up for the POS and when it last pulled; a new token sets one up. */
export const HubCard = ({ pos }: { pos: Pos }) => {
  const { t } = useTranslation('retail');
  const { dateTime } = useFormat();
  const refresh = usePosRefresh();
  const manages = useCan()(PERMISSIONS.settingsManage);
  const [token, setToken] = useState<string | null>(null);

  const issue = useMutation(
    orpc.tillCredentials.issueHubToken.mutationOptions({
      onSuccess: (issued) => {
        setToken(issued.token);
        refresh();
      },
      onError: failed,
    }),
  );

  return (
    <SettingsCard
      title={t('pos-hub', 'The store’s hub')}
      description={t(
        'pos-hub-hint',
        'The computer in the store the tills open: it sells while the internet is down and sends the paid orders here once it is back.',
      )}
    >
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <Badge variant={pos.hasToken ? 'success' : 'muted'}>
          {pos.hasToken ? t('hub-set-up', 'Set up') : t('hub-not-set-up', 'Not set up')}
        </Badge>
        {pos.lastSyncedAt && (
          <span className="text-muted-foreground">
            {t('last-synced', 'Last pulled {{at}}', { at: dateTime(pos.lastSyncedAt) })}
          </span>
        )}
        {manages && (
          <Button
            type="button"
            variant="secondary"
            className="ml-auto"
            disabled={issue.isPending}
            onClick={() => issue.mutate({ posId: pos.id })}
          >
            <IconKey />
            {pos.hasToken ? t('new-hub-token', 'New token') : t('issue-hub-token', 'Issue a token')}
          </Button>
        )}
      </div>
      {token && <TokenDialog token={token} onClose={() => setToken(null)} />}
    </SettingsCard>
  );
};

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
      onError: failed,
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
  const userIds = [...new Set([...pos.cashierIds, ...pos.adminIds])];
  const passwords = useQuery(orpc.pos.passwords.queryOptions({ input: { userIds } }));
  const since = new Map(passwords.data?.items.map((item) => [item.userId, item.updatedAt]));

  return (
    <SettingsCard
      title={t('till-passwords', 'Till passwords')}
      description={t(
        'till-passwords-hint',
        'Each cashier and admin signs in at the till with their email and this password, offline too.',
      )}
    >
      {userIds.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {t('no-till-staff', 'Pick the cashiers and admins above, then save.')}
        </p>
      ) : (
        <ul className="divide-y">
          {userIds.map((userId) => (
            <PasswordRow key={userId} userId={userId} since={since.get(userId)} />
          ))}
        </ul>
      )}
    </SettingsCard>
  );
};
