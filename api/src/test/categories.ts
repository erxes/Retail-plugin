import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { failure, notFound } from './answers.ts';
import type { Catalog, Category } from './catalog.ts';

// Core's product categories for tests, at /core/v1/product-categories.

const CategoryInput = z.object({
  name: z.string().optional(),
  code: z.string().nullable().optional(),
  parentId: z.string().nullable().optional(),
});

const remove = (catalog: Catalog, found: Category) => {
  if ([...catalog.categories.values()].some((one) => one.parentId === found.id))
    return failure(409, 'CATEGORY_HAS_CHILDREN', 'It has subcategories');

  catalog.categories.delete(found.id);

  for (const product of catalog.products.values())
    if (product.categoryId === found.id)
      catalog.products.set(product.id, { ...product, categoryId: null });

  return Response.json({ ok: true });
};

const save = async (catalog: Catalog, request: Request, found?: Category) => {
  const input = CategoryInput.parse(await request.json());

  if (
    input.code &&
    [...catalog.categories.values()].some((one) => one.code === input.code && one.id !== found?.id)
  )
    return failure(409, 'TAKEN', 'Code taken', { field: 'code' });

  const saved: Category = found
    ? { ...found, ...input, name: input.name ?? found.name }
    : {
        id: randomUUID(),
        name: input.name ?? '',
        code: input.code ?? null,
        parentId: input.parentId ?? null,
        createdAt: new Date().toISOString(),
      };

  catalog.categories.set(saved.id, saved);

  return Response.json(saved, { status: found ? 200 : 201 });
};

/** Core's answer to a category request, or undefined for another path. */
export const answerCategories = (catalog: Catalog, request: Request) => {
  const match = /^\/core\/v1\/product-categories(?:\/([^/]+))?$/.exec(
    new URL(request.url).pathname,
  );

  if (!match) return undefined;

  const id = match[1] ? decodeURIComponent(match[1]) : undefined;

  if (!id)
    return request.method === 'POST'
      ? save(catalog, request)
      : Response.json({
          data: [...catalog.categories.values()].toSorted((one, other) =>
            one.name.localeCompare(other.name),
          ),
        });

  const found = catalog.categories.get(id);

  if (!found) return notFound('No such category');

  return request.method === 'DELETE' ? remove(catalog, found) : save(catalog, request, found);
};
