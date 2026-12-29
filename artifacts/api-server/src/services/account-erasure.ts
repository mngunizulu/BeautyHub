import { clerkClient } from "@clerk/express";
import { and, eq, inArray, lte, sql } from "drizzle-orm";
import { accountErasureJobs, bookingEvents, bookingNotifications, businessMarketingPreferences, customerClubMemberships, customerProfilePhotos, customerPublicProfiles, customerVipBadges, db,
  bookingWaitlist, erasedTestIdentities, erasureFeedback, favorites, marketingCapturedRecipients, memberships, paymentReferences, reservations, users } from "@workspace/db";
import { HttpError } from "../lib/http-error";
import { lockProviderIdentity, providerIdentityDigest } from "./identity";

export async function eraseConsumer(identity: typeof users.$inferSelect, reason: string) {
  await db.transaction(async (tx) => {
    const digest = providerIdentityDigest(identity.externalIdentityId);
    await lockProviderIdentity(tx, digest);
    const [current] = await tx.select().from(users).where(eq(users.id, identity.id)).for("update");
    if (current?.externalIdentityId === `erased:${identity.id}`) return;
    if (!current || current.accountDomain === "business" || current.isPlatformAdmin) {
      throw new HttpError(403, "Diese Funktion ist für Privatkonten verfügbar.");
    }
    const [membership] = await tx.select({ id: memberships.id }).from(memberships)
      .where(and(eq(memberships.userId, current.id), inArray(memberships.status, ["active", "inactive"]))).limit(1);
    if (membership) throw new HttpError(409, "Für dieses Konto bestehen Betriebszugänge. Bitte kläre diese vor der Löschung.");
    const bookingIds = tx.select({ id: reservations.id }).from(reservations).where(eq(reservations.userId, current.id));
    await tx.delete(bookingNotifications).where(inArray(bookingNotifications.eventId,
      tx.select({ id: bookingEvents.id }).from(bookingEvents).where(inArray(bookingEvents.bookingId, bookingIds))));
    await tx.update(reservations).set({ appointmentNote: null }).where(eq(reservations.userId, current.id));
    await tx.delete(bookingWaitlist).where(eq(bookingWaitlist.userId, current.id));
    await tx.delete(marketingCapturedRecipients).where(eq(marketingCapturedRecipients.userId, current.id));
    await tx.update(paymentReferences).set({ status: "revoked" }).where(eq(paymentReferences.userId, current.id));
    await tx.delete(customerClubMemberships).where(eq(customerClubMemberships.userId, current.id));
    await tx.delete(customerPublicProfiles).where(eq(customerPublicProfiles.userId, current.id));
    await tx.delete(customerProfilePhotos).where(eq(customerProfilePhotos.userId, current.id));
    await tx.delete(customerVipBadges).where(eq(customerVipBadges.userId, current.id));
    await tx.delete(favorites).where(eq(favorites.userId, current.id));
    await tx.delete(businessMarketingPreferences).where(eq(businessMarketingPreferences.userId, current.id));
    await tx.update(users).set({ externalIdentityId: `erased:${current.id}`, email: "", displayName: "Gelöschtes Konto",
      phone: "", emailVerified: false, bookingEmailsEnabled: false, emailNotifications: false, marketingConsent: false,
      deletionRequestedAt: null }).where(eq(users.id, current.id));
    await tx.insert(erasedTestIdentities).values({ providerDigest: digest }).onConflictDoNothing();
    await tx.insert(accountErasureJobs).values({ providerId: current.externalIdentityId }).onConflictDoNothing();
    if (reason) await tx.insert(erasureFeedback).values({ reason });
  });
}

export async function runAccountErasureMaintenance() {
  await db.delete(erasureFeedback).where(lte(erasureFeedback.createdAt, sql`now() - interval '90 days'`));
  const [job] = await db.transaction(async (tx) => {
    const [ready] = await tx.select().from(accountErasureJobs).where(lte(accountErasureJobs.nextAt, new Date()))
      .orderBy(accountErasureJobs.nextAt).limit(1).for("update", { skipLocked: true });
    if (ready) await tx.update(accountErasureJobs).set({ nextAt: sql`now() + interval '5 minutes'` })
      .where(eq(accountErasureJobs.providerId, ready.providerId));
    return ready ? [ready] : [];
  });
  if (!job) return;
  try { await clerkClient.users.deleteUser(job.providerId); }
  catch (error) {
    if ((error as { status?: number }).status !== 404) throw error;
  }
  await db.delete(accountErasureJobs).where(eq(accountErasureJobs.providerId, job.providerId));
}
