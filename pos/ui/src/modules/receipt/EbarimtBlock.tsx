import { QRCodeSVG } from 'qrcode.react';
import { useConfig } from '@/hooks/useConfig';
import { formatMoney } from '@/lib/money';
import type { Order, Receipt } from '@/lib/types';

const Issued = ({ receipt, order }: { receipt: Receipt; order: Order }) => {
  const { currency } = useConfig();
  const money = (amount: number) => formatMoney(amount, currency);

  return (
    <div className="receipt-print__section receipt-print__ebarimt">
      {receipt.qrData && <QRCodeSVG value={receipt.qrData} className="receipt-print__qr" />}
      <div className="min-w-0 space-y-0.5 text-2xs">
        <p>
          ДДТД: <span className="font-semibold break-all">{receipt.billId}</span>
        </p>
        {receipt.type === 'B2B_RECEIPT' ? (
          <>
            {receipt.customerTin && receipt.customerTin !== order.registerNumber && (
              <p>
                ТТД: <span className="font-semibold">{receipt.customerTin}</span>
              </p>
            )}
            {order.registerNumber && (
              <p>
                РД: <span className="font-semibold">{order.registerNumber}</span>
              </p>
            )}
            {receipt.customerName && (
              <p>
                Нэр: <span className="font-semibold">{receipt.customerName}</span>
              </p>
            )}
          </>
        ) : (
          receipt.lottery && (
            <p>
              Сугалаа: <span className="font-semibold">{receipt.lottery}</span>
            </p>
          )
        )}
        {receipt.totalVat > 0 && <p>НӨАТ: {money(receipt.totalVat)}</p>}
        {receipt.totalCityTax > 0 && <p>НХАТ: {money(receipt.totalCityTax)}</p>}
        <p>Дүн: {money(receipt.totalAmount)}</p>
      </div>
    </div>
  );
};

export const EbarimtBlock = ({
  order,
  receipts,
}: {
  order: Order;
  receipts: Receipt[] | undefined;
}) => {
  const active = (receipts ?? []).filter(
    (receipt) => receipt.kind === 'put' && !receipt.inactiveAt,
  );

  return (
    <>
      {active.map((receipt) => {
        if (receipt.status === 'success') {
          return <Issued key={receipt.id} receipt={receipt} order={order} />;
        }

        return (
          <div key={receipt.id} className="receipt-print__section text-2xs">
            И-баримт гараагүй{receipt.error ? `: ${receipt.error}` : ''}
          </div>
        );
      })}
    </>
  );
};
