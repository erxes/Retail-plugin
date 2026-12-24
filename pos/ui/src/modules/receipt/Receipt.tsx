import { useQuery, useQueryClient } from '@tanstack/react-query';
import { IconPrinter, IconReceiptOff } from '@tabler/icons-react';
import { Button, Empty, toast } from 'erxes-ui';
import { useSearchParams } from 'react-router';
import { useConfig } from '@/hooks/useConfig';
import { discountsOf } from '@/lib/discounts';
import { formatMoney } from '@/lib/money';
import { orpc } from '@/lib/orpc';
import type { Order, Receipt } from '@/lib/types';
import { paidByType, paymentLabel } from '@/modules/payment/labels';
import { usePrint } from '@/modules/print/usePrint';
import { EbarimtBlock } from './EbarimtBlock';
import { orderSequence, shortNumber } from '@/lib/utils';

const stamp = (date: Date | null) =>
  date
    ? `${date.getFullYear()}.${String(date.getMonth() + 1).padStart(2, '0')}.${String(date.getDate()).padStart(2, '0')} ${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
    : '';

const Field = ({ text, value }: { text: string; value: string }) => (
  <div className="receipt-print__row flex items-center justify-between gap-2">
    <p>{text}</p>
    <p className="receipt-print__value tabular-nums">{value}</p>
  </div>
);

const Header = ({ order }: { order: Order }) => {
  const { config } = useConfig();
  const { receiptIcon } = config.pos.uiOptions;
  // Who sold it, whoever prints it again.
  const seller = config.users.find((one) => one.id === order.userId);

  return (
    <>
      <header className="flex items-center justify-center gap-2 border-b border-current/15 pb-2">
        {receiptIcon && <img src={receiptIcon} alt="" className="h-10 max-w-25 object-contain" />}
        <p className="receipt-print__title text-center">{config.pos.name}</p>
      </header>
      <div className="receipt-print__section receipt-print__section--flush space-y-1">
        {/* On a narrow paper the number goes under the date. */}
        <div className="receipt-print__row flex flex-wrap justify-between gap-x-2">
          <p className="whitespace-nowrap">
            <span className="font-semibold">Огноо:</span> {stamp(order.paidAt ?? order.createdAt)}
          </p>
          <p className="whitespace-nowrap font-semibold tabular-nums">
            №: {orderSequence(order.number)}
          </p>
        </div>
        {seller && <p>Ажилтан: {seller.fullName || seller.email}</p>}
        {order.billType === 'company' && (
          <p>
            Байгууллага: {order.registerNumber}{' '}
            {order.companyName && <span className="font-semibold">{order.companyName}</span>}
          </p>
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
          <div className="flex justify-between gap-2 tabular-nums">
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
  const { own, coupon } = discountsOf(order.items);

  return (
    <div className="receipt-print__section text-2xs">
      <div className="receipt-print__row receipt-print__total flex items-center justify-between gap-2">
        <p>Нийт үнэ</p>
        <p className="receipt-print__value tabular-nums">{money(order.totalAmount)}</p>
      </div>
      {own > 0 && <Field text="Хөнгөлөлт" value={money(own)} />}
      {coupon > 0 && <Field text={`Купон ${order.coupon?.code ?? ''}`} value={money(coupon)} />}
      {order.cashAmount > 0 && <Field text="Бэлнээр" value={money(order.cashAmount)} />}
      {order.mobileAmount > 0 && <Field text="Мобайл" value={money(order.mobileAmount)} />}
      {paidByType(order.paidAmounts).map((paid) => (
        <Field key={paid.type} text={paymentLabel(config, paid.type)} value={money(paid.amount)} />
      ))}
    </div>
  );
};

type ReceiptKind = 'ebarimt' | 'customer';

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

/** Whose receipt came to nothing, and where it can be had: a bill is printed from the cart it is of. */
const againOf = ({ number }: Order, kind: ReceiptKind) =>
  kind === 'ebarimt'
    ? `${shortNumber(number)} захиалгын баримтыг «Захиалгын түүх»-ээс дахин хэвлэж болно.`
    : `${shortNumber(number)} захиалгын түр баримтыг сагснаас дахин хэвлэж болно.`;

/** Prints an order's receipt, or the bill of one not paid yet. */
export const usePrintReceipt = () => {
  const queryClient = useQueryClient();
  const print = usePrint();

  const load = async (orderId: string, kind: ReceiptKind) => {
    const [order, receipts] = await Promise.all([
      queryClient.query(orpc.orders.detail.queryOptions({ input: { id: orderId } })),
      kind === 'ebarimt'
        ? queryClient.query(orpc.receipts.ofOrder.queryOptions({ input: { orderId } }))
        : undefined,
    ]);

    print(<ReceiptContent order={order} kind={kind} receipts={receipts} />, againOf(order, kind));
  };

  return (orderId: string, kind: ReceiptKind) =>
    void load(orderId, kind).catch((error: unknown) =>
      toast({
        variant: 'destructive',
        title: 'Баримт бэлтгэж чадсангүй',
        description: error instanceof Error ? error.message : String(error),
      }),
    );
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

  const { data: receipts } = useQuery({
    ...orpc.receipts.ofOrder.queryOptions({ input: { orderId: id } }),
    enabled: Boolean(id),
  });

  const print = usePrint();

  if (!id || isError) return <NoOrder />;

  if (!order) return null;

  const kind = params.has('customer') ? 'customer' : 'ebarimt';
  const receipt = <ReceiptContent receipts={receipts} order={order} kind={kind} />;

  return (
    <main className="flex min-h-screen justify-center bg-muted px-4 py-6 print:block print:min-h-0 print:bg-transparent print:p-0">
      <div className="flex w-(--thermal-preview-paper-width) flex-col gap-3 print:block print:w-full">
        <div className="rounded-lg border bg-background shadow-xs print:rounded-none print:border-0 print:shadow-none">
          {receipt}
        </div>
        <Button
          size="lg"
          className="w-full print:hidden"
          onClick={() => print(receipt, againOf(order, kind))}
        >
          <IconPrinter />
          Хэвлэх
        </Button>
      </div>
    </main>
  );
};
