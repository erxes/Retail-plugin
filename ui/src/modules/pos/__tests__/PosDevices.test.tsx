import { QRCodeSVG } from 'qrcode.react';
import { act } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { getI18n } from 'react-i18next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { PosDevices } from '@/pos/PosDevices.tsx';
import { registerTranslations } from '~/i18n/i18n.ts';
import { button, renderAsOwner, type Sent, standIn } from '~/test/api.tsx';
import { click, settle } from '~/test/render.ts';
import { DEVICE, POS, WHEN } from './stand-ins.ts';

const LINK = 'https://retail.example.mn/pos#K7QF3MWX9P';

const HOUR = 3_600_000;

let devices: (typeof DEVICE)[] = [];

/** Who has a till password. */
let passwords: string[] = [];
let sent: Sent[] = [];

const answerOf = (path: string, input: Record<string, unknown>) => {
  switch (path) {
    case 'posDevices/list':
      return { items: devices };
    case 'pos/passwords':
      return { items: passwords.map((userId) => ({ userId, updatedAt: WHEN })) };
    case 'tillCredentials/addDevice':
      return { code: 'K7QF3MWX9P', link: LINK, expiresAt: new Date('2026-12-16T10:00:00Z') };
    case 'posDevices/disconnect':
      devices = devices.map((device) =>
        device.id === input['id']
          ? { ...device, online: false, disconnectedAt: new Date() }
          : device,
      );

      return devices[0];
    default:
      throw new Error(`No stand-in for ${path}`);
  }
};

beforeEach(() => {
  devices = [];
  passwords = ['cashier'];
  sent = standIn(answerOf);
  // The page reads the tills again by itself: a test says when.
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
});

afterEach(() => {
  vi.useRealTimers();
});

const card = (pos = POS) => renderAsOwner(<PosDevices pos={pos} />);

const dialog = () => document.querySelector('[role="dialog"]');

const rows = () => [...document.querySelectorAll('li')].map((row) => row.textContent);

const question = () => document.querySelector('[role="alertdialog"]');

/** Presses Disconnect in the menu of the only till. */
const askToDisconnect = async () => {
  await click(document.querySelector('[aria-label="More actions"]'));
  await click(document.querySelector('[role="menuitem"]'));
};

/** The two seconds the dialog waits between looks. */
const lookAgain = async () => {
  await act(async () => {
    vi.advanceTimersByTime(2_000);
  });
  await settle();
};

