// What the window shows while the till's hub starts, and when it does not: pages of the app's own.

const STYLE = `
  :root { color-scheme: light dark; }
  body {
    margin: 0; min-height: 100vh; display: grid; place-content: center; justify-items: center;
    gap: 16px; padding: 32px; box-sizing: border-box; text-align: center;
    font: 20px/1.5 'Segoe UI', system-ui, sans-serif;
    color: light-dark(#18181b, #fafafa); background: light-dark(#ffffff, #09090b);
  }
  h1 { margin: 0; font-size: 36px; font-weight: 600; }
  p { margin: 0; max-width: 32em; text-wrap: balance; }
  a {
    margin: 16px 0; padding: 18px 48px; border-radius: 10px; font-size: 24px; font-weight: 600;
    color: #ffffff; background: #5048e5; text-decoration: none;
  }
  a:hover, a:focus-visible { background: #4338ca; }
  small { font-size: 15px; color: light-dark(#71717a, #a1a1aa); overflow-wrap: anywhere; }
  .wait {
    width: 40px; height: 40px; border-radius: 50%; border: 4px solid light-dark(#e4e4e7, #27272a);
    border-top-color: #5048e5; animation: turn 1s linear infinite;
  }
  @keyframes turn { to { transform: rotate(1turn); } }
`;

const escaped = (text: string) =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

const page = (body: string) => {
  const html = `<!doctype html><html lang="mn"><head><meta charset="utf-8"><title>erxes POS</title>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<style>${STYLE}</style></head><body>${body}</body></html>`;

  return `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
};

/** The hub is on its way. */
export const startingScreen = () =>
  page('<div class="wait"></div><p role="status">Касс нээгдэж байна…</p>');

/** The hub does not start. The button is a link to the till: the window takes it as another try. */
export const problemScreen = (till: string, logFile: string) =>
  page(`<h1>Касс нээгдсэнгүй</h1>
<p>Дахин оролдоно уу. Болохгүй бол компьютерээ унтраагаад асаана уу.</p>
<a href="${till}" role="button">Дахин оролдох</a>
<small>Тусламж авахдаа энэ файлыг илгээнэ үү:<br>${escaped(logFile)}</small>`);
