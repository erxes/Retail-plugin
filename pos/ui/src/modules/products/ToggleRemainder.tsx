import { Toggle } from 'erxes-ui';
import { useAtom } from 'jotai';
import { useConfig } from '@/hooks/useConfig';
import { toggleRemainderAtom } from '@/store/ui.store';

export const ToggleRemainder = () => {
  const { config } = useConfig();
  const [toggleRemainder, setToggleRemainder] = useAtom(toggleRemainderAtom);

  if (!config.pos.showRemainder) return null;

  return (
    <Toggle
      className="flex-none"
      title="Үлдэгдэлтэй бараа"
      pressed={toggleRemainder}
      onPressedChange={setToggleRemainder}
    >
      Үлд<span className="-ml-2 hidden sm:inline">эгдэлтэй</span>
    </Toggle>
  );
};
