import { describe, expect, it, vi } from 'vite-plus/test';
import { standInHub } from '@/test/hub';
import { COLLEAGUE, orderOf, receiptOf } from '@/test/standIns';
import { appOf, button, openTill, press, scan, settle, type, words } from '@/test/till';
import type { PrintProblem, TillApp } from '@/device/tillApp';

const HISTORY = '/history?orderId=o1';

const AGAIN = '#0007 захиалгын баримтыг «Захиалгын түүх»-ээс дахин хэвлэж болно.';

const paidOrder = () =>
  standInHub({
    'orders/detail': () => orderOf('o1', '20261201_0007'),
    'receipts/ofOrder': () => [receiptOf('o1')],
  });

/** What is on the paper now, or nothing while none prints. */
const paper = () => document.querySelector('.print-portal')?.textContent ?? null;

/** An app whose printer keeps what each job was and what was on its paper. */
const printer = (answer: TillApp['print'] = async () => null, change: Partial<TillApp> = {}) => {
  const printed: { job: Parameters<TillApp['print']>[0]; paper: string | null }[] = [];

  const app = appOf({
    print: (job) => {
      printed.push({ job, paper: paper() });

      return answer(job);
    },
    ...change,
  });

  return { app, printed };
};

describe('a receipt printed by the till’s app', () => {
  it('goes to the app with nothing asked, its order and tax receipt on the paper', async () => {
    const { app, printed } = printer();

    paidOrder();
    await openTill({ path: HISTORY, app });
    await press('Баримт хэвлэх');

    expect(printed).toHaveLength(1);
    expect(printed[0]?.job).toEqual({ printer: null, paper: 80 });
    expect(printed[0]?.paper).toContain('Салбар дэлгүүр');
    expect(printed[0]?.paper).toContain('Цэвэр ус');
    expect(printed[0]?.paper).toContain('000000000000000000000000000000001');
    expect(paper()).toBeNull();
    expect(words()).not.toContain('дахин хэвлэ');
  });

  it('names who sold, not who prints it again', async () => {
    const { app, printed } = printer();

    standInHub({
      'orders/detail': () => ({ ...orderOf('o1', '20261201_0007'), userId: COLLEAGUE.id }),
      'receipts/ofOrder': () => [receiptOf('o1')],
    });
    await openTill({ path: HISTORY, app });
    await press('Баримт хэвлэх');

    expect(printed[0]?.paper).toContain('Ажилтан: Ээлжийн кассчин');
  });

  it.each<[PrintProblem, string, string]>([
    ['no-printer', 'Принтер олдсонгүй', 'Принтерээ асааж холбоод'],
    ['no-permission', 'Принтер ашиглах зөвшөөрөл алга', '«Зөвшөөрөх» дарна уу'],
    ['unreachable', 'Принтер хариу өгөхгүй байна', 'сүлжээндээ холбогдсон эсэхийг'],
    ['failed', 'Хэвлэж чадсангүй', 'Цаас дууссан'],
  ])(
    'says what %s is, what to do, whose receipt it is and where to print it',
    async (problem, title, toDo) => {
      paidOrder();
      await openTill({ path: HISTORY, app: printer(async () => problem).app });
      await press('Баримт хэвлэх');

      expect(words()).toContain(title);
      expect(words()).toContain(toDo);
      expect(words()).toContain(AGAIN);
      expect(paper()).toBeNull();
    },
  );

  it('is a failed print when the app breaks off', async () => {
    paidOrder();
    await openTill({
      path: HISTORY,
      app: printer(async () => {
        throw new Error('The window is gone');
      }).app,
    });
    await press('Баримт хэвлэх');

    expect(words()).toContain('Хэвлэж чадсангүй');
    expect(words()).not.toContain('The window is gone');
  });

  it('leaves the till to sell while the printer is slow, and prints the next one after it', async () => {
    const answers: ((problem: PrintProblem | null) => void)[] = [];

    const { app, printed } = printer(
      () => new Promise<PrintProblem | null>((resolve) => answers.push(resolve)),
    );

    paidOrder();
    await openTill({ path: HISTORY, app });
    await press('Баримт хэвлэх');
    await press('Баримт хэвлэх');
    await press('Борлуулалт');
    await press('Цэвэр ус — Сагсанд нэмэх');

    expect(words()).toContain('Төлбөр төлөх1,200₮');
    expect(printed).toHaveLength(1);

    answers[0]?.(null);
    await settle();

    expect(printed).toHaveLength(2);

    answers[1]?.(null);
    await settle();

    expect(paper()).toBeNull();
  });
});

