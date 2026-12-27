import { eq, sql } from "drizzle-orm";
import { db, winbackDeliveries, winbackSettings } from "@workspace/db";
import type { BookingEmailProvider } from "./booking-email-delivery";
import { lockEmailQuota } from "./email-quota";
import { loadTariffAccess } from "./saas-entitlements";

export async function deliverNextWinbackEmail(provider: BookingEmailProvider, origin: URL, now = new Date()) {
  return db.transaction(async (tx) => {
    // Lock the consent row through the send. Parallel workers skip it and a withdrawal waits for any in-flight send.
    const { rows } = await tx.execute<{
      organizationId: string; business: string; bookingId: string; userId: string; email: string; language: "de" | "en"; attempts: number;
    }>(sql`
      SELECT pref.organization_id AS "organizationId", org.name AS business, last_booking.id AS "bookingId",
        customer.id AS "userId", customer.email, customer.email_language AS language, coalesce(delivery.attempts, 0) AS attempts
      FROM business_marketing_preferences pref
      JOIN winback_settings settings ON settings.organization_id = pref.organization_id AND settings.enabled
      JOIN organizations org ON org.id = pref.organization_id
      JOIN users customer ON customer.id = pref.user_id
      JOIN LATERAL (
        SELECT b.id, b.ends_at FROM bookings b
        JOIN locations l ON l.id = b.location_id
        WHERE b.user_id = pref.user_id AND l.organization_id = pref.organization_id AND b.status = 'completed'
        ORDER BY b.ends_at DESC, b.id DESC LIMIT 1
      ) last_booking ON true
      LEFT JOIN winback_deliveries delivery ON delivery.booking_id = last_booking.id
      WHERE pref.consent AND customer.email_verified AND customer.email <> '' AND customer.deletion_requested_at IS NULL
        AND org.suspended_at IS NULL AND NOT org.first_payment_pending
        AND last_booking.ends_at + settings.inactivity_days * interval '24 hours' <= ${now.toISOString()}::timestamptz
        AND (delivery.booking_id IS NULL OR (delivery.delivered_at IS NULL AND delivery.attempts < 5
          AND delivery.next_at <= ${now.toISOString()}::timestamptz))
        AND NOT EXISTS (
          SELECT 1 FROM bookings pending JOIN locations l ON l.id = pending.location_id
          WHERE pending.user_id = pref.user_id AND l.organization_id = pref.organization_id
            AND pending.status = 'confirmed' AND pending.ends_at > ${now.toISOString()}::timestamptz
        )
      ORDER BY coalesce(delivery.next_at, last_booking.ends_at), pref.organization_id, pref.user_id
      LIMIT 1 FOR UPDATE OF pref SKIP LOCKED
    `);
    const row = rows[0];
    if (!row) return false;
    const save = async (attempts: number, nextAt: Date, deliveredAt: Date | null = null) => {
      const values = { attempts, nextAt, deliveredAt };
      await tx.insert(winbackDeliveries).values({ bookingId: row.bookingId, ...values })
        .onConflictDoUpdate({ target: winbackDeliveries.bookingId, set: values });
    };
    const [existing] = await tx.select().from(winbackDeliveries).where(eq(winbackDeliveries.bookingId, row.bookingId));
    if (existing && (existing.deliveredAt || existing.attempts >= 5 || existing.nextAt > now)) return true;
    const access = await loadTariffAccess(row.organizationId, tx);
    if (access.entitlements.customerWinback === "upgrade") {
      await save(row.attempts, new Date(+now + 3600000));
      return true;
    }
    const quota = await lockEmailQuota(tx, row.organizationId, now);
    if (!quota.canSendOptional()) {
      // Check again within an hour so a purchased add-on can resume delivery before period end.
      await save(row.attempts, new Date(Math.min(+quota.periodEndsAt, +now + 3600000)));
      return true;
    }
    const [setting] = await tx.select().from(winbackSettings)
      .where(eq(winbackSettings.organizationId, row.organizationId)).for("share");
    if (!setting?.enabled) return true;
    const { rows: eligible } = await tx.execute(sql`
      SELECT 1 FROM bookings anchor
      WHERE anchor.id = ${row.bookingId} AND anchor.status = 'completed'
        AND anchor.ends_at + ${setting.inactivityDays} * interval '24 hours' <= ${now.toISOString()}::timestamptz
        AND NOT EXISTS (
          SELECT 1 FROM bookings b JOIN locations l ON l.id = b.location_id
          WHERE b.user_id = ${row.userId} AND l.organization_id = ${row.organizationId}
            AND ((b.status = 'confirmed' AND b.ends_at > ${now.toISOString()}::timestamptz)
              OR (b.status = 'completed' AND (b.ends_at, b.id) > (anchor.ends_at, anchor.id)))
        )
    `);
    if (!eligible.length) return true;
    const preference = new URL("/konto", origin);
    preference.searchParams.set("business-marketing", row.organizationId);
    const marketplace = new URL("/salons", origin);
    const english = row.language === "en";
    const subject = english ? `We’d love to see you again at ${row.business}` : `${row.business} freut sich auf deinen nächsten Besuch`;
    const text = english
      ? `Ready for another appointment? Browse Bookity: ${marketplace.href}\n\nManage or unsubscribe from marketing emails: ${preference.href}`
      : `Zeit für einen neuen Termin? Angebote auf Bookity ansehen: ${marketplace.href}\n\nWerbe-E-Mails verwalten oder abbestellen: ${preference.href}`;
    const attempts = row.attempts + 1;
    try {
      await provider("winback-" + row.bookingId, { to: row.email, subject, text, html: "", calendar: "" });
    } catch {
      await save(attempts, new Date(+now + 60000 * 2 ** row.attempts));
      return true;
    }
    await quota.recordOptional();
    await save(attempts, now, now);
    return true;
  });
}
