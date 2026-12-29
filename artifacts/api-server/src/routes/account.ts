import { bookingLocation } from "../services/booking-availability";
import { gt, isNull, or } from "drizzle-orm";
import { assertProfileCapacity, assertTariffAccess, loadTariffAccess } from "../services/saas-entitlements";
import { rateLimit } from "express-rate-limit";
import { beginCustomerCardSetup, cardSetupSessionId, customerCardSetupEnabled, finishCustomerCardSetup } from "../services/stripe-customer-card";
import { clerkBusinessInvitation } from "../services/business-enrollment";
import { activateBusinessIdentity } from "../services/business-identity";
import { Router, type IRouter } from "express";
import { eq, and, sql } from "drizzle-orm";
import { z } from "zod/v4";
import { db, users, staffPermissions, crmLocationGrants, paymentReferences, staffInvitations, memberships, employees, auditEvents } from "@workspace/db";
import { createHash, randomUUID } from "node:crypto";
import { simulatedPaymentProvider } from "../lib/payments";
import { UpdateMyProfileBody, AcceptStaffInvitationBody, GetMyProfileResponse, ExportMyDataResponse } from "@workspace/api-zod";
import { clerkClient } from "@clerk/express";
import { requireAccountDomain, loadIdentity, requireAuthentication } from "../middlewares/authentication";
import { accountExportRecords } from "../services/account-export";
import { publicProfile } from "../services/identity";
import { myOrganizations } from "../services/workspace";
import { input } from "../lib/input";
import { HttpError } from "../lib/http-error";

const router: IRouter = Router();
router.get("/me", async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const user = await loadIdentity(req, { refreshProfile: true });
  if (!user) throw new HttpError(401, "Bitte melde dich an.", "AUTHENTICATION_REQUIRED");
  res.json(GetMyProfileResponse.parse(publicProfile(user)));
});
const previewTerms = {
  version: "preview-0.1",
  termsPath: "/agb-preview-v0-1.html",
  privacyPath: "/datenschutz-preview-v0-1.html",
};

router.get("/customer-terms", (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.json({ documents: process.env.BEAUTYHUB_APPROVED_PREVIEW_TERMS === previewTerms.version ? previewTerms : null });
});

router.post("/me/customer-terms", async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (process.env.BEAUTYHUB_APPROVED_PREVIEW_TERMS !== previewTerms.version)
    throw new HttpError(409, "Die Privatkunden-AGB sind noch nicht freigegeben.", "TERMS_UNAVAILABLE");
  const { version } = input(z.strictObject({ version: z.string().max(40), accepted: z.literal(true) }), req.body);
  if (version !== previewTerms.version)
    throw new HttpError(409, "Die AGB haben sich geändert. Bitte lade die Seite neu.", "TERMS_VERSION_CHANGED");
  const user = await loadIdentity(req, { acceptedCustomerTermsVersion: version });
  if (!user || user.accountDomain !== "consumer")
    throw new HttpError(403, "Ein verifiziertes Privatkonto ist erforderlich.", "ACCOUNT_DOMAIN_REQUIRED");
  res.status(204).end();
});

