// What the POS hub issues its own receipts with: retail's builder and PosAPI calls, written once.
// The hub imports them as `@retail/api/ebarimt`.

export { type Buyer, buildReceipt, type KeptLine } from './build.ts';

export { deleteReceipt, putReceipt } from './posapi.ts';
