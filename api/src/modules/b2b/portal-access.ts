import { ORPCError } from '@orpc/server';
import { and, eq, getTableColumns } from 'drizzle-orm';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import { core } from '#/core.ts';
import { b2bAccess, b2bPortals } from '#/db/schema.ts';
import { callsCore, reads, writes } from '#/orpc.ts';
import { PERMISSIONS } from '#/permissions.ts';
import { lockedStore } from './stores.ts';

const Id = z.string().trim().min(1).max(100);
const Portal = createSelectSchema(b2bPortals).omit({ orgId: true });
const Access = createSelectSchema(b2bAccess).omit({ orgId: true });
const { orgId: _portalOrg, ...portalColumns } = getTableColumns(b2bPortals);
const { orgId: _accessOrg, ...accessColumns } = getTableColumns(b2bAccess);

const connect = callsCore(PERMISSIONS.settingsManage)
  .route({ summary: 'Connect an existing core portal to Retail' })
  .input(z.object({ portalId: Id }))
  .output(Portal)
  .handler(async ({ input, context: { member, inOrg } }) => {
    await core
      .forOrg(member.orgId)
      .portals.attach({ id: input.portalId, recordId: input.portalId });

    return inOrg(async (tx) => {
      await tx
        .insert(b2bPortals)
        .values({
          id: input.portalId,
          orgId: member.orgId,
          createdBy: member.userId,
        })
        .onConflictDoNothing();

      const [portal] = await tx
        .select(portalColumns)
        .from(b2bPortals)
        .where(eq(b2bPortals.id, input.portalId));

      if (!portal) throw new ORPCError('NOT_FOUND');

      return portal;
    });
  });

const list = reads(PERMISSIONS.b2bApprove)
  .route({ method: 'GET', summary: 'List customer access to a B2B store' })
  .input(z.object({ storeId: Id }))
  .output(z.object({ items: z.array(Access) }))
  .handler(async ({ input, context: { tx } }) => ({
    items: await tx
      .select(accessColumns)
      .from(b2bAccess)
      .where(eq(b2bAccess.storeId, input.storeId)),
  }));

const grant = writes(PERMISSIONS.b2bApprove)
  .route({ summary: 'Grant a core portal customer owner or staff access to a B2B store' })
  .input(z.object({ storeId: Id, portalId: Id, customerId: Id, role: z.enum(['owner', 'staff']) }))
  .output(Access)
  .handler(async ({ input, context: { tx, member } }) => {
    await lockedStore(tx, input.storeId);

    const [portal] = await tx
      .select({ id: b2bPortals.id })
      .from(b2bPortals)
      .where(eq(b2bPortals.id, input.portalId));

    if (!portal)
      throw new ORPCError('NOT_FOUND', { message: 'Connect this portal to Retail first' });

    const [access] = await tx
      .insert(b2bAccess)
      .values({
        ...input,
        orgId: member.orgId,
        createdBy: member.userId,
      })
      .onConflictDoUpdate({
        target: [b2bAccess.orgId, b2bAccess.portalId, b2bAccess.storeId, b2bAccess.customerId],
        set: { role: input.role, createdBy: member.userId, createdAt: new Date() },
      })
      .returning(accessColumns);

    if (!access) throw new ORPCError('INTERNAL_SERVER_ERROR');

    return access;
  });

const revoke = writes(PERMISSIONS.b2bApprove)
  .route({ summary: 'Revoke a customer’s access to a B2B store immediately' })
  .input(z.object({ storeId: Id, id: Id }))
  .output(z.object({ id: Id }))
  .handler(async ({ input, context: { tx } }) => {
    await lockedStore(tx, input.storeId);

    const [removed] = await tx
      .delete(b2bAccess)
      .where(and(eq(b2bAccess.id, input.id), eq(b2bAccess.storeId, input.storeId)))
      .returning({ id: b2bAccess.id });

    if (!removed) throw new ORPCError('NOT_FOUND');

    return removed;
  });

export const portalAccessProcedures = { connect, list, grant, revoke };
