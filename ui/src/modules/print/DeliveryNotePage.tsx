import { memberQueries } from '@erxes/core-contract/client';
import { useQuery } from '@tanstack/react-query';
import {
  ReportPageContainer,
  ReportTable,
  Spinner,
  useFormat,
  useMembersById,
  useMoney,
} from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router-dom';
import { usePlaceDetail } from '@/places/usePlaces.ts';
import type { Order } from '@/selling/useOrders.ts';
import { CURRENCY } from '~/components/currency.ts';
import { useGoneProduct } from '~/components/products.tsx';
import { useUnitWord } from '~/components/quantity.tsx';
import { orpc } from '~/orpc.ts';
import { QuantityCells, QuantityHeads } from './QuantityCells.tsx';
import { LoadError } from '~/components/LoadError.tsx';

const Signature = ({ role, name }: { role: string; name?: string }) => (
  <div className="flex flex-col gap-6 text-xs">
    <span>{role}</span>
    <span className="border-b border-dashed pb-1">{name ?? ''}</span>
  </div>
);

const Fact = ({ label, value }: { label: string; value: string }) => (
  <div className="flex gap-3 text-xs">
    <span className="w-24 shrink-0 text-muted-foreground">{label}</span>
    <span>{value}</span>
  </div>
);

const NoteHead = ({ note }: { note: Order }) => {
  const { t } = useTranslation('retail');
  const { date } = useFormat();
  const place = usePlaceDetail(note.branchId).data;
  // A warehouse's own department often has its name: said once.
  const from = [...new Set([place?.name, place?.departmentName])].filter(Boolean).join(' · ');

  return (
    <header className="flex items-start justify-between gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-lg font-semibold">
          {t('delivery-note-title', 'DELIVERY NOTE')} № {note.number}
        </h1>
        <span className="text-xs">{date(note.shippedAt ?? note.createdAt, 'PP')}</span>
      </div>
      <div className="flex flex-col gap-1">
        <Fact label={t('from', 'From')} value={from} />
        <Fact label={t('to', 'To')} value={note.companyName ?? note.number} />
        {note.deliveryDate && (
          <Fact label={t('delivery-day', 'Delivery day')} value={note.deliveryDate} />
        )}
      </div>
    </header>
  );
};

/** The lines as picked, what each comes to, and the total with its VAT. */
const NoteLines = ({ note }: { note: Order }) => {
  const { t } = useTranslation('retail');
  const money = useMoney();
  const wordOf = useUnitWord();
  const gone = useGoneProduct();
  const right = 'text-right';

  return (
    <ReportTable>
      <ReportTable.Header>
        <ReportTable.Row>
          <ReportTable.Head>№</ReportTable.Head>
          <ReportTable.Head>{t('code', 'Code')}</ReportTable.Head>
          <ReportTable.Head>{t('product', 'Product')}</ReportTable.Head>
          <ReportTable.Head>{t('unit', 'Unit')}</ReportTable.Head>
          <QuantityHeads />
          <ReportTable.Head className={right}>{t('unit-price', 'Price')}</ReportTable.Head>
          <ReportTable.Head className={right}>{t('amount', 'Amount')}</ReportTable.Head>
        </ReportTable.Row>
      </ReportTable.Header>
      <ReportTable.Body>
        {note.lines
          .filter((line) => line.quantity > 0)
          .map((line, index) => (
            <ReportTable.Row key={line.id}>
              <ReportTable.Cell>{index + 1}</ReportTable.Cell>
              <ReportTable.Cell>{line.code}</ReportTable.Cell>
              <ReportTable.Cell>{line.name || gone}</ReportTable.Cell>
              <ReportTable.Cell>{wordOf(line.unit)}</ReportTable.Cell>
              <QuantityCells quantity={line.quantity} packSize={line.packSize} />
              <ReportTable.Cell className={right}>
                {money(line.unitPrice, CURRENCY)}
              </ReportTable.Cell>
              <ReportTable.Cell className={right}>{money(line.amount, CURRENCY)}</ReportTable.Cell>
            </ReportTable.Row>
          ))}
      </ReportTable.Body>
      <NoteTotals note={note} />
    </ReportTable>
  );
};

const TotalRow = ({ label, amount }: { label: string; amount: number }) => {
  const money = useMoney();

  return (
    <ReportTable.Row>
      <ReportTable.Cell colSpan={8} className="text-right">
        {label}
      </ReportTable.Cell>
      <ReportTable.Cell className="text-right">{money(amount, CURRENCY)}</ReportTable.Cell>
    </ReportTable.Row>
  );
};

/** The lines' sum less a coupon or points when the order had them, the total and its VAT. */
const NoteTotals = ({ note }: { note: Order }) => {
  const { t } = useTranslation('retail');

  const discounts = [
    { label: t('coupon', 'Coupon'), amount: note.couponDiscount },
    { label: t('points', 'Points'), amount: note.pointsDiscount },
  ].filter((discount) => discount.amount > 0);

  return (
    <ReportTable.Footer>
      {discounts.length > 0 && (
        <TotalRow label={t('subtotal', 'Subtotal')} amount={note.subtotal} />
      )}
      {discounts.map((discount) => (
        <TotalRow key={discount.label} label={discount.label} amount={-discount.amount} />
      ))}
      <TotalRow label={t('total-with-vat', 'Total, VAT inside')} amount={note.total} />
      <TotalRow label={t('vat', 'VAT')} amount={note.vat} />
    </ReportTable.Footer>
  );
};

/** Who hands the goods over, who carries them, and who takes them. */
const NoteFoot = ({ note }: { note: Order }) => {
  const { t } = useTranslation('retail');

  const attempts = useQuery({
    ...orpc.orders.attempts.queryOptions({ input: { id: note.id } }),
    retry: false,
  });

  const driverId = attempts.data?.items.at(-1)?.driverId;
  const people = useMembersById(driverId ? [driverId] : [], memberQueries);

  return (
    <footer className="grid grid-cols-3 gap-6 pt-6">
      <Signature role={t('handed-by-keeper', 'Handed over: keeper')} />
      <Signature
        role={t('handed-by-driver', 'Carried: driver')}
        name={people.get(driverId ?? '')?.fullName ?? undefined}
      />
      <Signature role={t('received-by', 'Received')} name={note.companyName ?? undefined} />
    </footer>
  );
};

/**
 * «Зарлагын падаан»: an order's lines as picked, what they come to, and the parties who hand them
 * over and take them. Printing it again moves no stock and issues no receipt.
 */
export const DeliveryNotePage = () => {
  const { t } = useTranslation('retail');
  const id = useParams().id ?? '';
  const order = useQuery(orpc.orders.get.queryOptions({ input: { id } }));

  if (order.isPending) return <Spinner area="lg" />;

  if (!order.data) return order.error ? <LoadError error={order.error} className="p-6" /> : null;

  return (
    <ReportPageContainer title={`${t('delivery-note', 'Delivery note')} ${order.data.number}`}>
      <div className="flex flex-col gap-4 p-6">
        <NoteHead note={order.data} />
        <NoteLines note={order.data} />
        <NoteFoot note={order.data} />
      </div>
    </ReportPageContainer>
  );
};
