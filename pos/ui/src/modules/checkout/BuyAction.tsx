import { IconChevronDown, IconCircleCheck, IconPrinter } from '@tabler/icons-react';
import { Button, DropdownMenu, Spinner, toast } from 'erxes-ui';
import { useAtomValue, useSetAtom } from 'jotai';
import { useState } from 'react';
import { useActiveOrder } from '@/hooks/useActiveOrder';
import { useCartPrices } from '@/hooks/useCartPrices';
import { useConfig } from '@/hooks/useConfig';
import { useSaveOrder } from '@/hooks/useSaveOrder';
import { formatMoney } from '@/lib/money';
import { PrintReceipt } from '@/modules/receipt/Receipt';
import { cartAtom, cartChangedAtom } from '@/store/cart.store';
import { setInitialAtom } from '@/store/order.store';
import { checkoutDialogOpenAtom, currentPaymentTypeAtom } from '@/store/ui.store';
import { SettingsTrigger } from './SettingsTrigger';
import { shortNumber } from '@/lib/utils';

const OrderButton = ({
  loading,
  disabled,
  onOrder,
  onBill,
}: {
  loading: boolean;
  disabled: boolean;
  onOrder: () => void;
  onBill: () => void;
}) => (
  <div className="flex flex-none items-center gap-px">
    <Button variant="outline" className="h-9" disabled={disabled} onClick={onOrder}>
      {loading && <Spinner size="sm" />}
      Хадгалах
    </Button>
    <DropdownMenu>
      <DropdownMenu.Trigger
        disabled={disabled}
        render={
          <Button
            variant="outline"
            size="icon"
            tone="muted"
            aria-label="Захиалгын сонголт"
            className="h-9 w-8"
          />
        }
      >
        <IconChevronDown />
      </DropdownMenu.Trigger>
      <DropdownMenu.Content align="end">
        <DropdownMenu.Item onClick={onOrder}>
          <IconCircleCheck />
          Хадгалах
        </DropdownMenu.Item>
        <DropdownMenu.Item onClick={onBill}>
          <IconPrinter />
          Түр баримт хэвлэх
        </DropdownMenu.Item>
      </DropdownMenu.Content>
    </DropdownMenu>
  </div>
);

export const BuyAction = () => {
  const [printing, setPrinting] = useState<string | null>(null);
  const cart = useAtomValue(cartAtom);
  const changed = useAtomValue(cartChangedAtom);
  const { order } = useActiveOrder();
  const setDialogOpen = useSetAtom(checkoutDialogOpenAtom);
  const setPaymentType = useSetAtom(currentPaymentTypeAtom);

  const openPayment = () => {
    setPaymentType(null);
    setDialogOpen(true);
  };

  const setInitial = useSetAtom(setInitialAtom);
  const { config, currency } = useConfig();
  const { total } = useCartPrices();

  const { save, loading, button } = useSaveOrder((saved, pressed) => {
    if (pressed === 'pay') openPayment();

    if (pressed === 'customer') setPrinting(saved.id);

    if (pressed === 'order') {
      setInitial(config.pos.allowTypes[0]);
      toast({
        variant: 'success',
        description: `${shortNumber(saved.number)} захиалга хадгалагдлаа`,
      });
    }
  });

  const disabled = loading || !cart.length;

  return (
    <div className="col-span-2 flex items-center gap-2">
      <SettingsTrigger />
      <OrderButton
        loading={loading && button !== 'pay'}
        disabled={disabled}
        onOrder={() => save('order')}
        onBill={() => save('customer')}
      />
      <Button
        size="lg"
        className="h-9 min-w-0 flex-1 justify-between"
        disabled={disabled}
        onClick={() => (order && !changed ? openPayment() : save('pay'))}
      >
        <span className="flex min-w-0 items-center gap-2">
          {loading && button === 'pay' && <Spinner size="sm" />}
          <span className="truncate">Төлбөр төлөх</span>
        </span>
        <span className="flex-none tabular-nums">{formatMoney(total, currency)}</span>
      </Button>
      {printing && (
        <PrintReceipt orderId={printing} kind="customer" onDone={() => setPrinting(null)} />
      )}
    </div>
  );
};