describe('a place’s till devices', () => {
  it('shows each by its number: what it is, its app and when it was last seen', async () => {
    devices = [
      DEVICE,
      {
        ...DEVICE,
        id: 'device-2',
        number: 2,
        platform: 'android',
        model: 'SM-X200',
        version: '1.1.0',
        online: false,
        lastSeenAt: new Date(Date.now() - 3 * HOUR),
      },
      { ...DEVICE, id: 'device-3', number: 3, online: false, disconnectedAt: new Date() },
    ];
    await card();

    expect(rows()).toEqual([
      'Till 1Connected nowWindows · KASS-1 · app 1.0.0',
      'Till 2Seen 3 hours agoAndroid · SM-X200 · app 1.1.0',
      'Till 3DisconnectedWindows · KASS-1 · app 1.0.0Connect again',
    ]);
  });

  it('says in Mongolian when each was last connected', async () => {
    devices = [{ ...DEVICE, online: false, lastSeenAt: new Date(Date.now() - 26 * HOUR) }];
    registerTranslations();
    await getI18n().changeLanguage('mn');

    try {
      await card();
      expect(rows()).toEqual([expect.stringMatching(/^1-р касс1 өдрийн өмнө холбогдсон/)]);
    } finally {
      await getI18n().changeLanguage('en');
    }
  });

  it('says what a device is for while there is none', async () => {
    await card();

    expect(document.body.textContent).toContain('No devices yet');
    expect(document.body.textContent).toContain('open the link it gives on that device');
  });

  it('gives what to open on a new device, and says when it has connected', async () => {
    devices = [DEVICE];
    await card();
    await click(button('Add a device'));
    await settle();

    const drawn = renderToStaticMarkup(<QRCodeSVG value={LINK} size={184} marginSize={3} />);

    expect(sent.find((call) => call.path === 'tillCredentials/addDevice')?.input).toEqual({
      posId: 'pos-1',
    });
    expect(drawn).toContain(
      dialog()?.querySelector('svg[role="img"] path:last-child')?.getAttribute('d'),
    );
    expect(dialog()?.querySelector('input')?.value).toBe(LINK);
    expect(dialog()?.textContent).toContain('K7QF3-MWX9P');
    expect(dialog()?.textContent).toContain('Address: retail.example.mn/pos');
    expect(dialog()?.textContent).toContain('For one device, until Dec 16, 2026');

    const copied = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();

    await click(button('Copy the link'));
    expect(copied).toHaveBeenCalledWith(LINK);

    // The till there was goes on being seen: that is no new one.
    devices = [{ ...DEVICE, lastSeenAt: new Date() }];
    await lookAgain();
    expect(dialog()?.textContent).toContain('Waiting for the device to connect');

    devices = [DEVICE, { ...DEVICE, id: 'device-2', number: 2 }];
    await lookAgain();

    expect(dialog()?.textContent).toContain('Till 2 is connected');
    expect(dialog()?.textContent).toContain('Cashiers sign in on it');
    expect(dialog()?.textContent).not.toContain('K7QF3-MWX9P');

    await click(button('Done'));
    expect(dialog()).toBeNull();
    expect(rows()).toHaveLength(2);
  });

  it.each([
    [
      'picked nobody',
      { ...POS, cashierIds: [], adminIds: [] },
      'pick them in «Who works the tills»',
    ],
    ['set no password', POS, 'none of the people picked has a password'],
  ])('says that nobody can sign in while the POS has %s', async (_what, pos, words) => {
    passwords = [];
    await card(pos);
    expect(document.body.textContent).toContain(words);

    await click(button('Add a device'));
    await settle();
    devices = [DEVICE];
    await lookAgain();

    expect(dialog()?.textContent).toContain('Till 1 is connected');
    expect(dialog()?.textContent).toContain(words);
    expect(dialog()?.textContent).not.toContain('Cashiers sign in on it');
  });

  it('says nothing of passwords once somebody can sign in', async () => {
    await card();

    expect(document.body.textContent).not.toContain('Nobody can sign in');
  });

  it('brings a till back on the same device, with a new code', async () => {
    devices = [DEVICE, { ...DEVICE, id: 'device-2', number: 2, disconnectedAt: new Date() }];
    await card();
    await click(button('Connect again'));
    await settle();
    expect(dialog()?.textContent).toContain('Connect till 2 again');
    expect(dialog()?.textContent).toContain('on the device that was till 2');
    expect(dialog()?.textContent).toContain('its number and the sales it kept');

    devices = [DEVICE, { ...DEVICE, id: 'device-2', number: 2, connectedAt: new Date() }];
    await lookAgain();

    expect(dialog()?.textContent).toContain('Till 2 is connected');
  });

  it('disconnects a till only once asked', async () => {
    devices = [DEVICE];
    await card();

    await askToDisconnect();
    expect(question()?.textContent).toContain('its sales stay on the device');
    expect(question()?.textContent).toContain(
      'lost or stolen, set the cashiers new till passwords',
    );
    await click(button('Go back'));
    expect(question()).toBeNull();

    await askToDisconnect();
    await click(button('Disconnect'));
    await settle();

    expect(sent.filter((call) => call.path === 'posDevices/disconnect')).toEqual([
      { path: 'posDevices/disconnect', input: { id: 'device-1' } },
    ]);
    expect(rows()).toEqual([expect.stringContaining('Disconnected')]);
  });
});
