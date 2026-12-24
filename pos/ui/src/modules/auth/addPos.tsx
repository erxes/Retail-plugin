import { Button } from 'erxes-ui';
import { useSetAtom } from 'jotai';
import { connectAskAtom } from '@/store/connect.store';

export const AddPos = ({ className }: { className?: string }) => {
  const setAsk = useSetAtom(connectAskAtom);

  return (
    <Button
      type="button"
      variant="ghost"
      tone="muted"
      className={className}
      onClick={() => setAsk('add')}
    >
      Касс нэмэх
    </Button>
  );
};
