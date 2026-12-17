import { and, eq, exists, or, sql } from "drizzle-orm";
import { z } from "zod/v4";
import { loyaltyRedemptions, posVouchers } from "@workspace/db";
import type { BookingTransaction } from "./booking-quote";

export const voucherCodeInput = z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{4,32}$/);

export const voucherBalance = sql<number>`coalesce(${posVouchers.remainingCents}, ${posVouchers.discountCents})`;

export function eligibleVoucher(tx: BookingTransaction, organizationId: string, code: string, customerId?: string | null) {
  const unrestricted = eq(posVouchers.loyaltyOnly, false);
  const allowed = customerId ? or(unrestricted, exists(tx.select({ id: loyaltyRedemptions.voucherId })
    .from(loyaltyRedemptions).where(and(eq(loyaltyRedemptions.voucherId, posVouchers.id),
      eq(loyaltyRedemptions.userId, customerId))))) : unrestricted;
  return and(eq(posVouchers.organizationId, organizationId), eq(posVouchers.code, code), allowed,
    sql`coalesce(${posVouchers.remainingCents}, ${posVouchers.discountCents}) > 0 and ${posVouchers.redeemedAt} is null and (${posVouchers.expiresAt} is null or ${posVouchers.expiresAt} > clock_timestamp())`);
}
