import { type Client, productIn } from '#/test/member.ts';

export const BRANCH = 'shop';

export const stocked = async (client: Client, code: string, price: number, quantity = 100) => {
  const productId = await productIn(client, code, price);

  const draft = await client.stockDocuments.create({
    kind: 'receipt',
    branchId: BRANCH,
    lines: [{ productId, quantity, unitCost: 10 }],
  });

  await client.stockDocuments.post({ id: draft.id });

  return productId;
};

export const lineOf = (
  order: { lines: { id: string; productId: string }[] },
  productId: string,
) => {
  const line = order.lines.find((one) => one.productId === productId);

  if (!line) throw new Error(`${productId} is not on the order`);

  return line.id;
};

export const received = async (client: Client, id: string) => {
  await client.returns.approve({ id });

  return client.returns.receive({ id });
};
