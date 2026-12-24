import { describe, expect, it } from 'vite-plus/test';
import { VoucherActions, VoucherDetail } from '@/loyalty/CouponVoucherPanel.tsx';
import type { Voucher } from '@/loyalty/useLoyalty.ts';
import { button, renderAsOwner, standIn } from '~/test/api.tsx';
import { click, settle } from '~/test/render.ts';

const WHEN = new Date('2026-12-15T10:00:00Z');

const GIFT: Voucher = {
  id: 'v1',
  code: 'GIFT',
  amount: 2_000_000,
  customerId: null,
  expiresAt: null,
  status: 'issued',
  note: '',
  createdBy: 'owner',
  createdAt: WHEN,
  updatedAt: WHEN,
  orderId: null,
  heldBy: null,
};

const slot = { contentType: 'retail:voucher', contentId: GIFT.id };

/** The card of a voucher as the stand-in API has it, and what it sent. */
const open = async (voucher: Voucher) => {
  const sent = standIn((path) => (path.startsWith('vouchers/') ? voucher : {}));

  await renderAsOwner(
    <>
      <VoucherActions {...slot} />
      <VoucherDetail {...slot} />
    </>,
  );

  return sent;
};

describe('a gift voucher’s card', () => {
  it('names the till that has it, and says so before it is voided', async () => {
    const sent = await open({ ...GIFT, heldBy: 'Hall' });

    expect(document.body.textContent).toContain('At a tillHall');

    await click(button('Void'));
    await settle();

    expect(document.body.textContent).toContain('Hall has it on an order that may be paid already');
    expect(sent.some(({ path }) => path === 'vouchers/setStatus')).toBe(false);
  });

  it('is voided at once a member says so, while no till has it', async () => {
    await open(GIFT);

    expect(document.body.textContent).not.toContain('At a till');

    await click(button('Void'));
    await settle();

    expect(document.body.textContent).toContain('Void this voucher? It no longer pays.');
  });
});
