import { IconBuilding, IconReceipt, IconUser } from '@tabler/icons-react';
import { Button, ChoiceboxGroup, Kbd, Spinner } from 'erxes-ui';
import { useHotkey } from '@/hooks/useHotkey';
import type { BillType as Bill } from '@/lib/types';
import { CheckRegister, type CompanyCheck } from './CheckRegister';

type Chosen = NonNullable<Bill>;

const isChosen = (value: string): value is Chosen => value === 'person' || value === 'company';

const OPTIONS = [
  { value: 'person', label: 'Хувь хүн', Icon: IconUser, kbd: null },
  { value: 'company', label: 'Байгууллага', Icon: IconBuilding, kbd: 'F10' },
] as const;

export const BillType = ({
  billType,
  onBillType,
  check,
  onInner,
  innerLoading,
}: {
  billType: NonNullable<Bill>;
  onBillType: (type: NonNullable<Bill>) => void;
  check: CompanyCheck;
  onInner?: () => void;
  innerLoading: boolean;
}) => {
  useHotkey('F10', () => onBillType('company'));

  return (
    <div className="flex flex-col gap-4">
      <ChoiceboxGroup
        direction="row"
        aria-label="Баримтын төрөл"
        value={billType}
        onValueChange={(value) => isChosen(value) && onBillType(value)}
      >
        {OPTIONS.map(({ value, label, Icon, kbd }) => (
          <ChoiceboxGroup.Item key={value} value={value}>
            <span className="flex items-center gap-3">
              <Icon className="size-4 flex-none" />
              <span className="flex-auto">{label}</span>
              {kbd && <Kbd variant="foreground">{kbd}</Kbd>}
            </span>
          </ChoiceboxGroup.Item>
        ))}
      </ChoiceboxGroup>
      {billType === 'company' && <CheckRegister check={check} />}
      {onInner && (
        <Button
          variant="outline"
          size="lg"
          className="h-10 w-full"
          disabled={innerLoading}
          onClick={onInner}
        >
          {innerLoading ? <Spinner size="sm" /> : <IconReceipt />}
          Түр баримт хэвлэх
        </Button>
      )}
    </div>
  );
};
