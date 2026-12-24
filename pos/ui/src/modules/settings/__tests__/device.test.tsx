import { describe, expect, it, vi } from 'vite-plus/test';
import { standInHub } from '@/test/hub';
import { configOf } from '@/test/standIns';
import { appOf, button, field, openTill, press, type, words } from '@/test/till';
import type { TillApp, Updates } from '@/device/tillApp';

const SETTINGS = '/settings?section=device';

const OWN = 'Компьютерын үндсэн принтер';

const PRINTERS = [
  { id: 'usb:1', name: 'POS-80' },
  { id: 'usb:2', name: 'Office Laser' },
];

/** An app with two printers, and the jobs it was given. */
const withPrinters = (change: Partial<TillApp> = {}) => {
  const print = vi.fn<TillApp['print']>(async () => null);

  return { app: appOf({ printers: async () => PRINTERS, print, ...change }), print };
};

const picked = () => button('Принтер').textContent;

const sharing = () => document.querySelector<HTMLElement>('[role="switch"]');

const pick = async (name: string) => {
  await press('Принтер');
  await press(name);
};

describe('what a device prints on', () => {
  it('is its own printer on 80 mm until one is picked, then that one on the paper picked', async () => {
    const { app, print } = withPrinters();

    standInHub();
    await openTill({ path: SETTINGS, app });

    expect(picked()).toContain(OWN);

    await press('Хэвлэх');

    expect(print).toHaveBeenLastCalledWith({ printer: null, paper: 80 });

    await pick('POS-80');
    await press('58 мм');
    await press('Хэвлэх');

    expect(picked()).toContain('POS-80');
    expect(print).toHaveBeenLastCalledWith({ printer: 'usb:1', paper: 58 });
  });

  it('stays when the session is cleared, unlike the cart', async () => {
    const { app, print } = withPrinters();
    const reload = vi.spyOn(location, 'reload').mockImplementation(() => undefined);

    standInHub({ 'auth/logout': () => ({ ok: true }) });
    await openTill({ app });
    await press('Цэвэр ус — Сагсанд нэмэх');
    await openTill({ path: SETTINGS, app });
    await pick('POS-80');
    await press('58 мм');

    localStorage.removeItem('posSessionToken');
    await openTill({ signedIn: false, app });
    await press('Сессийг цэвэрлээд дахин ачаалах');

    expect(reload).toHaveBeenCalledOnce();

    await openTill({ app });

    expect(words()).toContain('Сагс хоосон');

    await openTill({ path: SETTINGS, app });

    expect(picked()).toContain('POS-80');

    await press('Хэвлэх');

    expect(print).toHaveBeenLastCalledWith({ printer: 'usb:1', paper: 58 });
  });

  it('stays the one picked while it is switched off, and says it is not found', async () => {
    standInHub();
    await openTill({ path: SETTINGS, app: withPrinters().app });
    await pick('POS-80');
    await openTill({ path: SETTINGS, app: withPrinters({ printers: async () => [] }).app });

    expect(picked()).toContain('POS-80 (одоо олдохгүй байна)');
  });

  it('may be a printer on the store’s network, by its address', async () => {
    const { app, print } = withPrinters({ platform: 'android' });

    standInHub();
    await openTill({ path: SETTINGS, app });
    await pick('Сүлжээний принтер (IP хаягаар)');
    await type('Принтерийн IP хаяг', '192.168.1');
    await press('Хадгалах');

    expect(words()).toContain('IP хаяг буруу байна');

    await type('Принтерийн IP хаяг', '192.168.1.50');
    await press('Хадгалах');
    await press('Хэвлэх');

    expect(words()).not.toContain('IP хаяг буруу байна');
    expect(print).toHaveBeenLastCalledWith({ printer: 'tcp:192.168.1.50:9100', paper: 80 });

    await openTill({ path: SETTINGS, app });

    expect(field('Принтерийн IP хаяг').value).toBe('192.168.1.50');
  });
});

