import type { Icon } from '@tabler/icons-react';
import {
  IconBuildingStore,
  IconCalendar,
  IconCalendarCheck,
  IconCalendarPlus,
  IconCalendarTime,
  IconCash,
  IconCircle,
  IconCircleCheck,
  IconCreditCard,
  IconDeviceMobile,
  IconGauge,
  IconHash,
  IconLuggage,
  IconTruck,
  IconArrowBackUp,
  IconUser,
  IconUserCog,
  IconWallet,
} from '@tabler/icons-react';
import { PanelSection } from 'erxes-ui';
import { useConfig } from '@/hooks/useConfig';
import { formatDate } from '@/lib/dates';
import { formatMoney } from '@/lib/money';
import type { Order, OrderStatus } from '@/lib/types';
import { paidByType, paymentLabel } from '@/modules/payment/labels';
import { StatusBadge, TypeBadge } from './OrderBadges';
import { ReadField } from '@/modules/records/SidePanel';

const STATUS_ICONS: Record<OrderStatus, Icon> = {
  new: IconCircle,
  pending: IconGauge,
  complete: IconCircleCheck,
  return: IconArrowBackUp,
};

const TYPE_ICONS: Partial<Record<Order['type'], Icon>> = {
  take: IconLuggage,
  save: IconGauge,
  delivery: IconTruck,
};

const When = ({ value }: { value: Date | null }) =>
  value && <span className="tabular-nums">{formatDate(value)}</span>;

const OrderPayment = ({ order }: { order: Order }) => {
  const { config, currency } = useConfig();

  const money = (amount: number) => (
    <span className="tabular-nums">{formatMoney(amount, currency)}</span>
  );

  return (
    <PanelSection title="Төлбөр">
      <ReadField icon={IconWallet} label="Нийт дүн">
        <span className="font-semibold">{money(order.totalAmount)}</span>
      </ReadField>
      <ReadField icon={IconCash} label="Бэлнээр">
        {money(order.cashAmount)}
      </ReadField>
      <ReadField icon={IconDeviceMobile} label="Цахимаар">
        {money(order.mobileAmount)}
      </ReadField>
      {paidByType(order.paidAmounts).map((paid) => (
        <ReadField key={paid.type} icon={IconCreditCard} label={paymentLabel(config, paid.type)}>
          {money(paid.amount)}
        </ReadField>
      ))}
    </PanelSection>
  );
};

export const OrderOverview = ({ order }: { order: Order }) => {
  const { config } = useConfig();
  const cashier = config.users.find((user) => user.id === order.userId);

  return (
    <>
      <PanelSection title="Ерөнхий">
        <ReadField icon={IconHash} label="Захиалгын дугаар">
          <span className="tabular-nums">{order.number}</span>
        </ReadField>
        <ReadField icon={STATUS_ICONS[order.status]} label="Төлөв">
          <StatusBadge status={order.status} />
        </ReadField>
        <ReadField icon={TYPE_ICONS[order.type] ?? IconBuildingStore} label="Төрөл">
          <TypeBadge type={order.type} />
        </ReadField>
      </PanelSection>
      <PanelSection title="Хүмүүс">
        <ReadField icon={IconUserCog} label="Кассчин">
          {cashier?.email ?? cashier?.fullName}
        </ReadField>
        <ReadField icon={IconUser} label="Харилцагч">
          {order.buyerName}
        </ReadField>
      </PanelSection>
      <PanelSection title="Огноо">
        <ReadField icon={IconCalendarPlus} label="Үүсгэсэн">
          <When value={order.createdAt} />
        </ReadField>
        <ReadField icon={IconCalendar} label="Өөрчилсөн">
          <When value={order.updatedAt} />
        </ReadField>
        <ReadField icon={IconCalendarCheck} label="Төлбөр төлсөн">
          <When value={order.paidAt} />
        </ReadField>
        {order.dueAt && (
          <ReadField icon={IconCalendarTime} label="Дуусах огноо">
            <When value={order.dueAt} />
          </ReadField>
        )}
      </PanelSection>
      <OrderPayment order={order} />
      {order.description && (
        <PanelSection title="Тайлбар">
          <p className="whitespace-pre-wrap px-1 text-xs">{order.description}</p>
        </PanelSection>
      )}
    </>
  );
};
