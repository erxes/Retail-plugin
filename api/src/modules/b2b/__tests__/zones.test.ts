import { describe, expect, it } from 'vite-plus/test';
import { PERMISSIONS } from '#/permissions.ts';
import { PERMISSION_SETS } from '#/roles.ts';
import { clientAs } from '#/test/member.ts';

const setOf = (key: string) => [
  ...(PERMISSION_SETS.find((set) => set.key === key)?.permissions ?? []),
];

describe('distribution zones', () => {
  it('are read by the reps, keepers, managers and drivers who work them, and vehicles by the warehouse', async () => {
    const orgId = 'org-zone-readers';

    const zone = await clientAs(orgId).zones.create({
      code: 'ТӨВ',
      name: 'Төв бүс',
      deliveryDays: [5, 1, 3],
    });

    for (const key of ['sales_rep', 'brand_rep', 'warehouse_manager', 'gate_keeper', 'driver']) {
      const member = clientAs(orgId, setOf(key), `${key}-1`);

      await expect(member.zones.list({})).resolves.toMatchObject({
        items: [{ id: zone.id, name: 'Төв бүс', deliveryDays: [1, 3, 5] }],
      });
      await expect(member.zones.get({ id: zone.id })).resolves.toMatchObject({ code: 'ТӨВ' });
    }

    for (const key of ['warehouse_manager', 'gate_keeper', 'driver']) {
      await expect(clientAs(orgId, setOf(key), `${key}-1`).vehicles.list({})).resolves.toEqual({
        items: [],
      });
    }

    await expect(clientAs(orgId, [PERMISSIONS.productView]).zones.list({})).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
  });
});
