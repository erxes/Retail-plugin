import { unitQueries } from '@erxes/core-contract/client';
import { IconBuildingStore } from '@tabler/icons-react';
import { Select, useUnits } from 'erxes-ui';
import { useTranslation } from 'react-i18next';

export const ALL = 'all';

export const BranchPicker = ({
  value,
  onChange,
}: {
  value: string;
  onChange: (next: string) => void;
}) => {
  const { t } = useTranslation('retail');
  const { units } = useUnits(unitQueries, 'branch');
  const picked = units.find((unit) => unit.id === value);

  return (
    <Select value={value} onValueChange={(next) => onChange(typeof next === 'string' ? next : ALL)}>
      <Select.Trigger className="h-7 w-56" aria-label={t('branch', 'Branch')}>
        <IconBuildingStore className="size-4 text-muted-foreground" />
        <Select.Value>{picked?.name ?? t('all-branches', 'All branches')}</Select.Value>
      </Select.Trigger>
      <Select.Content>
        <Select.Item value={ALL}>{t('all-branches', 'All branches')}</Select.Item>
        {units.map((unit) => (
          <Select.Item key={unit.id} value={unit.id}>
            {unit.name}
          </Select.Item>
        ))}
      </Select.Content>
    </Select>
  );
};
