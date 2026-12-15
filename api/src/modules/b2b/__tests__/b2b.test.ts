import { describe, expect, it } from 'vite-plus/test';
import { PERMISSIONS } from '#/permissions.ts';
import { clientAs, companyIn } from '#/test/member.ts';

const all = (rules: unknown[]) => JSON.stringify({ match: 'all', rules });

const salesRep = (orgId: string) => clientAs(orgId, [PERMISSIONS.b2bView, PERMISSIONS.b2bManage]);

describe('distribution zones', () => {
  it('adds zones with unique codes, counts their stores and keeps one with stores', async () => {
    const manager = clientAs('org-zones');

    const zone = await manager.zones.create({
      code: 'СБД-1',
      name: 'Сүхбаатар 1-р бүс',
      driverId: 'user-driver',
    });

    expect(zone).toMatchObject({ code: 'СБД-1', storesTotal: 0, managerId: null });
    await expect(manager.zones.create({ code: 'СБД-1', name: 'Again' })).rejects.toMatchObject({
      code: 'CODE_TAKEN',
    });
    await expect(
      manager.zones.create({ code: 'СБД-9', name: 'No truck', vehicleId: 'no-such-vehicle' }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });

    const other = await manager.zones.create({ code: 'ХУД-2', name: 'Хан-Уул 2' });

    await expect(
      manager.zones.update({ id: other.id, code: 'СБД-1', name: 'Хан-Уул 2' }),
    ).rejects.toMatchObject({ code: 'CODE_TAKEN' });

    await manager.b2bStores.create({
      companyId: await companyIn(manager, 'Зонтой дэлгүүр'),
      zoneId: zone.id,
    });

    await expect(manager.zones.get({ id: zone.id })).resolves.toMatchObject({
      storesTotal: 1,
      storesActive: 0,
    });
    await expect(manager.zones.remove({ id: zone.id })).rejects.toMatchObject({
      code: 'HAS_STORES',
    });

    const codes = async (search: string) =>
      (await manager.zones.list({ search })).items.map(({ code }) => code);

    await expect(codes('XУД')).resolves.toEqual(['ХУД-2']);
    await expect(codes('Сүх')).resolves.toEqual(['СБД-1']);
    await expect(manager.zones.remove({ id: other.id })).resolves.toEqual({ id: other.id });
    await expect(clientAs('org-zones-other').zones.list({})).resolves.toEqual({ items: [] });
  });
});

