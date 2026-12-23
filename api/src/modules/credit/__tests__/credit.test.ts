import { describe, expect, it } from 'vite-plus/test';
import { PERMISSIONS } from '#/permissions.ts';
import { type Client, clientAs, companyIn, productIn, placeAt } from '#/test/member.ts';

const DAY_MS = 86_400_000;

const onCredit = async (client: Client, name: string, creditLimit: number, creditDays = 30) => {
  const companyId = await companyIn(client, name, `R${name.length}${creditLimit}`);
  const store = await client.b2bStores.create({ companyId });

  await client.b2bStores.approve({ id: store.id, creditLimit: creditLimit * 100, creditDays });

  return companyId;
};

const buy = (client: Client, companyId: string, productId: string, creditAmount: number) =>
  client.orders.checkout({
    kind: 'pos',
    branchId: 'shop',
    companyId,
    lines: [{ productId, quantity: creditAmount / 1000 }],
    payment: { creditAmount },
  });

describe('credit', () => {
  it('charges credit sales, takes repayments and keeps what is available under the limit', async () => {
    const client = clientAs('org-credit-ledger');
    await placeAt(client, 'shop');
    const water = await productIn(client, 'WATER', 1000);
    const companyId = await onCredit(client, 'Номин', 100);

    const order = await buy(client, companyId, water, 6000);
    const account = await client.credit.get({ companyId });

    expect(account).toMatchObject({
      creditLimit: 10_000,
      creditDays: 30,
      balance: 6000,
      overdue: 0,
      available: 4000,
      storeStatus: 'active',
    });

    const [charge] = (await client.credit.moves({ companyId })).data;

    expect(charge).toMatchObject({ reason: 'charge', amount: 6000, orderId: order.id });
    expect(charge?.dueAt?.getTime()).toBe((order.paidAt?.getTime() ?? 0) + 30 * DAY_MS);

    await expect(buy(client, companyId, water, 5000)).rejects.toMatchObject({
      code: 'CREDIT_REFUSED',
    });
    await expect(
      client.credit.repay({ companyId, amount: 6001, method: 'cash' }),
    ).rejects.toMatchObject({ code: 'CREDIT_REFUSED' });

    const repaid = await client.credit.repay({ companyId, amount: 2500, method: 'bank' });

    expect(repaid).toMatchObject({ reason: 'repayment', amount: -2500, method: 'bank' });
    await expect(client.credit.get({ companyId })).resolves.toMatchObject({
      balance: 3500,
      available: 6500,
    });

    await expect(client.credit.removeMove({ id: charge?.id ?? '' })).rejects.toMatchObject({
      code: 'CREDIT_REFUSED',
    });
    await expect(client.credit.removeMove({ id: repaid.id })).resolves.toEqual({ id: repaid.id });
    await expect(client.credit.get({ companyId })).resolves.toMatchObject({ balance: 6000 });

    await client.orders.return({ id: order.id });
    await expect(client.credit.get({ companyId })).resolves.toMatchObject({
      balance: 0,
      available: 10_000,
    });
  });

  it('counts debt past its due date as overdue, the oldest paid first', async () => {
    const client = clientAs('org-credit-overdue');
    await placeAt(client, 'shop');
    const water = await productIn(client, 'WATER', 1000);
    const companyId = await onCredit(client, 'Хаан', 1000);
    const past = new Date(Date.now() - 10 * DAY_MS);
    const future = new Date(Date.now() + 10 * DAY_MS);

    await client.credit.adjust({ companyId, amount: 4000, dueAt: past, note: 'Opening debt' });
    await client.credit.adjust({ companyId, amount: 3000, dueAt: future, note: 'Later' });

    await expect(client.credit.get({ companyId })).resolves.toMatchObject({
      balance: 7000,
      overdue: 4000,
    });

    await client.credit.repay({ companyId, amount: 1500, method: 'cash' });

    await expect(client.credit.get({ companyId })).resolves.toMatchObject({
      balance: 5500,
      overdue: 2500,
    });
    await expect(client.credit.summary({})).resolves.toEqual({
      owed: 5500,
      overdue: 2500,
      overdueCompanies: 1,
    });

    await expect(buy(client, companyId, water, 1000)).rejects.toMatchObject({
      code: 'CREDIT_REFUSED',
      message: 'The company has overdue debt: it buys for cash until it pays',
    });

    await client.settings.set({ blockOverdueCredit: false });
    await expect(buy(client, companyId, water, 1000)).resolves.toMatchObject({
      creditAmount: 1000,
    });

    await client.credit.repay({ companyId, amount: 2500, method: 'cash' });
    await expect(client.credit.get({ companyId })).resolves.toMatchObject({ overdue: 0 });
  });

  it('adjusts debt by hand but never below nothing', async () => {
    const client = clientAs('org-credit-adjust');
    await placeAt(client, 'shop');
    const companyId = await onCredit(client, 'Сансар', 50);

    await expect(
      client.credit.adjust({ companyId, amount: -1, note: 'Too much' }),
    ).rejects.toMatchObject({ code: 'CREDIT_REFUSED' });
    await expect(
      client.credit.adjust({
        companyId,
        amount: -1,
        dueAt: new Date(),
        note: 'Owed back',
      }),
    ).rejects.toMatchObject({ code: 'CREDIT_REFUSED' });

    const added = await client.credit.adjust({ companyId, amount: 2000, note: 'Old invoice' });

    expect(added).toMatchObject({ reason: 'adjustment', amount: 2000, dueAt: null });

    await client.credit.repay({ companyId, amount: 1500, method: 'cash' });

    await expect(client.credit.removeMove({ id: added.id })).rejects.toMatchObject({
      code: 'CREDIT_REFUSED',
    });
    await expect(
      client.credit.adjust({ companyId, amount: -600, note: 'Write off' }),
    ).rejects.toMatchObject({ code: 'CREDIT_REFUSED' });

    const off = await client.credit.adjust({ companyId, amount: -500, note: 'Write off' });

    await expect(client.credit.get({ companyId })).resolves.toMatchObject({ balance: 0 });
    await expect(client.credit.removeMove({ id: off.id })).resolves.toEqual({ id: off.id });
  });

  it('lists companies on credit, the most overdue first', async () => {
    const client = clientAs('org-credit-list');
    await placeAt(client, 'shop');
    const first = await onCredit(client, 'Алтай', 100);
    const second = await onCredit(client, 'Баян', 100);

    await companyIn(client, 'Cash only');
    await client.credit.adjust({
      companyId: second,
      amount: 500,
      dueAt: new Date(Date.now() - DAY_MS),
      note: 'Late',
    });
    await client.credit.adjust({
      companyId: first,
      amount: 900,
      note: 'Owes',
      dueAt: new Date(Date.now() + DAY_MS),
    });

    const { data, totalCount } = await client.credit.list({});

    expect(totalCount).toBe(2);
    expect(data.map((row) => [row.primaryName, row.overdue, row.balance])).toEqual([
      ['Баян', 500, 500],
      ['Алтай', 0, 900],
    ]);
    await expect(client.credit.list({ search: 'алт' })).resolves.toMatchObject({
      data: [{ companyId: first }],
    });
  });

  it('checks permissions and keeps organisations apart', async () => {
    const owner = clientAs('org-credit-access');
    await placeAt(owner, 'shop');
    const companyId = await onCredit(owner, 'Говь', 100);
    const added = await owner.credit.adjust({ companyId, amount: 100, note: 'Debt' });
    const viewer = clientAs('org-credit-access', [PERMISSIONS.creditView]);

    await expect(viewer.credit.get({ companyId })).resolves.toMatchObject({ balance: 100 });
    await expect(
      viewer.credit.repay({ companyId, amount: 100, method: 'cash' }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(clientAs('org-credit-access', []).credit.summary({})).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });

    const stranger = clientAs('org-credit-stranger');
    await placeAt(stranger, 'shop');

    await expect(stranger.credit.moves({})).resolves.toMatchObject({ data: [], totalCount: 0 });
    await expect(stranger.credit.get({ companyId })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(
      stranger.credit.repay({ companyId, amount: 100, method: 'cash' }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(stranger.credit.removeMove({ id: added.id })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    await expect(stranger.credit.summary({})).resolves.toEqual({
      owed: 0,
      overdue: 0,
      overdueCompanies: 0,
    });
  });
});
