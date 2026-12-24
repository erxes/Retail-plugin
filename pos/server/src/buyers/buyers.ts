import {
  CompanyLookup,
  PosBuyer,
  PosBuyerCreate,
  PosBuyers,
  PosBuyerSearch,
  TaxpayerCompany,
} from '@retail/api/pos-client';
import { callRetail } from '#/configs/cloud.ts';
import { tillProcedure } from '#/orders/orders.ts';

// Core's contacts are online only: offline, the till sells without a buyer.

/** Customers or companies matching the cashier's search. */
const search = tillProcedure
  .input(PosBuyerSearch)
  .output(PosBuyers.shape.buyers)
  .handler(
    async ({ context: { till }, input }) =>
      (await callRetail(till, '/buyers/search', PosBuyers, input)).buyers,
  );

/** Adds a customer, or finds the one with that phone or email. */
const create = tillProcedure
  .input(PosBuyerCreate)
  .output(PosBuyer)
  .handler(({ context: { till }, input }) => callRetail(till, '/buyers', PosBuyer, input));

/** The company a receipt is made out to, by its registration or tax number, from the tax office. */
const findCompany = tillProcedure
  .input(CompanyLookup)
  .output(TaxpayerCompany)
  .handler(({ context: { till }, input }) =>
    callRetail(till, '/companies/find', TaxpayerCompany, input),
  );

export const buyerProcedures = { search, create, findCompany };
