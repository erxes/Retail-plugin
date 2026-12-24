import { IconArrowLeft, IconCircleCheck, IconPrinter } from '@tabler/icons-react';
import { Button, Dialog, ScrollArea } from 'erxes-ui';
import { useAtom } from 'jotai';
import { useState } from 'react';
import { useActiveOrder } from '@/hooks/useActiveOrder';
import { useConfig } from '@/hooks/useConfig';
import { checkoutDialogOpenAtom, currentPaymentTypeAtom } from '@/store/ui.store';
import { ChangeDue } from './ChangeDue';
import { CodeEntry } from './CodeEntry';
import { GatewayEntry } from './GatewayEntry';
import { CODE_TERM, GATEWAY_PREFIX, paymentLabel } from './labels';
import { PaymentDetail } from './PaymentDetail';
import { PaymentEntry } from './PaymentEntry';
import { SelectPaymentType } from './SelectPaymentType';

const EntryOf = ({ type }: { type: string }) => {
  if (type.startsWith(GATEWAY_PREFIX)) {
    return <GatewayEntry gatewayId={type.slice(GATEWAY_PREFIX.length)} />;
  }

  return type === CODE_TERM ? <CodeEntry /> : <PaymentEntry />;
};

const hintOf = (term: string | null) => {
  if (!term) return 'Төлбөрийн нөхцөлөө сонгоно уу';

  return term === CODE_TERM ? 'Кодыг уншуулах эсвэл бичнэ үү' : 'Төлөх дүнгээ оруулна уу';
};

const Paid = ({ orderId, onPrint }: { orderId: string | undefined; onPrint: () => void }) => (
  <div className="flex flex-col items-center gap-3 py-10 text-center">
    <ChangeDue orderId={orderId} />
    <span className="flex size-14 items-center justify-center rounded-full bg-success/10 text-success-text">
      <IconCircleCheck className="size-7" />
    </span>
    <div>
      <p className="text-base font-semibold">Төлбөр бүрэн төлөгдлөө</p>
      <p className="mt-1 text-sm text-muted-foreground">Баримтаа хэвлэж захиалгаа дуусгана уу</p>
    </div>
    <Button size="lg" className="mt-2 h-11" onClick={onPrint}>
      <IconPrinter />
      Баримт хэвлэх
    </Button>
  </div>
);

const PaymentSection = ({
  orderId,
  isPaid,
  onPrint,
}: {
  orderId: string | undefined;
  isPaid: boolean;
  onPrint: () => void;
}) => {
  const [type, setType] = useAtom(currentPaymentTypeAtom);
  const { config } = useConfig();
  const term = isPaid ? null : type;

  return (
    <section className="flex min-w-0 flex-auto flex-col md:overflow-hidden">
      <header className="flex h-16 flex-none items-center gap-3 border-b px-6 max-md:px-4 snug:h-12">
        {term && (
          <Button
            variant="ghost"
            size="icon"
            className="-ml-2"
            aria-label="Буцах"
            onClick={() => setType(null)}
          >
            <IconArrowLeft />
          </Button>
        )}
        <div className="flex min-w-0 flex-col gap-1">
          <Dialog.Title className="truncate">
            {term ? paymentLabel(config, term) : 'Төлбөр төлөх'}
          </Dialog.Title>
          <Dialog.Description className="truncate">
            {isPaid ? 'Төлбөр төлөгдсөн' : hintOf(term)}
          </Dialog.Description>
        </div>
      </header>
      <ScrollArea className="md:min-h-0 md:flex-1" fitWidth>
        <div className="p-6 max-md:p-4 snug:p-4">
          {isPaid ? (
            <Paid orderId={orderId} onPrint={onPrint} />
          ) : term ? (
            <EntryOf key={term} type={term} />
          ) : (
            <SelectPaymentType />
          )}
        </div>
      </ScrollArea>
    </section>
  );
};

export const CheckoutDialog = () => {
  const [open, setOpen] = useAtom(checkoutDialogOpenAtom);
  const [ebarimtOpen, setEbarimtOpen] = useState(false);
  const { order, paidUp } = useActiveOrder();

  return (
    // Not by a press beside it: that is how the second of two quick presses on the way here lands.
    <Dialog open={open} onOpenChange={setOpen} disablePointerDismissal>
      <Dialog.Content
        variant="bare"
        className="h-155 max-h-[calc(100dvh-2rem)] w-240 max-w-[calc(100vw-2rem)] overflow-visible"
      >
        <div className="flex size-full flex-col overflow-y-auto rounded-lg border bg-background shadow-lg md:flex-row md:overflow-hidden">
          <PaymentSection
            orderId={order?.id}
            isPaid={paidUp}
            onPrint={() => setEbarimtOpen(true)}
          />
          <aside className="flex flex-none flex-col border-t bg-muted md:w-80 md:border-t-0 md:border-l">
            <PaymentDetail ebarimtOpen={ebarimtOpen} onEbarimtOpen={setEbarimtOpen} />
          </aside>
        </div>
      </Dialog.Content>
    </Dialog>
  );
};
