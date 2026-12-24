import { ORPCError } from '@orpc/server';
import { and, desc, eq, getTableColumns } from 'drizzle-orm';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import { pos, posCovers, posDevices } from '#/db/schema.ts';
import { CoverDetail } from '#/db/till.ts';
import { reachOf, withinReach } from '#/modules/places/access.ts';
import { reads, writes } from '#/orpc.ts';
import { PERMISSIONS } from '#/permissions.ts';
import { checkPosReach } from './pos.ts';

// The cash-ups cashiers confirmed at the stores' tills, for the office to check against what their
// orders took; one counted wrong goes back to its till to be counted again.

const { orgId: _orgId, ...columns } = getTableColumns(posCovers);

const Cover = createSelectSchema(posCovers, { details: z.array(CoverDetail) }).omit({
  orgId: true,
});

const Id = z.string().trim().min(1).max(100);

const list = reads(PERMISSIONS.orderView)
  .route({
    method: 'GET',
    summary: 'List the cash-ups of the tills where the member works, the latest first',
  })
  .input(
    z.object({
      posId: Id.optional(),
      cursor: z.coerce.number().int().min(0).optional(),
      limit: z.coerce.number().int().min(1).max(200).default(50),
    }),
  )
  .output(
    z.object({
      items: z.array(
        Cover.extend({
          /** The till it was counted at, by its number. */
          deviceNumber: z.int().nullable(),
        }),
      ),
      nextCursor: z.number().nullable(),
    }),
  )
  .handler(async ({ input, context: { tx, member } }) => {
    if (input.posId) await checkPosReach(tx, member, input.posId);

    const offset = input.cursor ?? 0;

    const rows = await tx
      .select({ ...columns, deviceNumber: posDevices.number })
      .from(posCovers)
      .innerJoin(pos, eq(pos.id, posCovers.posId))
      .leftJoin(posDevices, eq(posDevices.id, posCovers.deviceId))
      .where(
        and(
          withinReach(await reachOf(member), pos.branchId),
          input.posId ? eq(posCovers.posId, input.posId) : undefined,
        ),
      )
      .orderBy(desc(posCovers.endAt), desc(posCovers.id))
      .limit(input.limit + 1)
      .offset(offset);

    return {
      items: rows.slice(0, input.limit),
      nextCursor: rows.length > input.limit ? offset + input.limit : null,
    };
  });

/** What can't go back: a cash-up not confirmed, or none at all. */
const notConfirmed = () =>
  new ORPCError('CONFLICT', { message: 'Only a confirmed cash-up goes back to its till' });

const sendBack = writes(PERMISSIONS.settingsManage)
  .route({ summary: 'Send a confirmed cash-up back to its till, to be counted again' })
  .input(z.object({ id: Id }))
  .output(Cover)
  .handler(async ({ input, context: { tx, member } }) => {
    const [cover] = await tx
      .select({ posId: posCovers.posId })
      .from(posCovers)
      .where(eq(posCovers.id, input.id));

    if (!cover) throw notConfirmed();

    await checkPosReach(tx, member, cover.posId);

    const [sent] = await tx
      .update(posCovers)
      .set({ sentBackAt: new Date(), sentBackBy: member.userId })
      .where(and(eq(posCovers.id, input.id), eq(posCovers.status, 'confirm')))
      .returning(columns);

    if (!sent) throw notConfirmed();

    return sent;
  });

export const posCoverProcedures = { list, sendBack };
