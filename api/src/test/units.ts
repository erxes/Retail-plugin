import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { notFound } from './answers.ts';

// Core's branches and departments for tests, and the branches each member's lists keep to.

const NewUnit = z.object({
  kind: z.enum(['branch', 'department']).default('branch'),
  name: z.string(),
  code: z.string().optional(),
  parentId: z.string().optional(),
});

export interface Unit {
  id: string;
  kind: 'branch' | 'department';
  name: string;
  code: string | null;
  parentId: string | null;
}

const unitOf = (unit: Unit) => ({
  ...unit,
  typeId: unit.kind,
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

interface Units {
  units: Map<string, Unit>;
  /** The branches a member's lists keep to; one not named has no limit. */
  restrictions: Map<string, string[]>;
}

/** Core's answer to a unit request: list, get, add, and a member's restrictions. */
export const answerUnits = async ({ units, restrictions }: Units, request: Request) => {
  const { pathname, searchParams } = new URL(request.url);
  const one = /^\/core\/v1\/units\/([^/]+)$/.exec(pathname)?.[1];

  if (pathname === '/core/v1/units/restrictions')
    return Response.json({
      branchIds: restrictions.get(searchParams.get('userId') ?? '') ?? null,
      departmentIds: null,
    });

  if (pathname === '/core/v1/units' && request.method === 'POST') {
    const input = NewUnit.parse(await request.json());

    const unit = {
      id: randomUUID(),
      kind: input.kind,
      name: input.name,
      code: input.code ?? null,
      parentId: input.parentId ?? null,
    };

    units.set(unit.id, unit);

    return Response.json(unitOf(unit), { status: 201 });
  }

  if (pathname === '/core/v1/units') {
    const kind = searchParams.get('kind');

    return Response.json({
      data: [...units.values()].filter((unit) => !kind || unit.kind === kind).map(unitOf),
    });
  }

  const unit = one ? units.get(decodeURIComponent(one)) : undefined;

  return unit ? Response.json(unitOf(unit)) : notFound('No such unit');
};
