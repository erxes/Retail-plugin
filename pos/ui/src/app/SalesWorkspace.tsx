import { Badge, Tabs, cn } from 'erxes-ui';
import { useAtomValue } from 'jotai';
import { type ReactNode, useState } from 'react';
import { useActiveOrder } from '@/hooks/useActiveOrder';
import { CheckoutMain } from '@/modules/checkout/CheckoutMain';
import { cartAtom } from '@/store/cart.store';

const OrderBar = () => {
  const cart = useAtomValue(cartAtom);
  const { order } = useActiveOrder();
  const [orderDate, orderNum] = (order?.number ?? '').split('_');

  return (
    // A handheld's tab says as much, and on a low screen the lines need its room more.
    <div className="flex h-10 shrink-0 items-center gap-2 border-b bg-background px-3 max-md:hidden short:hidden">
      <h2 className="flex-none text-sm font-medium">Захиалга</h2>
      <Badge variant="secondary" size="sm" title={orderDate || undefined}>
        {orderNum ? `#${orderNum}` : 'Шинэ'}
      </Badge>
      <span
        className="ml-auto flex-none text-xs tabular-nums text-muted-foreground"
        aria-label={`${cart.length} нэр төрлийн бараа`}
      >
        {cart.length} бараа
      </span>
    </div>
  );
};

type Pane = 'products' | 'order';

export const SalesWorkspace = ({ children }: { children: ReactNode }) => {
  const [pane, setPane] = useState<Pane>('products');
  const cart = useAtomValue(cartAtom);

  return (
    <>
      <Tabs value={pane} onValueChange={setPane} className="border-b bg-background p-2 md:hidden">
        <Tabs.List variant="segment" className="grid w-full grid-cols-2">
          <Tabs.Trigger variant="segment" value="products">
            Бараа
          </Tabs.Trigger>
          <Tabs.Trigger variant="segment" value="order">
            Захиалга ({cart.length})
          </Tabs.Trigger>
        </Tabs.List>
      </Tabs>
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <section
          aria-label="Бараа сонгох"
          className={cn(
            'relative min-w-0 flex-1 flex-col bg-background md:flex',
            pane === 'order' ? 'hidden' : 'flex',
          )}
        >
          {children}
        </section>
        <aside
          aria-label="Захиалгын сагс"
          className={cn(
            'relative min-h-0 w-full shrink-0 flex-col overflow-y-auto border-l bg-background md:flex md:w-80 xl:w-md 2xl:w-120',
            pane === 'order' ? 'flex' : 'hidden',
          )}
        >
          <OrderBar />
          <CheckoutMain receipt />
        </aside>
      </div>
    </>
  );
};
