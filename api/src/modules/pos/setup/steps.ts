// The setup page's two steps: download and install the app, then connect it. `data-for` names the
// devices and browsers a part is for; the page's script hides the rest. What stops people halfway is
// said in the order it comes up and in the words the device itself shows; what only some devices do
// is folded away.

const DOWNLOADS = 'https://github.com/erxes/Retail-plugin/releases/download/pos';

const WINDOWS_APP = 'erxes-POS-Setup.exe';

const ANDROID_APP = 'erxes-POS.apk';

const DOWNLOAD_ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2M7 11l5 5 5-5M12 4v12"/></svg>`;

const download = (file: string, label: string) =>
  `<a class="button" data-download href="${DOWNLOADS}/${file}">${DOWNLOAD_ICON}${label}</a>`;

/** What Android, its Chrome and Google Play Protect say, in English and in Mongolian. */
const ANDROID = {
  harmful: ['File might be harmful', 'Файл аюултай байж магадгүй'],
  download: ['Download anyway', 'Ямартай ч татах'],
  open: ['Open', 'Нээх'],
  blocked: [
    '…isn’t allowed to install unknown apps from this source.',
    '…энэ эх сурвалжаас тодорхойгүй аппууд суулгахыг зөвшөөрөөгүй.',
  ],
  cancel: ['Cancel', 'Болих'],
  settings: ['Settings', 'Тохиргоо'],
  allow: ['Allow from this source', 'Энэ эх сурвалжаас зөвшөөрөх'],
  install: ['Install', 'Суулгах'],
  unknown: ['App scan recommended', 'Аппыг скан хийхийг санал болгосон'],
  scan: ['Scan app', 'Аппыг скан хийх'],
  done: ['Done', 'Болсон'],
} as const;

/** Android's words in English; the script puts the Mongolian ones in on a device that has them. */
const says = (words: keyof typeof ANDROID, tag = 'kbd') => {
  const [english, mongolian] = ANDROID[words];

  return `<${tag} data-mn="${mongolian}">${english}</${tag}>`;
};

const WINDOWS_STEPS = `
<ol data-for="windows">
  <li data-for="edge">Edge татахыг зогсоовол файлын мөрөн дээр <kbd>⋯</kbd> › <kbd>Keep</kbd>, гарсан цонхонд <kbd>Show more</kbd> › <kbd>Keep anyway</kbd> дарна.</li>
  <li data-for="chrome">Chrome «Suspicious download blocked» гэвэл тэр мөрийг нь дараад <kbd>Download suspicious file</kbd> эсвэл <kbd>Keep</kbd> дарна.</li>
  <li data-for="other-browser">Хөтөч анхааруулбал файлыг хадгалахыг зөвшөөрнө.</li>
  <li>Татсан <b class="file">${WINDOWS_APP}</b> файлыг нээнэ.</li>
  <li>Ийм цонх гарвал <kbd>More info</kbd>, дараа нь <kbd>Run anyway</kbd> дарна.
    <div class="window smart" aria-hidden="true">
      <strong>Windows protected your PC</strong>
      <span>Microsoft Defender SmartScreen prevented an unrecognized app from starting.</span>
      <u class="press">More info</u>
      <div class="choices"><span class="choice press">Run anyway</span><span class="choice">Don’t run</span></div>
    </div>
  </li>
  <li>Суулгаж дуусахад апп өөрөө нээгдэнэ. <b>Энэ хуудас руугаа буцаж ирээд 2-р алхмыг хийнэ.</b></li>
</ol>
<details data-for="windows">
  <summary>«Smart App Control» гэсэн цонх гарвал</summary>
  <div class="window blocked" aria-hidden="true">
    <strong>Smart App Control blocked an app that may be unsafe</strong>
    <span>We blocked ${WINDOWS_APP} because we could not verify its publisher to confirm it was safe to run.</span>
    <div class="choices"><span class="choice">Okay</span><span class="choice">Get apps from the Store</span></div>
  </div>
  <p>Энэ компьютерт апп одоохондоо суухгүй, тойрч гарах арга алга. <kbd>Okay</kbd> дараад менежертээ хэлнэ үү. Энэ холбоосыг өөр Windows компьютер эсвэл Android төхөөрөмж дээр нээж, түүнийг касс болгоно.</p>
</details>`;

