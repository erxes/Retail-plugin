import { Dialog, Spinner, toast } from 'erxes-ui';
import { useAtom, useAtomValue, useSetAtom } from 'jotai';
import { useRef } from 'react';
import { DialogClose } from '@/modules/records/DialogClose';
import { configAtom, configsAtom, currentPosIdAtom, currentUserAtom } from '@/store/config.store';
import { connectAskAtom, setupAtom } from '@/store/connect.store';
import { onTillAtom } from '@/store/device.store';
import { posIdAtom } from '@/store/session.store';
import { type ConnectedPos, ConnectForm } from './ConnectForm';
import { AuthShell } from './components/AuthShell';

/** Said first to who just installed the app: with the button of its page nothing is typed. */
const FIRST_HINT = 'Апп татсан хуудас руугаа буцаад «Аппыг нээж холбох» товчийг дарна уу.';

const INSTEAD_HINT =
  'Хуудас нь байхгүй бол менежерээс холбоос эсвэл код авч энд оруулна уу. Менежер түүнийг erxes дээр дэлгүүрийнхээ картын «Касс» хэсгээс «Төхөөрөмж нэмэх» дарж гаргана.';

const LINK_HINT =
  'Энэ төхөөрөмжийг доорх erxes-ийн касс болгоно. Танай байгууллагын хаяг мөн бол «Холбох» дарна уу.';

const KEPT_HINT =
  'Хийсэн борлуулалт энэ төхөөрөмж дээр хадгалагдсан хэвээр, дахин холбогдмогц erxes рүү илгээгдэнэ.';

/** Where a manager gets a link or a code: `button` as erxes names it. */
const typeHint = (button: string) =>
  `erxes-ийн «Агуулах, дэлгүүр» хуудаснаас дэлгүүрийнхээ картыг нээж, «Касс» хэсгийн ${button} товчийг дараад гарсан холбоос эсвэл кодыг энд оруулна уу.`;

/** On another device than the till's own, which opened it before it was one. */
const NotYet = () => (
  <AuthShell
    title="Касс холбогдоогүй байна"
    description="Эхлээд erxes POS апп суусан төхөөрөмж дээр нь холбоно уу. Холбогдмогц энэ хуудас өөрөө нээгдэнэ."
  >
    <p
      role="status"
      className="flex items-center justify-center gap-2 text-sm text-muted-foreground"
    >
      <Spinner size="sm" containerClassName="flex-none" />
      Холбогдохыг хүлээж байна…
    </p>
  </AuthShell>
);

/** The first screen of a device that is no till yet. */
export const ConnectScreen = () => {
  const onTill = useAtomValue(onTillAtom);
  const setup = useAtomValue(setupAtom);

  if (!onTill) return <NotYet />;

  return (
    <AuthShell title="Кассаа холбох" description={setup ? LINK_HINT : FIRST_HINT}>
      <ConnectForm hint={INSTEAD_HINT} />
    </AuthShell>
  );
};

/**
 * What a new POS changes for the till: at the sign-in it is the one picked. A cashier already
 * selling keeps theirs, with the cart.
 */
const useConnected = () => {
  const user = useAtomValue(currentUserAtom);
  const posId = useAtomValue(currentPosIdAtom);
  const setPosId = useSetAtom(posIdAtom);

  return (pos: ConnectedPos) => {
    const added = user !== null && pos.id !== posId;

    // Kept by its id: the hub's first POS, which a till sells for until one is picked, may change.
    setPosId(added ? posId : pos.id);
    toast({
      variant: 'success',
      title: `«${pos.name}» касс холбогдлоо`,
      description: added
        ? 'Түүгээр борлуулахын тулд гараад, нэвтрэх цонхноос сонгоно уу.'
        : undefined,
    });
  };
};

/** Where to get a link or a code from, for one more POS or for this till again. */
const useTypeHint = () => {
  const again = useAtomValue(connectAskAtom) === 'again';
  const number = useAtomValue(configAtom)?.device.number;
  const till = number === undefined ? 'энэ кассын' : `энэ кассын (${number}-р касс)`;

  return typeHint(again ? `${till} «Дахин холбох»` : '«Төхөөрөмж нэмэх»');
};

/** Connects one more POS, or the same one again, over the page: the cart stays as it is. */
export const ConnectDialog = () => {
  const [ask, setAsk] = useAtom(connectAskAtom);
  const [setup, setSetup] = useAtom(setupAtom);
  const configs = useAtomValue(configsAtom);
  const connected = useConnected();
  const hint = useTypeHint();
  const popup = useRef<HTMLDivElement>(null);

  const close = () => {
    setAsk(null);
    setSetup(null);
  };

  return (
    <Dialog
      // With no POS yet the first screen asks the same.
      open={Boolean(configs?.length) && (ask !== null || setup !== null)}
      onOpenChange={(open) => !open && close()}
    >
      <Dialog.Content
        ref={popup}
        className="max-w-md"
        // Not on its button: a link may come between two scans, and a scanner ends each with Enter.
        initialFocus={setup ? popup : undefined}
      >
        <Dialog.Header>
          <Dialog.Title>{ask === 'again' ? 'Кассаа дахин холбох' : 'Касс холбох'}</Dialog.Title>
          <Dialog.Description render={<div className="space-y-2" />}>
            {ask === 'again' && <p>{KEPT_HINT}</p>}
            <p>{setup ? LINK_HINT : hint}</p>
          </Dialog.Description>
        </Dialog.Header>
        <ConnectForm
          onConnected={(pos) => {
            close();
            connected(pos);
          }}
        />
        <DialogClose />
      </Dialog.Content>
    </Dialog>
  );
};
