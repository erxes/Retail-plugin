import type { Inputs, Outputs } from '@retail/pos-server';

export type Config = Outputs['configs']['current'];

export type Product = Config['products'][number];

export type Order = Outputs['orders']['detail'];

export type OrderRow = Outputs['orders']['list']['orders'][number];

export type OrderItem = Order['items'][number];

export type OrderType = Order['type'];

export type OrderStatus = Order['status'];

export type BillType = Inputs['orders']['settle']['billType'];

export type Cover = Outputs['covers']['detail'];

export type CoverDetail = Cover['details'][number];

/** What the cashier counted of one payment type, as the hub takes it. */
export type CoverCount = NonNullable<Inputs['covers']['save']['details']>[number];

/** A bank whose card terminal settles at a cash-up, by its payment type's code. */
export type Bank = Inputs['covers']['terminalResult']['bank'];

/** One cashier's part of the daily report. */
export type ReportPart = Outputs['report']['daily'][number];

/** Which of an order's dates the report's range is of. */
export type ReportDateType = NonNullable<Inputs['report']['daily']['dateType']>;

/** What the order history asks the hub for. */
export type OrderListInput = Inputs['orders']['list'];

/** An eBarimt receipt the hub issued for an order, or its return. */
export type Receipt = Outputs['receipts']['ofOrder'][number];

/** An online payment's invoice, with the QR and links the payer opens. */
export type Invoice = Outputs['invoices']['create'];
