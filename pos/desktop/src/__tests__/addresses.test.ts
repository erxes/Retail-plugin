import type { NetworkInterfaceInfo } from 'node:os';
import { describe, expect, it } from 'vite-plus/test';
import { storeAddresses } from '../addresses.ts';

const ipv4 = (address: string, mac = '3c:52:82:11:22:33'): NetworkInterfaceInfo => ({
  address,
  mac,
  family: 'IPv4',
  netmask: '255.255.255.0',
  cidr: `${address}/24`,
  internal: address.startsWith('127.'),
});

const ipv6: NetworkInterfaceInfo = {
  address: 'fe80::1',
  mac: '3c:52:82:11:22:33',
  family: 'IPv6',
  netmask: 'ffff:ffff:ffff:ffff::',
  cidr: 'fe80::1/64',
  internal: false,
  scopeid: 4,
};

describe('the addresses other devices open the till at', () => {
  it('are those of the store’s networks, with the till’s port', () => {
    const adapters = {
      Ethernet: [ipv6, ipv4('192.168.1.20')],
      'Wi-Fi': [ipv4('10.0.0.7', 'a4:c3:f0:11:22:33')],
      'Loopback Pseudo-Interface 1': [ipv4('127.0.0.1', '00:00:00:00:00:00')],
    };

    expect(storeAddresses(adapters, 3489)).toEqual([
      'http://192.168.1.20:3489',
      'http://10.0.0.7:3489',
    ]);
  });

  it('are none of a virtual machine, a VPN or a cable that leads nowhere', () => {
    const adapters = {
      'vEthernet (Default Switch)': [ipv4('172.28.0.1', '00:15:5d:01:02:03')],
      'Ethernet 3': [ipv4('192.168.56.1', '0a:00:27:00:00:0b')],
      'VMware Network Adapter VMnet8': [ipv4('192.168.80.1', '00:50:56:c0:00:08')],
      'Radmin VPN': [ipv4('26.10.11.12')],
      'Ethernet 2': [ipv4('169.254.10.20')],
      Ethernet: [ipv4('192.168.1.20')],
    };

    expect(storeAddresses(adapters, 3489)).toEqual(['http://192.168.1.20:3489']);
  });

  it('are a virtual switch’s when the computer reaches the store through it alone', () => {
    const adapters = { 'vEthernet (Store)': [ipv4('192.168.1.20', '00:15:5d:01:02:03')] };

    expect(storeAddresses(adapters, 3490)).toEqual(['http://192.168.1.20:3490']);
  });
});
