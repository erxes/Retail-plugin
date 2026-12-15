import { IconAdjustmentsHorizontal } from '@tabler/icons-react';
import { Button, Collapsible } from 'erxes-ui';

export const SettingsTrigger = () => (
  <Collapsible.Trigger
    render={
      <Button
        variant="outline"
        size="icon"
        tone="muted"
        aria-label="Нэмэлт мэдээлэл"
        className="size-9 flex-none"
      />
    }
  >
    <IconAdjustmentsHorizontal />
  </Collapsible.Trigger>
);
