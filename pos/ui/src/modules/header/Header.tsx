import { IconShoppingCart } from '@tabler/icons-react';
import { useMediaQuery } from 'erxes-ui';
import { ActiveOrders } from '@/modules/orders/ActiveOrders';
import { SyncPill } from './SyncPill';
import { TillPageHeader } from './TillPageHeader';

export const Header = () => {
  const wide = useMediaQuery('(min-width: 48rem)');

  return (
    <>
      <TillPageHeader
        items={[{ label: 'Борлуулалт', icon: IconShoppingCart, to: '/' }]}
        toolbar={
          <>
            {wide && <ActiveOrders />}
            <SyncPill />
          </>
        }
      />
      {!wide && (
        <div className="flex-none border-b bg-background px-2 print:hidden">
          <ActiveOrders />
        </div>
      )}
    </>
  );
};
