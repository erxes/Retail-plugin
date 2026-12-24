import { type TillCode, TillCodesLeft, TillCodeUse } from '@retail/api/pos-client';
import express from 'express';
import type { z } from 'zod';

// The stand-in retail's coupons and vouchers (`retailApi.ts`): it holds each for one order, as retail does.

/** The coupons and vouchers retail has, by code, and the till order each is held for, by its id. */
export const codes: {
  known: Map<string, TillCode>;
  held: Map<string, string>;
  asked: z.infer<typeof TillCodeUse>[];
  /** The line to it: `cut`, nothing gets there; `lost`, it does, and the answer never arrives. */
  line: 'up' | 'cut' | 'lost';
} = { known: new Map(), held: new Map(), asked: [], line: 'up' };

export const resetCodes = () => {
  codes.known.clear();
  codes.held.clear();
  codes.asked = [];
  codes.line = 'up';
};

export const codeRoutes = express.Router();

/** The order has no more than these: anything else held for it is free. */
const keepOnly = (orderId: string, ids: (string | null)[]) => {
  for (const [id, holder] of codes.held)
    if (holder === orderId && !ids.includes(id)) codes.held.delete(id);
};

codeRoutes.post('/codes', (req, res) => {
  if (codes.line === 'cut') {
    req.socket.destroy();

    return;
  }

  const asked = TillCodeUse.parse(req.body);
  const found = codes.known.get(asked.code.toUpperCase());
  const id = found?.coupon?.id ?? found?.voucher?.id ?? '';

  codes.asked.push(asked);
  keepOnly(asked.orderId, [asked.couponId, asked.voucherId]);

  if (!found || (codes.held.get(id) ?? asked.orderId) !== asked.orderId) {
    res.status(400).json({ message: 'The stand-in has no such code to give' });

    return;
  }

  codes.held.set(id, asked.orderId);

  if (codes.line === 'lost') req.socket.destroy();
  else res.json(found);
});

codeRoutes.post('/codes/left', (req, res) => {
  if (codes.line === 'cut') {
    req.socket.destroy();

    return;
  }

  const { orderId, couponId, voucherId } = TillCodesLeft.parse(req.body);

  keepOnly(orderId, [couponId, voucherId]);
  res.json({ ok: true });
});
