import { Collapsible } from 'erxes-ui';
import { useAtomValue } from 'jotai';
import { useState } from 'react';
import { activeOrderIdAtom } from '@/store/cart.store';
import { BuyAction } from './BuyAction';
import { BuyerPicker } from './BuyerPicker';
import { Cart } from './Cart';
import { ChooseType } from './ChooseType';
import { DeliveryInputs } from './DeliveryInputs';
import { TotalAmount } from './TotalAmount';

const useOrderCollapsible = () => {
  const orderId = useAtomValue(activeOrderIdAtom);
  const [state, setState] = useState({ orderId, open: false });
  const open = state.orderId === orderId && state.open;

  return [open, (next: boolean) => setState({ orderId, open: next })] as const;
};

export const CheckoutMain = ({ receipt = false }: { receipt?: boolean }) => {
  const [open, setOpen] = useOrderCollapsible();

  return (
    <div className="@container flex h-full min-h-0 flex-col">
      <div className={receipt ? 'shrink-0 border-b px-3 py-2' : 'p-3 pb-2'}>
        <BuyerPicker />
      </div>
      <Cart />
      <Collapsible className="flex-none" open={open} onOpenChange={setOpen}>
        <DeliveryInputs />
        {/* A toast comes up over it, never over the way to be paid. */}
        <div data-save-bar className="grid grid-cols-2 gap-2 border-t bg-background p-3">
          <TotalAmount receipt={receipt} />
          <ChooseType />
          <BuyAction />
        </div>
      </Collapsible>
    </div>
  );
};
