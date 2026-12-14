import { randomUUID } from 'node:crypto';
import { afterAll, vi } from 'vite-plus/test';
import { z } from 'zod';
import { config } from '#/config.ts';

const NewUnit = z.object({
  name: z.string(),
  code: z.string().optional(),
  parentId: z.string().optional(),
});

interface Unit {
  id: string;
  name: string;
  code: string | null;
  parentId: string | null;
}

const unitOf = (unit: Unit) => ({
  ...unit,
  kind: 'branch',
  typeId: 'branch',
  path: `/${unit.id}/`,
  supervisorId: null,
  description: null,
  address: null,
  phone: null,
  email: null,
  createdAt: new Date(0).toISOString(),
  updatedAt: new Date(0).toISOString(),
  memberIds: [],
});

const notFound = () =>
  Response.json({ code: 'NOT_FOUND', message: 'No such unit' }, { status: 404 });

const userOf = (id: string, fullName: string) => ({
  id,
  email: null,
  canSignIn: true,
  username: null,
  fullName,
  avatarUrl: null,
  firstName: null,
  middleName: null,
  lastName: null,
  shortName: null,
  employeeId: null,
  code: null,
  phone: null,
  birthDate: null,
  workStartedDate: null,
  description: null,
  links: {},
  role: 'member',
  status: 'active',
  totpEnabledAt: null,
  isSupport: false,
  onboardedAt: null,
  createdAt: new Date(0).toISOString(),
  updatedAt: new Date(0).toISOString(),
});

/**
 * Core for tests: its branches (units), the members the plugin may read, and portals a record
 * attaches to, answered at CORE_URL; every other address is left to the real fetch.
 */
export const fakeCore = () => {
  const units = new Map<string, Unit>();
  const members = new Map<string, string>();
  const real = globalThis.fetch;
  const origin = new URL(config.coreUrl).origin;

  const answer = async (request: Request) => {
    const { pathname } = new URL(request.url);
    const one = /^\/core\/v1\/units\/([^/]+)$/.exec(pathname)?.[1];
    const user = /^\/core\/v1\/users\/([^/]+)$/.exec(pathname)?.[1];
    const attached = /^\/core\/v1\/portals\/([^/]+)\/plugins\/([^/]+)$/.exec(pathname);

    if (pathname === '/core/v1/plugins/token')
      return Response.json({ access_token: 'test', expires_in: 900 });

    if (user) {
      const name = members.get(decodeURIComponent(user));

      return name ? Response.json(userOf(decodeURIComponent(user), name)) : notFound();
    }

    if (attached)
      return Response.json({
        portalId: decodeURIComponent(attached[1] ?? ''),
        plugin: 'retail',
        recordId: decodeURIComponent(attached[2] ?? ''),
        createdAt: new Date(0).toISOString(),
      });

    if (pathname === '/core/v1/units' && request.method === 'POST') {
      const input = NewUnit.parse(await request.json());

      const unit = {
        id: randomUUID(),
        name: input.name,
        code: input.code ?? null,
        parentId: input.parentId ?? null,
      };

      units.set(unit.id, unit);

      return Response.json(unitOf(unit), { status: 201 });
    }

    if (pathname === '/core/v1/units')
      return Response.json({ data: [...units.values()].map(unitOf) });

    const unit = one ? units.get(decodeURIComponent(one)) : undefined;

    return unit ? Response.json(unitOf(unit)) : notFound();
  };

  vi.stubGlobal('fetch', async (input: Request | string | URL, init?: RequestInit) => {
    const request = new Request(input, init);

    return new URL(request.url).origin === origin ? answer(request) : real(input, init);
  });

  afterAll(() => {
    vi.unstubAllGlobals();
  });

  return {
    /** A branch someone already made in core's Settings › Structure. */
    branch: (name: string) => {
      const unit = { id: randomUUID(), name, code: null, parentId: null };

      units.set(unit.id, unit);

      return unit.id;
    },
    /** A team member the plugin may read, by name. */
    member: (id: string, fullName: string) => {
      members.set(id, fullName);
    },
  };
};
