import { connect, createServer } from 'node:net';
import { setTimeout as wait } from 'node:timers/promises';

const HERE = '127.0.0.1';

/** How long a program may take to say whether it is at the port. */
const ANSWER_WITHIN = 1000;

/** Whether a program answers at the port on this device, whichever of its addresses it listens on. */
const isTaken = (port: number) =>
  new Promise<boolean>((resolve) => {
    const socket = connect({ port, host: HERE, timeout: ANSWER_WITHIN });

    const answer = (taken: boolean) => {
      socket.destroy();
      resolve(taken);
    };

    socket.once('connect', () => answer(true));
    socket.once('timeout', () => answer(false));
    socket.once('error', () => answer(false));
  });

/** Whether the hub may listen there: Windows keeps some ports from every program. */
const canListen = (port: number, host: string) =>
  new Promise<boolean>((resolve) => {
    const server = createServer();

    server.once('error', () => resolve(false));
    server.listen({ port, host, exclusive: true }, () => {
      server.close(() => resolve(true));
    });
  });

const isFree = async (port: number, host: string) =>
  !(await isTaken(port)) && (await canListen(port, host));

/** Whether the port is free, or comes free by `until`: a hub that ends lets go of it soon. */
export const comesFree = async (port: number, host: string, until: number): Promise<boolean> => {
  if (await isFree(port, host)) return true;

  if (Date.now() >= until) return false;

  await wait(200);

  return comesFree(port, host, until);
};

/** The first free port from `port` on. */
export const freePort = async (port: number, host: string): Promise<number> =>
  (await isFree(port, host)) ? port : freePort(port + 1, host);
