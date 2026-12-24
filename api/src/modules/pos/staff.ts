import { passCoreError } from '@erxes/plugin-sdk';
import { eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { core } from '#/core.ts';
import { posPasswords } from '#/db/schema.ts';
import { configsOf } from '#/modules/ebarimt/register.ts';
import { callsCore, reads, writes } from '#/orpc.ts';
import { PERMISSIONS } from '#/permissions.ts';
import { checkPosReach } from './pos.ts';
import { newSetupCode } from './setup/codes.ts';
import { hashPassword } from './tokens.ts';

// Who signs in at a till, and the code a new till is set up with. Setting a till password or making
// a code hands a credential over, so those two are the web's own (`tillCredentials`) and never
// offered to scripts or the assistant.

const Id = z.string().trim().min(1).max(100);

const listPasswords = reads(PERMISSIONS.orderView, PERMISSIONS.settingsManage)
  .route({ method: 'GET', summary: 'List which team members have a till password, and since when' })
  .input(z.object({ userIds: z.array(Id).max(500) }))
  .output(z.object({ items: z.array(z.object({ userId: z.string(), updatedAt: z.date() })) }))
  .handler(async ({ input, context: { tx } }) => ({
    items: input.userIds.length
      ? await tx
          .select({ userId: posPasswords.userId, updatedAt: posPasswords.updatedAt })
          .from(posPasswords)
          .where(inArray(posPasswords.userId, input.userIds))
      : [],
  }));

const removePassword = writes(PERMISSIONS.settingsManage)
  .route({
    summary: 'Remove a team member’s till password: they sign in at no till until one is set',
  })
  .input(z.object({ userId: Id }))
  .output(z.object({ userId: z.string() }))
  .handler(async ({ input, context: { tx } }) => {
    await tx.delete(posPasswords).where(eq(posPasswords.userId, input.userId));

    return { userId: input.userId };
  });

const options = callsCore(PERMISSIONS.settingsManage)
  .route({
    method: 'GET',
    summary: 'List the payment gateways and eBarimt configs core has, for a POS to pick from',
  })
  .input(z.object({}).optional())
  .output(
    z.object({
      gateways: z.array(z.object({ id: z.string(), name: z.string(), integration: z.string() })),
      ebarimtConfigs: z.array(
        z.object({ id: z.string(), name: z.string(), isDefault: z.boolean(), active: z.boolean() }),
      ),
    }),
  )
  .handler(async ({ context: { member } }) => {
    const [gateways, configs] = await Promise.all([
      core.forOrg(member.orgId).payments.gateways().catch(passCoreError('payments')),
      configsOf(member.orgId),
    ]);

    return {
      gateways: gateways.data
        .filter((gateway) => gateway.status === 'active')
        .map((gateway) => ({
          id: gateway.id,
          name: gateway.name,
          integration: gateway.integrationName,
        })),
      ebarimtConfigs: configs.map((config) => ({
        id: config.id,
        name: config.name,
        isDefault: config.isDefault,
        active: config.status === 'active',
      })),
    };
  });

const setPassword = writes(PERMISSIONS.settingsManage)
  .route({
    summary: 'Set a team member’s till password; the tills they work at pull it within a minute',
  })
  .input(z.object({ userId: Id, password: z.string().min(8).max(200) }))
  .output(z.object({ userId: z.string() }))
  .handler(async ({ input, context: { tx, member } }) => {
    const passwordHash = await hashPassword(input.password);

    await tx
      .insert(posPasswords)
      .values({ orgId: member.orgId, userId: input.userId, passwordHash, updatedBy: member.userId })
      .onConflictDoUpdate({
        target: [posPasswords.orgId, posPasswords.userId],
        set: { passwordHash, updatedBy: member.userId, updatedAt: new Date() },
      });

    return { userId: input.userId };
  });

const addDevice = writes(PERMISSIONS.settingsManage)
  .route({ summary: 'Make the code and link one device is set up as a till with, within 24 hours' })
  .input(z.object({ posId: Id }))
  .output(z.object({ code: z.string(), link: z.string(), expiresAt: z.date() }))
  .handler(async ({ input, context: { tx, member } }) => {
    await checkPosReach(tx, member, input.posId);

    return newSetupCode(tx, member, input.posId);
  });

export const posStaffProcedures = { passwords: listPasswords, removePassword, options };

/** Handed over to the web only: they take or give a credential. */
export const tillCredentialProcedures = { setPassword, addDevice };
