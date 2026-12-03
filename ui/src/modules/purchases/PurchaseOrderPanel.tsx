import {
  contactQueries,
  memberQueries,
  productQueries,
  unitQueries,
} from '@erxes/core-contract/client';
import {
  IconBuilding,
  IconBuildingStore,
  IconCalendar,
  IconCircleDot,
  IconNote,
  IconSend,
  IconTrash,
  IconUser,
  IconX,
} from '@tabler/icons-react';
import {
  BranchesInline,
  Button,
  ContactLink,
  MemberInline,
  PanelField,
  PanelSection,
  ProductsInline,
  Skeleton,
  Spinner,
  type TRecordDraftProps,
  type TRecordSlotProps,
  useFormat,
  useOpenRecord,
} from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { STOCK_DOCUMENT_TYPE } from '@/stock/useStockDocuments.ts';
import { DetailScroll } from '~/components/DetailScroll.tsx';
import { DeliveryForm } from './DeliveryForm.tsx';
import { OrderForm } from './OrderForm.tsx';
import { useOrderSteps } from './useOrderSteps.ts';
import { PurchaseStatusBadge } from './status.tsx';
import { CURRENCY, type PurchaseOrder, usePurchaseOrder } from './usePurchaseOrders.ts';

export const PurchaseOrderNew = ({ onCreated, onCancel }: TRecordDraftProps) => (
  <OrderForm onSaved={(order) => onCreated(order.id)} onCancel={onCancel} />
);

export const PurchaseOrderTitle = ({ contentId }: TRecordSlotProps) => {
  const { t } = useTranslation('retail');
  const order = usePurchaseOrder(contentId);

  if (order.isPending) return <Skeleton className="h-4 w-32" />;

  return (
    <span className="truncate">
      {order.data
        ? `${t('purchase-order', 'Purchase order')} ${order.data.number}`
        : order.error?.message}
    </span>
  );
};

const OrderLines = ({ order }: { order: PurchaseOrder }) => {
  const { t } = useTranslation('retail');
  const { number, currency } = useFormat();

  return (
    <PanelSection title={t('products', 'Products')}>
      <ul className="flex flex-col divide-y text-xs">
        {order.lines.map((line) => (
          <li key={line.id} className="flex items-center gap-3 py-2">
            <ProductsInline
              productIds={[line.productId]}
              productQueries={productQueries}
              className="min-w-0 flex-1"
            />
            <span className="text-muted-foreground tabular-nums">
              {currency(line.unitCost, CURRENCY)}
            </span>
            <span className="w-24 text-right font-medium tabular-nums">
              {number(line.receivedQuantity)} / {number(line.quantity)}
            </span>
          </li>
        ))}
      </ul>
      <p className="py-2 text-right text-xs font-medium tabular-nums">
        {t('total', 'Total')} {currency(order.total, CURRENCY)}
      </p>
    </PanelSection>
  );
};

const Deliveries = ({ order }: { order: PurchaseOrder }) => {
  const { t } = useTranslation('retail');
  const { date } = useFormat();
  const { open } = useOpenRecord();

  if (order.deliveries.length === 0) return null;

  return (
    <PanelSection title={t('deliveries', 'Deliveries')}>
      {order.deliveries.map((delivery) => (
        <Button
          key={delivery.id}
          variant="ghost"
          className="w-full justify-between"
          onClick={() => open({ contentType: STOCK_DOCUMENT_TYPE, contentId: delivery.id })}
        >
          {delivery.number}
          <span className="text-muted-foreground">{date(delivery.documentDate)}</span>
        </Button>
      ))}
    </PanelSection>
  );
};

const SentDetail = ({ order }: { order: PurchaseOrder }) => {
  const { t } = useTranslation('retail');
  const { date, dateTime } = useFormat();

  const sections = (
    <>
      <PanelSection title={t('order', 'Order')}>
        <PanelField icon={IconCircleDot} label={t('status', 'Status')}>
          <span className="px-2">
            <PurchaseStatusBadge status={order.status} />
          </span>
        </PanelField>
        <PanelField icon={IconBuilding} label={t('supplier', 'Supplier')}>
          <span className="px-2 text-xs">
            <ContactLink
              contentType="core:company"
              contentId={order.supplierId}
              contacts={contactQueries}
            />
          </span>
        </PanelField>
        <PanelField icon={IconBuildingStore} label={t('arrives-at', 'Arrives at')}>
          <span className="px-2 text-xs">
            <BranchesInline units={unitQueries} branchIds={[order.branchId]} />
          </span>
        </PanelField>
        {order.expectedAt && (
          <PanelField icon={IconCalendar} label={t('expected', 'Expected')}>
            <span className="px-2 text-xs">{date(order.expectedAt)}</span>
          </PanelField>
        )}
        {order.orderedBy && (
          <PanelField icon={IconUser} label={t('ordered-by', 'Ordered by')}>
            <span className="flex items-center gap-2 px-2 text-xs">
              <MemberInline memberId={order.orderedBy} members={memberQueries} />
              {order.orderedAt && dateTime(order.orderedAt)}
            </span>
          </PanelField>
        )}
        {order.note && (
          <PanelField icon={IconNote} label={t('note', 'Note')}>
            <span className="px-2 text-xs">{order.note}</span>
          </PanelField>
        )}
      </PanelSection>
      <OrderLines order={order} />
      <Deliveries order={order} />
    </>
  );

  if (order.status === 'ordered')
    return <DeliveryForm key={order.updatedAt.toISOString()} order={order} before={sections} />;

  return <DetailScroll>{sections}</DetailScroll>;
};

export const PurchaseOrderDetail = ({ contentId }: TRecordSlotProps) => {
  const order = usePurchaseOrder(contentId);

  if (order.isPending) return <Spinner area="lg" />;

  if (order.isError)
    return (
      <p role="alert" className="p-3 text-xs text-destructive">
        {order.error.message}
      </p>
    );

  if (order.data.status !== 'draft') return <SentDetail order={order.data} />;

  return <OrderForm key={order.data.updatedAt.toISOString()} order={order.data} />;
};

export const PurchaseOrderActions = ({ contentId }: TRecordSlotProps) => {
  const { t } = useTranslation('retail');
  const order = usePurchaseOrder(contentId);
  const steps = useOrderSteps();

  if (order.data?.status === 'ordered' && order.data.receivedQuantity === 0)
    return (
      <Button
        size="sm"
        variant="secondary"
        disabled={steps.pending}
        onClick={() => steps.cancel(contentId)}
      >
        <IconX />
        {t('cancel-order', 'Cancel order')}
      </Button>
    );

  if (order.data?.status !== 'draft') return null;

  return (
    <>
      <Button size="sm" disabled={steps.pending} onClick={() => steps.send(contentId)}>
        <IconSend />
        {t('send', 'Send')}
      </Button>
      <Button
        size="icon"
        variant="ghost"
        aria-label={t('delete', 'Delete')}
        disabled={steps.pending}
        onClick={() => steps.remove(contentId)}
      >
        <IconTrash />
      </Button>
    </>
  );
};