describe('the first print on Android, where no printer was picked yet', () => {
  const KNOWN = [
    { id: 'bt:00:11:22:33:44:55', name: 'Inner printer' },
    { id: 'usb:1155:22339', name: 'POS-58 USB' },
  ];

  const openAndroid = async (printers = KNOWN) => {
    const android = printer(undefined, { platform: 'android', printers: async () => printers });

    paidOrder();
    await openTill({ path: HISTORY, app: android.app });
    await press('Баримт хэвлэх');

    return android;
  };

  it('asks which one, prints on it, and asks no more', async () => {
    const { printed } = await openAndroid();

    expect(words()).toContain('Аль принтер дээр хэвлэх вэ?');
    expect(printed).toEqual([]);

    await press('POS-58 USB');

    expect(printed.map(({ job }) => job)).toEqual([{ printer: 'usb:1155:22339', paper: 80 }]);
    expect(printed[0]?.paper).toContain('Цэвэр ус');

    await press('Баримт хэвлэх');

    expect(printed).toHaveLength(2);
    expect(words()).not.toContain('Аль принтер дээр хэвлэх вэ?');
  });

  it('may be Android’s own print window, or a printer on the network by its address', async () => {
    const { printed } = await openAndroid();

    await press('58 мм');
    await press('Сүлжээний принтер (IP хаягаар)');
    await type('Принтерийн IP хаяг', '192.168.1');
    await press('Хэвлэх');

    expect(words()).toContain('IP хаяг буруу байна');

    await type('Принтерийн IP хаяг', '192.168.1.50');
    await press('Хэвлэх');

    expect(printed[0]?.job).toEqual({ printer: 'tcp:192.168.1.50:9100', paper: 58 });

    localStorage.removeItem('printer');

    const own = await openAndroid([]);

    await press('Android-ийн хэвлэх цонх');

    expect(own.printed[0]?.job).toEqual({ printer: null, paper: 58 });
  });

  it('says why a Bluetooth printer may be missing', async () => {
    await openAndroid([]);

    expect(words()).toContain('«Ойролцоох төхөөрөмж» зөвшөөрөл');
  });

  it('prints nothing when it is closed, and says where the receipt is', async () => {
    const { printed } = await openAndroid();

    await press('Одоо хэвлэхгүй');

    expect(printed).toEqual([]);
    expect(words()).toContain(AGAIN);
    expect(words()).not.toContain('Аль принтер дээр хэвлэх вэ?');

    await press('Баримт хэвлэх');

    expect(words()).toContain('Аль принтер дээр хэвлэх вэ?');
  });

  it('is not picked by the Enter of the next scan', async () => {
    const { printed } = await openAndroid();

    expect(document.activeElement?.getAttribute('role')).toBe('dialog');

    await scan('4865000000011');

    expect(printed).toEqual([]);
  });
});

describe('a receipt printed from a browser', () => {
  it('goes to the browser’s own dialog, and stays on the page until that has it', async () => {
    const onPaper: (string | null)[] = [];
    const print = vi.fn<() => void>(() => void onPaper.push(paper()));

    vi.stubGlobal('print', print);
    paidOrder();
    await openTill({ path: HISTORY });
    await press('Баримт хэвлэх');

    expect(onPaper).toHaveLength(1);
    expect(onPaper[0]).toContain('Цэвэр ус');
    expect(paper()).toContain('Цэвэр ус');

    window.dispatchEvent(new Event('afterprint'));
    await settle();

    expect(paper()).toBeNull();
    expect(print).toHaveBeenCalledTimes(1);
    expect(() => button('Дахин оролдох')).toThrow('No «Дахин оролдох»');
    vi.unstubAllGlobals();
  });
});
