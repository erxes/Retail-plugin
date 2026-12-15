import { Avatar, Badge, Form } from 'erxes-ui';
import { useConfig } from '@/hooks/useConfig';
import { formatDate } from '@/lib/dates';
import { initialsOf } from '@/lib/utils';
import { SettingsRow, SettingsRows } from './SettingsRow';

const Value = ({ children }: { children: string }) => (
  <span className="text-sm tabular-nums">{children}</span>
);

export const ProfileSettings = () => {
  const { config, user, isAdmin } = useConfig();
  const name = user.fullName || user.email || '';

  return (
    <>
      <section className="flex items-center gap-4 rounded-lg border bg-background p-5">
        <Avatar size="xl">
          <Avatar.Fallback>{initialsOf(name)}</Avatar.Fallback>
        </Avatar>
        <div className="min-w-0 flex-1">
          <p className="truncate text-base font-semibold">{name || '—'}</p>
          {Boolean(user.fullName && user.email) && (
            <p className="truncate text-sm text-muted-foreground">{user.email}</p>
          )}
        </div>
        <Badge variant="success">Нэвтэрсэн</Badge>
      </section>
      <Form.Section title="Касс" description="Энэ төхөөрөмжийн ПОС">
        <SettingsRows>
          <SettingsRow title="Нэр" control={<Value>{config.pos.name.trim() || '—'}</Value>} />
          <SettingsRow title="Эрх" control={<Value>{isAdmin ? 'Админ' : 'Кассчин'}</Value>} />
          <SettingsRow
            title="Сүүлд шинэчилсэн"
            description="erxes-ээс тохиргоо татсан огноо"
            control={<Value>{formatDate(config.pos.lastSyncedAt)}</Value>}
          />
          <SettingsRow
            title="Үүсгэсэн огноо"
            control={<Value>{formatDate(config.pos.createdAt)}</Value>}
          />
        </SettingsRows>
      </Form.Section>
    </>
  );
};
