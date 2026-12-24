import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { serveApp } from '#/test/till.ts';
import { type DEVICES, type Opened, openPage } from './setupBrowser.ts';

let base = '';
let close = () => {};

beforeAll(async () => {
  ({ base, close } = await serveApp());
});

afterAll(() => {
  close();
});

const openOn = (device: keyof typeof DEVICES, opened?: Opened) => openPage(base, device, opened);

const EXE = 'erxes-POS-Setup.exe';
const APK = 'erxes-POS.apk';

/** The link that opens the app with the code K7QF3-MWX9P. */
const APP_LINK = 'erxes-pos://connect?url=http%3A%2F%2Flocalhost%3A3399&code=K7QF3MWX9P';

describe('the page a new till’s link opens', () => {
  it('runs nothing but its own script, and asks no other server for anything', async () => {
    const answers = await Promise.all([fetch(`${base}/pos`), fetch(`${base}/pos`)]);
    const [html = '', again = ''] = await Promise.all(answers.map((answer) => answer.text()));
    const policy = answers[0]?.headers.get('content-security-policy') ?? '';
    const nonce = /script-src 'nonce-([^']+)'/.exec(policy)?.[1] ?? '';

    expect(answers[0]?.status).toBe(200);
    expect(answers[0]?.headers.get('content-type')).toContain('text/html');
    expect(policy).toContain("default-src 'none'");
    expect(policy).toContain("frame-ancestors 'none'");
    expect(policy).not.toMatch(/unsafe|https?:|\*/);
    expect(nonce).toMatch(/.{20,}/);
    expect(again).not.toContain(nonce);

    const { window } = await openOn('windows');
    const tags = [...window.document.querySelectorAll('script, style, link, img, iframe')];

    expect(html.match(/<(script|style) nonce="[^"]+"/g)).toEqual([
      `<style nonce="${nonce}"`,
      `<script nonce="${nonce}"`,
    ]);
    expect(
      tags.flatMap((tag) => tag.getAttribute('src') ?? tag.getAttribute('href') ?? []),
    ).toEqual([expect.stringMatching(/^data:/)]);
  });

  it('leads each device to its own app, with the other’s a press away', async () => {
    const windows = await openOn('windows');

    expect(windows.files('a.button')).toEqual([EXE]);
    expect(windows.files('p a')).toEqual([APK]);

    const android = await openOn('android');

    expect(android.files('a.button')).toEqual([APK]);
    expect(android.files('p a')).toEqual([EXE]);
    expect((await openOn('tablet')).files('a.button')).toEqual([APK]);

    // Neither runs on a Mac: whoever looks at the link there sees both.
    const mac = await openOn('mac');

    expect(mac.files('a.button')).toEqual([EXE, APK]);
    expect(mac.says('касс болгох төхөөрөмж дээрээ нээнэ')).toBe(true);
  });

  it('says what stops a download in the words of the browser in hand', async () => {
    const rest = 'More info Run anyway Okay';

    expect((await openOn('edge')).keys()).toBe(`⋯ Keep Show more Keep anyway ${rest} Open`);
    expect((await openOn('windows')).keys()).toBe(
      `Download suspicious file Keep ${rest} Open erxes POS`,
    );
    expect((await openOn('firefox')).keys()).toBe(`${rest} Open`);
  });

  it('sends whoever Smart App Control stops to another device', async () => {
    const windows = await openOn('windows');

    expect(windows.says('«Smart App Control» гэсэн цонх гарвал')).toBe(true);
    expect(windows.says('менежертээ хэлнэ үү')).toBe(true);
    expect(windows.says('өөр Windows компьютер эсвэл Android төхөөрөмж дээр нээж')).toBe(true);
    expect((await openOn('android')).says('Smart App Control')).toBe(false);
  });

  it('leads through Android’s windows in their order, in the words it has', async () => {
    expect((await openOn('android')).keys()).toBe(
      'Download anyway Open Settings ← Install Scan app Install Done ←',
    );

    const mongolian = await openOn('tablet', { language: 'mn-MN' });

    expect(mongolian.keys()).toBe(
      'Ямартай ч татах Нээх Тохиргоо ← Суулгах Аппыг скан хийх Суулгах Болсон ←',
    );
    expect(mongolian.says('«Аппыг скан хийхийг санал болгосон» гэвэл')).toBe(true);
  });

  it('tells of Samsung’s Auto Blocker on a Samsung only', async () => {
    expect((await openOn('tablet', { model: 'SM-X210' })).says('Auto Blocker')).toBe(true);
    expect((await openOn('messenger')).says('Auto Blocker')).toBe(true);
    expect((await openOn('tablet', { model: 'V2s' })).says('Auto Blocker')).toBe(false);
    expect((await openOn('tablet')).says('Auto Blocker')).toBe(false);
  });

  it('leads whoever comes back from the app to step 2', async () => {
    const page = await openOn('android', { hash: '#K7QF3MWX9P' });

    expect(page.says('энэ хуудас руугаа буцаад 2-р алхмыг хийнэ')).toBe(true);
    expect(page.says('одоо энд холбоно')).toBe(false);

    // Chrome's own question is answered in a moment: nothing is installed by then.
    page.download(3);
    expect(page.says('одоо энд холбоно')).toBe(false);

    page.download(60);
    expect(page.says('одоо энд холбоно')).toBe(true);
    page.press('Апп суусан бол 2-р алхам');
    expect(page.focused()).toBe('open');

    // A tablet short of memory loads the page anew.
    const again = await openOn('android', { kept: page.kept(), ago: 300 });

    expect(again.says('одоо энд холбоно')).toBe(true);
    // With no code in its link, there is one to type.
    again.press('Апп суусан бол 2-р алхам');
    expect(again.focused()).toBe('code');
  });

  it('connects an iPad with the app, and sends one without it to a Windows till', async () => {
    const ipad = await openOn('ipad', { hash: '#K7QF3MWX9P' });

    expect(ipad.says('Энэ iPad-ыг касс болгох')).toBe(true);
    expect(ipad.files('a.button')).toEqual([]);
    expect(ipad.says('1-р алхмаас эхэлнэ')).toBe(false);
    expect(ipad.says('App Store-д хараахан гараагүй')).toBe(true);
    expect(ipad.says('«Бусад төхөөрөмжөөс нээх»-ийг асаана')).toBe(true);
    expect(ipad.says('нэг Wi-Fi-д холбоно')).toBe(true);
    expect(ipad.says('энэ төхөөрөмжөөс хэвлэгдэнэ')).toBe(true);
    expect(ipad.keys()).toMatch(/^Open Allow/);
    await expect(ipad.connect()).resolves.toBe(APP_LINK);
  });

  it('sends an iPhone to a Windows till, and warns who can’t install here', async () => {
    const iphone = await openOn('iphone', { hash: '#K7QF3MWX9P' });

    expect(iphone.says('iPhone дээр апп суухгүй')).toBe(true);
    expect(iphone.says('Аппыг нээж холбох')).toBe(false);
    expect(iphone.says('App Store')).toBe(false);
    expect(iphone.says('«Бусад төхөөрөмжөөс нээх»-ийг асаана')).toBe(true);

    expect((await openOn('messenger')).says('Messenger')).toBe(true);
    expect((await openOn('android')).says('Messenger')).toBe(false);
    expect((await openOn('oldWindows')).says('Windows 10')).toBe(true);
    expect((await openOn('windows')).says('Windows 10')).toBe(false);
  });

  it('opens the app with the code of the link, or the one typed', async () => {
    const linked = await openOn('android', { hash: '#K7QF3MWX9P' });

    expect(linked.code()).toBe('K7QF3-MWX9P');
    await expect(linked.connect()).resolves.toBe(APP_LINK);

    const typed = await openOn('windows');

    await expect(typed.connect()).resolves.toBe(`${base}/pos`);
    expect(typed.says('10 тэмдэгттэй кодыг бүтнээр')).toBe(true);

    // On a keyboard left in Mongolian: К and Р only look like K and P.
    typed.type('к7qf3 mwx9р');

    expect(typed.code()).toBe('K7QF3-MWX9P');
    expect(typed.says('10 тэмдэгттэй кодыг бүтнээр')).toBe(false);
    await expect(typed.connect()).resolves.toBe(APP_LINK);
  });

  it('says so when a code is typed with the keyboard in Mongolian', async () => {
    const page = await openOn('windows');

    expect(page.says('Гарынхаа хэлийг англи (EN) болгож бичнэ')).toBe(true);
    expect(page.says('Кодонд 0, O, 1, I, L байхгүй')).toBe(true);

    // K7QF3 by the keys, read as nothing a code has.
    page.type('о7фө3');
    expect(page.says('Монгол үсэг бичигдэж байна')).toBe(true);
    await page.connect();
    expect(page.says('Монгол үсэг бичигдэж байна')).toBe(true);
    expect(page.says('10 тэмдэгттэй кодыг бүтнээр')).toBe(false);

    page.type('K7QF3MWX9P');
    expect(page.says('Монгол үсэг бичигдэж байна')).toBe(false);
    expect(page.says('0, O, 1, I, L')).toBe(false);
  });

  it('takes the code of a newer link opened in the same tab', async () => {
    const page = await openOn('windows', { hash: '#K7QF3MWX9P' });

    page.window.location.hash = '#ABCDE23456';
    await page.window.happyDOM.waitUntilComplete();

    expect(page.code()).toBe('ABCDE-23456');
  });
});
