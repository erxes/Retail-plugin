import { IconPrinter, IconRefresh } from '@tabler/icons-react';
import { Button, Form, Select, Spinner } from 'erxes-ui';
import { useAtom, useAtomValue } from 'jotai';
import { useId, useState } from 'react';
import { isTablet, type TillApp } from '@/device/tillApp';
import { isNetworkPrinter } from '@/modules/print/networkPrinter';
import { NetworkPrinterForm } from '@/modules/print/NetworkPrinterForm';
import { PAPER_HINT, PaperTabs } from '@/modules/print/PaperTabs';
import { NETWORK_PRINTER, printingOn, usePrinters } from '@/modules/print/printers';
import { TestPaper } from '@/modules/print/TestPaper';
import { usePrint } from '@/modules/print/usePrint';
import { OWN_WAY, printerAtom } from '@/store/device.store';
import { printJobsAtom } from '@/store/print.store';
import { SettingsRow, SettingsRows } from './SettingsRow';

/** The picker's choice whose printer is an address still to be typed. */
const NETWORK = 'network';

/** What is picked, and how to pick another. On a tablet nothing is until someone does. */
const usePicked = (app: TillApp) => {
  const [printer, setPrinter] = useAtom(printerAtom);
  const [asksAddress, setAsksAddress] = useState(false);
  const ownWay = printer === OWN_WAY || (printer === null && !isTablet(app.platform));
  const known = printer === OWN_WAY ? null : printer;
  const network = known && isNetworkPrinter(known) ? known : null;

  return {
    setPrinter,
    setAsksAddress,
    /** One the device found, or did once. */
    found: network ? null : known,
    network,
    choice: asksAddress || network ? NETWORK : (known?.id ?? (ownWay ? OWN_WAY : '')),
  };
};

type Picked = ReturnType<typeof usePicked>;

const PrinterPicker = ({ app, picked }: { app: TillApp; picked: Picked }) => {
  const { data: printers = [], isFetching, refetch } = usePrinters(app);
  const { found, choice, setPrinter, setAsksAddress } = picked;
  const { ownWay, hint, finds } = printingOn(app);

  // One picked before and not found now, switched off maybe, stays the one picked.
  const missing = found && !printers.some((one) => one.id === found.id) ? found : null;

  const choose = (next: string) => {
    setAsksAddress(next === NETWORK);

    if (next === OWN_WAY) setPrinter(OWN_WAY);

    const printer = printers.find((one) => one.id === next);

    if (printer) setPrinter(printer);
  };

  return (
    <SettingsRow
      title="Принтер"
      description={hint}
      control={
        <div className="flex max-w-full items-center gap-2">
          <Select value={choice} onValueChange={choose}>
            <Select.Trigger aria-label="Принтер" className="w-64 min-w-0 shrink">
              <Select.Value className="truncate" placeholder="Сонгоогүй" />
            </Select.Trigger>
            <Select.Content>
              <Select.Item value={OWN_WAY}>{ownWay}</Select.Item>
              {printers.map((one) => (
                <Select.Item key={one.id} value={one.id}>
                  {one.name}
                </Select.Item>
              ))}
              {missing && (
                <Select.Item
                  value={missing.id}
                >{`${missing.name} (одоо олдохгүй байна)`}</Select.Item>
              )}
              {isTablet(app.platform) && (
                <Select.Item value={NETWORK}>{NETWORK_PRINTER}</Select.Item>
              )}
            </Select.Content>
          </Select>
          {finds && (
            <Button
              variant="outline"
              size="icon"
              className="flex-none"
              aria-label="Принтер дахин хайх"
              title="Принтер дахин хайх"
              disabled={isFetching}
              onClick={() => void refetch()}
            >
              {isFetching ? <Spinner size="sm" /> : <IconRefresh />}
            </Button>
          )}
        </div>
      }
    />
  );
};

const NetworkAddress = ({ picked: { network, setPrinter } }: { picked: Picked }) => {
  const id = useId();

  return (
    <SettingsRow
      title="Принтерийн IP хаяг"
      description="Принтерийн өөрийнх нь хэвлэсэн тохиргооны хуудсан дээр байдаг"
      htmlFor={id}
      control={
        <NetworkPrinterForm
          id={id}
          kept={network?.name}
          submitLabel="Хадгалах"
          onFound={setPrinter}
        />
      }
    />
  );
};

const TestPrint = () => {
  const print = usePrint();
  const printing = useAtomValue(printJobsAtom).length > 0;

  return (
    <SettingsRow
      title="Туршиж хэвлэх"
      description="Монгол үсэг зөв, хоёр захын зураас бүтэн гарах ёстой"
      control={
        <Button variant="outline" disabled={printing} onClick={() => print(<TestPaper />)}>
          {printing ? <Spinner size="sm" /> : <IconPrinter />}
          Хэвлэх
        </Button>
      }
    />
  );
};

/** What this device prints its receipts on. */
export const PrinterSettings = ({ app }: { app: TillApp }) => {
  const picked = usePicked(app);

  return (
    <Form.Section title="Баримт хэвлэх" description="Зөвхөн энэ төхөөрөмжид хамаарна">
      <SettingsRows>
        <PrinterPicker app={app} picked={picked} />
        {picked.choice === NETWORK && <NetworkAddress picked={picked} />}
        <SettingsRow title="Цаасны өргөн" description={PAPER_HINT} control={<PaperTabs />} />
        <TestPrint />
      </SettingsRows>
    </Form.Section>
  );
};
