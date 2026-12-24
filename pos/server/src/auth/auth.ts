import { ORPCError } from '@orpc/server';
import { TillUser } from '@retail/api/pos-client';
import { z } from 'zod';
import { storedPos } from '#/configs/stored.ts';
import { oneAtATime } from '#/db/turns.ts';
import { base } from '#/orpc.ts';
import { passwordMatches } from './passwords.ts';
import { bearer, closeSession, openSession, signedIn } from './sessions.ts';

const Credentials = z.object({
  posId: z.string().min(1),
  email: z.email(),
  password: z.string().min(1).max(200),
});

const signIn = async ({ posId, email, password }: z.infer<typeof Credentials>) => {
  const pos = await storedPos(posId);
  const typed = email.toLowerCase();
  const user = pos.config.users.find((candidate) => candidate.email?.toLowerCase() === typed);

  if (!user || !(await passwordMatches(password, user.passwordHash))) {
    throw new ORPCError('UNAUTHORIZED', { message: 'Имэйл эсвэл нууц үг буруу байна' });
  }

  return { token: await openSession(pos.id, user.id) };
};

/** How long a wrong sign-in from another device of the store holds the next one back. */
const WRONG_MS = 1000;

/** Anyone on the store's network may try: one is checked at a time, however many are sent. */
const fromAnotherDevice = oneAtATime();

/** Signs a cashier in with their email and till password; checked here, so it works offline. */
const login = base
  .input(Credentials)
  .output(z.object({ token: z.string() }))
  .handler(({ input, context, signal }) =>
    context.onDevice
      ? signIn(input)
      : fromAnotherDevice(async () => {
          // Who sent it left before its turn.
          signal?.throwIfAborted();

          try {
            return await signIn(input);
          } catch (error) {
            await new Promise((done) => setTimeout(done, WRONG_MS));

            throw error;
          }
        }),
  );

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
