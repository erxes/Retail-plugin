import { describe, expect, it } from 'vite-plus/test';
import { PERMISSIONS } from '#/permissions.ts';
import { clientAs, companyIn } from '#/test/member.ts';

const MANAGER = 'org-visits';

const merchandiser = (orgId: string) =>
  clientAs(orgId, [PERMISSIONS.visitView, PERMISSIONS.visitWork]);

describe('store visits', () => {
  it('plans a visit, checks in, ticks the checklist and completes it', async () => {
    const manager = clientAs(MANAGER);

    await expect(
      manager.visits.create({
        storeId: 'no-such-store',
        assignedTo: `user-${MANAGER}`,
        plannedAt: new Date(),
      }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });

    const planned = await manager.visits.create({
      storeId: await companyIn(manager, 'Номин 7'),
      assignedTo: `user-${MANAGER}`,
      plannedAt: new Date(),
      checks: ['Prices tagged', 'Shelf as agreed', 'Nothing expired'],
    });

    expect(planned).toMatchObject({
      status: 'planned',
      checksDone: 0,
      checksTotal: 3,
      checks: [
        { label: 'Prices tagged' },
        { label: 'Shelf as agreed' },
        { label: 'Nothing expired' },
      ],
    });

    const [first] = planned.checks;

    await expect(
      manager.visits.check({ id: planned.id, checkId: first?.id ?? '', done: true }),
    ).rejects.toMatchObject({ code: 'WRONG_STATUS' });

    const started = await manager.visits.checkIn({ id: planned.id });

    expect(started.status).toBe('in_progress');
    expect(started.checkedInAt).toBeInstanceOf(Date);

    const ticked = await manager.visits.check({
      id: planned.id,
      checkId: first?.id ?? '',
      done: true,
      note: 'Two tags missing, replaced',
    });

    expect(ticked).toMatchObject({
      checksDone: 1,
      checks: [
        { done: true, note: 'Two tags missing, replaced' },
        { done: false, note: '' },
        { done: false, note: '' },
      ],
    });

    const done = await manager.visits.complete({ id: planned.id });

    expect(done).toMatchObject({ status: 'done', checksDone: 1, checksTotal: 3 });
    await expect(manager.visits.remove({ id: planned.id })).rejects.toMatchObject({
      code: 'NOT_PLANNED',
    });
    await expect(manager.dashboard.overview({})).resolves.toMatchObject({
      visits: { planned: 0, inProgress: 0, done: 1 },
    });
  });

  it('lets a merchandiser work only on their own visits, and plan none', async () => {
    const manager = clientAs('org-visits-own');
    const store = await companyIn(manager, 'CU Сансар');

    const theirs = await manager.visits.create({
      storeId: store,
      assignedTo: 'user-org-visits-own-rep',
      plannedAt: new Date(),
    });

    const rep = merchandiser('org-visits-own');

    await expect(rep.visits.checkIn({ id: theirs.id })).rejects.toMatchObject({
      code: 'NOT_YOURS',
    });
    await expect(
      rep.visits.create({
        storeId: store,
        assignedTo: 'user-org-visits-own',
        plannedAt: new Date(),
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });

    const own = await manager.visits.create({
      storeId: store,
      assignedTo: 'user-org-visits-own',
      plannedAt: new Date(),
    });

    await expect(rep.visits.checkIn({ id: own.id })).resolves.toMatchObject({
      status: 'in_progress',
    });

    const mine = await rep.visits.list({
      filter: JSON.stringify({
        match: 'all',
        rules: [{ path: 'subject.assignedTo', op: 'eq', value: 'me' }],
      }),
    });

    expect(mine.items.map((visit) => visit.id)).toEqual([own.id]);
  });

  it('marks a planned visit missed, and keeps organisations apart', async () => {
    const manager = clientAs('org-visits-miss');

    const visit = await manager.visits.create({
      storeId: await companyIn(manager, 'GS25 Зайсан'),
      assignedTo: 'user-x',
      plannedAt: new Date(Date.now() - 86_400_000),
    });

    await expect(manager.visits.miss({ id: visit.id })).resolves.toMatchObject({
      status: 'missed',
    });
    await expect(clientAs('org-visits-else').visits.get({ id: visit.id })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    await expect(clientAs('org-visits-miss', []).visits.list({})).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
  });
});
