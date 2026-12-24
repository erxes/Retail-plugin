import { randomBytes } from 'node:crypto';
import type { Request, Response } from 'express';
import { config } from '#/config.ts';
import { SCRIPT } from './script.ts';
import { NOTES, stepsOf } from './steps.ts';
import { STYLES } from './styles.ts';

// The page a new till's link opens, on the till itself: it leads to the right app and hands it the
// code. Anyone may open it. It is the same for all, asks no other server for anything, and the code
// stays in the browser, as a link's part after the # does.

const FAVICON =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='7' fill='%234f46e5'/%3E%3Cpath d='M9 9l14 14M23 9L9 23' stroke='white' stroke-width='3' stroke-linecap='round'/%3E%3C/svg%3E";

/** Only the page's own style and script run, and no other page may show it in a frame. */
const policyOf = (nonce: string) =>
  [
    "default-src 'none'",
    `script-src 'nonce-${nonce}'`,
    `style-src 'nonce-${nonce}'`,
    'img-src data:',
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ].join('; ');

const escaped = (text: string) =>
  text.replaceAll(/[&<>"']/g, (letter) => `&#${letter.charCodeAt(0)};`);

const pageOf = (nonce: string) => `<!doctype html>
<html lang="mn" translate="no">
<head>
<meta charset="utf-8">
<meta name="google" content="notranslate">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>erxes POS: касс холбох</title>
<meta name="description" content="Windows компьютер, Android төхөөрөмжийг касс болгоно.">
<link rel="icon" href="${FAVICON}">
<style nonce="${nonce}">${STYLES}</style>
</head>
<body>
<main>
<p class="brand">erxes POS</p>
<header data-for="windows android other">
  <h1>Энэ төхөөрөмжийг касс болгох</h1>
  <p class="lead">Аппаа суулгаад, кодоороо холбоход касс бэлэн болно.</p>
</header>
<header data-for="ipad">
  <h1>Энэ iPad-ыг касс болгох</h1>
  <p class="lead">erxes POS апп суусан бол кодоороо холбоход касс бэлэн болно.</p>
</header>
${NOTES}
${stepsOf(escaped(config.publicUrl))}
</main>
<script nonce="${nonce}">${SCRIPT}</script>
</body>
</html>`;

export const setupPage = (_req: Request, res: Response) => {
  const nonce = randomBytes(16).toString('base64');

  res
    .set({
      'content-security-policy': policyOf(nonce),
      'cache-control': 'no-store',
      'referrer-policy': 'no-referrer',
      'x-content-type-options': 'nosniff',
    })
    .type('html')
    .send(pageOf(nonce));
};
