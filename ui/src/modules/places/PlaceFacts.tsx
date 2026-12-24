import { IconMapPin, IconTruck, IconUsersGroup } from '@tabler/icons-react';
import { PanelField, PanelSection } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { type Place, usePlace } from './usePlaces.ts';
import { useWhere } from './useWhere.ts';

/** A place as who may not change it reads it: where it is, whose stock it keeps, who supplies it. */
export const PlaceFacts = ({ place }: { place: Place }) => {
  const { t } = useTranslation('retail');
  const where = useWhere();
  const source = usePlace(place.sourceBranchId ?? '').data;

  const facts = [
    { icon: IconMapPin, label: t('address', 'Address'), value: where(place) },
    { icon: IconUsersGroup, label: t('department', 'Department'), value: place.departmentName },
    { icon: IconTruck, label: t('gets-goods-from', 'Gets goods from'), value: source?.name },
  ];

  return (
    <PanelSection title={t('place', 'Place')} nested>
      {facts.map(({ icon, label, value }) => (
        <PanelField key={label} icon={icon} label={label}>
          <span className="px-2 text-xs">{value || '—'}</span>
        </PanelField>
      ))}
    </PanelSection>
  );
};