router.use("/me", requireAuthentication);
router.patch("/me", async (req, res): Promise<void> => {
  const data = input(UpdateMyProfileBody.strict(), req.body);
  if (!data.displayName.trim() || (data.phone && !/^[+()\d\s./-]{3,30}$/.test(data.phone))) throw new HttpError(400, "Name oder Telefonnummer ist ungültig.");
  const [user] = await db.update(users).set({ ...data, displayName: data.displayName.trim() }).where(eq(users.id, req.identity!.id)).returning();
  res.json(GetMyProfileResponse.parse(publicProfile(user!)));
});
router.get("/me/export", async (req, res): Promise<void> => {
  res.setHeader("Content-Disposition", 'attachment; filename="bookity-personendaten.json"');
  const user = req.identity!;
  const [organizations, records] = await Promise.all([myOrganizations(user.id), accountExportRecords(user.id)]);
  res.json(ExportMyDataResponse.parse({ profile: publicProfile(user), organizations, records, exportedAt: new Date().toISOString() }));
});
router.post("/me/deletion-requests", async (req, res): Promise<void> => {
  await db.update(users).set({ deletionRequestedAt: sql`coalesce(${users.deletionRequestedAt}, clock_timestamp())` }).where(eq(users.id, req.identity!.id));
  res.json({ message: "Löschanfrage gespeichert. Vor der Löschung werden Unternehmensverantwortung und Aufbewahrungspflichten geprüft. Das Konto wurde noch nicht gelöscht." });
});
router.post("/me/deletion-requests/withdraw", async (req, res) => {
  const { requestedAt } = input(z.strictObject({ requestedAt: z.iso.datetime() }), req.body);
  await db.transaction(async (tx) => {
    const [current] = await tx.select({ requestedAt: users.deletionRequestedAt }).from(users)
      .where(eq(users.id, req.identity!.id)).for("update");
    if (!current?.requestedAt) return;
    if (+current.requestedAt !== Date.parse(requestedAt)) {
      throw new HttpError(409, "Die Löschanfrage hat sich geändert.");
    }
    await tx.update(users).set({ deletionRequestedAt: null }).where(eq(users.id, req.identity!.id));
  });
  res.status(204).end();
});
const bookingSlugInput = z.string().regex(/^[a-z0-9-]{1,100}$/);
router.get("/me/payment-methods", requireAccountDomain("consumer"), async (req, res): Promise<void> => {
  const slug = req.query.bookingSlug === undefined ? undefined : input(bookingSlugInput, req.query.bookingSlug);
  const booking = slug ? await db.transaction((tx) => bookingLocation(tx, slug)) : undefined;
  res.json(await db.select({ id: paymentReferences.id, provider: paymentReferences.provider, status: paymentReferences.status })
    .from(paymentReferences).where(and(eq(paymentReferences.userId, req.identity!.id), or(
      isNull(paymentReferences.bookingCardExpiresAt),
      booking ? and(eq(paymentReferences.bookingOrganizationId, booking.organizationId),
        eq(paymentReferences.status, "active"), gt(paymentReferences.bookingCardExpiresAt, new Date())) : undefined,
    ))));
});
const cardSetupPath = "/me/payment-methods/stripe-test";
const limitCardSetup = rateLimit({ windowMs: 3600000, limit: 15, keyGenerator: (req) => req.identity!.id });
router.get(cardSetupPath, requireAccountDomain("consumer"), (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.json({ enabled: customerCardSetupEnabled() });
});
router.post(cardSetupPath + "/setup", requireAccountDomain("consumer"), limitCardSetup, async (req, res) => {
  const { requestId, saveForFuture, bookingSlug } = input(z.strictObject({
    requestId: z.uuid(), acceptCardSetup: z.literal(true), saveForFuture: z.boolean(), bookingSlug: bookingSlugInput.optional(),
  }), req.body);
  res.setHeader("Cache-Control", "no-store");
  const location = bookingSlug ? await db.transaction((tx) => bookingLocation(tx, bookingSlug)) : undefined;
  if (location?.cardRequired === false) throw new HttpError(409, "Für diese Buchung ist keine Karte erforderlich.");
  res.json(await beginCustomerCardSetup(req.identity!, requestId, saveForFuture,
    location && bookingSlug ? { slug: bookingSlug, organizationId: location.organizationId } : undefined));
});
router.post(cardSetupPath + "/complete", requireAccountDomain("consumer"), limitCardSetup, async (req, res) => {
  const { sessionId } = input(z.strictObject({ sessionId: cardSetupSessionId }), req.body);
  await finishCustomerCardSetup(req.identity!, sessionId);
  res.status(204).end();
});
router.post("/me/payment-methods/simulated", requireAccountDomain("consumer"), async (req, res) => {
  if (req.body !== undefined) throw new HttpError(400, "Für die Simulation werden keine Kartendaten benötigt.");
  const [method] = await db.insert(paymentReferences).values({
    userId: req.identity!.id, provider: simulatedPaymentProvider, providerCustomerId: randomUUID(), status: "active",
  }).onConflictDoUpdate({
    target: [paymentReferences.userId, paymentReferences.provider], set: { status: "active" },
  }).returning({ id: paymentReferences.id, provider: paymentReferences.provider, status: paymentReferences.status });
  res.json(method);
});
router.get("/me/account-domain", (req, res) => { res.json({ domain: req.identity!.accountDomain }); });
router.post("/invitations/register", async (req, res) => {
  res.set("Cache-Control", "no-store");
  const { token } = input(AcceptStaffInvitationBody.strict(), req.body);
  const hash = createHash("sha256").update(token).digest("hex");
  const [invite] = await db.select().from(staffInvitations).where(eq(staffInvitations.tokenHash, hash));
  if (!invite || invite.acceptedAt || invite.expiresAt <= new Date()) throw new HttpError(404, "Einladung ungültig oder abgelaufen.");
  const [issuer] = await db.select().from(memberships).where(and(eq(memberships.organizationId, invite.organizationId),
    eq(memberships.userId, invite.createdBy), eq(memberships.status, "active")));
  if (!issuer || (issuer.role !== "owner" && (issuer.role !== "manager" || invite.role !== "employee")))
    throw new HttpError(403, "Die einladende Person ist nicht mehr berechtigt.");
  res.json(await clerkBusinessInvitation(invite.email, { kind: "staff", hash }));
});
router.post("/invitations/accept", requireAuthentication, async (req, res): Promise<void> => {
  const data = input(AcceptStaffInvitationBody.strict(), req.body);
  // Fresh managed-provider verification prevents accepting with stale email data.
  const provider = await clerkClient.users.getUser(req.identity!.externalIdentityId);
  const verifiedEmails = provider.emailAddresses.filter((email) => email.verification?.status === "verified")
    .map((email) => email.emailAddress.trim().toLowerCase());
  const hash = createHash("sha256").update(data.token).digest("hex");
  const organizationId = await db.transaction(async (tx) => {
    const [invite] = await tx.select().from(staffInvitations).where(eq(staffInvitations.tokenHash, hash)).for("update");
    if (!invite || invite.acceptedAt || invite.expiresAt <= new Date()) throw new HttpError(400, "Einladung ist ungültig, abgelaufen oder bereits verwendet.");
    if (!verifiedEmails.includes(invite.email)) throw new HttpError(403, "Diese Einladung gehört zu einer anderen verifizierten E-Mail-Adresse.", "FORBIDDEN");
    const [issuer] = await tx.select().from(memberships).where(and(
      eq(memberships.userId, invite.createdBy), eq(memberships.organizationId, invite.organizationId), eq(memberships.status, "active"),
    ));
    if (!issuer || (issuer.role !== "owner" && (issuer.role !== "manager" || invite.role !== "employee"))) {
      throw new HttpError(403, "Die einladende Person ist nicht mehr berechtigt.");
    }
    assertTariffAccess((await loadTariffAccess(invite.organizationId, tx)).entitlements, "staffAccounts");
    await activateBusinessIdentity(tx, req.identity!.id, true);
    const [member] = await tx.select().from(memberships).where(and(eq(memberships.userId, req.identity!.id), eq(memberships.organizationId, invite.organizationId)));
    if (member?.role === "owner") throw new HttpError(409, "Du bist bereits Inhaber dieses Unternehmens.");
    const [activeMembership] = await tx.insert(memberships).values({ organizationId: invite.organizationId, userId: req.identity!.id, role: invite.role })
      .onConflictDoUpdate({ target: [memberships.userId, memberships.organizationId], set: { status: "active", role: invite.role } })
      .returning({ id: memberships.id });
    await tx.delete(crmLocationGrants).where(eq(crmLocationGrants.membershipId, activeMembership!.id));
    await tx.delete(staffPermissions).where(eq(staffPermissions.membershipId, activeMembership!.id));
    const [existing] = await tx.select().from(employees).where(and(eq(employees.organizationId, invite.organizationId), eq(employees.email, invite.email)));
    if (existing && existing.userId && existing.userId !== req.identity!.id) throw new HttpError(409, "Mitarbeiterprofil ist bereits verknüpft.");
    if (existing && existing.locationId !== invite.locationId) throw new HttpError(409, "Das Mitarbeiterprofil ist einem anderen Standort zugeordnet. Bitte die Standortzuordnung zuerst prüfen lassen.");
    if (existing) await tx.update(employees).set({ userId: req.identity!.id, active: true }).where(eq(employees.id, existing.id));
    else {
      await assertProfileCapacity(tx, invite.organizationId);
      await tx.insert(employees).values({
      organizationId: invite.organizationId, locationId: invite.locationId, userId: req.identity!.id,
      displayName: req.identity!.displayName, email: invite.email,
      });
    }
    await tx.update(staffInvitations).set({ acceptedAt: new Date() }).where(eq(staffInvitations.id, invite.id));
    await tx.insert(auditEvents).values({ organizationId: invite.organizationId, actorId: req.identity!.id, action: "invitation.accepted", targetId: invite.id });
    return invite.organizationId;
  });
  res.json((await myOrganizations(req.identity!.id)).find((org) => org.id === organizationId));
});
export default router;
