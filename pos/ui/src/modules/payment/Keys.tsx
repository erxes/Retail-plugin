import { IconBackspace } from '@tabler/icons-react';
import { Button } from 'erxes-ui';

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', 'CE', 'C'];

const LABELS: Record<string, string> = { C: 'Бүгдийг арилгах', CE: 'Сүүлийн цифрийг арилгах' };

const press = (value: string, key: string) => {
  if (key === 'C') return '';

  if (key === 'CE') return value.slice(0, -1);

  return `${value}${key}`.replace(/^0+(?=\d)/, '');
};

export const Keys = ({ value, onChange }: { value: string; onChange: (value: string) => void }) => (
  <div className="grid grid-cols-3 gap-2 snug:gap-1.5">
    {KEYS.map((key) => (
      <Button
        key={key}
        variant="outline"
        size="lg"
        tone={key === 'C' || key === 'CE' ? 'muted' : 'default'}
        aria-label={LABELS[key] ?? key}
        className="h-12 w-full snug:h-10"
        onClick={() => onChange(press(value, key))}
      >
        {key === 'CE' ? <IconBackspace /> : <span className="text-lg tabular-nums">{key}</span>}
      </Button>
    ))}
  </div>
);
