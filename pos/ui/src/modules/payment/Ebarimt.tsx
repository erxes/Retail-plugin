import { IconPrinter } from '@tabler/icons-react';
import { Button, Dialog, Spinner } from 'erxes-ui';
import { useAtomValue, useSetAtom } from 'jotai';
import { useEffect, useState } from 'react';
import { useActiveOrder } from '@/hooks/useActiveOrder';
import { useConfig } from '@/hooks/useConfig';
import type { BillType as Bill } from '@/lib/types';
import { usePrintReceipt } from '@/modules/receipt/Receipt';
import { DialogClose } from '@/modules/records/DialogClose';
import { buyerAtom, setInitialAtom } from '@/store/order.store';
import { BillType } from './BillType';
import { ChangeDue } from './ChangeDue';
import { useCompanyCheck } from './CheckRegister';
import { useSettle } from './useSettle';
import { VoucherRest } from './VoucherRest';

const useBuyerCodes = () => {
  const buyer = useAtomValue(buyerAtom);

  return {
    companyCode:
      buyer?.kind === 'company' && /^\d{7,12}$/.test(buyer.code ?? '') ? buyer.code : null,
    consumerNo: buyer?.kind === 'customer' && /^\d{8}$/.test(buyer.code ?? '') ? buyer.code : null,
  };
};

export const Ebarimt = ({
  open,
  onOpenChange,
  onRefused,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Why the sale can't be closed yet: the payments under this dialog need seeing to. */
  onRefused: (why: string) => void;
}) => {
  const { config } = useConfig();
  const { order, paidUp } = useActiveOrder();
  const setInitial = useSetAtom(setInitialAtom);
  const { companyCode, consumerNo } = useBuyerCodes();
  const [billType, setBillType] = useState<NonNullable<Bill>>(companyCode ? 'company' : 'person');
  const check = useCompanyCheck(companyCode ?? null);
  const printReceipt = usePrintReceipt();
  const justPaid = paidUp && Boolean(order?.totalAmount);

  useEffect(() => {
    if (justPaid) onOpenChange(true);
  }, [justPaid, onOpenChange]);

  // The next sale starts at once: the receipt prints on its own, however long that takes.
  const settle = useSettle({
    onSettled: (id) => {
      onOpenChange(false);
      printReceipt(id, 'ebarimt');
      setInitial(config.pos.allowTypes[0]);
    },
    onRefused: (why) => {
      onOpenChange(false);
      onRefused(why);
    },
  });

  if (!order) return null;

  const print = (type: NonNullable<Bill>) =>
    settle.mutate({
      id: order.id,
      billType: type,
      registerNumber: type === 'company' ? (check.company?.registerNumber ?? null) : null,
      companyName: type === 'company' ? (check.company?.name ?? null) : null,
      consumerNo: type === 'person' ? consumerNo : null,
    });

  return (
    <Dialog open={open} onOpenChange={onOpenChange} disablePointerDismissal>
      <Dialog.Trigger disabled={!paidUp} render={<Button size="lg" className="h-11 w-full" />}>
        Баримт хэвлэх
      </Dialog.Trigger>
      <Dialog.Content className="max-w-md">
        <Dialog.Header>
          <Dialog.Title>Төлбөрийн баримт авах</Dialog.Title>
          <Dialog.Description>Баримтын төрлөө сонгоно уу</Dialog.Description>
        </Dialog.Header>
        <ChangeDue orderId={order.id} />
        <VoucherRest order={order} />
        <BillType billType={billType} onBillType={setBillType} check={check} />
        <Dialog.Footer>
          <Button
            size="lg"
            className="h-11 w-full"
            disabled={settle.isPending || (billType === 'company' && !check.company)}
            onClick={() => print(billType)}
          >
            {settle.isPending ? <Spinner size="sm" /> : <IconPrinter />}
            Баримт хэвлэх
          </Button>
        </Dialog.Footer>
        <DialogClose />
      </Dialog.Content>
    </Dialog>
  );
};
