import { Form, Input } from 'erxes-ui';
import { useAtom } from 'jotai';
import { scrollWidthAtom } from '@/store/ui.store';
import { SettingsRow, SettingsRows } from './SettingsRow';

const MAX_SCROLL_WIDTH = 48;

const ScrollerWidth = () => {
  const [width, setWidth] = useAtom(scrollWidthAtom);

  return (
    <SettingsRow
      title="Гүйлгэх зурвасын өргөн"
      description={`Жагсаалтын scroll-ийн өргөн, px (дээд тал нь ${MAX_SCROLL_WIDTH})`}
      htmlFor="scrollWidth"
      control={
        <Input
          id="scrollWidth"
          type="number"
          min={0}
          max={MAX_SCROLL_WIDTH}
          className="w-24"
          value={width}
          onChange={(event) =>
            setWidth(Math.min(MAX_SCROLL_WIDTH, Math.max(0, Number(event.target.value) || 0)))
          }
        />
      }
    />
  );
};

export const AppearanceSettings = () => (
  <Form.Section title="Дэлгэц" description="Жагсаалтын харагдац">
    <SettingsRows>
      <ScrollerWidth />
    </SettingsRows>
  </Form.Section>
);
