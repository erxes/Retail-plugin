import { IconX } from '@tabler/icons-react';
import { Button, Dialog } from 'erxes-ui';

/** The X in a dialog's corner: a touch screen has no Escape. */
export const DialogClose = () => (
  <Dialog.Close
    render={
      <Button
        variant="ghost"
        size="icon"
        tone="muted"
        aria-label="Хаах"
        className="absolute top-2 right-2"
      />
    }
  >
    <IconX />
  </Dialog.Close>
);
