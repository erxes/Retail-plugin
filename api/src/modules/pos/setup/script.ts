import { CODE_LENGTH, CODE_LETTERS, LOOKALIKES, SETUP_PATH } from './codes.ts';

/**
 * What the setup page does in the browser. It keeps the parts for the device it is opened on
 * (`data-for`), puts the code, from the link or typed, into the link that opens the app, and leads
 * whoever comes back from installing it to step 2. Without it the page shows every part.
 */
export const SCRIPT = String.raw`
(() => {
  const agent = navigator.userAgent;
  // A tablet that asks for desktop pages says Linux or Macintosh, but it has a touch screen.
  const touch = navigator.maxTouchPoints > 0;

  const platform = () => {
    if (/iPhone|iPod/.test(agent)) return 'iphone';
    if (/iPad/.test(agent) || (/Macintosh/.test(agent) && touch)) return 'ipad';
    if (/Android/.test(agent) || (/Linux/.test(agent) && touch)) return 'android';
    return /Windows/.test(agent) ? 'windows' : 'other';
  };

  const browser = () => {
    if (/Edg\//.test(agent)) return 'edge';
    return /Chrome\//.test(agent) && !/OPR\/|YaBrowser\//.test(agent) ? 'chrome' : 'other-browser';
  };

  const here = [platform(), browser()];

  if (/Windows NT 6\./.test(agent)) here.push('old-windows');
  // Messenger and the like open a link in a view of their own, which downloads nothing.
  if (/; wv\)/.test(agent)) here.push('in-app');

  const showParts = () => {
    document.querySelectorAll('[data-for]').forEach((part) => {
      part.hidden = !part.dataset.for.split(' ').some((one) => here.includes(one));
    });
  };

  const sayModel = (model) => {
    if (here[0] === 'android' && /SM-|Samsung/.test(model)) here.push('samsung');
    showParts();
  };

  sayModel(agent);
  // Chrome on Android names the device only when asked, and only over https.
  if (navigator.userAgentData && navigator.userAgentData.getHighEntropyValues)
    navigator.userAgentData.getHighEntropyValues(['model']).then((known) => sayModel(known.model), () => {});

  if (/^mn/.test(navigator.language)) {
    document.querySelectorAll('[data-mn]').forEach((word) => {
      word.textContent = word.dataset.mn;
    });
  }

  const letters = ${JSON.stringify(CODE_LETTERS)};
  const lookalikes = ${JSON.stringify(LOOKALIKES)};

  const codeFrom = (typed) => {
    const code = Array.from(typed.toUpperCase(), (letter) => lookalikes[letter] || letter)
      .filter((letter) => letters.includes(letter))
      .join('');

    return code.length === ${CODE_LENGTH} ? code : '';
  };

  /** Whether the keyboard was left in Mongolian: letters no code has, not even by their looks. */
  const isCyrillic = (typed) =>
    Array.from(typed.toUpperCase()).some((letter) => /[А-ЯЁӨҮ]/.test(letter) && !lookalikes[letter]);

  const find = (id) => document.getElementById(id);
  const input = find('code');
  const problem = find('problem');
  const cyrillic = find('cyrillic');
  const copy = find('copy');
  const step = find('connecting');
  const next = find('next');
  const address = find('address').textContent;

  const show = () => {
    const code = codeFrom(input.value);
    const grouped = code.slice(0, 5) + '-' + code.slice(5);

    find('typed').textContent = code ? grouped : '—';
    find('hint').hidden = Boolean(code);
    cyrillic.hidden = !isCyrillic(input.value);
    // Over plain http a page may not copy: the text is there to be typed.
    copy.hidden = !code || !navigator.clipboard;
    copy.textContent = 'Холбоосыг хуулах';

    if (code || !cyrillic.hidden) problem.hidden = true;
    if (code) input.value = grouped;
  };

  const readLink = () => {
    const code = codeFrom(location.hash);

    if (code) input.value = code;
    show();
  };

  input.addEventListener('input', show);
  find('connect').addEventListener('submit', (event) => {
    event.preventDefault();

    const code = codeFrom(input.value);

    if (!code) {
      problem.hidden = !cyrillic.hidden;
      input.focus();
      return;
    }

    location.href = 'erxes-pos://connect?url=' + encodeURIComponent(address) + '&code=' + code;
  });
  copy.addEventListener('click', () => {
    navigator.clipboard.writeText(address + '${SETUP_PATH}#' + codeFrom(input.value)).then(
      () => {
        copy.textContent = 'Хуулсан';
      },
      () => {
        copy.hidden = true;
      },
    );
  });
  // A newer link opened in the same tab changes only what is after the #.
  addEventListener('hashchange', readLink);
  readLink();

  // Whoever comes back from installing the app is led to step 2. When it was downloaded is kept for
  // the tab, as a tablet short of memory loads the page anew; a browser may refuse to keep anything.
  const DOWNLOADED = 'downloaded-at';
  // The browser's own questions take the page's focus too, but nobody has installed it this soon.
  const INSTALLED_IN = 20000;
  let downloadedAt = 0;
  let isBack = false;
  let isSeen = false;

  try {
    downloadedAt = Number(sessionStorage.getItem(DOWNLOADED));
  } catch {}

  const lead = () => {
    const isInstalled = downloadedAt > 0 && Date.now() - downloadedAt > INSTALLED_IN;

    isBack = isBack || (isInstalled && !document.hidden);
    find('steps').classList.toggle('back', isBack);
    find('now').hidden = !isBack;
    next.hidden = !isBack || isSeen;
  };

  document.querySelectorAll('[data-download]').forEach((link) => {
    link.addEventListener('click', () => {
      downloadedAt = Date.now();

      try {
        sessionStorage.setItem(DOWNLOADED, String(downloadedAt));
      } catch {}
    });
  });
  addEventListener('focus', lead);
  document.addEventListener('visibilitychange', lead);
  new IntersectionObserver(
    (entries) => {
      isSeen = entries[entries.length - 1].isIntersecting;
      lead();
    },
    // Seen once its title is, not by its edge.
    { rootMargin: '0px 0px -90px' },
  ).observe(step);
  next.addEventListener('click', () => {
    step.scrollIntoView();
    (codeFrom(input.value) ? find('open') : input).focus({ preventScroll: true });
  });
  lead();
})();
`;
