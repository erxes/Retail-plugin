import type { NetworkInterfaceInfo } from 'node:os';

/** Adapters no other device of the store is behind: virtual machines', VPNs', Bluetooth's. */
const VIRTUAL_NAMES =
  /virtual|vethernet|vmware|vmnet|vbox|hyper-v|docker|wsl|tailscale|zerotier|wireguard|vpn|\btap\b|^utun|radmin|hamachi|bluetooth|loopback|bridge/i;

/** The same by the first bytes of their hardware address: VMware's, VirtualBox's, Hyper-V's, Docker's. */
const VIRTUAL_MACS = /^(?:00:05:69|00:0c:29|00:1c:14|00:50:56|08:00:27|0a:00:27|00:15:5d|02:42)/i;

/** An address a computer gives itself when the network gave it none. */
const SELF_GIVEN = /^169\.254\./;

/**
 * The addresses the store's other devices can open the till at, from what `networkInterfaces()`
 * says. A virtual adapter's counts only when there is no other: with some of them the real one has
 * no address of its own.
 */
export const storeAddresses = (
  adapters: Partial<Record<string, NetworkInterfaceInfo[]>>,
  port: number,
) => {
  const found = Object.entries(adapters).flatMap(([name, infos = []]) =>
    infos
      .filter(({ family, internal, address }) => {
        return family === 'IPv4' && !internal && !SELF_GIVEN.test(address);
      })
      .map(({ address, mac }) => ({
        address: `http://${address}:${port}`,
        virtual: VIRTUAL_NAMES.test(name) || VIRTUAL_MACS.test(mac),
      })),
  );

  const real = found.filter(({ virtual }) => !virtual);

  return (real.length > 0 ? real : found).map(({ address }) => address);
};
