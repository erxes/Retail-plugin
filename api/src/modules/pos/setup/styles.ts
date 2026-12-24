/** The setup page's styles: big targets, one column on a phone and two on a till's screen. */
export const STYLES = `
:root {
  color-scheme: light dark;
  --page: #f4f4f5;
  --card: #ffffff;
  --text: #18181b;
  --quiet: #5b5b63;
  --line: #dcdce0;
  --accent: #4f46e5;
  --on-accent: #ffffff;
  --key: #ececf0;
  --note: #fff4e5;
  --note-line: #f0b26b;
  --problem: #b42318;
  --tint: #ecebfd;
}
@media (prefers-color-scheme: dark) {
  :root {
    --page: #141416;
    --card: #1e1e21;
    --text: #f4f4f5;
    --quiet: #a9a9b2;
    --line: #38383f;
    --accent: #5f57ee;
    --key: #303036;
    --note: #33261a;
    --note-line: #8a5a22;
    --problem: #ff9b8f;
    --tint: #2b2a50;
  }
}
* { box-sizing: border-box; }
@media (prefers-reduced-motion: no-preference) {
  html { scroll-behavior: smooth; }
}
[hidden] { display: none !important; }
body {
  margin: 0;
  background: var(--page);
  color: var(--text);
  font: 17px/1.5 system-ui, -apple-system, 'Segoe UI', Roboto, 'Noto Sans', sans-serif;
}
main { max-width: 1040px; margin: 0 auto; padding: 24px 16px 40px; }
h1, h2, h3, p, ol, dl, dd { margin: 0; }
h1 { font-size: 28px; line-height: 1.2; letter-spacing: -0.01em; text-wrap: balance; }
h2 { display: flex; align-items: center; gap: 12px; font-size: 21px; line-height: 1.3; }
h3 { font-size: 17px; }
a { color: inherit; }
.brand { margin-bottom: 4px; color: var(--quiet); font-size: 15px; font-weight: 600; }
.lead { margin-top: 6px; color: var(--quiet); }
.quiet { color: var(--quiet); font-size: 15px; }
.note {
  margin-top: 16px;
  padding: 14px 16px;
  border: 1px solid var(--note-line);
  border-radius: 12px;
  background: var(--note);
}
.steps { display: grid; gap: 16px; margin-top: 20px; }
.card {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 20px 16px;
  border: 1px solid var(--line);
  border-radius: 16px;
  background: var(--card);
}
.card > div { display: grid; gap: 14px; }
#connecting { scroll-margin-top: 16px; }
.number {
  display: grid;
  flex: none;
  place-items: center;
  width: 34px;
  height: 34px;
  border-radius: 50%;
  background: var(--accent);
  color: var(--on-accent);
  font-size: 18px;
}
button {
  min-height: 48px;
  padding: 0 18px;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: var(--card);
  color: inherit;
  font: inherit;
  font-size: 15px;
  font-weight: 600;
  cursor: pointer;
}
.button {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  width: 100%;
  min-height: 60px;
  padding: 10px 16px;
  border: 0;
  border-radius: 12px;
  background: var(--accent);
  color: var(--on-accent);
  font-size: 19px;
  font-weight: 600;
  text-align: center;
  text-decoration: none;
  cursor: pointer;
  user-select: none;
}
.button:active { opacity: 0.85; }
.back [data-download] { border: 1px solid var(--line); background: var(--card); color: inherit; }
.back #connecting { border-color: var(--accent); box-shadow: 0 0 0 3px var(--accent); }
.now { padding: 12px 14px; border-radius: 10px; background: var(--tint); font-weight: 600; }
.next {
  position: fixed;
  inset: auto 0 0;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  min-height: 64px;
  border: 0;
  border-radius: 0;
  background: var(--accent);
  color: var(--on-accent);
  font-size: 18px;
}
.next svg { flex: none; width: 24px; height: 24px; }
.button svg { flex: none; width: 26px; height: 26px; }
:focus-visible { outline: 3px solid var(--accent); outline-offset: 3px; }
ol { display: grid; gap: 14px; padding-left: 24px; }
li::marker { color: var(--quiet); font-weight: 600; }
b { font-weight: 600; }
kbd {
  display: inline-block;
  padding: 1px 8px;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: var(--key);
  font: inherit;
  font-size: 15px;
  font-weight: 600;
}
.file { overflow-wrap: anywhere; }
.window {
  display: grid;
  gap: 12px;
  margin-top: 10px;
  padding: 14px 16px 16px;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: var(--page);
  font-size: 14px;
  line-height: 1.4;
}
.window strong { font-size: 17px; font-weight: 600; }
.window u { margin-block: 4px; }
.smart { border: 0; border-radius: 4px; background: #005a9e; color: #ffffff; }
.blocked { background: #ffffff; color: #1b1b1b; }
.blocked .choice { border: 1px solid #c8c8cc; border-radius: 4px; }
.blocked .choice:first-child { border-color: #0067c0; background: #0067c0; color: #ffffff; }
.choices { display: flex; align-items: center; justify-content: flex-end; gap: 20px; }
.choice { padding: 5px 14px; border: 1px solid #ffffff99; }
.press { justify-self: start; border-radius: 3px; outline: 3px solid #ffb800; outline-offset: 4px; }
.card > details { display: block; }
details { border: 1px solid var(--line); border-radius: 10px; font-size: 15px; }
summary { padding: 12px 14px; font-weight: 600; cursor: pointer; }
details > :not(summary) { margin: 0 14px 14px; }
.allow { display: flex; align-items: center; justify-content: space-between; }
.switch {
  position: relative;
  flex: none;
  width: 40px;
  height: 22px;
  border-radius: 11px;
  background: var(--accent);
}
.switch::after {
  position: absolute;
  inset: 3px 3px 3px auto;
  width: 16px;
  border-radius: 50%;
  background: var(--on-accent);
  content: '';
}
form { display: grid; gap: 14px; }
label { display: grid; gap: 6px; font-weight: 600; }
input {
  width: 100%;
  min-height: 64px;
  border: 2px solid var(--line);
  border-radius: 12px;
  background: var(--card);
  color: inherit;
  font: 600 26px/1.2 ui-monospace, 'Cascadia Mono', Consolas, 'Roboto Mono', monospace;
  letter-spacing: 0.06em;
  text-align: center;
  text-transform: uppercase;
}
input::placeholder { color: var(--quiet); opacity: 0.45; }
.problem { color: var(--problem); font-weight: 600; }
.manual { padding-top: 16px; border-top: 1px solid var(--line); justify-items: start; }
dl { display: grid; gap: 10px; }
dl > div { display: grid; grid-template-columns: 52px minmax(0, 1fr); align-items: baseline; }
dt { color: var(--quiet); }
code {
  overflow-wrap: anywhere;
  font: 600 16px/1.35 ui-monospace, 'Cascadia Mono', Consolas, 'Roboto Mono', monospace;
  user-select: all;
}
@media (min-width: 900px) {
  main { padding: 32px 24px; }
  h1 { font-size: 32px; }
  .steps { grid-template-columns: 1fr 1fr; gap: 20px; margin-top: 24px; }
  .card { padding: 24px; }
}
`;
