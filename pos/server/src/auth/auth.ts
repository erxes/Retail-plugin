import { ORPCError } from '@orpc/server';
import { TillUser } from '@retail/api/pos-client';
import { z } from 'zod';
import { storedPos } from '#/configs/stored.ts';
import { base } from '#/orpc.ts';
import { passwordMatches } from './passwords.ts';
import { bearer, closeSession, openSession, signedIn } from './sessions.ts';

/** Signs a cashier in with their email and till password; checked here, so it works offline. */
const login = base
  .input(
    z.object({ posId: z.string().min(1), email: z.email(), password: z.string().min(1).max(200) }),
  )
  .output(z.object({ token: z.string() }))
  .handler(async ({ input }) => {
    const pos = await storedPos(input.posId);
    const email = input.email.toLowerCase();
    const user = pos.config.users.find((candidate) => candidate.email?.toLowerCase() === email);

    if (!user || !(await passwordMatches(input.password, user.passwordHash))) {
      throw new ORPCError('UNAUTHORIZED', { message: 'Имэйл эсвэл нууц үг буруу байна' });
    }

    return { token: await openSession(pos.id, user.id) };
  });

/** The signed-in cashier. */
const currentUser = signedIn
  .output(TillUser.omit({ passwordHash: true }))
  .handler(({ context: { user } }) => {
    const { passwordHash: _hash, ...shown } = user;

    return shown;
  });

/** Signs the device's cashier out. */
const logout = base.output(z.object({ ok: z.boolean() })).handler(async ({ context }) => {
  const token = bearer(context.authorization);

  if (token) await closeSession(token);

  return { ok: true };
});

export const authProcedures = { login, currentUser, logout };
