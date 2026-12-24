import { z } from 'zod';
import type { Printer } from '@/device/tillApp';

/** The port receipt printers take what they print on. */
const PORT = '9100';

const Address = z.ipv4();

/** Whether a printer was picked by its address, not from what the device found. */
export const isNetworkPrinter = (printer: Printer) => printer.id.startsWith('tcp:');

/** The printer at an address as typed: `192.168.1.50`, or `192.168.1.50:9101`; null when it is none. */
export const networkPrinter = (typed: string): Printer | null => {
  const [host = '', port = PORT, ...rest] = typed.trim().split(':');

  if (rest.length || !Address.safeParse(host).success) return null;

  if (!/^\d{1,5}$/u.test(port) || Number(port) < 1 || Number(port) > 65_535) return null;

  return { id: `tcp:${host}:${port}`, name: port === PORT ? host : `${host}:${port}` };
};
