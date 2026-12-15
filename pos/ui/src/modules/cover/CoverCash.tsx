import { IconCash, IconSum } from '@tabler/icons-react';
import { cn, PanelField, PanelSection } from 'erxes-ui';
import { formatNum } from '@/lib/money';
import { cashTotal, type Counting, NOTES } from './coverDetails';
import { AmountInput } from './coverUi';

export const CoverCash = ({
  counts,
  onCounts,
}: {
  counts: Counting['counts'];
  onCounts: (counts: Counting['counts']) => void;
}) => (
  <PanelSection title="Бэлэн мөнгө" nested>
    {NOTES.map((note) => {
      const count = counts[note] ?? 0;

      return (
        <PanelField key={note} icon={IconCash} label={formatNum(note)} cell={false}>
          <div className="flex min-w-0 items-center gap-3">
            <AmountInput
              whole
              label={`${formatNum(note)} дэвсгэртийн тоо`}
              value={count}
              onChange={(next) => onCounts({ ...counts, [note]: next })}
              className="min-w-0 flex-1"
            />
            <span
              className={cn(
                'w-24 flex-none truncate pr-2 text-right text-sm tabular-nums',
                count ? 'font-medium' : 'text-muted-foreground',
              )}
            >
              {formatNum(count * note)}
            </span>
          </div>
        </PanelField>
      );
    })}
    <PanelField icon={IconSum} label="Нийт тоолсон">
      <span className="block px-2 text-right font-semibold tabular-nums">
        {formatNum(cashTotal(counts))}
      </span>
    </PanelField>
  </PanelSection>
);
