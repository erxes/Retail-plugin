import { IconBuildingStore } from '@tabler/icons-react';
import { Combobox, Command, Label, Popover } from 'erxes-ui';
import { useAtomValue, useSetAtom } from 'jotai';
import { useId, useState } from 'react';
import { configsAtom, currentPosIdAtom } from '@/store/config.store';
import { posIdAtom } from '@/store/session.store';

const PosList = ({ posId, onSelect }: { posId: string | null; onSelect: (id: string) => void }) => {
  const configs = useAtomValue(configsAtom) ?? [];

  return (
    <Command label="Select a point of sale">
      <Command.Input placeholder="Search points of sale..." />
      <Command.List>
        <Command.Empty>No points of sale found.</Command.Empty>
        <Command.Group>
          {configs.map((conf) => (
            <Command.Item
              key={conf.id}
              value={conf.id}
              keywords={[conf.name]}
              onSelect={() => onSelect(conf.id)}
            >
              {conf.name}
              <Combobox.Check checked={conf.id === posId} />
            </Command.Item>
          ))}
        </Command.Group>
      </Command.List>
    </Command>
  );
};

export const ChooseConfig = () => {
  const [open, setOpen] = useState(false);
  const id = useId();
  const configs = useAtomValue(configsAtom) ?? [];
  const posId = useAtomValue(currentPosIdAtom);
  const setPosId = useSetAtom(posIdAtom);

  const selectedName =
    configs.find((conf) => conf.id === posId)?.name.trim() || (posId ? 'POS' : undefined);

  const handleChange = (next: string) => {
    setOpen(false);

    if (next !== posId) setPosId(next);
  };

  return (
    <div className="grid gap-2">
      <Label htmlFor={id} variant="plain">
        Point of sale
      </Label>
      {configs.length === 1 && posId ? (
        <div
          id={id}
          className="flex h-7 items-center gap-2 rounded bg-muted px-3 text-sm [&>svg]:size-4 [&>svg]:shrink-0 [&>svg]:text-muted-foreground"
        >
          <IconBuildingStore aria-hidden />
          <span className="min-w-0 truncate">{selectedName}</span>
        </div>
      ) : (
        <Popover open={open} onOpenChange={setOpen}>
          <Combobox.Trigger id={id}>
            <IconBuildingStore aria-hidden className="size-4 text-muted-foreground" />
            <Combobox.Value value={selectedName} placeholder="Select point of sale" />
          </Combobox.Trigger>
          <Combobox.Content>
            <PosList posId={posId} onSelect={handleChange} />
          </Combobox.Content>
        </Popover>
      )}
    </div>
  );
};
