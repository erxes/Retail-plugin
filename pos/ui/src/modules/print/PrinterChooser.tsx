import {
  type Icon,
  IconAppWindow,
  IconNetwork,
  IconPrinter,
  IconRefresh,
} from '@tabler/icons-react';
import { Button, Dialog, Label, Spinner } from 'erxes-ui';
import { useSetAtom } from 'jotai';
import { type ReactNode, useId, useRef, useState } from 'react';
import type { TillApp } from '@/device/tillApp';
import { OWN_WAY, printerAtom } from '@/store/device.store';
import { NetworkPrinterForm } from './NetworkPrinterForm';
import { PAPER_HINT, PaperTabs } from './PaperTabs';
import { NETWORK_PRINTER, printingOn, usePrinters } from './printers';

const Choice = ({
  icon: ChoiceIcon,
  expanded,
  onPick,
  children,
}: {
  icon: Icon;
  expanded?: boolean;
  onPick: () => void;
  children: ReactNode;
}) => (
  <Button
    variant="outline"
    size="lg"
    className="h-auto min-h-11 w-full justify-start py-2 text-left whitespace-normal"
    aria-expanded={expanded}
    onClick={onPick}
  >
    <ChoiceIcon className="text-muted-foreground" />
    <span className="min-w-0 wrap-anywhere">{children}</span>
  </Button>
);

/** One on the store's network: its address is typed under it. */
const NetworkChoice = () => {
  const setPrinter = useSetAtom(printerAtom);
  const [asked, setAsked] = useState(false);
  const id = useId();

  return (
    <>
      <Choice icon={IconNetwork} expanded={asked} onPick={() => setAsked(!asked)}>
        {NETWORK_PRINTER}
      </Choice>
      {asked && (
        <div className="flex flex-col gap-1.5 pb-1">
          <Label htmlFor={id} variant="plain">
            Принтерийн IP хаяг
          </Label>
          <NetworkPrinterForm id={id} submitLabel="Хэвлэх" onFound={setPrinter} />
        </div>
      )}
    </>
  );
};

/**
 * Asks what to print on, the first time a device with no printer of its own prints. The pick is kept
 * (`printerAtom`), and what waits prints on it. Closed, it prints nothing.
 */
export const PrinterChooser = ({ app, onClose }: { app: TillApp; onClose: () => void }) => {
  const setPrinter = useSetAtom(printerAtom);
  const { data: printers = [], isFetching, refetch } = usePrinters(app);
  const { ownWay, hint, finds } = printingOn(app);
  const popup = useRef<HTMLDivElement>(null);

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      {/* Not on a button: a scanner ends each code with Enter. */}
      <Dialog.Content ref={popup} initialFocus={popup} className="max-w-md">
        <Dialog.Header>
          <Dialog.Title>Аль принтер дээр хэвлэх вэ?</Dialog.Title>
          <Dialog.Description>
            Нэг удаа сонгоно. Дараа нь «Тохиргоо › Төхөөрөмж» хэсгээс сольж болно.
          </Dialog.Description>
        </Dialog.Header>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-40 flex-1">
            <p className="text-sm font-medium">Цаасны өргөн</p>
            <p className="text-xs text-muted-foreground">{PAPER_HINT}</p>
          </div>
          <PaperTabs />
        </div>
        <div className="flex flex-col gap-2">
          {printers.map((one) => (
            <Choice key={one.id} icon={IconPrinter} onPick={() => setPrinter(one)}>
              {one.name}
            </Choice>
          ))}
          <NetworkChoice />
          <Choice icon={IconAppWindow} onPick={() => setPrinter(OWN_WAY)}>
            {ownWay}
          </Choice>
        </div>
        <div className="flex items-start gap-3">
          <p className="min-w-0 flex-1 text-xs text-muted-foreground">{hint}</p>
          {finds && (
            <Button
              variant="outline"
              className="flex-none"
              disabled={isFetching}
              onClick={() => void refetch()}
            >
              {isFetching ? <Spinner size="sm" /> : <IconRefresh />}
              Дахин хайх
            </Button>
          )}
        </div>
        <Dialog.Footer>
          <Dialog.Close render={<Button variant="outline" size="lg" />}>
            Одоо хэвлэхгүй
          </Dialog.Close>
        </Dialog.Footer>
      </Dialog.Content>
    </Dialog>
  );
};