describe('the printer of an Android device', () => {
  it('is none until one is picked, and says why a Bluetooth one may be missing', async () => {
    standInHub();
    await openTill({ path: SETTINGS, app: withPrinters({ platform: 'android' }).app });

    expect(picked()).toContain('Сонгоогүй');
    expect(words()).toContain('төхөөрөмжийнхөө тохиргооноос');
    expect(words()).toContain('«Ойролцоох төхөөрөмж»');

    await pick('Android-ийн хэвлэх цонх');

    expect(picked()).toContain('Android-ийн хэвлэх цонх');
  });

  it('is the one its first print asked for', async () => {
    const { app, print } = withPrinters({ platform: 'android' });

    standInHub();
    await openTill({ path: SETTINGS, app });
    await press('Хэвлэх');

    expect(print).not.toHaveBeenCalled();

    await press('POS-80');

    expect(print).toHaveBeenLastCalledWith({ printer: 'usb:1', paper: 80 });
    expect(picked()).toContain('POS-80');
  });
});

describe('the printer of an iPad', () => {
  it('is one on the network or its own print window, as the iPad finds none itself', async () => {
    const { app, print } = withPrinters({ platform: 'ios', printers: async () => [] });

    standInHub();
    await openTill({ path: SETTINGS, app });

    expect(picked()).toContain('Сонгоогүй');
    expect(words()).toContain('iPad нь Bluetooth, USB принтер дээр хэвлэхгүй');
    expect(document.querySelector('[aria-label="Принтер дахин хайх"]')).toBeNull();

    await pick('iPad-ийн хэвлэх цонх (AirPrint)');
    await press('Хэвлэх');

    expect(print).toHaveBeenLastCalledWith({ printer: null, paper: 80 });
  });
});

describe('the settings of a till in a browser', () => {
  it('have nothing of the device: the browser prints and updates by itself', async () => {
    standInHub();
    await openTill({ path: SETTINGS });

    expect(words()).toContain('Харагдах байдал');
    expect(words()).not.toContain('Төхөөрөмж');
  });
});

describe('the profile', () => {
  it('says which till of the POS this device is', async () => {
    const config = configOf('pos-1', 'Салбар дэлгүүр');

    standInHub({
      'configs/current': () => ({ ...config, device: { ...config.device, number: 2 } }),
    });
    await openTill({ path: '/settings' });

    expect(words()).toContain('2-р касс');
  });
});

describe('sharing the till on Windows', () => {
  it('shows where another device opens it once it is on, and can be put off again', async () => {
    let on = false;
    const state = () => ({ on, addresses: on ? ['http://192.168.1.20:3489'] : [] });

    standInHub();
    await openTill({
      path: SETTINGS,
      app: appOf({
        sharing: {
          read: async () => state(),
          change: async (next) => {
            on = next;

            return state();
          },
        },
      }),
    });

    expect(words()).not.toContain('192.168.1.20');
    expect(words()).toContain('Windows зөвшөөрөл асуувал «Allow» дарна уу');
    expect(words()).toContain('энэ кассын принтер дээр гарахгүй');

    expect(sharing()?.getAttribute('aria-checked')).toBe('false');
    sharing()?.click();
    await vi.waitFor(() => expect(words()).toContain('http://192.168.1.20:3489'));

    sharing()?.click();
    await vi.waitFor(() => expect(words()).not.toContain('192.168.1.20'));
  });
});

describe('a new version of the app', () => {
  it('waits for the cashier: installs only once they say so', async () => {
    const install = vi.fn<Updates['install']>(async () => undefined);

    standInHub();
    await openTill({
      app: appOf({
        updates: {
          install,
          onReady: (listener) => {
            listener('1.10.0');

            return () => undefined;
          },
        },
      }),
    });
    await press('Аппыг шинэчлэх');

    expect(words()).toContain('1.10.0');
    expect(words()).toContain('Сагс, борлуулалт хэвээр үлдэнэ');

    await press('Дараа');

    expect(install).not.toHaveBeenCalled();

    await press('Аппыг шинэчлэх');
    await press('Шинэчлэх');

    expect(install).toHaveBeenCalledOnce();
  });

  it('is not looked for on an iPad, whose apps come from the App Store', async () => {
    standInHub();
    await openTill({ path: SETTINGS, app: withPrinters().app });

    expect(words()).toContain('Шинэ хувилбар алга');

    await openTill({ path: SETTINGS, app: appOf({ platform: 'ios', updates: undefined }) });

    expect(words()).toContain('Хувилбар1.4.0');
  });
});
