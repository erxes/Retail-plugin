import { IconShoppingCart } from '@tabler/icons-react';
import { useMediaQuery } from 'erxes-ui';
import { ActiveOrders } from '@/modules/orders/ActiveOrders';
import { SyncPill } from './SyncPill';
import { TillPageHeader } from './TillPageHeader';

const ITEMS = [{ label: 'Борлуулалт', icon: IconShoppingCart, to: '/' }];

/** The till's header; on a handheld the open orders and how the till stands are a row of their own. */
export const Header = () => {
  const wide = useMediaQuery('(min-width: 48rem)');

  const orders = (
    <>
      <ActiveOrders />
      <SyncPill />
    </>
  );

  if (wide) return <TillPageHeader items={ITEMS} toolbar={orders} />;

  return (
    <>
      <TillPageHeader items={ITEMS} />
      <div className="flex flex-none items-center gap-2 border-b bg-background px-2 print:hidden">
        {orders}
      </div>
    </>
  );
};
