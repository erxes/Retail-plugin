/** A quantity as a keeper counts it: whole boxes and the pieces left, when the product has a box. */
export const boxesAndPieces = (quantity: number, packSize: number | null) => {
  if (!packSize || packSize <= 1) return { boxes: 0, pieces: quantity };

  const boxes = Math.floor(quantity / packSize);

  return { boxes, pieces: Math.round((quantity - boxes * packSize) * 1000) / 1000 };
};
