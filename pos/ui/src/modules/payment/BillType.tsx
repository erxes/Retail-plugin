import { IconBuilding, IconUser } from '@tabler/icons-react';
import { ChoiceboxGroup, Kbd } from 'erxes-ui';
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
}: {
  billType: NonNullable<Bill>;
  onBillType: (type: NonNullable<Bill>) => void;
  check: CompanyCheck;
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
              {kbd && (
                <Kbd variant="foreground" className="pointer-coarse:hidden">
                  {kbd}
                </Kbd>
              )}
            </span>
          </ChoiceboxGroup.Item>
        ))}
      </ChoiceboxGroup>
      {billType === 'company' && <CheckRegister check={check} />}
    </div>
  );
};
