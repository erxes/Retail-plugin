import { Button, Input } from 'erxes-ui';
import { useState } from 'react';
import type { Printer } from '@/device/tillApp';
import { networkPrinter } from './networkPrinter';

/** The address of a printer on the store's network, given on once it is a whole one. */
export const NetworkPrinterForm = ({
  id,
  kept = '',
  submitLabel,
  onFound,
}: {
  /** The input's, for its label. */
  id: string;
  /** The address of the printer picked now. */
  kept?: string;
  submitLabel: string;
  onFound: (printer: Printer) => void;
}) => {
  const [typed, setTyped] = useState(kept);
  const [wrong, setWrong] = useState(false);

  const submit = () => {
    const found = networkPrinter(typed);

    setWrong(!found);

    if (found) onFound(found);
  };

  return (
    <form
      className="flex max-w-full flex-wrap items-center gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <Input
        id={id}
        className="w-36 flex-auto tabular-nums"
        placeholder="192.168.1.50"
        autoCapitalize="none"
        aria-invalid={wrong || undefined}
        value={typed}
        onChange={(event) => {
          setTyped(event.target.value);
          setWrong(false);
        }}
      />
      <Button type="submit" variant="outline" disabled={typed.trim() === kept && kept !== ''}>
        {submitLabel}
      </Button>
      {wrong && (
        <p role="alert" className="w-full text-xs text-destructive-text">
          IP хаяг буруу байна. Жишээ нь: 192.168.1.50
        </p>
      )}
    </form>
  );
};