const ANDROID_STEPS = `
<ol data-for="android">
  <li>«${says('harmful', 'span')}» гэвэл ${says('download')} дарна.</li>
  <li>Татаж дуусахад дээр гарах ${says('open')} дарж <b class="file">${ANDROID_APP}</b> файлаа нээнэ. <span class="quiet">Алга болчихвол дэлгэцийн дээд ирмэгээс доош чирээд, мэдэгдлээс нь нээнэ.</span></li>
  <li>Ийм цонх гарвал ${says('settings')} дарж, дараагийн цонхонд зөвшөөрлийг асаана. <span class="quiet">Өөрөө буцахгүй бол <kbd>←</kbd> дарна.</span>
    <div class="window" aria-hidden="true">
      ${says('blocked', 'span')}
      <div class="choices">${says('cancel', 'span')}<b class="press">${says('settings', 'span')}</b></div>
    </div>
    <div class="window allow" aria-hidden="true">${says('allow', 'span')}<i class="switch press"></i></div>
  </li>
  <li>${says('install')} дарна.</li>
  <li>«${says('unknown', 'span')}» гэвэл ${says('scan')} дарж хүлээгээд, ${says('install')} дарна.</li>
  <li>${says('done')} дарж, <b>энэ хуудас руугаа буцаад 2-р алхмыг хийнэ.</b> <span class="quiet">Тохиргооны цонх үлдсэн бол <kbd>←</kbd> дарна.</span></li>
</ol>
<details data-for="samsung">
  <summary>Samsung «Auto Blocker» гэж зогсоовол</summary>
  <p><kbd>Settings</kbd> › <kbd>Security and privacy</kbd> › <kbd>Auto Blocker</kbd> дотор унтраагаад, татсан файлаа дахин нээнэ. Дараа нь асаавал апп шинэчлэгдэхгүй.</p>
</details>`;

const INSTALL = `
<section class="card" aria-labelledby="install" data-for="windows android other">
  <h2 id="install"><span class="number">1</span>Аппаа суулгах</h2>
  <div data-for="windows other">${download(WINDOWS_APP, 'Windows аппыг татах')}</div>
  <div data-for="android other">${download(ANDROID_APP, 'Android аппыг татах')}</div>
  ${WINDOWS_STEPS}
  ${ANDROID_STEPS}
  <p class="quiet" data-for="windows">Android төхөөрөмж дээр бол <a href="${DOWNLOADS}/${ANDROID_APP}">Android аппыг татна</a>.</p>
  <p class="quiet" data-for="android">Windows компьютер дээр бол <a href="${DOWNLOADS}/${WINDOWS_APP}">Windows аппыг татна</a>.</p>
</section>`;

const connect = (address: string) => `
<section class="card" id="connecting" aria-labelledby="connect-title" data-for="windows android other ipad">
  <h2 id="connect-title"><span class="number" data-for="windows android other">2</span>Кодоороо холбох</h2>
  <p class="now" id="now" hidden>Апп суусан бол одоо энд холбоно.</p>
  <form id="connect">
    <label>Код
      <input id="code" name="code" placeholder="XXXXX-XXXXX" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false" enterkeyhint="go" aria-describedby="hint">
    </label>
    <p class="quiet" id="hint">Гарынхаа хэлийг англи (EN) болгож бичнэ. Кодонд 0, O, 1, I, L байхгүй.</p>
    <p class="problem" id="cyrillic" role="alert" hidden>Монгол үсэг бичигдэж байна. Гарынхаа хэлийг англи (EN) болгоод кодоо дахин бичнэ үү.</p>
    <p class="problem" id="problem" role="alert" hidden>Менежерийн өгсөн 10 тэмдэгттэй кодыг бүтнээр нь бичнэ үү.</p>
    <button class="button" id="open">Аппыг нээж холбох</button>
    <p class="quiet" data-for="windows">Хөтөч асуувал <kbd data-for="chrome">Open erxes POS</kbd><kbd data-for="edge other-browser">Open</kbd> дарна.</p>
    <p class="quiet" data-for="ipad">Safari асуувал <kbd>Open</kbd> дарна.</p>
  </form>
  <div class="manual">
    <h3>Апп нээгдэхгүй бол</h3>
    <p data-for="windows android other">Апп суугаагүй бол 1-р алхмаас эхэлнэ.</p>
    <p>Суусан бол аппаа өөрөө нээгээд холбоосоо буулгана, эсвэл код, хаягаа бичнэ.</p>
    <button type="button" id="copy" hidden>Холбоосыг хуулах</button>
    <dl>
      <div><dt>Код</dt><dd><code id="typed">—</code></dd></div>
      <div><dt>Хаяг</dt><dd><code id="address">${address}</code></dd></div>
    </dl>
  </div>
</section>`;

