import { Select } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { useVehicles, vehicleLabel } from './useVehicles.ts';

const NONE = 'none';

/** Picks one of the vehicles in use (with `empty`, none); the one picked shows even when parked. */
export const VehicleSelect = ({
  id,
  value,
  onChange,
  empty,
}: {
  id?: string;
  value: string;
  onChange: (vehicleId: string) => void;
  empty?: string;
}) => {
  const { t } = useTranslation('retail');

  const vehicles = (useVehicles().data?.items ?? []).filter(
    (vehicle) => vehicle.active || vehicle.id === value,
  );

  const picked = vehicles.find((vehicle) => vehicle.id === value);

  return (
    <Select
      value={value || NONE}
      onValueChange={(next) => onChange(typeof next === 'string' && next !== NONE ? next : '')}
    >
      <Select.Trigger id={id} aria-label={t('vehicle', 'Vehicle')}>
        <Select.Value>
          {picked ? vehicleLabel(picked) : (empty ?? t('pick-vehicle', 'Pick a vehicle'))}
        </Select.Value>
      </Select.Trigger>
      <Select.Content>
        {empty && <Select.Item value={NONE}>{empty}</Select.Item>}
        {vehicles.map((vehicle) => (
          <Select.Item key={vehicle.id} value={vehicle.id}>
            {vehicleLabel(vehicle)}
          </Select.Item>
        ))}
      </Select.Content>
    </Select>
  );
};
