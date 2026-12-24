import { IconAlertCircle, IconBan, IconX } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, Badge, Button, buttonVariants, Spinner } from 'erxes-ui';
import { onError } from '@/lib/onError';
import { useSetAtom } from 'jotai';
import { QRCodeSVG } from 'qrcode.react';
import { useActiveOrder } from '@/hooks/useActiveOrder';
import { useConfig } from '@/hooks/useConfig';
import { formatMoney } from '@/lib/money';
import { orpc, refreshOrders } from '@/lib/orpc';
import type { Invoice } from '@/lib/types';
import { currentPaymentTypeAtom } from '@/store/ui.store';
import { SubmitPayment } from './PaymentEntry';
import { AmountKeys, PaymentTypeInput, useAmountEntry } from './PaymentTypeInput';

const CHECK_EVERY_MS = 3000;

const STATUS_LABEL: Record<Invoice['status'], string> = {
  pending: 'Хүлээгдэж буй',
  paid: 'Төлөгдсөн',
  cancelled: 'Цуцлагдсан',
  expired: 'Хугацаа дууссан',
  failed: 'Амжилтгүй',
  refunded: 'Буцаагдсан',
};

const STATUS_TEXT: Partial<Record<Invoice['status'], string>> = {
  cancelled: 'Нэхэмжлэх цуцлагдсан',
  expired: 'Нэхэмжлэхийн хугацаа дууссан',
  failed: 'Төлбөр амжилтгүй боллоо',
};

const QrCode = ({ invoice }: { invoice: Invoice }) => {
  const { qrText, qrImage } = invoice.payment;

  if (qrText) return <QRCodeSVG value={qrText} size={220} />;

  if (qrImage) return <img src={qrImage} alt="Төлбөрийн QR код" className="size-55" />;

  return <IconBan className="size-20 text-muted-foreground" stroke={1} />;
};

const PayerLinks = ({ invoice }: { invoice: Invoice }) => {
  const { shortUrl, links } = invoice.payment;

  return (
    <>
      {shortUrl && <p className="break-all text-sm text-muted-foreground">{shortUrl}</p>}
      {links.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {links.map((link) => (
            <a
              key={link.link}
              href={link.link}
              className={buttonVariants({ variant: 'outline', size: 'sm' })}
              target="_blank"
              rel="noreferrer"
            >
              {link.name}
            </a>
          ))}
        </div>
      )}
    </>
  );
};

const useInvoiceCheck = (invoice: Invoice, onDone: () => void) => {
  const queryClient = useQueryClient();

  const { data = invoice } = useQuery({
    queryKey: orpc.invoices.check.queryKey({ input: { id: invoice.id } }),
    queryFn: async () => {
      const checked = await orpc.invoices.check.call({ id: invoice.id });

      if (checked.status === 'paid') {
        await refreshOrders(queryClient);
        onDone();
      }

      return checked;
    },
    refetchInterval: (query) =>
      query.state.data?.status === 'pending' || !query.state.data ? CHECK_EVERY_MS : false,
  });

  return data;
};

const Waiting = ({ invoice, onDone }: { invoice: Invoice; onDone: () => void }) => {
  const queryClient = useQueryClient();
  const { currency } = useConfig();
  const current = useInvoiceCheck(invoice, onDone);
  const pending = current.status === 'pending';
  const failure = STATUS_TEXT[current.status];

  const cancel = useMutation(
    orpc.invoices.cancel.mutationOptions({
      onSuccess: async () => {
        await queryClient.invalidateQueries({ queryKey: orpc.invoices.ofOrder.key() });
        onDone();
      },
      onError: ({ message }) => onError(message),
    }),
  );

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      <div>
        <p className="mb-1 text-sm text-muted-foreground">QR код уншуулах</p>
        <div className="flex aspect-square items-center justify-center rounded-lg border bg-background p-6">
          {pending ? (
            <QrCode invoice={current} />
          ) : (
            <IconBan className="size-20 text-muted-foreground" stroke={1} />
          )}
        </div>
      </div>
      <div className="flex flex-col justify-center gap-3">
        <p className="text-sm font-medium text-muted-foreground">Захиалгийн дүн</p>
        <div className="flex w-full items-center justify-between">
          <p className="text-2xl font-bold tabular-nums">{formatMoney(current.amount, currency)}</p>
          <Badge variant={pending ? 'warning' : 'muted'}>{STATUS_LABEL[current.status]}</Badge>
        </div>
        {failure && (
          <Alert variant="destructive">
            <IconAlertCircle />
            <Alert.Title>{failure}</Alert.Title>
          </Alert>
        )}
        {pending && <PayerLinks invoice={current} />}
        <Button
          variant="outline"
          size="lg"
          className="h-10 w-full"
          disabled={cancel.isPending}
          onClick={() => (pending ? cancel.mutate({ id: invoice.id }) : onDone())}
        >
          {cancel.isPending ? <Spinner size="sm" /> : <IconX />}
          {pending ? 'Цуцлах' : 'Буцах'}
        </Button>
      </div>
    </div>
  );
};

const AskAmount = ({ gatewayId }: { gatewayId: string }) => {
  const queryClient = useQueryClient();
  const { order, unpaid } = useActiveOrder();
  const entry = useAmountEntry(unpaid);

  const create = useMutation(
    orpc.invoices.create.mutationOptions({
      onSuccess: () => queryClient.invalidateQueries({ queryKey: orpc.invoices.ofOrder.key() }),
      onError: ({ message }) => onError(message),
    }),
  );

  if (!order) return null;

  return (
    <div className="flex flex-col gap-4 snug:gap-2.5">
      <PaymentTypeInput entry={entry} rest={unpaid - entry.amount} />
      <p className="text-sm text-muted-foreground">Интернэт холболт шаардлагатай</p>
      <AmountKeys entry={entry} />
      <SubmitPayment
        pending={create.isPending}
        disabled={entry.amount <= 0}
        onClick={() => create.mutate({ orderId: order.id, gatewayId, amount: entry.amount })}
      >
        QR үүсгэх
      </SubmitPayment>
    </div>
  );
};

export const GatewayEntry = ({ gatewayId }: { gatewayId: string }) => {
  const setType = useSetAtom(currentPaymentTypeAtom);
  const { order } = useActiveOrder();

  const { data: invoices = [], isLoading } = useQuery({
    ...orpc.invoices.ofOrder.queryOptions({ input: { orderId: order?.id ?? '' } }),
    enabled: Boolean(order),
  });

  const waiting = invoices.find(
    (invoice) => invoice.gatewayId === gatewayId && invoice.status === 'pending',
  );

  if (isLoading) return null;

  return waiting ? (
    <Waiting key={waiting.id} invoice={waiting} onDone={() => setType(null)} />
  ) : (
    <AskAmount gatewayId={gatewayId} />
  );
};
