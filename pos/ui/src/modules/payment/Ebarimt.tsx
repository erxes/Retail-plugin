import { IconPrinter } from '@tabler/icons-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Button, Dialog, Spinner, toast } from 'erxes-ui';
import { useAtomValue, useSetAtom } from 'jotai';
import { useEffect, useState } from 'react';
import { useActiveOrder } from '@/hooks/useActiveOrder';
import { useConfig } from '@/hooks/useConfig';
import { orpc, refreshOrders } from '@/lib/orpc';
import type { BillType as Bill } from '@/lib/types';
import { PrintReceipt } from '@/modules/receipt/Receipt';
import { buyerAtom, setInitialAtom } from '@/store/order.store';
import { BillType } from './BillType';
import { useCompanyCheck } from './CheckRegister';
import { shortNumber } from '@/lib/utils';

const useSettle = (onSettled: (id: string) => void) => {
  const queryClient = useQueryClient();

  return useMutation(
    orpc.orders.settle.mutationOptions({
      onSuccess: async (paid) => {
        await refreshOrders(queryClient);

        const issued = await queryClient.query(
          orpc.receipts.ofOrder.queryOptions({ input: { orderId: paid.id } }),
        );

        const failed = issued.find((receipt) => receipt.status === 'failed');

        if (failed) {
          toast({
            variant: 'warning',
            title: 'И-баримт гарсангүй',
            description: `${failed.error ? `${failed.error}. ` : ''}Түүхээс дахин илгээнэ үү.`,
          });
        } else {
          toast({
            variant: 'success',
            title: 'Төлбөр амжилттай төлөгдлөө',
            description: `Захиалга ${shortNumber(paid.number)}`,
          });
        }

        onSettled(paid.id);
      },
      onError: ({ message }) => toast({ variant: 'destructive', description: message }),
    }),
  );
};

const useBuyerCodes = () => {
  const buyer = useAtomValue(buyerAtom);

  return {
    companyCode:
      buyer?.kind === 'company' && /^\d{7,12}$/.test(buyer.code ?? '') ? buyer.code : null,
    consumerNo: buyer?.kind === 'customer' && /^\d{8}$/.test(buyer.code ?? '') ? buyer.code : null,
  };
};

const useReceiptPrint = () => {
  const { config } = useConfig();
  const setInitial = useSetAtom(setInitialAtom);
  const [printing, setPrinting] = useState<string | null>(null);

  const element = printing && (
    <PrintReceipt
      orderId={printing}
      kind="ebarimt"
      onDone={() => {
        setPrinting(null);
        setInitial(config.pos.allowTypes[0]);
      }}
    />
  );

  return { print: setPrinting, element };
};

export const Ebarimt = ({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) => {
  const { order, paidUp } = useActiveOrder();
  const { config } = useConfig();
  const { companyCode, consumerNo } = useBuyerCodes();
  const [billType, setBillType] = useState<NonNullable<Bill>>(companyCode ? 'company' : 'person');
  const check = useCompanyCheck(companyCode ?? null);
  const receipt = useReceiptPrint();
  const justPaid = paidUp && Boolean(order?.totalAmount);

  useEffect(() => {
    if (justPaid) onOpenChange(true);
  }, [justPaid, onOpenChange]);

  const settle = useSettle((id) => {
    onOpenChange(false);
    receipt.print(id);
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
    <Dialog open={open} onOpenChange={onOpenChange}>
      <Dialog.Trigger disabled={!paidUp} render={<Button size="lg" className="h-11 w-full" />}>
        Баримт хэвлэх
      </Dialog.Trigger>
      <Dialog.Content className="max-w-md">
        <Dialog.Header>
          <Dialog.Title>Төлбөрийн баримт авах</Dialog.Title>
          <Dialog.Description>Баримтын төрлөө сонгоно уу</Dialog.Description>
        </Dialog.Header>
        <BillType
          billType={billType}
          onBillType={setBillType}
          check={check}
          onInner={config.pos.issueEbarimt ? undefined : () => print('person')}
          innerLoading={settle.isPending}
        />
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
      </Dialog.Content>
      {receipt.element}
    </Dialog>
  );
};
