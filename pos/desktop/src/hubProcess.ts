import { getCACertificates, setDefaultCACertificates } from 'node:tls';
import { pathToFileURL } from 'node:url';

// The process the hub runs in, a child of the app. The hub itself is pos/server's bundle, whose file
// is the one argument; this only gives it what a Windows app needs besides.

const [hubFile] = process.argv.slice(2);

if (!hubFile) throw new Error('The hub needs its file');

// Node trusts its own list of certificates. An antivirus that reads https puts its own in Windows',
// where browsers find it: without these the till would be offline on a computer that is not.
setDefaultCACertificates([
  ...new Set([...getCACertificates('default'), ...getCACertificates('system')]),
]);

// Windows has no signal to end a program with: the app says so, and the hub ends as on one.
process.parentPort.once('message', () => {
  process.emit('SIGTERM', 'SIGTERM');
});

import(pathToFileURL(hubFile).href).catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
  process.exit(1);
});