/** Said first, to who can't set a till up here, or not this way. */
export const NOTES = `
<p class="note" data-for="old-windows">Энэ компьютерийн Windows хуучин байна. Апп Windows 10 болон түүнээс шинэ хувилбар дээр ажиллана.</p>
<p class="note" data-for="in-app">Энэ хуудас Messenger зэрэг өөр апп дотор нээгдсэн тул татаж чадахгүй. Дээд буланд байгаа <kbd>⋮</kbd> цэснээс <kbd>Open in Chrome</kbd> эсвэл <kbd>Open in external browser</kbd> сонгоно уу.</p>
<p class="note" data-for="other">Апп Windows компьютер, Android төхөөрөмж дээр ажиллана. Энэ холбоосыг касс болгох төхөөрөмж дээрээ нээнэ үү.</p>`;

/**
 * A shop can't get the iPad app yet, as it isn't in the App Store, and there is none for an iPhone:
 * both open a Windows till of the store instead.
 */
const IOS = `
<section class="card" data-for="ipad iphone">
  <h1 data-for="iphone">iPhone дээр апп суухгүй</h1>
  <h2 data-for="ipad">Апп суугаагүй бол</h2>
  <p data-for="ipad">iPad-ийн апп App Store-д хараахан гараагүй байна.</p>
  <p>Оронд нь дэлгүүрийн Windows кассыг эндээс нээж зарна:</p>
  <ol>
    <li>Windows касс дээрээ «Тохиргоо › Төхөөрөмж» хэсгийн <b>«Бусад төхөөрөмжөөс нээх»</b>-ийг асаана.</li>
    <li>Windows сүлжээний зөвшөөрөл асуувал <kbd>Allow</kbd> дарна.</li>
    <li>Энэ төхөөрөмжөө Windows касстай <b>нэг Wi-Fi</b>-д холбоно.</li>
    <li>Windows касс дээр гарсан QR-ыг энэ төхөөрөмжийн камераар уншуулна, эсвэл хаягийг нь Safari дээр бичнэ.</li>
  </ol>
  <p class="note">Баримт кассын принтер дээр биш, энэ төхөөрөмжөөс хэвлэгдэнэ: AirPrint-тэй принтер хэрэгтэй.</p>
  <details>
    <summary>Нээгдэхгүй бол</summary>
    <p>Windows касс асаалттай, апп нь нээлттэй эсэхийг шалгана. Windows асуухад <kbd>Cancel</kbd> дарсан бол дахин асуухгүй: <kbd>Windows Security</kbd> › <kbd>Firewall &amp; network protection</kbd> › <kbd>Allow an app through firewall</kbd> дотор erxes POS-ийг зөвшөөрнө.</p>
  </details>
  <p>Windows компьютер эсвэл Android төхөөрөмжийг касс болгох бол энэ холбоосыг тэр төхөөрөмж дээрээ нээнэ.</p>
</section>`;

/** Leads whoever comes back from the app to step 2, while that is off their screen. */
const NEXT = `
<button type="button" class="next" id="next" hidden>Апп суусан бол 2-р алхам<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14M6 13l6 6 6-6"/></svg></button>`;

/** The steps, `address` being what the app asks for besides the code: retail's own. */
export const stepsOf = (address: string) =>
  `<div class="steps" id="steps">${INSTALL}${connect(address)}${IOS}</div>${NEXT}`;
