import { Badge, Button, Form } from 'erxes-ui';
import { useAtomValue, useSetAtom } from 'jotai';
import { useConfig } from '@/hooks/useConfig';
import { useSyncStatus } from '@/hooks/useSyncStatus';
import { clockWords } from '@/lib/clock';
import { formatDate } from '@/lib/dates';
import { SetUpOnTill } from '@/modules/auth/SetUpOnTill';
import { connectAskAtom } from '@/store/connect.store';
import { onTillAtom } from '@/store/device.store';
import { FetchRemainders } from './FetchRemainders';
import { SettingsRow, SettingsRows } from './SettingsRow';
import { SyncConfig } from './SyncConfig';
import { DeleteOrders, SyncOrders, SyncState } from './SyncOrders';

type Connection = NonNullable<ReturnType<typeof useSyncStatus>['data']>['connection'];

/** How the till stands with erxes, and what that means for selling. */
const CONNECTIONS = {
  online: { label: 'Холбогдсон', tone: 'success', text: 'Борлуулалт шууд илгээгдэж байна' },
  offline: {
    label: 'Интернэтгүй',
    tone: 'warning',
    text: 'Борлуулалт үргэлжилнэ, интернэт ормогц өөрөө илгээгдэнэ',
  },
  disconnected: {
    label: 'Салгасан',
    tone: 'destructive',
    text: 'Энэ кассыг erxes-ээс салгасан байна. Борлуулалт касс дээр хадгалагдаж байгаа, дахин холбогдмогц илгээгдэнэ',
  },
} as const satisfies Record<Connection, { label: string; tone: string; text: string }>;

/** The device's clock is wrong: how far, and what comes of it. */
const ClockSection = () => {
  const { data, dataUpdatedAt } = useSyncStatus();

  if (!data || data.clockOff === null) return null;

  return (
    <Form.Section
      variant="destructive"
      title={`Төхөөрөмжийн цаг ${clockWords(data.clockOff)} байна`}
      description={`Одоо ${formatDate(new Date(dataUpdatedAt))} гэж харуулж байна. Төхөөрөмжийнхөө тохиргооноос огноо, цагийг нь зөв болгоно уу: буруу цагтай бол өдрийн борлуулалт, хаалт буруу гарна.`}
    >
      {null}
    </Form.Section>
  );
};

/** The way to connect a POS again: here on the till itself, on another device where that is done. */
const ConnectAgain = ({ ask }: { ask: 'add' | 'again' }) => {
  const onTill = useAtomValue(onTillAtom);
  const setAsk = useSetAtom(connectAskAtom);

  return onTill ? <Button onClick={() => setAsk(ask)}>Дахин холбох</Button> : <SetUpOnTill />;
};

/** Another POS of this device that erxes let go: what it sold waits here until it is connected again. */
const ElsewhereSection = ({ name, waiting }: { name: string; waiting: number }) => (
  <Form.Section
    variant="destructive"
    title={`«${name}» касс: ${waiting} борлуулалт, хаалт илгээгдээгүй`}
    description="Касс дээр хадгалагдаж байгаа. Тэр дэлгүүрийн картын «Касс» хэсгээс шинэ холбоос, код авч дахин холбомогц илгээгдэнэ."
  >
    <ConnectAgain ask="add" />
  </Form.Section>
);

const ConnectionSection = () => {
  const { data } = useSyncStatus();

  if (!data) return null;

  const { label, tone, text } = CONNECTIONS[data.connection];

  return (
    <Form.Section
      title="Холболт"
      description={text}
      action={
        <Badge variant={tone} className="flex-none">
          {label}
        </Badge>
      }
    >
      {data.connection === 'disconnected' && <ConnectAgain ask="again" />}
    </Form.Section>
  );
};

/** What is wrong with what goes to erxes, each with what to do about it. */
const Troubles = () => {
  const { data } = useSyncStatus();

  return (
    <>
      <ClockSection />
      <ConnectionSection />
      {data?.elsewhere.map(({ id, name, waiting }) => (
        <ElsewhereSection key={id} name={name} waiting={waiting} />
      ))}
    </>
  );
};

export const SyncSettings = () => {
  const { config, isAdmin } = useConfig();

  return (
    <>
      <Troubles />
      <Form.Section
        title="erxes-ээс татах"
        description="erxes дээр өөрчилсөн мэдээллийг энэ касс руу шинэчилнэ"
      >
        <SettingsRows>
          <SettingsRow
            title="Кассын тохиргоо"
            description="Тохиргоо, төлбөрийн төрөл, бараа, үнэ, кассчид"
            control={<SyncConfig variant="outline">Тохиргоо татах</SyncConfig>}
          />
          {config.pos.showRemainder && (
            <SettingsRow
              title="Үлдэгдэл"
              description="Агуулахын барааны үлдэгдэл"
              control={<FetchRemainders />}
            />
          )}
        </SettingsRows>
      </Form.Section>

      <Form.Section title="Захиалга" description="Энэ кассын захиалгыг erxes рүү илгээнэ">
        <SettingsRows>
          <SettingsRow
            title="erxes рүү илгээх"
            description="Илгээгдээгүй болон татгалзсан захиалгыг одоо илгээнэ"
            control={<SyncOrders />}
          >
            <SyncState />
          </SettingsRow>
          {isAdmin && (
            <SettingsRow
              title="Захиалга цэвэрлэх"
              description="Сонгосон өдрөөс өмнө төлөгдөж илгээгдсэн захиалгыг устгана. Хаалтад тоологдоогүйг үлдээнэ."
              htmlFor="delete-before"
              control={<DeleteOrders />}
            />
          )}
        </SettingsRows>
      </Form.Section>
    </>
  );
};
