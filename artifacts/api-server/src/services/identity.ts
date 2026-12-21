import { businessInvitationMetadata } from "./business-enrollment";
import { createHash } from "node:crypto";
import { db, businessApplications, erasedTestIdentities, staffInvitations, platformStaff, users, type User } from "@workspace/db";
import { and, eq, gt, isNull, sql } from "drizzle-orm";
import type { BookingTransaction } from "./booking-quote";

export const providerIdentityDigest = (providerId: string) =>
  createHash("sha256").update(providerId).digest("hex");

export async function lockProviderIdentity(tx: BookingTransaction, digest: string) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${digest}, 0))`);
}

export async function synchronizeIdentity(trusted: {
  externalIdentityId: string; email: string; emailVerified: boolean; displayName: string; managedBusinessMarker?: unknown; acceptedCustomerTermsVersion?: string;
}): Promise<User | undefined> {
  return db.transaction(async (tx) => {
    const digest = providerIdentityDigest(trusted.externalIdentityId);
    await lockProviderIdentity(tx, digest);
    const [internal] = await tx.select({ id: platformStaff.id }).from(platformStaff)
      .where(eq(platformStaff.providerId, trusted.externalIdentityId));
    if (internal) return undefined;
    const [erased] = await tx.select({ digest: erasedTestIdentities.providerDigest }).from(erasedTestIdentities)
      .where(eq(erasedTestIdentities.providerDigest, digest));
    if (erased) return undefined;
    const { managedBusinessMarker, acceptedCustomerTermsVersion, ...profile } = trusted;
    const email = trusted.email.toLowerCase().trim();
    let accountDomain: "consumer" | "business" = "consumer";
    if (managedBusinessMarker !== undefined) {
      const parsed = businessInvitationMetadata.safeParse(managedBusinessMarker);
      if (!parsed.success || !trusted.emailVerified) return undefined;
      const { kind, hash } = parsed.data;
      if (kind === "application") {
        const [record] = await tx.select().from(businessApplications).where(and(eq(businessApplications.invitationHash, hash),
          eq(businessApplications.status, "invited"), gt(businessApplications.invitationExpiresAt, new Date())));
        if (!record || (record.initial.businessEmail ?? record.contactEmail) !== email) return undefined;
      } else {
        const [record] = await tx.select().from(staffInvitations).where(and(eq(staffInvitations.tokenHash, hash),
          eq(staffInvitations.email, email), isNull(staffInvitations.acceptedAt), gt(staffInvitations.expiresAt, new Date())));
        if (!record) return undefined;
      }
      accountDomain = "business";
    }
    const [user] = await tx.insert(users).values({
      ...profile, accountDomain, email,
      customerTermsVersion: acceptedCustomerTermsVersion,
      customerTermsAcceptedAt: acceptedCustomerTermsVersion ? new Date() : undefined,
    }).onConflictDoNothing({ target: users.externalIdentityId }).returning();
    if (user) return user;
    const [existing] = await tx.select().from(users).where(eq(users.externalIdentityId, trusted.externalIdentityId));
    if (!existing) throw new Error("Identity provisioning failed");
    return existing;
  });
}

export const publicProfile = (user: User) => ({
  id: user.id, email: user.email, emailVerified: user.emailVerified,
  displayName: user.displayName, phone: user.phone,
  emailNotifications: user.emailNotifications, emailLanguage: user.emailLanguage, bookingEmailsEnabled: user.bookingEmailsEnabled, marketingConsent: user.marketingConsent,
  isPlatformAdmin: user.isPlatformAdmin, deletionRequested: user.deletionRequestedAt !== null,
  deletionRequestedAt: user.deletionRequestedAt?.toISOString() ?? null,
});
