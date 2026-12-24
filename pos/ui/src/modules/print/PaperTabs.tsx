import { Tabs } from 'erxes-ui';
import { useAtom } from 'jotai';
import type { PaperWidth } from '@/device/tillApp';
import { paperAtom } from '@/store/device.store';

/** Where the paper's width is written, and which of the two a 57 mm roll is. */
export const PAPER_HINT = 'Цаасны хайрцаг, боодол дээр бичсэн байдаг (57 бол 58-ыг сонгоно)';

/** The papers by their tabs, whose values are text. */
const PAPERS = { '80': 80, '58': 58 } as const satisfies Record<string, PaperWidth>;

/** The width of the paper in this device's printer. */
export const PaperTabs = () => {
  const [paper, setPaper] = useAtom(paperAtom);

  return (
    <Tabs<keyof typeof PAPERS>
      value={paper === 58 ? '58' : '80'}
      onValueChange={(width) => setPaper(PAPERS[width])}
    >
      <Tabs.List variant="segment" aria-label="Цаасны өргөн">
        <Tabs.Trigger value="80" variant="segment">
          80 мм
        </Tabs.Trigger>
        <Tabs.Trigger value="58" variant="segment">
          58 мм
        </Tabs.Trigger>
      </Tabs.List>
    </Tabs>
  );
};
