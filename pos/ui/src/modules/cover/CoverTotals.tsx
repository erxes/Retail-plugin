import { IconCalculator, IconCash, IconCreditCard, IconScale, IconSum } from '@tabler/icons-react';
import { PanelField, PanelSection } from 'erxes-ui';
import { formatNum } from '@/lib/money';
import type { PaymentRow } from './coverDetails';
import { Difference } from './coverUi';

export const CoverTotals = ({ rows }: { rows: PaymentRow[] }) => {
  const system = rows.reduce((sum, row) => sum + row.system, 0);
  const counted = rows.reduce((sum, row) => sum + row.counted, 0);

  return (
    <>
      <PanelSection title="Нийт" nested>
        <PanelField icon={IconSum} label="Систем">
          <span className="block px-2 text-right tabular-nums">{formatNum(system)}</span>
        </PanelField>
        <PanelField icon={IconCalculator} label="Тоолсон">
          <span className="block px-2 text-right tabular-nums">{formatNum(counted)}</span>
        </PanelField>
        <PanelField icon={IconScale} label="Зөрүү">
          <span className="block px-2 text-right">
            <Difference value={system - counted} />
          </span>
        </PanelField>
      </PanelSection>
      <PanelSection title="Төлбөр бүрээр" nested>
        {rows.map((row) => (
          <PanelField
            key={row.type}
            icon={row.type === 'cash' ? IconCash : IconCreditCard}
            label={row.title}
          >
            <span className="flex w-full items-baseline justify-end gap-3 px-2">
              <span className="truncate tabular-nums text-muted-foreground">
                {formatNum(row.counted)} / {formatNum(row.system)}
              </span>
              <span className="w-24 flex-none text-right">
                <Difference
                  value={row.system - row.counted}
                  pending={!row.counted && Boolean(row.system)}
                />
              </span>
            </span>
          </PanelField>
        ))}
      </PanelSection>
    </>
  );
};