describe('B2B stores', () => {
  it('takes an application, approves it with less credit than asked and blocks it', async () => {
    const rep = salesRep('org-stores');
    const controller = clientAs('org-stores');
    const nomin = await companyIn(controller, 'Номин Супермаркет', '5123456');

    await expect(rep.b2bStores.create({ companyId: 'no-such-company' })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });

    const applied = await rep.b2bStores.create({
      companyId: nomin,
      registerNumber: '5123456',
      address: 'СБД, 1-р хороо',
      requestedCreditLimit: 5_000_000,
      creditDays: 30,
      alcoholLicensed: true,
    });

    expect(applied).toMatchObject({
      status: 'pending',
      creditLimit: 0,
      requestedCreditLimit: 5_000_000,
      creditDays: 30,
      zoneCode: null,
    });
    await expect(rep.b2bStores.create({ companyId: nomin })).rejects.toMatchObject({
      code: 'HAS_ACCOUNT',
    });
    await expect(
      rep.b2bStores.approve({ id: applied.id, creditLimit: 1, creditDays: 14 }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(
      controller.b2bStores.approve({ id: applied.id, creditLimit: 1, creditDays: 20 }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(controller.dashboard.summary()).resolves.toMatchObject({ pendingStores: 1 });

    const approved = await controller.b2bStores.approve({
      id: applied.id,
      creditLimit: 3_000_000,
      creditDays: 14,
    });

    expect(approved).toMatchObject({
      status: 'active',
      creditLimit: 3_000_000,
      creditDays: 14,
      decidedBy: 'user-org-stores',
    });
    await expect(controller.dashboard.summary()).resolves.toMatchObject({ pendingStores: 0 });
    await expect(
      controller.b2bStores.reject({ id: applied.id, note: 'Too late' }),
    ).rejects.toMatchObject({ code: 'WRONG_STATUS' });
    await expect(rep.b2bStores.remove({ id: applied.id })).rejects.toMatchObject({
      code: 'DECIDED',
    });

    const blocked = await controller.b2bStores.block({ id: applied.id, note: '45 days overdue' });

    expect(blocked).toMatchObject({ status: 'blocked', note: '45 days overdue' });

    const active = await controller.b2bStores.list({
      filter: all([{ path: 'subject.status', op: 'in', value: ['active'] }]),
    });

    expect(active.items).toEqual([]);

    await companyIn(controller, 'Номин Холдинг');

    const found = async (search: string) =>
      (await controller.b2bStores.list({ search })).items.map(({ companyId }) => companyId);

    await expect(found('51234')).resolves.toEqual([nomin]);
    await expect(found('Номин')).resolves.toEqual([nomin]);
    await expect(found('супермаркет')).resolves.toEqual([nomin]);
    await expect(found('Минии дэлгүүр')).resolves.toEqual([]);
    await expect(clientAs('org-stores-other').b2bStores.list({})).resolves.toMatchObject({
      items: [],
    });
  });

  it('rejects an application with a reason, and lets it be deleted', async () => {
    const controller = clientAs('org-stores-reject');

    const applied = await controller.b2bStores.create({
      companyId: await companyIn(controller, 'Сансар 1'),
    });

    await expect(controller.b2bStores.reject({ id: applied.id, note: '' })).rejects.toMatchObject({
      code: 'BAD_REQUEST',
    });
    await expect(
      controller.b2bStores.reject({ id: applied.id, note: 'No licence' }),
    ).resolves.toMatchObject({ status: 'rejected', note: 'No licence' });
    await expect(controller.b2bStores.remove({ id: applied.id })).resolves.toEqual({
      id: applied.id,
    });
  });

  it('pauses credit during an audit: approves for cash, refuses a raise', async () => {
    const controller = clientAs('org-stores-audit');

    await expect(controller.settings.get({})).resolves.toMatchObject({
      requireTwoPartyReceipt: true,
      blockOverdueCredit: true,
      creditAuditMode: false,
    });

    const cash = await controller.b2bStores.create({
      companyId: await companyIn(controller, 'Бэлэн мөнгө'),
    });

    await controller.b2bStores.approve({ id: cash.id, creditLimit: 1_000_000, creditDays: 14 });
    await expect(
      controller.settings.set({
        requireTwoPartyReceipt: true,
        blockOverdueCredit: true,
        creditAuditMode: true,
      }),
    ).resolves.toMatchObject({ creditAuditMode: true, updatedBy: 'user-org-stores-audit' });

    await expect(
      controller.b2bStores.setCredit({ id: cash.id, creditLimit: 2_000_000, creditDays: 14 }),
    ).rejects.toMatchObject({ code: 'CREDIT_PAUSED' });
    await expect(
      controller.b2bStores.setCredit({ id: cash.id, creditLimit: 500_000, creditDays: 14 }),
    ).resolves.toMatchObject({ creditLimit: 500_000 });

    const next = await controller.b2bStores.create({
      companyId: await companyIn(controller, 'Дараагийн'),
    });

    await expect(
      controller.b2bStores.approve({ id: next.id, creditLimit: 1, creditDays: 0 }),
    ).rejects.toMatchObject({ code: 'CREDIT_PAUSED' });
    await expect(
      controller.b2bStores.approve({ id: next.id, creditLimit: 0, creditDays: 0 }),
    ).resolves.toMatchObject({ status: 'active' });
    await expect(
      salesRep('org-stores-audit').settings.set({
        requireTwoPartyReceipt: false,
        blockOverdueCredit: false,
        creditAuditMode: false,
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('shows the settings to whoever may change them or works by them', async () => {
    const settings = clientAs('org-settings-read', [PERMISSIONS.settingsManage]);

    await expect(settings.settings.set({ ebarimt: true })).resolves.toMatchObject({
      ebarimt: true,
    });
    await expect(settings.settings.get({})).resolves.toMatchObject({ ebarimt: true });
    await expect(
      clientAs('org-settings-read', [PERMISSIONS.orderView]).settings.get({}),
    ).resolves.toMatchObject({ ebarimt: true });
    await expect(
      clientAs('org-settings-read', [PERMISSIONS.loyaltyView]).settings.get({}),
    ).resolves.toMatchObject({ pointValue: 0 });
    await expect(
      clientAs('org-settings-read', [PERMISSIONS.stockView]).settings.get({}),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });
});
