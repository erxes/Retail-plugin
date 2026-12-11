import { asc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { AIMAGS, branchRegions } from '#/db/schema.ts';
import { reads, writes } from '#/orpc.ts';
import { PERMISSIONS } from '#/permissions.ts';

const BranchRegion = z.object({ branchId: z.string(), aimag: z.enum(AIMAGS) });

const columns = { branchId: branchRegions.branchId, aimag: branchRegions.aimag };

const list = reads(PERMISSIONS.stockView)
  .route({ method: 'GET', summary: 'List which aimag each branch is in' })
  .input(z.object({}).optional())
  .output(z.object({ data: z.array(BranchRegion) }))
  .handler(async ({ context: { tx } }) => ({
    data: await tx.select(columns).from(branchRegions).orderBy(asc(branchRegions.aimag)),
  }));

const set = writes(PERMISSIONS.stockManage)
  .route({ summary: 'Put a branch in an aimag, or take it off the map' })
  .input(z.object({ branchId: z.string().min(1), aimag: z.enum(AIMAGS).nullable() }))
  .output(z.object({ branchId: z.string(), aimag: z.enum(AIMAGS).nullable() }))
  .handler(async ({ input: { branchId, aimag }, context: { tx, member } }) => {
    if (aimag === null) {
      await tx.delete(branchRegions).where(eq(branchRegions.branchId, branchId));

      return { branchId, aimag };
    }

    await tx
      .insert(branchRegions)
      .values({ orgId: member.orgId, branchId, aimag, updatedBy: member.userId })
      .onConflictDoUpdate({
        target: [branchRegions.orgId, branchRegions.branchId],
        set: { aimag, updatedBy: member.userId },
      });

    return { branchId, aimag };
  });

export const regionProcedures = { list, set };
