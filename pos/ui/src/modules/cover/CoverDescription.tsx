import { IconAlertTriangle } from '@tabler/icons-react';
import { Alert, Button, Label, Textarea } from 'erxes-ui';
import type { TerminalFetch } from './useTerminalFetch';

const PendingTerminal = ({ terminal }: { terminal: TerminalFetch }) => {
  if (terminal.busy)
    return (
      <p role="status" className="text-xs text-muted-foreground">
        Терминалын хүсэлт боловсруулагдаж байна...
      </p>
    );

  if (!terminal.pending) return null;

  return (
    <Alert variant="warning" role="alert">
      <IconAlertTriangle />
      <Alert.Title>
        Терминалын үр дүн хадгалагдаж дуусаагүй. Дахин терминал дуудахгүйгээр хадгална уу.
      </Alert.Title>
      <Alert.Description>
        {!terminal.pending.response && (
          <p>
            Хүсэлт тасарсан тул терминал дээр хаалт хийгдсэн эсэхийг шалгана уу. Тасарсан хүсэлтийг
            тодорхойгүй үр дүнтэйгээр бүртгэнэ.
          </p>
        )}
        <Button size="sm" className="mt-2" onClick={terminal.retryPending}>
          {terminal.pending.response ? 'Үр дүнг дахин хадгалах' : 'Тасарсан хүсэлтийг бүртгэх'}
        </Button>
      </Alert.Description>
    </Alert>
  );
};

export const CoverDescription = ({
  value,
  onChange,
  disabled,
  terminal,
}: {
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
  terminal: TerminalFetch;
}) => (
  <div className="flex flex-col gap-1.5">
    <Label htmlFor="cover-description" variant="muted">
      Тэмдэглэл
    </Label>
    <div className="flex flex-col gap-3">
      <Textarea
        id="cover-description"
        variant="flat"
        className="min-h-20 resize-none"
        placeholder="Хаалттай холбоотой нэмэлт тайлбар"
        rows={3}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
      />
      <PendingTerminal terminal={terminal} />
    </div>
  </div>
);
