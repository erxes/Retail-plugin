import type { Icon } from '@tabler/icons-react';
import { Button, Combobox, Popover } from 'erxes-ui';
import { type ReactNode, useState } from 'react';

/** What a line goes with, to pick another in place; the picker is told how to close itself. */
export const PickInLine = ({
  shown,
  renderPicker,
}: {
  shown: ReactNode;
  renderPicker: (close: () => void) => ReactNode;
}) => {
  const [open, setOpen] = useState(false);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Popover.Trigger render={<Button variant="ghost" size="sm" className="max-w-full" />}>
        {shown}
      </Popover.Trigger>
      <Combobox.Content>{renderPicker(() => setOpen(false))}</Combobox.Content>
    </Popover>
  );
};

/** Something still to pick: a list nobody keeps, a store nobody supplies. */
export const StillToPick = ({ icon: WhatIcon, words }: { icon: Icon; words: string }) => (
  <span className="flex min-w-0 items-center gap-1.5 text-warning-text">
    <WhatIcon className="size-4 shrink-0" />
    <span className="truncate">{words}</span>
  </span>
);
