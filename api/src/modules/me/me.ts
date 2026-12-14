import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { places } from '#/db/schema.ts';
import { Rep, repOf } from '#/modules/reps/reps.ts';
import { reads } from '#/orpc.ts';
import { PERMISSIONS } from '#/permissions.ts';

const get = reads(...Object.values(PERMISSIONS))
  .route({
    method: 'GET',
    summary: 'Who is asking: their retail permissions, their rep row and the places they keep',
  })
  .input(z.object({}).optional())
  .output(
    z.object({
      userId: z.string(),
      permissions: z.array(z.string()),
      rep: Rep.nullable(),
      keeperOf: z.array(z.string()),
    }),
  )
  .handler(async ({ context: { tx, member } }) => ({
    userId: member.userId,
    permissions: Object.values(PERMISSIONS).filter((action) => member.can(action)),
    rep: await repOf(tx, member.userId),
    keeperOf: (
      await tx
        .select({ branchId: places.branchId })
        .from(places)
        .where(eq(places.keeperId, member.userId))
    ).map((place) => place.branchId),
  }));

export const meProcedures = { get };
