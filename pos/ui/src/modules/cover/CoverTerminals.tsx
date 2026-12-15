import { IconCloudDownload } from '@tabler/icons-react';
import { Button, Label, Spinner, Textarea } from 'erxes-ui';
import { useConfig } from '@/hooks/useConfig';
import type { Bank, Cover, CoverDetail } from '@/lib/types';
import { paymentLabel } from '@/modules/payment/labels';
import { CoverBlock } from './coverUi';
import { hasSettled, terminalNoteId } from './settled';
import type { TerminalFetch } from './useTerminalFetch';

const notesOf = (results: CoverDetail['terminalResults']) =>
  results
    .map((result) => `${result.createdAt}\n${result.response ?? 'Хариу хүлээгдэж байна'}`)
    .join('\n\n');

const BankTerminal = ({
  bank,
  cover,
  checked,
  locked,
  terminal,
}: {
  bank: Bank;
  cover: Cover;
  checked: boolean;
  locked: boolean;
  terminal: TerminalFetch;
}) => {
  const { config } = useConfig();
  const id = terminalNoteId(bank);
  const invalid = checked && !hasSettled(cover, bank);
  const results = cover.details.find((one) => one.paidType === bank)?.terminalResults ?? [];

  return (
    <CoverBlock
      title={paymentLabel(config, bank)}
      description="Терминалын өдрийн хаалт"
      action={
        <Button
          variant="outline"
          size="sm"
          disabled={locked || terminal.busy}
          onClick={() => terminal.fetchTerminal(bank)}
        >
          {terminal.busy ? <Spinner size="sm" /> : <IconCloudDownload />}
          Терминалаас татах
        </Button>
      }
    >
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={id} variant="muted">
          Терминалын тэмдэглэл <span className="text-destructive-text">*</span>
        </Label>
        <Textarea
          id={id}
          variant="flat"
          text="code"
          className="min-h-24"
          aria-required="true"
          aria-invalid={invalid}
          aria-describedby={invalid ? `${id}-error` : undefined}
          placeholder="Терминалаас хаалт татахад хариу энд харагдана"
          value={notesOf(results)}
          readOnly
          rows={5}
        />
        {invalid && (
          <p id={`${id}-error`} role="alert" className="text-xs font-medium text-destructive-text">
            Терминалаас хаалт татаж, тэмдэглэлийг бөглөнө үү.
          </p>
        )}
      </div>
    </CoverBlock>
  );
};

export const CoverTerminals = ({
  banks,
  ...props
}: {
  banks: Bank[];
  cover: Cover;
  checked: boolean;
  locked: boolean;
  terminal: TerminalFetch;
}) => banks.map((bank) => <BankTerminal key={bank} bank={bank} {...props} />);
