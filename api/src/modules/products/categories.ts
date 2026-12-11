import { ORPCError } from '@orpc/server';
import { and, asc, eq, getTableColumns, ne } from 'drizzle-orm';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import type { Tx } from '#/db/client.ts';
import { productCategories } from '#/db/schema.ts';
import { reads, writes } from '#/orpc.ts';
import { PERMISSIONS } from '#/permissions.ts';

const { orgId: _orgId, ...columns } = getTableColumns(productCategories);

const Category = createSelectSchema(productCategories).omit({ orgId: true });

const CategoryFields = z.object({
  code: z.string().trim().min(1).max(60),
  name: z.string().trim().min(1).max(200),
  parentId: z
    .string()
    .trim()
    .min(1)
    .max(100)
    .nullish()
    .transform((id) => id ?? null),
});

const categoryErrors = {
  CODE_TAKEN: { status: 409, message: 'Another category has this code' },
  CYCLE: { status: 400, message: 'A category can’t sit under itself or one of its own' },
};

export const categoryOf = async (tx: Tx, id: string) => {
  const [category] = await tx
    .select(columns)
    .from(productCategories)
    .where(eq(productCategories.id, id));

  if (!category) throw new ORPCError('NOT_FOUND', { message: 'No such category' });

  return category;
};

const codeTaken = async (tx: Tx, code: string, id = '') => {
  const [other] = await tx
    .select({ id: productCategories.id })
    .from(productCategories)
    .where(and(eq(productCategories.code, code), ne(productCategories.id, id)));

  return other !== undefined;
};

const underItself = async (tx: Tx, id: string, parentId: string | null) => {
  const all = await tx
    .select({ id: productCategories.id, parentId: productCategories.parentId })
    .from(productCategories);

  const parentOf = new Map(all.map((category) => [category.id, category.parentId]));
  const seen = new Set<string>();

  for (let at = parentId; at !== null && !seen.has(at); at = parentOf.get(at) ?? null) {
    if (at === id) return true;

    seen.add(at);
  }

  return false;
};

const list = reads(PERMISSIONS.productView)
  .route({ method: 'GET', summary: 'List product categories by name' })
  .input(z.object({}))
  .output(z.object({ data: z.array(Category) }))
  .handler(async ({ context: { tx } }) => ({
    data: await tx.select(columns).from(productCategories).orderBy(asc(productCategories.name)),
  }));

const create = writes(PERMISSIONS.productManage)
  .route({ summary: 'Add a product category' })
  .errors(categoryErrors)
  .input(CategoryFields)
  .output(Category)
  .handler(async ({ input, context: { tx, member }, errors }) => {
    if (await codeTaken(tx, input.code)) throw errors.CODE_TAKEN();

    if (input.parentId) await categoryOf(tx, input.parentId);

    const [created] = await tx
      .insert(productCategories)
      .values({ ...input, orgId: member.orgId })
      .returning(columns);

    if (!created) throw new ORPCError('INTERNAL_SERVER_ERROR');

    return created;
  });

const update = writes(PERMISSIONS.productManage)
  .route({ summary: 'Change a product category' })
  .errors(categoryErrors)
  .input(CategoryFields.extend({ id: z.string() }))
  .output(Category)
  .handler(async ({ input: { id, ...fields }, context: { tx }, errors }) => {
    await categoryOf(tx, id);

    if (await codeTaken(tx, fields.code, id)) throw errors.CODE_TAKEN();

    if (fields.parentId) await categoryOf(tx, fields.parentId);

    if (await underItself(tx, id, fields.parentId)) throw errors.CYCLE();

    await tx.update(productCategories).set(fields).where(eq(productCategories.id, id));

    return categoryOf(tx, id);
  });

const remove = writes(PERMISSIONS.productManage)
  .route({ summary: 'Delete a product category; its products and subcategories keep no category' })
  .input(z.object({ id: z.string() }))
  .output(z.object({ id: z.string() }))
  .handler(async ({ input, context: { tx } }) => {
    await categoryOf(tx, input.id);

    await tx.delete(productCategories).where(eq(productCategories.id, input.id));

    return { id: input.id };
  });

export const categoryProcedures = { list, create, update, remove };
