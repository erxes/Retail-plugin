import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { config } from '#/config.ts';
import { notFound } from './answers.ts';
import { answerCategories } from './categories.ts';
import { type Catalog, answerProducts, productInCore } from './catalog.ts';
import { newStock } from './stock.ts';
import { answerStock } from './stockReads.ts';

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

const TokenRequest = z.object({ org: z.string().optional() });

/** The fetch Node gives, before a fake core answers in its place. */
const realFetch = globalThis.fetch;

/** The organisation a request is for: the fake's token names it. */
const orgOf = (request: Request) =>
  /^Bearer org:(.*)$/.exec(request.headers.get('authorization') ?? '')?.[1] ?? '';

/** Each organisation's own catalog and stock, as core keeps them apart. */
const perOrg = <T>(make: () => T) => {
  const byOrg = new Map<string, T>();

  return (orgId: string) => {
    const found = byOrg.get(orgId) ?? make();

    byOrg.set(orgId, found);

    return found;
  };
};

/**
 * Core for tests: its branches (units), the members the plugin may read, portals a record
 * attaches to, and each organisation's product catalog and stock, answered at CORE_URL; every
 * other address is left to the real fetch.
 */
const makeFake = () => {
  const units = new Map<string, Unit>();
  const members = new Map<string, string>();
  const catalogOf = perOrg((): Catalog => ({ products: new Map(), categories: new Map() }));
  const stockOf = perOrg(newStock);
  const real = realFetch;
  const origin = new URL(config.coreUrl).origin;

  const answer = async (request: Request) => {
    const orgId = orgOf(request);

    const kept =
      (await answerProducts(catalogOf(orgId), request)) ??
      (await answerCategories(catalogOf(orgId), request)) ??
      (await answerStock(stockOf(orgId), catalogOf(orgId), request));

    if (kept) return kept;

    const { pathname } = new URL(request.url);
    const one = /^\/core\/v1\/units\/([^/]+)$/.exec(pathname)?.[1];
    const user = /^\/core\/v1\/users\/([^/]+)$/.exec(pathname)?.[1];
    const attached = /^\/core\/v1\/portals\/([^/]+)\/plugins\/([^/]+)$/.exec(pathname);

    if (pathname === '/core/v1/plugins/token') {
      const { org } = TokenRequest.parse(await request.json());

      return Response.json({ access_token: `org:${org ?? ''}`, expires_in: 900 });
    }

    if (user) {
      const name = members.get(decodeURIComponent(user));

      return name
        ? Response.json(userOf(decodeURIComponent(user), name))
        : notFound('No such user');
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

    return unit ? Response.json(unitOf(unit)) : notFound('No such unit');
  };

  // Set, not stubbed: a test that stubs fetch itself and unstubs it after comes back to core.
  globalThis.fetch = async (input: Request | string | URL, init?: RequestInit) => {
    const request = new Request(input, init);

    return new URL(request.url).origin === origin ? answer(request) : real(input, init);
  };

  return {
    /** A branch someone already made in core's Settings › Structure. */
    branch: (name: string) => {
      const unit = { id: randomUUID(), name, code: null, parentId: null };

      units.set(unit.id, unit);

      return unit.id;
    },
    /** A product someone made in core's own Products page, which retail doesn't use yet. */
    productInCore: (orgId: string, input: Parameters<typeof productInCore>[1]) =>
      productInCore(catalogOf(orgId), input),
    /** A team member the plugin may read, by name. */
    member: (id: string, fullName: string) => {
      members.set(id, fullName);
    },
  };
};

let fake: ReturnType<typeof makeFake> | undefined;

/** The test file's fake core, made once: setup installs it, and a test reaches it here. */
export const fakeCore = () => {
  fake ??= makeFake();

  return fake;
};
