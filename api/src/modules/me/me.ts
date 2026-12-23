import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { places } from '#/db/schema.ts';
import { reachOf } from '#/modules/places/access.ts';
import { Gate, keptBy } from '#/modules/places/gateRows.ts';
import { Rep, repOf } from '#/modules/reps/reps.ts';
import { reads } from '#/orpc.ts';
import { PERMISSIONS } from '#/permissions.ts';

const get = reads(...Object.values(PERMISSIONS))
  .route({
    method: 'GET',
    summary:
      'Who is asking: their retail permissions, their rep row, the gates they keep, the warehouses whose general list they pick, and the places they work at (null: all)',
  })
  .input(z.object({}).optional())
  .output(
    z.object({
      userId: z.string(),
      permissions: z.array(z.string()),
      rep: Rep.nullable(),
      /** Warehouses whose general list the member picks: the goods at no gate. */
      keeperOf: z.array(z.string()),
      gates: z.array(Gate),
      placeIds: z.array(z.string()).nullable(),
    }),
  )
  .handler(async ({ context: { tx, member } }) => {
    const reach = await reachOf(member);

    return {
      userId: member.userId,
      permissions: Object.values(PERMISSIONS).filter((action) => member.can(action)),
      rep: await repOf(tx, member.userId),
      keeperOf: (
        await tx
          .select({ branchId: places.branchId })
          .from(places)
          .where(eq(places.keeperId, member.userId))
      ).map((place) => place.branchId),
      gates: await keptBy(tx, member.userId),
      placeIds: reach ? [...reach] : null,
    };
  });

export const meProcedures = { get };
