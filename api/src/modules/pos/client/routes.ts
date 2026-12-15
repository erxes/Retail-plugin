import { bearerOf } from '@erxes/plugin-sdk';
import { ORPCError } from '@orpc/server';
import express, { type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import { logger } from '#/logger.ts';
import { posOfToken } from '../tokens.ts';
import { createBuyer, findBuyerCompany, searchBuyers } from './buyers.ts';
import { clientConfig, configRevision, pingCore, type PosRef } from './config.ts';
import { CompanyLookup } from './contract.ts';
import { reopenedCovers, saveCover, settleReopened } from './covers.ts';
import { cancelTillInvoice, checkTillInvoice, createTillInvoice } from './invoices.ts';
import { saveOrders } from './orders.ts';
import { placeRemainders } from './remainders.ts';
import {
  PosBuyerCreate,
  PosBuyerSearch,
  PosRemainderQuery,
  PushCover,
  PushOrders,
  ReopenedAck,
  TillInvoiceCreate,
  TillInvoiceRef,
} from './schemas.ts';

// The routes a place's POS hub (pos/server) calls, mounted at /pos-client. It signs each request
// with its POS's token (`Authorization: Bearer pos_…`), which says the organisation and the POS.
// Every answer parses with `@retail/api/pos-client` on the hub.

type Answer = (pos: PosRef, req: Request) => Promise<unknown>;

const signedIn =
  (answer: Answer) =>
  async (req: Request, res: Response): Promise<void> => {
    const token = bearerOf(req.headers.authorization);
    const pos = token ? await posOfToken(token) : null;

    if (!pos) {
      res.status(401).json({ message: 'Unknown POS token: set the hub up again with a new one' });

      return;
    }

    res.json(await answer(pos, req));
  };

class BadBody extends Error {}

/** The body parsed with `schema`; one that doesn't parse is a 400 with what is wrong. */
const bodyOf = <T extends z.ZodType>(schema: T, req: Request): z.infer<T> => {
  const parsed = schema.safeParse(req.body);

  if (!parsed.success) throw new BadBody(z.prettifyError(parsed.error));

  return parsed.data;
};

/** A POST the hub signs: its body parsed with `schema`, answered by `answer`. */
const post = <T extends z.ZodType>(
  router: express.Router,
  path: string,
  schema: T,
  answer: (pos: PosRef, body: z.infer<T>) => Promise<unknown>,
) =>
  router.post(
    path,
    signedIn((pos, req) => answer(pos, bodyOf(schema, req))),
  );

export const posClientRoutes = () => {
  const router = express.Router();

  router.use(express.json({ limit: '5mb' }));

  /** The POS, the products with their prices, its till users, eBarimt and gateways. */
  router.get('/config', signedIn(clientConfig));

  /** The config's revision now: the hub pulls the config again when it moved. */
  router.get('/config/revision', signedIn(configRevision));

  /** Whether erxes can serve the till now; a 503 while core doesn't answer. */
  router.get('/ping', signedIn(pingCore));

  /** Paid orders, and orders given back: each answers with its id in retail or why it was refused. */
  post(router, '/orders', PushOrders, async (pos, body) => ({
    orders: await saveOrders(pos, body.orders),
  }));

  /** Retail's customers or companies matching the till's search. */
  post(router, '/buyers/search', PosBuyerSearch, async (pos, body) => ({
    buyers: await searchBuyers(pos, body),
  }));

  /** A customer the cashier adds, or the one retail has with that phone or email. */
  post(router, '/buyers', PosBuyerCreate, createBuyer);

  /** The company a receipt is made out to, by its registration or tax number. */
  post(router, '/companies/find', CompanyLookup, findBuyerCompany);

  /** The products' free stock where the till sells them. */
  post(router, '/remainders', PosRemainderQuery, placeRemainders);

  /** An online payment: core's invoice for the till's unpaid order, through one of its gateways. */
  post(router, '/invoices', TillInvoiceCreate, createTillInvoice);

  /** The invoice as core has it now: the till asks until it is paid. */
  post(router, '/invoices/check', TillInvoiceRef, checkTillInvoice);

  /** The cashier backed out: the waiting invoice is cancelled. */
  post(router, '/invoices/cancel', TillInvoiceRef, cancelTillInvoice);

  /** A cash-up the cashier confirmed. */
  post(router, '/covers', PushCover, saveCover);

  /** The cash-ups the office sent back, for the hub to open again. */
  router.get('/covers/reopened', signedIn(reopenedCovers));

  /** The ones the hub has opened again. */
  post(router, '/covers/reopened', ReopenedAck, settleReopened);

  // A bad body or a refusal says why; anything else is logged.
  router.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (error instanceof BadBody) {
      res.status(400).json({ message: error.message });

      return;
    }

    if (error instanceof ORPCError && error.status < 500) {
      res.status(error.status).json({ message: error.message });

      return;
    }

    logger.error({ err: error }, 'POS hub request failed');
    res
      .status(error instanceof ORPCError ? error.status : 500)
      .json({ message: error instanceof ORPCError ? error.message : 'Something went wrong' });
  });

  return router;
};
