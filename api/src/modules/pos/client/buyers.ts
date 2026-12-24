import { and, asc, eq, or } from 'drizzle-orm';
import type { z } from 'zod';
import { withOrg } from '#/db/client.ts';
import { companies, customers } from '#/db/schema.ts';
import { companiesMatching } from '#/modules/contacts/companies.ts';
import { customersMatching } from '#/modules/contacts/customers.ts';
import { findCompany } from '#/modules/ebarimt/register.ts';
import type { PosRef } from '../tokens.ts';
import type { CompanyLookup, PosBuyer } from './contract.ts';
import type { PosBuyerCreate, PosBuyerSearch } from './schemas.ts';

// The till finds the buyer among retail's customers and companies, or adds a customer, so a paid
// order names a contact retail has.

const SEARCH_LIMIT = 20;

type Customer = Pick<
  typeof customers.$inferSelect,
  'id' | 'firstName' | 'lastName' | 'primaryPhone' | 'primaryEmail'
>;

const asBuyer = (customer: Customer): PosBuyer => ({
  id: customer.id,
  kind: 'customer',
  name: [customer.firstName, customer.lastName].filter(Boolean).join(' '),
  phone: customer.primaryPhone,
  email: customer.primaryEmail,
  code: null,
});

const customerColumns = {
  id: customers.id,
  firstName: customers.firstName,
  lastName: customers.lastName,
  primaryPhone: customers.primaryPhone,
  primaryEmail: customers.primaryEmail,
};

/** Active customers or companies whose name, phone, email or register matches. */
export const searchBuyers = ({ orgId }: PosRef, input: z.infer<typeof PosBuyerSearch>) =>
  withOrg(orgId, async (tx): Promise<PosBuyer[]> => {
    if (input.kind === 'company') {
      const found = await tx
        .select({
          id: companies.id,
          name: companies.primaryName,
          phone: companies.primaryPhone,
          email: companies.primaryEmail,
          code: companies.registerNumber,
        })
        .from(companies)
        .where(and(eq(companies.status, 'active'), companiesMatching(input.search)))
        .orderBy(asc(companies.primaryName))
        .limit(SEARCH_LIMIT);

      return found.map((company) => ({ ...company, kind: 'company' }));
    }

    const found = await tx
      .select(customerColumns)
      .from(customers)
      .where(and(eq(customers.status, 'active'), customersMatching(input.search)))
      .orderBy(asc(customers.firstName))
      .limit(SEARCH_LIMIT);

    return found.map(asBuyer);
  });

/** The customer with this phone or email, made when retail has none. */
export const createBuyer = ({ orgId, posId }: PosRef, input: z.infer<typeof PosBuyerCreate>) =>
  withOrg(orgId, async (tx) => {
    const same = [
      input.primaryPhone ? eq(customers.primaryPhone, input.primaryPhone) : undefined,
      input.primaryEmail ? eq(customers.primaryEmail, input.primaryEmail) : undefined,
    ].filter((condition) => condition !== undefined);

    const [found] = await tx
      .select(customerColumns)
      .from(customers)
      .where(or(...same))
      .limit(1);

    if (found) return asBuyer(found);

    const [made] = await tx
      .insert(customers)
      .values({
        orgId,
        firstName: input.firstName,
        lastName: input.lastName ?? null,
        primaryPhone: input.primaryPhone ?? null,
        primaryEmail: input.primaryEmail ?? null,
        createdBy: `pos:${posId}`,
      })
      .returning(customerColumns);

    if (!made) throw new Error('The customer was not added');

    return asBuyer(made);
  });

/** A company's tax number and name for its receipt, from the tax office through core. */
export const findBuyerCompany = ({ orgId }: PosRef, input: z.infer<typeof CompanyLookup>) =>
  findCompany(orgId, input.no);
