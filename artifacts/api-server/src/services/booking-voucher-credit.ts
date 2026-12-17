import { and, eq } from "drizzle-orm";
import { bookingVoucherCredits, locations, posVouchers, type reservations } from "@workspace/db";
import type { BookingTransaction } from "./booking-quote";

export async function creditCancelledBookingVoucher(
  tx: BookingTransaction, booking: typeof reservations.$inferSelect, feeCents: number,
) {
  const applied = booking.bundleCheckout?.voucher;
  // Discount codes have no cash balance. Only a value voucher can be credited.
  if (!applied || applied.remainingGiftCents == null) return 0;
  const amountCents = Math.max(0, applied.appliedCents - feeCents);
  if (!amountCents) return 0;

  const organization = tx.select({ id: locations.organizationId }).from(locations)
    .where(eq(locations.id, booking.locationId));
  const [voucher] = await tx.select().from(posVouchers).where(and(
    eq(posVouchers.id, applied.id), eq(posVouchers.isGift, true), eq(posVouchers.organizationId, organization),
  )).for("update");
  if (!voucher) throw new Error("Missing value voucher for checkout credit");

  const [credit] = await tx.insert(bookingVoucherCredits).values({
    bookingId: booking.id, voucherId: voucher.id, amountCents,
  }).onConflictDoNothing().returning({ amountCents: bookingVoucherCredits.amountCents });
  if (!credit) return 0;

  const currentBalance = voucher.redeemedAt ? 0 : voucher.remainingCents ?? voucher.discountCents;
  await tx.update(posVouchers).set({
    remainingCents: currentBalance + credit.amountCents, redeemedAt: null,
  }).where(eq(posVouchers.id, voucher.id));
  return credit.amountCents;
}
