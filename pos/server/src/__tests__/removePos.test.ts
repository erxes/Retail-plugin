import { describe, expect, it } from 'vite-plus/test';
import { deferred } from './deferred.ts';
import { countNow, sell, shop, TEA } from './coverHelpers.ts';
import { answer, devices } from './retailApi.ts';
import { startSuite } from './suite.ts';
import { connect, hub, pushAll, signIn } from './till.ts';

startSuite();

const posId = 'pos-1';

describe('taking a POS off the device', () => {
  it('is anyone’s while it never sold there, as when the device was connected to the wrong one', async () => {
    await connect();

    await expect(hub().configs.remove({ posId })).resolves.toEqual({ id: posId });
    expect(await hub().configs.list()).toEqual([]);
    await expect(hub().configs.remove({ posId })).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('is refused while anything of it hasn’t reached erxes, for its admin too', async () => {
    const { cashier, admin } = await shop();
    const open = await cashier.orders.save({ items: [{ productId: 'p1', quantity: 1 }] });

    await sell(cashier, 'p2', { cashAmount: TEA });

    const cover = await countNow(cashier);

    await expect(admin.configs.remove({ posId })).rejects.toMatchObject({
      code: 'CONFLICT',
      message:
        'Энэ кассын 1 борлуулалт, 1 хаалт, 1 төлөгдөөгүй захиалга erxes рүү илгээгдээгүй байна: эхлээд илгээх, дуусгах эсвэл устгана уу',
    });

    await cashier.orders.cancel({ id: open.id });
    await cashier.covers.confirm({ id: cover.id });
    await pushAll();

    for (const caller of [hub(), cashier]) {
      await expect(caller.configs.remove({ posId })).rejects.toMatchObject({
        code: 'FORBIDDEN',
        message:
          'Энэ төхөөрөмж уг кассаар ажиллаж байсан: кассыг хасах бол админ нь эхлээд нэвтэрнэ үү',
      });
    }

    await expect(admin.configs.remove({ posId })).resolves.toEqual({ id: posId });
    expect(await hub().configs.list()).toEqual([]);
    // Its cashiers are signed out with it.
    await expect(cashier.auth.currentUser()).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
  });

  it('is the admin’s though only a deleted order is left of its work', async () => {
    const { cashier } = await shop();
    const { id } = await cashier.orders.save({ items: [{ productId: 'p1', quantity: 1 }] });

    await cashier.orders.cancel({ id });

    await expect(cashier.configs.remove({ posId })).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('is not undone by a config pull that ends after it', async () => {
    const { promise, resolve } = deferred();

    await connect();
    answer.held = promise;

    const pulling = hub().configs.sync({ posId });

    await hub().configs.remove({ posId });
    resolve();
    await pulling;
    expect(await hub().configs.list()).toEqual([]);

    // Connected again with a new code, it is there anew.
    devices.usedBy = null;
    await connect();
    await expect((await signIn()).orders.list({})).resolves.toMatchObject({ total: 0 });
  });
});
