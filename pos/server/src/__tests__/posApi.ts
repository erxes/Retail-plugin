import { once } from 'node:events';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { z } from 'zod';

// A stand-in for PosAPI 3.0, the tax office's program on the shop's machine. It listens on a port
// the system picks: a fixed one in the ephemeral range can already be another socket's.

const Bill = z.object({ id: z.string(), date: z.string() });

/** What PosAPI got, parsed loosely: tests read the buyer, the receipts' taxes and the payments. */
const Put = z.looseObject({
  type: z.string(),
  totalAmount: z.number(),
  totalVAT: z.number(),
  totalCityTax: z.number(),
  merchantTin: z.string(),
  customerTin: z.string().optional(),
  consumerNo: z.string().optional(),
  receipts: z.array(
    z.looseObject({
      taxType: z.string(),
      totalAmount: z.number(),
      items: z.array(z.looseObject({ name: z.string(), qty: z.number(), totalAmount: z.number() })),
    }),
  ),
  payments: z.array(z.looseObject({ code: z.string(), paidAmount: z.number() })),
});

/**
 * What PosAPI got and gave back. `refuse` answers receipts with an error; `cut` issues them, but its
 * answer never arrives; `held` holds the answers back until it resolves.
 */
export const posApi: {
  puts: z.infer<typeof Put>[];
  returns: z.infer<typeof Bill>[];
  control: { refuse: boolean; cut: boolean; held?: Promise<void> };
} = { puts: [], returns: [], control: { refuse: false, cut: false } };

export const BILL_DATE = '2026-11-25 10:00:00';

/** Core's eBarimt config the POS issues with, but for where its PosAPI is: VAT and city tax. */
export const TAXPAYER = {
  id: 'ebarimt-1',
  name: 'Main shop',
  companyName: 'Cafe LLC',
  merchantTin: '12345678901',
  posNo: '',
  districtCode: '0101',
  branchNo: '',
  vatPercent: 10,
  cityTaxPercent: 1,
  classificationCode: '1234567',
};

const bodyOf = async (request: IncomingMessage) => {
  let text = '';

  for await (const chunk of request) text += String(chunk);

  const parsed: unknown = JSON.parse(text);

  return parsed;
};

const handle = async (request: IncomingMessage, response: ServerResponse) => {
  const reply = (status: number, body: unknown) => {
    response.writeHead(status, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify(body));
  };

  if (request.url !== '/rest/receipt') {
    reply(404, { message: 'not found' });

    return;
  }

  if (request.method === 'DELETE') {
    posApi.returns.push(Bill.parse(await bodyOf(request)));

    if (posApi.control.cut) {
      request.socket.destroy();

      return;
    }

    reply(200, {});

    return;
  }

  if (posApi.control.refuse) {
    reply(200, { status: 'ERROR', message: 'Merchant not registered' });

    return;
  }

  const number = posApi.puts.push(Put.parse(await bodyOf(request)));

  await posApi.control.held;

  if (posApi.control.cut) {
    request.socket.destroy();

    return;
  }

  reply(200, {
    status: 'SUCCESS',
    id: `bill-${number}`,
    date: BILL_DATE,
    lottery: 'AB 12345678',
    qrData: `qr-${number}`,
  });
};

const server = createServer((request, response) => {
  handle(request, response).catch((error: unknown) => {
    response.writeHead(500);
    response.end(error instanceof Error ? error.message : 'failed');
  });
});

/** Starts the stand-in; its address goes in the config's eBarimt `posApiUrl`. */
export const startPosApi = () =>
  new Promise<{ url: string; close: () => void }>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();

      if (!address || typeof address === 'string') {
        reject(new Error('The stand-in PosAPI is not on a port'));

        return;
      }

      resolve({
        url: `http://127.0.0.1:${address.port}`,
        close: () => {
          server.close();
        },
      });
    });
  });

/** An address of this machine where no program is: PosAPI not running. */
export const nobodyAt = async () => {
  const taken = createServer().listen(0, '127.0.0.1');

  await once(taken, 'listening');

  const address = taken.address();

  await new Promise((done) => taken.close(done));

  return `http://127.0.0.1:${address && typeof address === 'object' ? address.port : 0}`;
};

/** Forgets what PosAPI got and answers again. */
export const resetPosApi = () => {
  posApi.puts = [];
  posApi.returns = [];
  posApi.control = { refuse: false, cut: false };
};
