import { Avatar, Badge, Button, Form, Spinner } from 'erxes-ui';
import { useConfig } from '@/hooks/useConfig';
import { formatDate } from '@/lib/dates';
import { initialsOf } from '@/lib/utils';
import { useRemovePos } from '@/modules/auth/useRemovePos';
import { SettingsRow, SettingsRows } from './SettingsRow';

const Value = ({ children }: { children: string }) => (
  <span className="text-sm tabular-nums">{children}</span>
);

/** An admin's to do: at the sign-in only a POS that never sold here is taken off. */
const RemoveRow = () => {
  const { remove, removing, refusal } = useRemovePos();

  return (
    remove && (
      <SettingsRow
        title="Касс хасах"
        description="Энэ төхөөрөмжөөр энэ дэлгүүрт зарахаа больсон бол"
        control={
          <Button variant="outline" tone="destructive" disabled={removing} onClick={remove}>
            {removing && <Spinner size="sm" />}
            Касс хасах
          </Button>
        }
      >
        {refusal && (
          <p role="alert" className="text-sm text-destructive-text">
            {refusal}
          </p>
        )}
      </SettingsRow>
    )
  );
};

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
      <Form.Section title="Касс" description="Энэ төхөөрөмж аль дэлгүүрийнх вэ">
        <SettingsRows>
          <SettingsRow title="Нэр" control={<Value>{config.pos.name.trim() || '—'}</Value>} />
          <SettingsRow
            title="Дугаар"
            description="erxes дээр энэ төхөөрөмж ийм дугаартай"
            control={<Value>{`${config.device.number}-р касс`}</Value>}
          />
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
          {isAdmin && <RemoveRow />}
        </SettingsRows>
      </Form.Section>
    </>
  );
};
