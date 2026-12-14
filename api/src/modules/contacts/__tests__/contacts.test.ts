import { describe, expect, it } from 'vite-plus/test';
import { PERMISSIONS } from '#/permissions.ts';
import { clientAs, companyIn } from '#/test/member.ts';

describe('companies', () => {
  it('keeps register numbers unique, searches, pages and deletes only what nothing names', async () => {
    const client = clientAs('org-companies');

    const nomin = await client.companies.create({
      primaryName: 'Номин Холдинг',
      registerNumber: '5123456',
      primaryEmail: '',
    });

    expect(nomin).toMatchObject({
      registerNumber: '5123456',
      primaryEmail: null,
      status: 'active',
    });
    await expect(
      client.companies.create({ primaryName: 'Again', registerNumber: '5123456' }),
    ).rejects.toMatchObject({ code: 'REGISTER_TAKEN' });

    const other = await companyIn(client, 'Гэм', '7000001');

    await expect(
      client.companies.update({ id: other, primaryName: 'Гэм', registerNumber: '5123456' }),
    ).rejects.toMatchObject({ code: 'REGISTER_TAKEN' });

    await companyIn(client, 'Гурав');

    const first = await client.companies.list({ limit: 2 });

    expect(first).toMatchObject({
      totalCount: 3,
      pageInfo: { hasNextPage: true, endCursor: '2' },
    });

    const second = await client.companies.list({ limit: 2, cursor: 2 });

    expect(second).toMatchObject({ totalCount: 3, pageInfo: { hasNextPage: false } });
    expect(second.data).toHaveLength(1);
    expect(new Set([...first.data, ...second.data].map(({ id }) => id)).size).toBe(3);

    await expect(client.companies.list({ search: '5123' })).resolves.toMatchObject({
      data: [{ id: nomin.id }],
    });

    await client.b2bStores.create({ companyId: other });
    await expect(client.companies.remove({ id: other })).rejects.toMatchObject({
      code: 'IN_USE',
    });
    await expect(client.companies.remove({ id: nomin.id })).resolves.toEqual({ id: nomin.id });
    await expect(
      clientAs('org-companies-other').companies.get({ id: other }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});

describe('customers', () => {
  it('changes a customer of a company archived since, as long as the company stays', async () => {
    const client = clientAs('org-customers-archived');
    const company = await companyIn(client, 'Хаагдсан ХХК');

    const customer = await client.customers.create({ firstName: 'Бат', companyId: company });

    await client.companies.setStatus({ id: company, status: 'archived' });

    await expect(
      client.customers.update({
        id: customer.id,
        firstName: 'Бат',
        primaryPhone: '99112233',
        companyId: company,
      }),
    ).resolves.toMatchObject({ primaryPhone: '99112233', companyId: company });

    const other = await client.customers.create({ firstName: 'Дорж' });

    await expect(
      client.customers.update({ id: other.id, firstName: 'Дорж', companyId: company }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });

  it('keeps a customer a gift voucher is issued to', async () => {
    const client = clientAs('org-customers-voucher');

    const customer = await client.customers.create({
      firstName: 'Сараа',
      primaryPhone: '88001122',
    });

    await expect(
      client.customers.create({ firstName: 'Again', primaryPhone: '88001122' }),
    ).rejects.toMatchObject({ code: 'PHONE_TAKEN' });

    await client.vouchers.create({ amount: 50_000_00, customerId: customer.id });

    await expect(client.customers.remove({ id: customer.id })).rejects.toMatchObject({
      code: 'IN_USE',
    });

    const free = await client.customers.create({ firstName: 'Free' });

    await expect(client.customers.remove({ id: free.id })).resolves.toEqual({ id: free.id });
  });

  it('needs the contact permissions', async () => {
    const viewer = clientAs('org-customers-perm', [PERMISSIONS.contactView]);

    await expect(viewer.customers.list({})).resolves.toMatchObject({ totalCount: 0 });
    await expect(viewer.customers.create({ firstName: 'No' })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
  });
});
