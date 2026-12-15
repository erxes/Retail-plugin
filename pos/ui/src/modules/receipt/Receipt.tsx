import { useQuery } from '@tanstack/react-query';
import { IconPrinter, IconReceiptOff } from '@tabler/icons-react';
import { Button, Empty } from 'erxes-ui';
import { useSearchParams } from 'react-router';
import { useConfig } from '@/hooks/useConfig';
import { formatMoney } from '@/lib/money';
import { orpc } from '@/lib/orpc';
import type { Order, Receipt } from '@/lib/types';
import { paidByType, paymentLabel } from '@/modules/payment/labels';
import { EbarimtBlock } from './EbarimtBlock';
import { PrintPortal } from './PrintPortal';
import { orderSequence } from '@/lib/utils';

const stamp = (date: Date | null) =>
  date
    ? `${date.getFullYear()}.${String(date.getMonth() + 1).padStart(2, '0')}.${String(date.getDate()).padStart(2, '0')} ${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
    : '';

const Field = ({ text, value }: { text: string; value: string }) => (
  <div className="receipt-print__row flex items-center justify-between">
    <p>{text}</p>
    <p className="receipt-print__value tabular-nums">{value}</p>
  </div>
);

const Header = ({ order }: { order: Order }) => {
  const { config, user } = useConfig();
  const { receiptIcon } = config.pos.uiOptions;

  return (
    <>
      <header className="flex items-center justify-center border-b border-current/15 pb-2">
        {receiptIcon && <img src={receiptIcon} alt="" className="h-10 max-w-25 object-contain" />}
        <p className="receipt-print__title pl-2">{config.pos.name}</p>
      </header>
      <div className="receipt-print__section receipt-print__section--flush space-y-1">
        <div className="receipt-print__row flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-start gap-1">
            <p className="font-semibold">Огноо:</p>
            <p className="min-w-0">{stamp(order.paidAt ?? order.createdAt)}</p>
          </div>
          <div className="whitespace-nowrap font-semibold tabular-nums">
            №: {orderSequence(order.number)}
          </div>
        </div>
        <div className="flex items-center gap-1">
          <div>Ажилтан:</div>
          <span>{user.fullName ?? user.email}</span>
        </div>
        {order.billType === 'company' && (
          <div className="flex items-center gap-1">
            <div>Байгууллага:</div>
            <span>{order.registerNumber}</span>
            {order.companyName && <span className="font-semibold">{order.companyName}</span>}
          </div>
        )}
      </div>
    </>
  );
};

const Lines = ({ order }: { order: Order }) => {
  const { currency } = useConfig();

  return (
    <div className="receipt-print__section text-2xs">
      {order.items.map((item) => (
        <div key={item.id} className="receipt-print__row">
          <p className="font-semibold">{item.name}</p>
          <div className="flex justify-between tabular-nums">
            <span>
              {item.quantity} x {formatMoney(item.unitPrice, currency)}
            </span>
            <span>
              {formatMoney(Math.round(item.quantity * item.unitPrice) - item.discount, currency)}
            </span>
          </div>
        </div>
      ))}
    </div>
  );
};

const Amounts = ({ order }: { order: Order }) => {
  const { config, currency } = useConfig();
  const money = (amount: number) => formatMoney(amount, currency);
  const discount = order.items.reduce((sum, item) => sum + item.discount, 0);

  return (
    <div className="receipt-print__section text-2xs">
      <div className="receipt-print__row flex items-center justify-between font-semibold">
        <p>Нийт үнэ</p>
        <p className="receipt-print__value tabular-nums">{money(order.totalAmount)}</p>
      </div>
      {discount > 0 && <Field text="Хөнгөлөлт" value={money(discount)} />}
      {order.cashAmount > 0 && <Field text="Бэлнээр" value={money(order.cashAmount)} />}
      {order.mobileAmount > 0 && <Field text="Мобайл" value={money(order.mobileAmount)} />}
      {paidByType(order.paidAmounts).map((paid) => (
        <Field key={paid.type} text={paymentLabel(config, paid.type)} value={money(paid.amount)} />
      ))}
    </div>
  );
};

export type ReceiptKind = 'ebarimt' | 'customer';

const ReceiptContent = ({
  order,
  kind,
  receipts,
}: {
  order: Order;
  kind: ReceiptKind;
  receipts?: Receipt[];
}) => (
  <div className="receipt-print space-y-2">
    <Header order={order} />
    <Lines order={order} />
    <Amounts order={order} />
    {kind === 'ebarimt' && (
      <>
        <EbarimtBlock order={order} receipts={receipts} />
        <footer className="receipt-print__section text-center text-2xs">Баярлалаа!</footer>
      </>
    )}
  </div>
);

const useOrderReceipts = (orderId: string, enabled: boolean) =>
  useQuery({ ...orpc.receipts.ofOrder.queryOptions({ input: { orderId } }), enabled });

export const PrintReceipt = ({
  orderId,
  kind,
  onDone,
}: {
  orderId: string;
  kind: ReceiptKind;
  onDone: () => void;
}) => {
  const { data: order } = useQuery(orpc.orders.detail.queryOptions({ input: { id: orderId } }));
  const { data: receipts } = useOrderReceipts(orderId, kind === 'ebarimt');

  return order && (receipts || kind !== 'ebarimt') ? (
    <PrintPortal onDone={onDone}>
      <ReceiptContent order={order} kind={kind} receipts={receipts} />
    </PrintPortal>
  ) : null;
};

const NoOrder = () => (
  <Empty>
    <Empty.Header>
      <Empty.Media variant="icon">
        <IconReceiptOff />
      </Empty.Media>
      <Empty.Title>Захиалга олдсонгүй</Empty.Title>
      <Empty.Description>Баримтын холбоос буруу эсвэл захиалга устсан байна</Empty.Description>
    </Empty.Header>
  </Empty>
);

export const ReceiptPage = () => {
  const [params] = useSearchParams();
  const id = params.get('id') ?? '';

  const { data: order, isError } = useQuery({
    ...orpc.orders.detail.queryOptions({ input: { id } }),
    enabled: Boolean(id),
    retry: false,
  });

  const { data: receipts } = useOrderReceipts(id, Boolean(id));

  if (!id || isError) return <NoOrder />;

  if (!order) return null;

  return (
    <main className="flex min-h-screen justify-center bg-muted px-4 py-6 print:block print:min-h-0 print:bg-transparent print:p-0">
      <div className="flex w-(--thermal-preview-paper-width) flex-col gap-3 print:block print:w-full">
        <div className="rounded-lg border bg-background shadow-xs print:rounded-none print:border-0 print:shadow-none">
          <ReceiptContent
            receipts={receipts}
            order={order}
            kind={params.has('customer') ? 'customer' : 'ebarimt'}
          />
        </div>
        <Button size="lg" className="w-full print:hidden" onClick={() => window.print()}>
          <IconPrinter />
          Хэвлэх
        </Button>
      </div>
    </main>
  );
};
