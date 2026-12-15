import { Button, Dialog, toast } from 'erxes-ui';
import { useSetAtom } from 'jotai';
import { useState } from 'react';
import { posIdAtom } from '@/store/session.store';
import { INIT_HINT, TokenForm } from './configsFetch';

export const AddPos = ({ className }: { className?: string }) => {
  const [open, setOpen] = useState(false);
  const setPosId = useSetAtom(posIdAtom);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Dialog.Trigger
        render={<Button type="button" variant="ghost" tone="muted" className={className} />}
      >
        Add POS
      </Dialog.Trigger>
      <Dialog.Content className="max-w-sm">
        <Dialog.Header>
          <Dialog.Title>Add POS</Dialog.Title>
          <Dialog.Description>{INIT_HINT}</Dialog.Description>
        </Dialog.Header>
        <TokenForm
          onAdded={(pos) => {
            setPosId(pos.id);
            setOpen(false);
            toast({ variant: 'success', description: `${pos.name} added` });
          }}
        />
      </Dialog.Content>
    </Dialog>
  );
};
