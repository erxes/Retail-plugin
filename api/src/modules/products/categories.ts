import { ProductCategory as CoreCategory } from '@erxes/core-contract';
import { passCoreError } from '@erxes/plugin-sdk';
import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import { core } from '#/core.ts';
import { callsCore, reads } from '#/orpc.ts';
import { PERMISSIONS } from '#/permissions.ts';
import { catalogChanged } from './catalogCopy.ts';

const Id = z.string().trim().min(1).max(100);

/** A category as core answers it, its date as a date. */
const ProductCategory = CoreCategory.omit({ createdAt: true }).extend({
  createdAt: z.coerce.date(),
});

const CategoryFields = z.object({
  code: z.string().trim().min(1).max(60),
  name: z.string().trim().min(1).max(100),
  parentId: Id.nullish().transform((id) => id ?? null),
});

const categoryErrors = {
  CODE_TAKEN: { status: 409, message: 'Another category has this code' },
  CYCLE: { status: 400, message: 'A category can’t sit under itself or one of its own' },
};

const categoriesOf = (orgId: string) => core.forOrg(orgId).productCategories;

const allOf = async (orgId: string) =>
  (await categoriesOf(orgId).list().catch(passCoreError('product categories'))).data;

/** Whether `parentId` is the category itself or one under it. */
const underItself = (
  all: { id: string; parentId: string | null }[],
  id: string,
  parentId: string | null,
) => {
  const parentOf = new Map(all.map((category) => [category.id, category.parentId]));
  const seen = new Set<string>();

  for (let at = parentId; at !== null && !seen.has(at); at = parentOf.get(at) ?? null) {
    if (at === id) return true;

    seen.add(at);
  }

  return false;
};

/** What core answers to a change, once the catalog's copy knows it moved. */
const changing = async <T>(orgId: string, change: Promise<T>) => {
  const done = await change.catch(passCoreError('product categories'));

  catalogChanged(orgId);

  return done;
};

/** Checks a category's parent and code against the others before core saves it. */
const checked = async (orgId: string, fields: z.infer<typeof CategoryFields>, id = '') => {
  const all = await allOf(orgId);

  if (fields.parentId && !all.some((category) => category.id === fields.parentId))
    throw new ORPCError('NOT_FOUND', { message: 'No such category' });

  return {
    codeTaken: all.some((category) => category.code === fields.code && category.id !== id),
    cycle: id !== '' && underItself(all, id, fields.parentId),
  };
};

const list = reads(PERMISSIONS.productView)
  .route({ method: 'GET', summary: 'List product categories by name' })
  .input(z.object({}))
  .output(z.object({ data: z.array(ProductCategory) }))
  .handler(async ({ context: { member } }) => ({ data: await allOf(member.orgId) }));

const create = callsCore(PERMISSIONS.productManage)
  .route({ summary: 'Add a product category to core’s catalog' })
  .errors(categoryErrors)
  .input(CategoryFields)
  .output(ProductCategory)
  .handler(async ({ input, context: { member }, errors }) => {
    if ((await checked(member.orgId, input)).codeTaken) throw errors.CODE_TAKEN();

    return changing(member.orgId, categoriesOf(member.orgId).create(input));
  });

const update = callsCore(PERMISSIONS.productManage)
  .route({ summary: 'Change a product category' })
  .errors(categoryErrors)
  .input(CategoryFields.extend({ id: Id }))
  .output(ProductCategory)
  .handler(async ({ input: { id, ...fields }, context: { member }, errors }) => {
    const found = await checked(member.orgId, fields, id);

    if (found.codeTaken) throw errors.CODE_TAKEN();

    if (found.cycle) throw errors.CYCLE();

    return changing(member.orgId, categoriesOf(member.orgId).update({ id, ...fields }));
  });

const remove = callsCore(PERMISSIONS.productManage)
  .route({ summary: 'Delete an empty product category; its products keep no category' })
  .input(z.object({ id: Id }))
  .output(z.object({ id: z.string() }))
  .handler(async ({ input, context: { member } }) => {
    await changing(member.orgId, categoriesOf(member.orgId).remove({ id: input.id }));

    return { id: input.id };
  });

export const categoryProcedures = { list, create, update, remove };
