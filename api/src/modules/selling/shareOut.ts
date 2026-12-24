/**
 * An amount shared out over an order's lines, by what each comes to: whole minor units that add up to
 * it, so what a line's goods cost, are taxed on and give back is always the same.
 */
export const shareOut = (amount: number, lines: number[]) => {
  const whole = lines.reduce((sum, line) => sum + line, 0);
  let soFar = 0;
  let given = 0;

  return lines.map((line) => {
    soFar += line;

    const upTo = whole > 0 ? Math.round((soFar * amount) / whole) : 0;
    const share = upTo - given;

    given = upTo;

    return share;
  });
};
