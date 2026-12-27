import { and, asc, eq, lte } from "drizzle-orm";
import { businessMarketingPreferences, db, marketingCampaigns, marketingCapturedRecipients as recipients, marketingCaptures,
  organizations, users } from "@workspace/db";
import type { BookingEmailProvider } from "./booking-email-delivery";
import { lockEmailQuota } from "./email-quota";
import { loadTariffAccess } from "./saas-entitlements";

export function resendMarketingEnabled() {
  return process.env.BEAUTYHUB_MARKETING_EMAIL_MODE === "resend" &&
    process.env.BEAUTYHUB_BOOKING_EMAIL_MODE === "resend" &&
    !!process.env.RESEND_API_KEY?.trim() && !!process.env.BEAUTYHUB_BOOKING_EMAIL_FROM?.trim();
}

export async function deliverNextMarketingEmail(provider: BookingEmailProvider, now = new Date()) {
  return db.transaction(async (tx) => {
    const [row] = await tx.select({
      delivery: recipients, subject: marketingCaptures.subject, message: marketingCaptures.message,
      organizationId: marketingCampaigns.organizationId, consent: businessMarketingPreferences.consent,
      suspended: organizations.suspendedAt, email: users.email, verified: users.emailVerified, erasure: users.deletionRequestedAt,
    }).from(recipients)
      .innerJoin(marketingCaptures, eq(marketingCaptures.id, recipients.captureId))
      .innerJoin(marketingCampaigns, eq(marketingCampaigns.id, marketingCaptures.campaignId))
      .innerJoin(organizations, eq(organizations.id, marketingCampaigns.organizationId))
      .innerJoin(users, eq(users.id, recipients.userId))
      .leftJoin(businessMarketingPreferences, and(eq(businessMarketingPreferences.userId, users.id),
        eq(businessMarketingPreferences.organizationId, marketingCampaigns.organizationId)))
      .where(and(eq(recipients.status, "pending"), lte(recipients.availableAt, now)))
      .orderBy(asc(recipients.availableAt), asc(recipients.captureId), asc(recipients.userId)).limit(1)
      .for("update", { of: recipients, skipLocked: true });
    if (!row) return false;
    const { captureId, userId, email, attempts } = row.delivery;
    const where = and(eq(recipients.captureId, captureId), eq(recipients.userId, userId));
    const { entitlements } = await loadTariffAccess(row.organizationId, tx);
    if (row.suspended || !row.consent || !row.verified || row.erasure || row.email !== email || entitlements.marketingCampaigns === "upgrade") {
      await tx.update(recipients).set({ status: "skipped" }).where(where);
      return true;
    }
    const quota = await lockEmailQuota(tx, row.organizationId, now);
    if (!quota.canSendOptional()) {
      // Leave the task pending. Retry eligibility and quota, without consuming a provider attempt.
      await tx.update(recipients).set({ availableAt: new Date(Math.min(+quota.periodEndsAt, +now + 3600000)) }).where(where);
      return true;
    }
    try {
      await provider("marketing-" + captureId + "-" + userId, {
        to: email, subject: row.subject, text: row.message, html: "", calendar: "",
      });
    } catch {
      const updated = attempts + 1;
      await tx.update(recipients).set({ attempts: updated, status: updated >= 5 ? "failed" : "pending",
        availableAt: new Date(+now + 60000 * 2 ** attempts) }).where(where);
      return true;
    }
    await quota.recordOptional();
    await tx.update(recipients).set({ attempts: attempts + 1, status: "delivered" }).where(where);
    return true;
  });
}
