import { describe, expect, it } from 'vite-plus/test';
import { PERMISSIONS } from '#/permissions.ts';
import { fakeCore } from '#/test/core.ts';
import { clientAs, productIn, placeAt } from '#/test/member.ts';

describe('products', () => {
  it('keeps codes and barcodes unique and checks the classification code', async () => {
    const client = clientAs('org-products');
    await placeAt(client, 'shop');

    const cola = await client.products.create({
      code: 'COLA-05',
      name: 'Кока кола 0.5л',
      barcode: '4870001',
      price: 2500_00,
      classificationCode: '2202100',
      cityTax: true,
    });

    expect(cola).toMatchObject({ unit: 'pcs', status: 'active', cityTax: true, price: 2500_00 });
    await expect(client.products.create({ code: 'COLA-05', name: 'Again' })).rejects.toMatchObject({
      code: 'CODE_TAKEN',
    });
    await expect(
      client.products.create({ code: 'OTHER', name: 'Other', barcode: '4870001' }),
    ).rejects.toMatchObject({ code: 'BARCODE_TAKEN' });
    await expect(
      client.products.create({ code: 'BAD', name: 'Bad', classificationCode: '12' }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });

    const water = await client.products.create({ code: 'WATER', name: 'Ус', barcode: '' });

    expect(water).toMatchObject({ barcode: null, classificationCode: null });
    await expect(
      client.products.create({ code: 'JUICE', name: 'Шүүс', barcode: '' }),
    ).resolves.toMatchObject({ barcode: null });
    await expect(
      client.products.update({ id: water.id, code: 'WATER', name: 'Ус', barcode: '4870001' }),
    ).rejects.toMatchObject({ code: 'BARCODE_TAKEN' });
    await expect(
      client.products.update({
        id: cola.id,
        code: cola.code,
        name: cola.name,
        barcode: cola.barcode,
        price: cola.price,
        classificationCode: cola.classificationCode,
        cityTax: cola.cityTax,
        description: 'Хүйтэн',
      }),
    ).resolves.toMatchObject({ barcode: '4870001', description: 'Хүйтэн' });

    await expect(client.products.list({ search: '48700' })).resolves.toMatchObject({
      totalCount: 1,
      data: [{ id: cola.id }],
    });
    await expect(
      clientAs('org-products-other').products.get({ id: cola.id }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('saves a product sharing its barcode while the barcode stays, and shows its other barcodes', async () => {
    const orgId = 'org-products-shared';
    const client = clientAs(orgId);

    await client.products.create({ code: 'A', name: 'Ус 0.5', barcode: '4870009' });

    const shared = fakeCore().productInCore(orgId, {
      code: 'B',
      name: 'Ус 0.5 хайрцаг',
      barcodes: ['4870009', '4870010'],
    });

    await expect(
      client.products.update({ id: shared, code: 'B', name: 'Ус 0.5, 12ш', barcode: '4870009' }),
    ).resolves.toMatchObject({ barcode: '4870009', moreBarcodes: ['4870010'] });
    await expect(
      client.products.update({ id: shared, code: 'B', name: 'Ус', barcode: '4870011' }),
    ).resolves.toMatchObject({ barcode: '4870011', moreBarcodes: ['4870010'] });
    await expect(
      client.products.update({ id: shared, code: 'B', name: 'Ус', barcode: '4870009' }),
    ).rejects.toMatchObject({ code: 'BARCODE_TAKEN' });
  });

  it('archives a product stock uses and deletes one nothing uses', async () => {
    const client = clientAs('org-products-remove');
    await placeAt(client, 'shop');
    const stocked = await productIn(client, 'STOCKED');
    const unused = await productIn(client, 'UNUSED');

    const draft = await client.stockDocuments.create({
      kind: 'receipt',
      branchId: 'shop',
      lines: [{ productId: stocked, quantity: 5, unitCost: 1000 }],
    });

    await client.stockDocuments.post({ id: draft.id });

    await expect(client.products.remove({ id: stocked })).rejects.toMatchObject({
      code: 'IN_USE',
    });
    await expect(
      client.products.setStatus({ id: stocked, status: 'archived' }),
    ).resolves.toMatchObject({ status: 'archived' });
    await expect(client.products.list({ status: 'active' })).resolves.toMatchObject({
      data: [{ id: unused }],
    });
    await expect(client.products.remove({ id: unused })).resolves.toEqual({ id: unused });
  });

  it('needs the product permissions', async () => {
    const viewer = clientAs('org-products-perm', [PERMISSIONS.productView]);

    await expect(viewer.products.list({})).resolves.toMatchObject({ totalCount: 0 });
    await expect(viewer.products.create({ code: 'NO', name: 'No' })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
  });
});

describe('product categories', () => {
  it('keeps a category out from under itself, deletes an empty one and frees its products', async () => {
    const client = clientAs('org-categories');
    await placeAt(client, 'shop');

    const drinks = await client.productCategories.create({ code: 'DRINKS', name: 'Ундаа' });

    const soda = await client.productCategories.create({
      code: 'SODA',
      name: 'Хийжүүлсэн',
      parentId: drinks.id,
    });

    const cola = await client.productCategories.create({
      code: 'COLA',
      name: 'Кола',
      parentId: soda.id,
    });

    await expect(
      client.productCategories.create({ code: 'DRINKS', name: 'Again' }),
    ).rejects.toMatchObject({ code: 'CODE_TAKEN' });
    await expect(
      client.productCategories.update({
        id: drinks.id,
        code: 'DRINKS',
        name: 'Ундаа',
        parentId: cola.id,
      }),
    ).rejects.toMatchObject({ code: 'CYCLE' });
    await expect(
      client.productCategories.update({
        id: soda.id,
        code: 'SODA',
        name: 'Хийжүүлсэн',
        parentId: soda.id,
      }),
    ).rejects.toMatchObject({ code: 'CYCLE' });
    await expect(
      client.productCategories.update({
        id: cola.id,
        code: 'COLA',
        name: 'Кола',
        parentId: drinks.id,
      }),
    ).resolves.toMatchObject({ parentId: drinks.id });

    const product = await client.products.create({ code: 'C1', name: 'Кола', categoryId: soda.id });

    await expect(
      client.products.create({ code: 'C2', name: 'No', categoryId: 'no-such-category' }),
    ).rejects.toMatchObject({ code: 'INVALID_CATEGORY' });
    await expect(client.productCategories.remove({ id: drinks.id })).rejects.toMatchObject({
      code: 'CATEGORY_HAS_CHILDREN',
    });

    await client.productCategories.remove({ id: soda.id });

    await expect(client.products.get({ id: product.id })).resolves.toMatchObject({
      categoryId: null,
    });

    await client.productCategories.remove({ id: cola.id });
    await client.productCategories.remove({ id: drinks.id });

    await expect(client.productCategories.list({})).resolves.toEqual({ data: [] });
  });
});
