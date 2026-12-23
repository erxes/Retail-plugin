import { describe, expect, it } from 'vite-plus/test';
import { PERMISSIONS } from '#/permissions.ts';
import { fakeCore } from '#/test/core.ts';
import { clientAs, storeIn } from '#/test/member.ts';
import { pickAll, stockedWarehouse } from '#/test/warehouse.ts';

fakeCore();

const DAY = '2027-03-10';

describe('complaints and questions to the office', () => {
  it('go from a keeper and a driver to the office, and the answer comes back to who wrote', async () => {
    const orgId = 'org-notes';
    const manager = clientAs(orgId);
    const at = await stockedWarehouse(manager);
    const shop = await storeIn(manager, 'Номин маркет');
    const keeper = clientAs(orgId, [PERMISSIONS.pickWork], 'keeper');
    const driver = clientAs(orgId, [PERMISSIONS.tripDrive], 'driver');

    const order = await manager.orders.create({
      kind: 'rep',
      branchId: at.branchId,
      companyId: shop,
      deliveryDate: DAY,
      lines: [{ productId: at.water, quantity: 2 }],
    });

    const about = {
      orderId: order.id,
      kind: 'question' as const,
      text: '0.5л байхгүй, 1л өгөх үү?',
    };

    // Neither works on the order yet.
    await expect(keeper.notes.create(about)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(driver.notes.create(about)).rejects.toMatchObject({ code: 'FORBIDDEN' });

    await manager.orders.accept({ id: order.id });

    const asked = await keeper.notes.create({ ...about, clientKey: 'phone-1' });

    expect(asked).toMatchObject({
      kind: 'question',
      orderNumber: order.number,
      companyName: 'Номин маркет',
      branchId: at.branchId,
      createdBy: 'keeper',
      answeredAt: null,
    });
    // Sent twice from a bad connection, it is one note.
    await expect(keeper.notes.create({ ...about, clientKey: 'phone-1' })).resolves.toMatchObject({
      id: asked.id,
    });

    await pickAll(manager, order.id);

    const vehicle = await manager.vehicles.create({
      plate: '02-12 ХӨА',
      capacityKg: 1500,
      driverId: 'driver',
      branchId: at.branchId,
    });

    const trip = await manager.trips.create({
      branchId: at.branchId,
      vehicleId: vehicle.id,
      date: DAY,
    });

    await manager.trips.addOrders({ id: trip.id, orderIds: [order.id] });

    const complaint = await driver.notes.create({
      orderId: order.id,
      kind: 'complaint',
      text: '2 шил хагархай ирсэн',
    });

    // The office sees both, the newest first; each writer sees their own.
    await expect(manager.notes.list({ branchId: at.branchId, open: true })).resolves.toMatchObject({
      items: [{ id: complaint.id }, { id: asked.id }],
    });
    await expect(driver.notes.list({ orderId: order.id })).resolves.toMatchObject({
      items: [{ id: complaint.id }],
    });

    await expect(driver.notes.answer({ id: asked.id, answer: 'Үгүй' })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    await manager.notes.answer({ id: asked.id, answer: 'Тийм, 1л өг' });
    await expect(keeper.notes.list({ orderId: order.id })).resolves.toMatchObject({
      items: [{ id: asked.id, answer: 'Тийм, 1л өг', answeredBy: `user-${orgId}` }],
    });
    await expect(manager.notes.list({ open: true })).resolves.toMatchObject({
      items: [{ id: complaint.id }],
    });
    await expect(manager.companies.remove({ id: shop })).rejects.toMatchObject({ code: 'IN_USE' });
  });

  it('may be about a shop with no order, and stays within the member’s places', async () => {
    const orgId = 'org-notes-shop';
    const manager = clientAs(orgId);
    const at = await stockedWarehouse(manager);
    const shop = await storeIn(manager, 'Од маркет');
    const rep = clientAs(orgId, [PERMISSIONS.orderView, PERMISSIONS.orderSell], 'rep');

    await expect(
      rep.notes.create({ kind: 'complaint', text: 'Хүргэлт хоцордог', companyId: shop }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });

    const note = await rep.notes.create({
      kind: 'complaint',
      text: 'Хүргэлт хоцордог',
      companyId: shop,
      branchId: at.branchId,
    });

    expect(note).toMatchObject({ orderId: null, companyName: 'Од маркет' });
    // The office reads everyone's; asked for their own, each reads what they wrote.
    await expect(manager.notes.list({})).resolves.toMatchObject({ items: [{ id: note.id }] });
    await expect(manager.notes.list({ mine: true })).resolves.toMatchObject({ items: [] });
    await expect(rep.notes.list({ mine: true })).resolves.toMatchObject({
      items: [{ id: note.id }],
    });

    fakeCore().restrict('elsewhere', ['another-branch']);

    const elsewhere = clientAs(
      orgId,
      [PERMISSIONS.orderView, PERMISSIONS.orderAccept],
      'elsewhere',
    );

    await expect(elsewhere.notes.list({})).resolves.toMatchObject({ items: [] });
    await expect(elsewhere.notes.answer({ id: note.id, answer: 'За' })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
  });
});
