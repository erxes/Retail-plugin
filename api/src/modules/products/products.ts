import { passCoreError } from '@erxes/plugin-sdk';
import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import type { Tx } from '#/db/client.ts';
import { PRODUCT_STATUSES } from '#/db/schema.ts';
import { reads } from '#/orpc.ts';
import { PERMISSIONS } from '#/permissions.ts';
import { catalogOf, lookupProducts } from './core.ts';
import { Product, productsOf, retailProduct, termsOf } from './terms.ts';

const Id = z.string().trim().min(1).max(100);

/** A page of products as core pages them: by its cursor, the count on the first page. */
const ProductPage = z.object({
  data: z.array(Product),
  pageInfo: z.object({ hasNextPage: z.boolean(), endCursor: z.string().nullable() }),
  totalCount: z.number().optional(),
});

export const notFound = () => new ORPCError('NOT_FOUND', { message: 'No such product' });

/** One product as retail shows it, archived too. */
const productOf = async (tx: Tx, orgId: string, id: string) => {
  const product = (await productsOf(tx, orgId, [id])).get(id);

  if (!product) throw notFound();

  return product;
};

/** Products a sale may name, by id: each must exist and be active. */
export const activeProducts = async (orgId: string, ids: string[]) => {
  const found = await lookupProducts(orgId, ids);
  const missing = ids.find((id) => !found.has(id));

  if (missing) throw new ORPCError('NOT_FOUND', { message: `No such product: ${missing}` });

  const archived = [...found.values()].find((product) => product.status !== 'active');

  if (archived)
    throw new ORPCError('BAD_REQUEST', { message: `The product ${archived.name} is archived` });

  return found;
};

const list = reads(PERMISSIONS.productView)
  .route({ method: 'GET', summary: 'List products, the newest first' })
  .input(
    z.object({
      search: z.string().trim().max(100).optional(),
      categoryId: Id.optional(),
      status: z.enum(PRODUCT_STATUSES).optional(),
      cursor: Id.optional(),
      limit: z.coerce.number().int().min(1).max(100).default(50),
    }),
  )
  .output(ProductPage)
  .handler(async ({ input, context: { tx, member } }) => {
    const page = await catalogOf(member.orgId).list(input).catch(passCoreError('products'));

    const terms = await termsOf(
      tx,
      page.data.map((product) => product.id),
    );

    return {
      data: page.data.map((product) => retailProduct(product, terms.get(product.id))),
      pageInfo: page.pageInfo,
      totalCount: page.totalCount,
    };
  });

const byIds = reads(PERMISSIONS.productView)
  .route({ method: 'GET', summary: 'Get products by id, archived ones too' })
  .input(z.object({ ids: z.array(Id).max(500) }))
  .output(z.object({ data: z.array(Product) }))
  .handler(async ({ input, context: { tx, member } }) => {
    const found = await productsOf(tx, member.orgId, input.ids);

    return { data: input.ids.flatMap((id) => found.get(id) ?? []) };
  });

const get = reads(PERMISSIONS.productView)
  .route({ method: 'GET', summary: 'Get one product' })
  .input(z.object({ id: z.string() }))
  .output(Product)
  .handler(({ input, context: { tx, member } }) => productOf(tx, member.orgId, input.id));

export const productReads = { list, byIds, get };
