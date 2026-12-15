import { format } from 'date-fns';
import { z } from 'zod';
import type { Bank, Config } from '@/lib/types';

// A bank's card terminal is an app on the cashier's machine, which the browser calls on
// localhost. At a cash-up each is asked to settle: to close its day's batch and say what it took.

/** What a terminal answered: its body as it came, parsed when it was JSON, and the HTTP status. */
const readResponse = async (response: Response) => {
  const text = await response.text();
  let result: unknown = text;

  try {
    result = JSON.parse(text);
  } catch {
    // Some terminals answer in plain text.
  }

  return { httpStatus: response.status, result };
};

/** A payment type's settings as erxes keeps them: JSON text, `{ "port": "8500" }` for a terminal. */
const settingsOf = (config: Config, bank: Bank): Record<string, unknown> => {
  const text = config.pos.paymentTypes.find((one) => one.type === bank)?.config;

  try {
    return z.record(z.string(), z.unknown()).parse(JSON.parse(text || '{}'));
  } catch {
    return {};
  }
};

const portOf = (settings: Record<string, unknown>) =>
  typeof settings.port === 'string' || typeof settings.port === 'number'
    ? String(settings.port)
    : '';

const toBase64 = (value: unknown) =>
  btoa(String.fromCodePoint(...new TextEncoder().encode(JSON.stringify(value))));

const fromBase64 = (text: string): unknown =>
  JSON.parse(
    new TextDecoder().decode(Uint8Array.from(atob(text), (char) => char.codePointAt(0) ?? 0)),
  );

const khaan = async () =>
  readResponse(
    await fetch('http://localhost:27028', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        service_name: 'doSettlement',
        service_params: { db_ref_no: format(new Date(), 'yyyyMMHHmmss') },
      }),
    }),
  );

/** What Golomt's terminal app takes with every request. */
const GOLOMT_DATA = {
  operationCode: '26',
  amount: '0',
  bandWidth: '115200',
  timeout: '540000',
  currencyCode: '496',
  cMode: '',
  cMode2: '',
  additionalData: '',
  cardEntryMode: '',
  fileData: '',
  requestID: '0',
  portNo: '9',
};

/** This device's Golomt terminal, from the till's settings. */
export interface GolomtDevice {
  terminalId: string;
  portNo: string;
}

/** Golomt answers with its receipt in base64 inside `PosResult`: kept decoded beside the answer. */
const golomt = async (settings: Record<string, unknown>, device: GolomtDevice) => {
  const data = {
    ...GOLOMT_DATA,
    ...settings,
    portNo: device.portNo || GOLOMT_DATA.portNo,
    operationCode: '59',
    terminalID: device.terminalId,
  };

  const path = `http://localhost:${portOf(settings) || '8500'}/requestToPos/message`;
  const answered = await readResponse(await fetch(`${path}?data=${toBase64(data)}`));

  try {
    const { PosResult } = z.object({ PosResult: z.string() }).parse(answered.result);
    const terminal = z.object({ data: z.string().optional() }).parse(JSON.parse(PosResult));

    return terminal.data ? { ...answered, receipt: fromBase64(terminal.data) } : answered;
  } catch {
    // The answer is kept as it came even when it can't be decoded.
    return answered;
  }
};

/** TDB's terminal app, which Capitron's terminals run too. */
const ecr = async (settings: Record<string, unknown>) =>
  readResponse(
    await fetch(`http://localhost:${portOf(settings) || '8088'}/ecrt1000`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
      body: new URLSearchParams({ operation: 'Settlement', hostIndex: '0', ecrRefNo: '0' }),
    }),
  );

/** Asks the bank's terminal on this machine to settle, and answers with what it said. */
export const settle = (config: Config, bank: Bank, device: GolomtDevice): Promise<unknown> => {
  const settings = settingsOf(config, bank);

  if (bank === 'khaanCard') return khaan();

  return bank === 'golomtCard' ? golomt(settings, device) : ecr(settings);
};
