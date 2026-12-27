import { clerkClient, getAuth } from "@clerk/express";
import { and, eq } from "drizzle-orm";
import type { Request, RequestHandler } from "express";
import { db, users, platformStaff, memberships, organizations, businessClosures, erasedTestIdentities, type User } from "@workspace/db";
import { HttpError } from "../lib/http-error";
import { providerIdentityDigest, synchronizeIdentity } from "../services/identity";

declare global {
  // Express' documented request extension point is its global namespace.
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request { identity?: User; organizationRole?: "owner" | "manager" | "employee" }
  }
}

export async function loadIdentity(req: Request, { refreshProfile = false, provision = true, acceptedCustomerTermsVersion }: { refreshProfile?: boolean; provision?: boolean; acceptedCustomerTermsVersion?: string } = {}): Promise<User | undefined> {
  if (req.identity && !refreshProfile) return req.identity;
  const auth = getAuth(req);
  const providerId = auth?.sessionClaims?.userId || auth?.userId;
  if (typeof providerId !== "string" || !providerId) return undefined;
  const [existing] = await db.select().from(users).where(eq(users.externalIdentityId, providerId));
  if (existing && !refreshProfile) {
    req.identity = existing; return existing;
  }
  if (!existing && !provision) return undefined;
  if (!existing) {
    const [internal] = await db.select({ id: platformStaff.id }).from(platformStaff).where(eq(platformStaff.providerId, providerId));
    if (internal) return undefined;
    const [erased] = await db.select().from(erasedTestIdentities).where(eq(erasedTestIdentities.providerDigest, providerIdentityDigest(providerId)));
    if (erased) return undefined;
  }
  const providerUser = await clerkClient.users.getUser(providerId);
  const primaryEmail = providerUser.emailAddresses.find((email) => email.id === providerUser.primaryEmailAddressId);
  if (existing) {
    const [refreshed] = await db.update(users).set({
      email: primaryEmail?.emailAddress.trim().toLowerCase() ?? "",
      emailVerified: primaryEmail?.verification?.status === "verified",
    }).where(and(eq(users.id, existing.id), eq(users.externalIdentityId, providerId))).returning();
    req.identity = refreshed!;
    return req.identity;
  }
  if (!primaryEmail || primaryEmail.verification?.status !== "verified") return undefined;
  if (acceptedCustomerTermsVersion && providerUser.publicMetadata?.beautyhubBusinessInvitation) return undefined;
  if (!acceptedCustomerTermsVersion && providerUser.legalAcceptedAt == null && !providerUser.publicMetadata?.beautyhubBusinessInvitation) {
    throw new HttpError(403, "Bitte bestätige die Privatkunden-AGB unter Mein Konto.", "LEGAL_ACCEPTANCE_REQUIRED");
  }
  if (providerUser.publicMetadata?.beautyhubBusinessInvitation && !providerUser.passwordEnabled) {
    throw new HttpError(403, "Bitte richte das Passwort für dein Geschäftskonto in Clerk ein.", "BUSINESS_PASSWORD_REQUIRED");
  }
  req.identity = await synchronizeIdentity({
    externalIdentityId: providerId, acceptedCustomerTermsVersion,
    managedBusinessMarker: providerUser.publicMetadata?.beautyhubBusinessInvitation,
    email: primaryEmail?.emailAddress ?? "",
    emailVerified: primaryEmail?.verification?.status === "verified",
    displayName: [providerUser.firstName, providerUser.lastName].filter(Boolean).join(" ") || providerUser.username || "Bookity Mitglied",
  });
  return req.identity;
}

export const requireAuthentication: RequestHandler = async (req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  if (!await loadIdentity(req)) throw new HttpError(401, "Bitte melde dich an.", "AUTHENTICATION_REQUIRED");
  next();
};

// Unclassified legacy accounts retain their existing access during the rollout.
function assertAccountDomain(user: User, domain: NonNullable<User["accountDomain"]>) {
  if (user.accountDomain && user.accountDomain !== domain) {
    const message = domain === "consumer"
      ? "Bitte verwende dein Privatkonto."
      : "Bitte verwende dein Unternehmenskonto.";
    throw new HttpError(403, message, "ACCOUNT_DOMAIN_REQUIRED");
  }
}

export function requireAccountDomain(domain: NonNullable<User["accountDomain"]>): RequestHandler {
  return (req, _res, next) => {
    assertAccountDomain(req.identity!, domain);
    next();
  };
}

export const requireOrganization: RequestHandler = async (req, _res, next) => {
  assertAccountDomain(req.identity!, "business");
  const id = req.params.organizationId;
  if (typeof id !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) throw new HttpError(400, "Ungültige Organisationsadresse.");
  const [membership] = await db.select().from(memberships).where(and(
    eq(memberships.userId, req.identity!.id),
    eq(memberships.organizationId, id),
    eq(memberships.status, "active"),
  ));
  if (!membership) throw new HttpError(403, "Kein Zugriff auf dieses Unternehmen.", "FORBIDDEN");
  const [closure] = await db.select({ id: businessClosures.organizationId }).from(businessClosures).where(eq(businessClosures.organizationId, id));
  if (closure) throw new HttpError(403, "Der Betrieb ist stillgelegt.", "BUSINESS_CLOSURE");
  req.organizationRole = membership.role;
  next();
};

export const requireSettledBusiness: RequestHandler = async (req, _res, next) => {
  const id = req.params.organizationId as string;
  const [business] = await db.select({ pending: organizations.firstPaymentPending }).from(organizations).where(eq(organizations.id, id));
  if (business?.pending) throw new HttpError(403, "Diese Funktion wird nach bestätigter Erstzahlung verfügbar.", "FIRST_PAYMENT_PENDING");
  next();
};

export function allowRoles(...roles: Array<"owner" | "manager" | "employee">): RequestHandler {
  return (req, _res, next) => {
    if (!req.organizationRole || !roles.includes(req.organizationRole)) throw new HttpError(403, "Dafür fehlt dir die Berechtigung.", "FORBIDDEN");
    next();
  };
}
