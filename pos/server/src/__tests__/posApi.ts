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
 * What PosAPI got and gave back. `refuse` answers receipts with an error; `down` drops every
 * connection unanswered, as PosAPI not running.
 */
export const posApi = {
  puts: [] as z.infer<typeof Put>[],
  returns: [] as z.infer<typeof Bill>[],
  control: { refuse: false, down: false },
};

export const BILL_DATE = '2026-11-25 10:00:00';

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

  if (posApi.control.down) {
    request.socket.destroy();

    return;
  }

  if (request.url !== '/rest/receipt') {
    reply(404, { message: 'not found' });

    return;
  }

  if (request.method === 'DELETE') {
    posApi.returns.push(Bill.parse(await bodyOf(request)));
    reply(200, {});

    return;
  }

  if (posApi.control.refuse) {
    reply(200, { status: 'ERROR', message: 'Merchant not registered' });

    return;
  }

  posApi.puts.push(Put.parse(await bodyOf(request)));
  reply(200, {
    status: 'SUCCESS',
    id: `bill-${posApi.puts.length}`,
    date: BILL_DATE,
    lottery: 'AB 12345678',
    qrData: `qr-${posApi.puts.length}`,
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

/** Forgets what PosAPI got and answers again. */
export const resetPosApi = () => {
  posApi.puts = [];
  posApi.returns = [];
  posApi.control = { refuse: false, down: false };
};
