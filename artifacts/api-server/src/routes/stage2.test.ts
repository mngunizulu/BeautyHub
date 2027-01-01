import { PDFDocument } from "pdf-lib";
import { deliverNextSubscriptionInvoice, invoiceNumber } from "../services/subscription-invoices";
import { deliverNextWinbackEmail } from "../services/winback";
import { deliverNextMarketingEmail } from "../services/marketing-email-delivery";
import { applyDueSaasDowngrades } from "../services/saas-subscriptions";
import { loadSaasEntitlements } from "../services/saas-entitlements";
import { assertCompanyTrialAvailable } from "../services/company-trials";
import { deliverBusinessActivation } from "../services/business-activation-email";
import { runNextTestRenewal } from "../services/business-test-renewal";
import { runNextTestApplicationPayment } from "../services/business-application-payment";
import { provisionBusiness } from "./organizations";
import { workspace } from "../services/workspace";
import { readFileSync } from "node:fs";
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID, createHash, createHmac } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { and, eq, inArray, sql } from "drizzle-orm";
import {
  db, pool, accountErasureJobs, businessClosures, erasureFeedback, emailQuotaUsage, winbackDeliveries, users, businessTestRenewals, companyTrialIdentities, companyTrialVerifications, ancillaryReceipts, businessApplications, businessApplicationPayments, platformBusinessAudit, platformInvoices, subscriptionInvoices, clubConnectAccounts, clubPassPayments, customerClubs, customerClubMemberships, organizations, memberships, locations, openingHours, services, categories, favorites, crmCustomers,
  employees, employeeServices, serviceVariants, cancellationPolicies, staffInvitations,
  auditEvents, platformSettings, platformSettingChanges, platformStaff, platformStaffAudit, saasChanges, supportCases, deletionRequestReviews, erasedTestIdentities, galleryPhotos, saasPlans, saasSubscriptions, customerPackages, packageUses, servicePackages, paymentReferences, serviceGroups, reservations, bookingResourceReservations, bookingStaffReservations, bookingReviewReports, bookingReviews, bookingNotifications, bookingEvents, bookingVoucherCredits, appointmentPayments, appointmentRefunds, retailSales, retailRefunds, posVouchers, loyaltyRedemptions, inventoryProducts, inventoryMovements, inventoryOrderReceipts, inventoryOrders, businessMarketingPreferences, marketingCampaigns, marketingCaptures, marketingCapturedRecipients, inventorySuppliers,
} from "@workspace/db";
import app from "../app";
import { recordBookingEvent } from "../services/booking-notifications";
import { formatBookingEmailRange } from "../services/booking-notifications";
import { captureBookingEmails, configuredBookingEmailProvider, deliverNextBookingEmail } from "../services/booking-email-delivery";

// Only the external identity boundary is mocked; real app authz/routes/DB are used.
// No test impersonation header or bypass is implemented in application code.
const clerkInvitations = vi.hoisted(() => new Map<string, unknown>());
const missingTerms = vi.hoisted(() => new Set<string>());
vi.mock("@clerk/express", () => ({
  clerkMiddleware: () => (_req: unknown, _res: unknown, next: () => void) => next(),
  getAuth: (req: { headers: Record<string, string> }) => ({ userId: req.headers["x-test-provider-id"] ?? null, has: () => req.headers["x-test-fresh-sign-in"] === "yes" }),
  clerkClient: { invitations: { createInvitation: async ({ emailAddress, publicMetadata }: { emailAddress: string; publicMetadata: Record<string, unknown> }) => {
    clerkInvitations.set(emailAddress, publicMetadata.beautyhubBusinessInvitation);
    return { url: "https://example.com/clerk-test-invitation" };
  } }, users: { getUserList: async () => ({ data: [] }), getUser: async (id: string) => ({
    id, passwordEnabled: true, legalAcceptedAt: missingTerms.has(id) ? null : Date.now(), publicMetadata: { beautyhubBusinessInvitation: clerkInvitations.get(`${id.toLowerCase()}@example.com`) }, firstName: "API", lastName: "Test", primaryEmailAddressId: "primary",
    emailAddresses: [
      { id: "secondary", emailAddress: "secondary@example.com", verification: { status: "unverified" } },
      { id: "primary", emailAddress: `${id}@example.com`, verification: { status: "verified" } },
    ],
  }) } },
}));
const suffix = randomUUID();
const owner = `qa-owner-${suffix}`;
const outsider = `qa-other-${suffix}`;
const worker = `qa-worker-${suffix}`;
const consumer = `qa-consumer-${suffix}`;
const orgIds: string[] = [];
let categoryId: string;
let orgId: string;
let otherOrg: string;
let locationId: string;
let employeeId: string;
let serviceId: string;
let ownerId: string;
let workerId: string;
let invitationToken: string;
// Distinct simulated clients avoid exhausting the shared ingress quota across unrelated scenarios.
let testClient = 0;
const authed = (method: "get" | "post" | "put" | "patch" | "delete", path: string, user = owner) => request(app)[method](path).set("X-Forwarded-For", "2001:db8:" + (++testClient).toString(16) + "::1").set("x-test-provider-id", user);
const orgPath = (tail = "") => `/api/organizations/${orgId}${tail}`;

async function legacyWorkspace(provider: string, data: { name: string; categoryId: string; categoryIds?: string[] }) {
  const [user] = await db.select().from(users).where(eq(users.externalIdentityId, provider));
  const id = await db.transaction((tx) => provisionBusiness(tx, data, user!, user!.id));
  return workspace(id, "owner", user!.id);
}

beforeAll(async () => {
  const [category] = await db.select().from(categories).limit(1);
  categoryId = category!.id;
});
afterAll(async () => {
  const identities = await db.select().from(users).where(inArray(users.externalIdentityId, [owner, outsider, worker, consumer, "qa-applicant-" + suffix, "qa-dedicated-" + suffix, "qa-payment-Card-" + suffix, "qa-payment-Sepa-" + suffix]));
  for (const id of orgIds) {
    const locs = await db.select().from(locations).where(eq(locations.organizationId, id));
    const locIds = locs.map((loc) => loc.id);
    const serviceRows = locIds.length ? await db.select().from(services).where(inArray(services.locationId, locIds)) : [];
    const serviceIds = serviceRows.map((s) => s.id);
    if (serviceIds.length) {
      await db.delete(employeeServices).where(inArray(employeeServices.serviceId, serviceIds));
      await db.delete(serviceVariants).where(inArray(serviceVariants.serviceId, serviceIds));
    }
    await db.delete(auditEvents).where(eq(auditEvents.organizationId, id));
    await db.delete(staffInvitations).where(eq(staffInvitations.organizationId, id));
    await db.delete(cancellationPolicies).where(eq(cancellationPolicies.organizationId, id));
    await db.delete(employees).where(eq(employees.organizationId, id));
    if (locIds.length) await db.delete(services).where(inArray(services.locationId, locIds));
    await db.delete(serviceGroups).where(eq(serviceGroups.organizationId, id));
    await db.delete(locations).where(eq(locations.organizationId, id));
    await db.delete(memberships).where(eq(memberships.organizationId, id));
    await db.delete(organizations).where(eq(organizations.id, id));
  }
  if (identities.length) {
    const ids = identities.map((user) => user.id);
    await db.delete(paymentReferences).where(inArray(paymentReferences.userId, ids));
    await db.delete(users).where(inArray(users.id, ids));
  }
  await pool.end();
});

describe("Stage 2 persisted identities, onboarding and tenant boundaries", () => {
  it("requires a verified identity on account and organization APIs", async () => {
    expect((await request(app).get("/api/me")).status).toBe(401);
    expect((await request(app).post("/api/organizations").send({ name: "Fake owner", categoryId })).status).toBe(401);
  });
  it("requires recorded Clerk terms before creating a customer profile or accepting a booking", async () => {
    const providerId = "qa-terms-" + suffix;
    missingTerms.add(providerId);
    try {
      const account = await authed("get", "/api/me", providerId);
      expect(account.status).toBe(403);
      expect(account.body.code).toBe("LEGAL_ACCEPTANCE_REQUIRED");
      const booking = await authed("post", "/api/businesses/terms-fixture/bookings", providerId).send({});
      expect(booking.status).toBe(403);
      expect(booking.body.code).toBe("LEGAL_ACCEPTANCE_REQUIRED");
      expect(await db.select().from(users).where(eq(users.externalIdentityId, providerId))).toEqual([]);

      missingTerms.delete(providerId);
      const accepted = await authed("get", "/api/me", providerId);
      expect(accepted.status).toBe(200);
      const [customer] = await db.select().from(users).where(eq(users.externalIdentityId, providerId));
      expect(customer).toMatchObject({ accountDomain: "consumer", emailVerified: true });
    } finally {
      missingTerms.delete(providerId);
      await db.delete(users).where(eq(users.externalIdentityId, providerId));
    }
  });
  it("recovers a verified customer account through explicit approval of the preview terms", async () => {
    const providerId = "qa-terms-recovery-" + suffix;
    const endpoint = "/api/me/customer-terms";
    const consent = { accepted: true, version: "preview-0.1" };
    const previousVersion = process.env.BEAUTYHUB_APPROVED_PREVIEW_TERMS;
    missingTerms.add(providerId);
    try {
      delete process.env.BEAUTYHUB_APPROVED_PREVIEW_TERMS;
      expect((await request(app).get("/api/customer-terms")).body).toEqual({ documents: null });
      expect((await authed("post", endpoint, providerId).send(consent)).status).toBe(409);
      process.env.BEAUTYHUB_APPROVED_PREVIEW_TERMS = consent.version;
      expect((await request(app).get("/api/customer-terms")).body.documents).toMatchObject({ version: consent.version });
      expect((await request(app).post(endpoint).send(consent)).status).toBe(403);
      expect((await authed("post", endpoint, providerId).send({ ...consent, accepted: false })).status).toBe(400);
      expect((await authed("post", endpoint, providerId).send({ ...consent, version: "old" })).status).toBe(409);
      expect(await db.select().from(users).where(eq(users.externalIdentityId, providerId))).toEqual([]);

      const results = await Promise.all([1, 2].map(() => authed("post", endpoint, providerId).send(consent)));
      expect(results.map(({ status }) => status)).toEqual([204, 204]);
      const [customer] = await db.select().from(users).where(eq(users.externalIdentityId, providerId));
      expect(customer).toMatchObject({
        accountDomain: "consumer", emailVerified: true, customerTermsVersion: consent.version, customerTermsAcceptedAt: expect.any(Date),
      });
      expect((await authed("get", "/api/me", providerId)).body.id).toBe(customer!.id);
      expect((await authed("post", "/api/businesses/terms-fixture/bookings", providerId).send({})).status).toBe(400);
      expect((await authed("post", endpoint, providerId).send(consent)).status).toBe(204);
      const [retried] = await db.select().from(users).where(eq(users.externalIdentityId, providerId));
      expect(retried?.customerTermsAcceptedAt).toEqual(customer?.customerTermsAcceptedAt);
    } finally {
      if (previousVersion === undefined) delete process.env.BEAUTYHUB_APPROVED_PREVIEW_TERMS;
      else process.env.BEAUTYHUB_APPROVED_PREVIEW_TERMS = previousVersion;
      missingTerms.delete(providerId);
      await db.delete(users).where(eq(users.externalIdentityId, providerId));
    }
  });
  it("provisions a stable database identity once across returning sessions", async () => {
    const first = await authed("get", "/api/me");
    const second = await authed("get", "/api/me");
    expect(first.status).toBe(200);
    ownerId = first.body.id;
    await db.update(users).set({ accountDomain: null }).where(eq(users.id, ownerId)); // Simulate an unchanged legacy owner.
    expect(second.body.id).toBe(ownerId);
    expect((await db.select().from(users).where(eq(users.externalIdentityId, owner)))).toHaveLength(1);
    expect(first.body.isPlatformAdmin).toBe(false);
    expect(first.body).toMatchObject({ email: `${owner}@example.com`, emailVerified: true });
    await db.update(users).set({ email: "outdated@example.com", emailVerified: false }).where(eq(users.id, ownerId));
    expect((await authed("get", "/api/me")).body).toMatchObject({
      id: ownerId, email: `${owner}@example.com`, emailVerified: true,
    });
  });
  it("persists profile edits and preferences without permitting admin or email claims", async () => {
    const profile = { displayName: "API Test Owner", phone: "+49 201 123456", emailNotifications: false, marketingConsent: false };
    expect((await authed("patch", "/api/me").send(profile)).status).toBe(200);
    expect((await authed("get", "/api/me")).body).toMatchObject(profile);
    expect((await authed("patch", "/api/me").send({ ...profile, isPlatformAdmin: true })).status).toBe(400);
  });
  it("atomically creates a draft organization, owner, location, employee and configurable default policy", async () => {
    const [secondary] = await db.select().from(categories).where(eq(categories.slug, "haarentfernung"));
    const categoryIds = [categoryId, secondary!.id];
    await expect(legacyWorkspace(owner, { name: "Invalid categories", categoryId, categoryIds: [categoryId, randomUUID()] })).rejects.toThrow();
    await expect(legacyWorkspace(owner, { name: "Repeated categories", categoryId, categoryIds: [categoryId, categoryId] })).rejects.toThrow();
    const res = { body: await legacyWorkspace(owner, { name: `Test Studio ${suffix}`, categoryId, categoryIds }) };
    expect(res.body.profile.categoryIds).toEqual(categoryIds);
    orgId = res.body.id; orgIds.push(orgId);
    locationId = res.body.locations[0]!.id;
    employeeId = res.body.employees[0]!.id;
    expect(res.body.role).toBe("owner");
    expect(res.body.locations[0].published).toBe(false);
    expect(res.body.policies[0]).toMatchObject({ version: 1, noticeHours: 24, lateFeeType: "percentage", lateFeeValue: 100, noShowFeeValue: 100 });
    expect(res.body.memberships[0]).toMatchObject({ userId: ownerId, role: "owner", status: "active" });
  });
  it("supports multiple organizations and protects unrelated businesses", async () => {
    const second = await legacyWorkspace(owner, { name: `Second Studio ${suffix}`, categoryId }); orgIds.push(second.id);
    expect((await authed("get", "/api/organizations")).body).toHaveLength(2);
    await authed("get", "/api/me", outsider);
    await db.update(users).set({ accountDomain: null }).where(eq(users.externalIdentityId, outsider));
    const other = await legacyWorkspace(outsider, { name: `Other Studio ${suffix}`, categoryId }); otherOrg = other.id; orgIds.push(otherOrg);
    expect((await authed("get", `/api/organizations/${otherOrg}/workspace`)).status).toBe(403);
    expect((await authed("get", orgPath("/workspace"), outsider)).status).toBe(403);
  });
  it("keeps new consumers separate and grants exactly one business after a verified application", async () => {
    const applicant = "qa-applicant-" + suffix;
    const target = "qa-dedicated-" + suffix;
    const applicantPath = "/api/business-applications";
    const queue = "/api/admin/business-applications";
    const ip = { "X-Forwarded-For": "192.0.2.218" };
    vi.stubEnv("BEAUTYHUB_ONBOARDING_APP_URL", "http://localhost:18082");
    const buyer = (await authed("get", "/api/me", applicant).set(ip)).body;
    expect((await db.select().from(users).where(eq(users.id, buyer.id)))[0]?.accountDomain).toBe("consumer");
    expect((await authed("get", "/api/organizations", applicant).set(ip)).body).toEqual([]);
    expect((await authed("post", "/api/organizations", applicant).set(ip).send({ name: "Bypass", categoryId })).status).toBe(403);
    expect((await authed("get", queue, applicant).set(ip)).status).toBe(403);
    const requestId = randomUUID();
    const initial = {
      requestId,
      businessName: "QA applicant", ownerName: "QA Owner", city: "Essen", postalCode: "45127", country: "DE",
      categoryIds: [categoryId], teamSize: "2-4", businessEmail: target + "@example.com",
    };
    const created = await authed("post", applicantPath, applicant).set(ip).send(initial);
    expect((await authed("post", applicantPath, applicant).set(ip).send(initial)).status).toBe(200);
    expect(created.status).toBe(201);
    const id = created.body.id;
    const action = (value: string, note?: string) => authed("post", queue + "/" + id + "/actions").set(ip).send({ action: value, note });
    await db.update(users).set({ isPlatformAdmin: true }).where(eq(users.id, ownerId));
    let createdOrg: string | undefined;
    const additionalApplications: string[] = [];
    try {
      expect((await action("approve")).status).toBe(409);
      expect((await action("claim")).status).toBe(200);
      expect((await action("claim")).status).toBe(200);
      expect((await authed("get", queue + "?status=initial_review", owner).set(ip)).body.rows).toEqual(expect.arrayContaining([expect.objectContaining({ id })]));
      const invited = await action("invite");
      expect(invited.status).toBe(200);
      const oldToken = invited.body.invitationPath.split("#")[1];
      const reissued = await action("invite");
      const token = reissued.body.invitationPath.split("#")[1];
      const open = (value: string, actor: string) => authed("post", applicantPath + "/open", actor).set(ip).send({ token: value });
      expect((await request(app).post(applicantPath + "/register").set(ip).send({ token: oldToken })).status).toBe(404);
      expect((await request(app).post(applicantPath + "/register").set(ip).send({ token })).status).toBe(200);
      const dedicated = (await authed("get", "/api/me", target).set(ip)).body;
      expect((await db.select().from(users).where(eq(users.id, dedicated.id)))[0]?.accountDomain).toBe("business");
      expect((await open(token, applicant)).status).toBe(403);
      expect((await open(token, target)).body.id).toBe(id);
      const details = { legalName: "QA Applicant", legalForm: "Einzelunternehmen", representative: "QA Owner",
        street: "Teststraße", houseNumber: "7", postalCode: "45127", city: "Essen" };
      const submit = (value: string) => authed("post", applicantPath + "/submit", target).set(ip).send({ token: value, details, confirmBusinessAccount: true, agreementVersion: "business-preview-2026-12-17" });
      expect((await submit(token)).status).toBe(200);
      expect((await submit(token)).status).toBe(404);
      expect((await authed("get", "/api/organizations", target).set(ip)).body).toEqual([]);
      expect((await action("request_changes", "Bitte korrigieren")).status).toBe(200);
      const mine = await authed("get", applicantPath, applicant).set(ip);
      expect(mine.body).toEqual(expect.arrayContaining([expect.objectContaining({ id, feedback: "Bitte korrigieren", canWithdraw: true })]));
      const again = await action("invite");
      expect((await submit(again.body.invitationPath.split("#")[1])).status).toBe(200);
      expect((await authed("put", "/api/me/favorites/" + locationId, target).set(ip)).status).toBe(403);
      expect((await authed("get", "/api/me/bookings", target).set(ip)).status).toBe(403);
      expect((await action("approve")).status).toBe(409);
      // Exercise the previously submitted compatibility path without billing.
      await db.update(businessApplications).set({ agreementVersion: null }).where(eq(businessApplications.id, id));
      const outcomes = await Promise.all([action("approve"), action("approve")]);
      expect(outcomes.map(({ status }) => status)).toEqual([200, 200]);
      createdOrg = outcomes[0]!.body.organizationId;
      orgIds.push(createdOrg!);
      expect(outcomes[1]!.body.organizationId).toBe(createdOrg);
      const workspace = await authed("get", "/api/organizations/" + createdOrg + "/workspace", target).set(ip);
      expect(workspace.body.locations[0]).toMatchObject({ published: false, city: "Essen", postalCode: "45127" });
      expect(workspace.body.role).toBe("owner");
      expect((await authed("get", "/api/organizations", applicant).set(ip)).body).toEqual([]);
      expect((await db.select().from(users).where(eq(users.id, buyer.id)))[0]?.accountDomain).toBe("consumer");
      expect((await db.select().from(users).where(eq(users.id, dedicated.id)))[0]?.accountDomain).toBe("business");
      expect((await authed("get", "/api/me", target).set(ip)).status).toBe(200);
      const history = (await authed("get", queue + "/" + id).set(ip)).body;
      expect(history.application).not.toHaveProperty("invitationHash");
      expect(history.timeline.filter(({ action: name }: { action: string }) => name === "approve")).toHaveLength(1);
      expect(new Set(history.timeline.map(({ id: eventId }: { id: string }) => eventId)).size).toBe(history.timeline.length);
      expect(history.reviewer).toBeTruthy();
      expect(history.timeline.filter(({ action: name }: { action: string }) => name === "claim")).toHaveLength(1);
      const withdrawn = await authed("post", applicantPath, applicant).set(ip).send({ ...initial, requestId: randomUUID() });
      expect(withdrawn.status).toBe(201);
      additionalApplications.push(withdrawn.body.id);
      const withdraw = (actor: string) => authed("post", applicantPath + "/" + withdrawn.body.id + "/withdraw", actor).set(ip);
      expect((await withdraw(target)).status).toBe(404);
      expect((await withdraw(applicant)).status).toBe(204);
      expect((await withdraw(applicant)).status).toBe(204);
      const rejected = await authed("post", applicantPath, applicant).set(ip).send({ ...initial, requestId: randomUUID() });
      expect(rejected.status).toBe(201);
      additionalApplications.push(rejected.body.id);
      expect((await authed("post", queue + "/" + rejected.body.id + "/actions").set(ip)
        .send({ action: "reject", note: "Synthetische Ablehnung" })).body.status).toBe("rejected");
    } finally {
      await db.update(users).set({ isPlatformAdmin: false }).where(eq(users.id, ownerId));
      await db.delete(businessApplications).where(inArray(businessApplications.id, [id, ...additionalApplications]));
      vi.unstubAllEnvs();
    }
  });

  it("cancels a scheduled business subscription without payment inside the free period and stops renewals after the period", async () => {
    const [account] = await db.select().from(users).where(eq(users.externalIdentityId, owner));
    for (const free of [true, false]) {
      const org = await legacyWorkspace(owner, { name: "Scheduled billing cancellation QA", categoryId });
      orgIds.push(org.id);
      const [application] = await db.insert(businessApplications).values({ organizationId: org.id, status: "approved",
        businessName: "Scheduled billing QA", city: "Essen", ownerName: "QA", teamSize: "1",
        contactEmail: "billing-qa@example.invalid", businessUserId: account!.id,
        initial: { postalCode: "45127", country: "DE", categoryIds: [categoryId] } }).returning();
      const ends = new Date(Date.now() + (free ? 1 : -1) * 86400000);
      const [payment] = await db.insert(businessApplicationPayments).values({
        applicationId: application!.id, businessUserId: account!.id, status: "queued", planCode: "starter",
        amountCents: 4999, method: "card", scheduledBilling: true, freePeriodEndsAt: ends,
        firstDueAt: ends, nextAttemptAt: ends, renewalConsentAt: new Date(),
      }).returning();
      const path = "/api/business-applications/" + application!.id + "/payment/cancel-scheduled";
      try {
        expect((await authed("post", path, outsider)).status).toBe(404);
        expect((await authed("post", path)).status).toBe(204);
        expect((await authed("post", path)).status).toBe(204);
        const [current] = await db.select().from(businessApplicationPayments).where(eq(businessApplicationPayments.id, payment!.id));
        expect(current).toMatchObject({ status: free ? "cancelled" : "queued", providerIntentId: null });
        if (free) expect(current?.nextAttemptAt).toBeNull();
        else expect(current?.nextAttemptAt).toEqual(ends);
        expect(current?.renewalStoppedAt).toBeInstanceOf(Date);
      } finally {
        await db.delete(businessApplications).where(eq(businessApplications.id, application!.id));
        await db.delete(saasChanges).where(eq(saasChanges.organizationId, org.id));
        await db.delete(saasSubscriptions).where(eq(saasSubscriptions.organizationId, org.id));
        await db.delete(memberships).where(eq(memberships.organizationId, org.id));
      }
    }
  });

  it("charges only newly approved Stripe-test applications and activates only after card or SEPA settlement", async () => {
    const queue = "/api/admin/business-applications";
    const webhook = "/api/webhooks/stripe-test-applications";
    const secret = "whsec_beautyhub_fixture";
    const capture = await mkdtemp(join(tmpdir(), "beautyhub-intake-email-"));
    const zugferd = process.env.BOOKITY_QA_ZUGFERD === "1";
    vi.stubEnv("BEAUTYHUB_ZUGFERD_TEST_CONFIG_PATH", join(process.cwd(), "config", "zugferd.test.json"));
    vi.stubEnv("BEAUTYHUB_ZUGFERD_TEST_INVOICES", zugferd ? "1" : "0");
    vi.stubEnv("BEAUTYHUB_BOOKING_EMAIL_MODE", "capture");
    vi.stubEnv("BEAUTYHUB_BOOKING_EMAIL_APP_URL", "http://localhost:18082");
    vi.stubEnv("BEAUTYHUB_BOOKING_EMAIL_CAPTURE_DIR", capture);
    const messages = async () => (await readdir(capture)).filter((file) => file.endsWith(".json"))
      .map((file) => JSON.parse(readFileSync(join(capture, file), "utf8")) as { to: string; subject: string; text: string });
    vi.stubEnv("BEAUTYHUB_STRIPE_TEST_SECRET_KEY", "rkcs_test_beautyhub_fixture");
    vi.stubEnv("BEAUTYHUB_STRIPE_TEST_WEBHOOK_SECRET", secret);
    vi.stubEnv("BEAUTYHUB_STRIPE_TEST_PUBLISHABLE_KEY", "pk_test_beautyhub_fixture");
    vi.stubEnv("BEAUTYHUB_STRIPE_TEST_APP_URL", "http://localhost:18082");
    vi.stubEnv("BEAUTYHUB_STRIPE_TEST_RENEWALS", "1");
    vi.stubEnv("BEAUTYHUB_ONBOARDING_APP_URL", "http://localhost:18082");
    const ip = { "X-Forwarded-For": "192.0.2.221" };
    const cleanup: string[] = [];
    const snapshots = await db.select().from(saasSubscriptions).where(inArray(saasSubscriptions.organizationId, [orgId, otherOrg]));
    const mock = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", mock);
    await db.update(users).set({ isPlatformAdmin: true }).where(eq(users.id, ownerId));
    try {
      expect(await runNextTestApplicationPayment()).toBe(false);
      expect(mock).not.toHaveBeenCalled();
      for (const [index, method] of (["card", "sepa_debit"] as const).entries()) {
        if (zugferd && index === 1) {
          const sandboxConfig = JSON.parse(readFileSync(join(process.cwd(), "config", "zugferd.test.json"), "utf8"));
          sandboxConfig.settings.numbering.nextNumber = 1;
          const configFile = join(capture, "lower-numbering.fixture");
          await writeFile(configFile, JSON.stringify(sandboxConfig));
          vi.stubEnv("BEAUTYHUB_ZUGFERD_TEST_CONFIG_PATH", configFile);
        }
        const label = index ? "Sepa" : "Card";
        const actor = "qa-payment-" + label + "-" + suffix;
        const id = randomUUID();
        cleanup.push(id);
        const applicationPath = "/api/business-applications";
        const created = await request(app).post("/api/business-intake").set(ip).send({ requestId: id, businessName: "QA " + label,
          city: "Essen", ownerName: label + " Owner", teamSize: "1", postalCode: "45127", country: "DE", categoryIds: [categoryId],
          contactEmail: actor + "@example.com", language: index ? "en" : "de", street: "Teststraße", houseNumber: "1", phone: "+49201123456", locationCount: 1 });
        expect(created.body).toMatchObject({ id, emailSent: true });
        expect(created.status).toBe(202);
        const receipt = (await messages()).find((message) => message.to === actor.toLowerCase() + "@example.com" && message.subject.includes(index ? "received" : "erhalten"));
        const tracking = receipt?.text.split("#").at(-1);
        expect((await request(app).post("/api/business-intake/status").set(ip).send({ token: tracking })).body).toMatchObject({ id, status: "received" });
        expect((await request(app).post("/api/business-intake/status").set(ip).send({ token: id })).status).toBe(400);
        expect((await db.select().from(users).where(eq(users.externalIdentityId, actor))).length).toBe(0);
        const action = (name: string) => authed("post", queue + "/" + id + "/actions").set(ip).send({ action: name });
        const invite = await action("invite");
        const token = invite.body.invitationPath.split("#")[1];
        expect((await request(app).post(applicationPath + "/register").set(ip).send({ token })).status).toBe(200);
        const user = (await authed("get", "/api/me", actor).set(ip)).body;
        const full = await authed("post", applicationPath + "/submit", actor).set(ip).send({ token, confirmBusinessAccount: true, agreementVersion: "business-preview-2026-12-17",
          details: { legalName: label, legalForm: "Einzelunternehmen", representative: label, street: "Teststraße", houseNumber: "1", postalCode: "45127", city: "Essen" } });
        expect(full.status).toBe(200);
        expect((await action("approve")).status).toBe(409);
        const path = applicationPath + "/" + id + "/payment";
        const customer = "cus_" + label;
        const sessionId = "cs_test_" + label;
        const setupId = "seti_" + label;
        const methodId = "pm_" + label;
        const intentId = "pi_" + label;
        let paymentId = "";
        let providerStatus = method === "card" ? "requires_payment_method" : "processing";
        let chargeCount = 0;
        const canonical = () => ({ id: intentId, livemode: false, customer, amount: 4999, currency: "eur", status: providerStatus,
          client_secret: "test_client_secret", last_payment_error: providerStatus === "requires_payment_method" ? { code: "authentication_required" } : null, amount_received: providerStatus === "succeeded" ? 4999 : 0, metadata: { beautyhub_payment: paymentId } });
        mock.mockImplementation(async (resource, options) => {
          expect(new Headers(options?.headers).get("Stripe-Version")).toBe("2025-02-24.acacia");
          const endpoint = new URL(String(resource)).pathname;
          const fields = new URLSearchParams(String(options?.body ?? ""));
          if (endpoint === "/v1/customers") return Response.json({ id: customer, livemode: false });
          if (endpoint === "/v1/checkout/sessions" || endpoint.endsWith("/" + sessionId)) {
            if (options?.method === "POST") {
              expect(fields.get("mode")).toBe("setup");
              expect(fields.get("managed_payments[enabled]")).toBe("false");
              expect(fields.get("payment_method_types[0]")).toBe(method);
              expect(fields.has("amount")).toBe(false);
              paymentId = fields.get("metadata[beautyhub_payment]")!;
            }
            return Response.json({ id: sessionId, livemode: false, mode: "setup", customer, status: "complete", setup_intent: setupId,
              url: "https://checkout.stripe.com/c/pay/" + sessionId, metadata: { beautyhub_payment: paymentId } });
          }
          if (endpoint.endsWith("/" + setupId)) return Response.json({ id: setupId, livemode: false, customer, status: "succeeded", payment_method: methodId });
          if (endpoint.endsWith("/" + methodId)) return Response.json({ id: methodId, livemode: false, customer, type: method });
          if (endpoint === "/v1/payment_intents") {
            chargeCount++;
            expect(fields.get("amount")).toBe("4999");
            expect(fields.get("off_session")).toBe("true");
            expect(fields.get("payment_method_types[0]")).toBe(method);
            expect(new Headers(options?.headers).get("Idempotency-Key")).toBe("beautyhub-first-payment-" + paymentId);
            return method === "card" ? Response.json({ error: { payment_intent: canonical() } }, { status: 402 }) : Response.json(canonical());
          }
          if (endpoint.endsWith("/" + intentId)) return Response.json(canonical());
          throw new Error("Unexpected Stripe route");
        });
        const setup = { requestId: randomUUID(), planCode: "starter", method, expectedAmountCents: 4999, acceptFirstPaymentAfterApproval: true, acceptTestRenewals: true };
        expect((await authed("post", path + "/setup", actor).set(ip).send({ ...setup, expectedAmountCents: 1 })).status).toBe(409);
        expect((await authed("post", path + "/setup", actor).set(ip).send(setup)).body.url).toMatch(/^https:\/\/checkout\.stripe\.com/);
        expect((await authed("post", path + "/complete", outsider).set(ip).send({ sessionId })).status).toBe(404);
        if (method === "sepa_debit") {
          const body = JSON.stringify({ livemode: false, type: "checkout.session.completed", data: { object: {
            id: sessionId, livemode: false, mode: "setup", customer, status: "complete", setup_intent: setupId, metadata: { beautyhub_payment: paymentId },
          } } });
          const time = Math.floor(Date.now() / 1000);
          const signature = createHmac("sha256", secret).update(time + "." + body).digest("hex");
          expect((await request(app).post(webhook).set(ip).set("Content-Type", "application/json")
            .set("Stripe-Signature", "t=" + time + ",v1=" + signature).send(body)).status).toBe(204);
        }
        expect((await authed("post", path + "/complete", actor).set(ip).send({ sessionId })).status).toBe(204);
        expect(await runNextTestApplicationPayment()).toBe(false);
        expect(chargeCount).toBe(0);
        const approved = await Promise.all([action("approve"), action("approve")]);
        expect(approved.map(({ status }) => status)).toEqual([200, 200]);
        const approvedId = approved[0]!.body.organizationId;
        expect(approvedId).toBeTruthy();
        expect(approved[1]!.body.organizationId).toBe(approvedId);
        orgIds.push(approvedId);
        const ws = await authed("get", "/api/organizations/" + approvedId + "/workspace", actor).set(ip);
        expect(ws.status).toBe(200);
        const pendingLocation = ws.body.locations[0];
        expect(pendingLocation.published).toBe(false);
        const publication = await authed("put", "/api/organizations/" + approvedId + "/publication", actor).set(ip)
          .send({ locationId: pendingLocation.id, published: true });
        expect(publication.body.code).toBe("FIRST_PAYMENT_PENDING");
        await expect(db.update(locations).set({ published: true }).where(eq(locations.id, pendingLocation.id))).rejects.toThrow();
        await deliverBusinessActivation();
        const activation = (await messages()).filter((message) =>
          message.subject.includes(index ? "approved" : "freigegeben") && message.text.includes(approvedId));
        expect(activation).toHaveLength(1);
        expect(activation[0]!.text).toContain(index ? "existing business account" : "bestehenden Geschäftskontos");
        expect(activation[0]!.text).toContain(index ? "Once payment is confirmed" : "Sobald die Zahlung bestätigt ist");
        expect((await authed("get", "/api/organizations/" + approvedId + "/pos-vouchers", actor).set(ip)).body.code).toBe("FIRST_PAYMENT_PENDING");
        await Promise.all([runNextTestApplicationPayment(), runNextTestApplicationPayment()]);
        expect(chargeCount).toBe(1);
        expect((await authed("get", "/api/organizations", actor).set(ip)).body).toEqual([expect.objectContaining({ id: approvedId })]);
        expect((await authed("get", path, actor).set(ip)).body.payment.status).toBe(method === "card" ? "action_required" : "processing");
        if (method === "card") expect((await authed("post", path + "/recover", actor).set(ip)).body).toMatchObject({ clientSecret: "test_client_secret", confirmMethod: methodId });
        const eventRequest = (live: boolean, signingKey: string) => {
          const body = JSON.stringify({ livemode: live, type: "payment_intent.succeeded", data: { object: canonical() } });
          const time = Math.floor(Date.now() / 1000);
          const signature = createHmac("sha256", signingKey).update(time + "." + body).digest("hex");
          return request(app).post(webhook).set(ip).set("Content-Type", "application/json").set("Stripe-Signature", "t=" + time + ",v1=" + signature).send(body);
        };
        providerStatus = "succeeded";
        expect((await eventRequest(false, "wrong")).status).toBe(400);
        expect((await eventRequest(true, secret)).status).toBe(400);
        expect((await authed("get", "/api/organizations", actor).set(ip)).body).toEqual([expect.objectContaining({ id: approvedId })]);
        const delivered = await Promise.all([eventRequest(false, secret), eventRequest(false, secret)]);
        expect(delivered.map(({ status }) => status)).toEqual([204, 204]);
        const invoicesForBusiness = () => db.select().from(subscriptionInvoices).where(eq(subscriptionInvoices.organizationId, approvedId));
        const firstInvoices = await invoicesForBusiness();
        expect(firstInvoices).toHaveLength(1);
        expect(firstInvoices[0]).toMatchObject({ paymentIntentId: intentId, amountCents: 4999, state: "queued" });
        expect(firstInvoices[0]?.content?.subarray(0, 5).toString()).toBe("%PDF-");
        const owned = (await authed("get", "/api/organizations", actor).set(ip)).body;
        expect(owned).toHaveLength(1);
        expect(owned[0].id).toBe(approvedId);
        expect((await authed("get", "/api/organizations/" + approvedId + "/onboarding-status", actor).set(ip)).body.pending).toBe(false);
        expect((await db.select().from(saasChanges).where(eq(saasChanges.organizationId, owned[0].id))))
          .toEqual([expect.objectContaining({ action: "activate", amountCents: 4999, planCode: "starter" })]);
        expect((await db.select().from(memberships).where(eq(memberships.userId, user.id)))).toHaveLength(1);
        expect(chargeCount).toBe(1);
        expect(await runNextTestRenewal()).toBe(false);
        const dueAt = new Date(Date.now() - 60000);
        await db.update(saasSubscriptions).set({ periodEndsAt: dueAt }).where(eq(saasSubscriptions.organizationId, approvedId));
        let renewalIntent: ReturnType<typeof canonical> | undefined;
        let requests = 0;
        mock.mockImplementation(async (resource, options) => {
          if (options?.method === "GET" && renewalIntent && String(resource).endsWith("/" + renewalIntent.id)) return Response.json(renewalIntent);
          expect(String(resource)).toBe("https://api.stripe.com/v1/payment_intents");
          const params = new URLSearchParams(String(options?.body));
          expect(params.get("amount")).toBe("4999");
          expect(params.get("off_session")).toBe("true");
          expect(params.get("payment_method")).toBe(methodId);
          const renewalId = params.get("metadata[beautyhub_payment]")!;
          expect(new Headers(options?.headers).get("Idempotency-Key")).toBe("beautyhub-test-renewal-" + renewalId);
          requests++;
          renewalIntent = { ...canonical(), id: "pi_Renewal" + label, metadata: { beautyhub_payment: renewalId }, amount_received: method === "card" ? 4999 : 0,
            status: method === "card" ? "succeeded" : "requires_payment_method" };
          return method === "card" ? Response.json(renewalIntent) : Response.json({ error: { payment_intent: renewalIntent } }, { status: 402 });
        });
        expect((await Promise.all([runNextTestRenewal(), runNextTestRenewal()])).sort()).toEqual([false, true]);
        const [renewal] = await db.select().from(businessTestRenewals).where(eq(businessTestRenewals.organizationId, approvedId));
        expect(renewal).toMatchObject({ status: method === "card" ? "paid" : "failed", amountCents: 4999 });
        const [after] = await db.select().from(saasSubscriptions).where(eq(saasSubscriptions.organizationId, approvedId));
        if (method === "card") expect(+after!.periodEndsAt).toBeGreaterThan(+dueAt);
        else expect(after!.periodEndsAt).toEqual(dueAt);
        const replayBody = JSON.stringify({ livemode: false, type: method === "card" ? "payment_intent.succeeded" : "payment_intent.payment_failed", data: { object: renewalIntent } });
        const replayTime = Math.floor(Date.now() / 1000);
        const replaySignature = createHmac("sha256", secret).update(replayTime + "." + replayBody).digest("hex");
        expect((await request(app).post(webhook).set(ip).set("Content-Type", "application/json")
          .set("Stripe-Signature", "t=" + replayTime + ",v1=" + replaySignature).send(replayBody)).status).toBe(204);
        expect(await runNextTestRenewal()).toBe(false);
        expect(requests).toBe(1);
        expect(await invoicesForBusiness()).toHaveLength(method === "card" ? 2 : 1);
        if (method === "sepa_debit") {
          const recovery = "/api/organizations/" + approvedId + "/saas/renewal";
          const setupRequest = { requestId: randomUUID(), renewalId: renewal!.id, expectedAmountCents: 4999,
            method: "card", authorizeRetryAndRenewals: true };
          const failedIntent = renewalIntent!;
          let oldCancelled = false;
          let retryRequests = 0;
          const checkout = { id: "cs_test_Recovery", livemode: false, mode: "setup", status: "complete", customer,
            setup_intent: "seti_Recovery", url: "https://checkout.stripe.com/c/pay/cs_test_Recovery",
            metadata: { renewal: renewal!.id, previous_intent: failedIntent.id, authorised_method: "card" } };
          mock.mockImplementation(async (resource, options) => {
            const endpoint = new URL(String(resource)).pathname;
            if (endpoint === "/v1/checkout/sessions" || endpoint.endsWith("/" + checkout.id)) return Response.json(checkout);
            if (endpoint.endsWith("/seti_Recovery")) return Response.json({ id: "seti_Recovery", livemode: false, customer,
              status: "succeeded", payment_method: "pm_Recovery", usage: "off_session" });
            if (endpoint.endsWith("/pm_Recovery")) return Response.json({ id: "pm_Recovery", livemode: false, customer, type: "card" });
            if (endpoint.endsWith("/" + failedIntent.id + "/cancel")) {
              oldCancelled = true;
              return Response.json({ ...failedIntent, status: "canceled" });
            }
            if (endpoint.endsWith("/" + failedIntent.id)) return Response.json(oldCancelled ? { ...failedIntent, status: "canceled" } : failedIntent);
            if (endpoint === "/v1/payment_intents") {
              expect(oldCancelled).toBe(true);
              const params = new URLSearchParams(String(options?.body));
              expect(params.get("payment_method")).toBe("pm_Recovery");
              const attempt = params.get("metadata[beautyhub_payment]")!;
              expect(attempt).not.toBe(renewal!.id);
              expect(new Headers(options?.headers).get("Idempotency-Key")).toBe("beautyhub-test-renewal-" + attempt);
              retryRequests++;
              return Response.json({ ...canonical(), id: "pi_Recovery", metadata: { beautyhub_payment: attempt } });
            }
            throw new Error("Unexpected recovery Stripe route");
          });
          expect((await authed("post", recovery + "/setup", outsider).set(ip).send(setupRequest)).status).toBe(403);
          expect((await authed("post", recovery + "/setup", actor).set(ip).send({ ...setupRequest, expectedAmountCents: 1 })).status).toBe(409);
          expect((await authed("post", recovery + "/setup", actor).set(ip).send(setupRequest)).body).toMatchObject({ url: checkout.url });
          const complete = () => authed("post", recovery + "/complete", actor).set(ip).send({ sessionId: checkout.id });
          expect((await Promise.all([complete(), complete()])).map(({ status }) => status)).toEqual([204, 204]);
          const oldEvent = JSON.stringify({ livemode: false, type: "payment_intent.canceled", data: { object: failedIntent } });
          const now = Math.floor(Date.now() / 1000);
          const signature = createHmac("sha256", secret).update(now + "." + oldEvent).digest("hex");
          expect((await request(app).post(webhook).set(ip).set("Content-Type", "application/json")
            .set("Stripe-Signature", "t=" + now + ",v1=" + signature).send(oldEvent)).status).toBe(204);
          expect((await Promise.all([runNextTestRenewal(), runNextTestRenewal()])).sort()).toEqual([false, true]);
          expect((await complete()).status).toBe(204);
          expect(await runNextTestRenewal()).toBe(false);
          expect(retryRequests).toBe(1);
          const [settled] = await db.select().from(businessTestRenewals).where(eq(businessTestRenewals.id, renewal!.id));
          expect(settled).toMatchObject({ status: "paid", providerIntentId: "pi_Recovery" });
          const [extended] = await db.select().from(saasSubscriptions).where(eq(saasSubscriptions.organizationId, approvedId));
          expect(+extended!.periodEndsAt).toBeGreaterThan(+dueAt);
        }
      }
      if (zugferd) expect(await deliverNextSubscriptionInvoice(captureBookingEmails(capture))).toBe(false);
      const [deliveryFailure, otherDelivery] = await Promise.all([
        deliverNextSubscriptionInvoice(async () => { throw new Error("Temporary mail error"); }, new Date(), zugferd),
        deliverNextSubscriptionInvoice(captureBookingEmails(capture), new Date(), zugferd),
      ]);
      expect(deliveryFailure && otherDelivery).toBe(true);
      const archive = await db.select().from(subscriptionInvoices)
        .where(inArray(subscriptionInvoices.paymentIntentId, ["pi_Card", "pi_RenewalCard", "pi_Sepa", "pi_Recovery"]));
      expect(archive).toHaveLength(4);
      expect(archive.filter(({ attempts, state }) => attempts === 1 && state === "queued")).toHaveLength(1);
      const later = new Date(Date.now() + 5 * 60000);
      for (let index = 0; index < 3; index++) expect(await deliverNextSubscriptionInvoice(captureBookingEmails(capture), later, zugferd)).toBe(true);
      expect(await deliverNextSubscriptionInvoice(captureBookingEmails(capture), later, zugferd)).toBe(false);
      const capturedInvoices = (await messages()).filter((message) => message.subject.includes("Testrechnung TEST-"));
      expect(capturedInvoices).toHaveLength(4);
      if (zugferd) {
        expect(archive.map((invoice) => invoice.documentNumber).sort()).toEqual([
          "TEST-ZF-0004101", "TEST-ZF-0004102", "TEST-ZF-0004103", "TEST-ZF-0004104",
        ]);
      }
      for (const invoice of archive) {
        expect(invoice.format).toBe(zugferd ? "zugferd-test" : "test-pdf");
        if (zugferd) {
          const { extractXml, validateXml } = await import("@itegro/einvoice");
          const embedded = await extractXml(invoice.content!);
          expect(embedded?.filename).toBe("factur-x.xml");
          expect(embedded?.xml).toContain("urn:cen.eu:en16931:2017");
          expect(embedded?.xml).toContain("Bookity Rechnungstest GmbH");
          expect(embedded?.xml).toContain("Testweg 27");
          expect(embedded?.xml).toContain("Testregister");
          expect(embedded?.xml).toContain("<ram:ID>" + invoice.documentNumber + "</ram:ID>");
          expect(embedded?.xml).toContain("billing@example.invalid");
          expect(embedded?.xml).toMatch(/<ram:RateApplicablePercent>7(?:\.00)?<\/ram:RateApplicablePercent>/);
          expect(embedded?.xml).toMatch(/<ram:GrandTotalAmount>49\.99<\/ram:GrandTotalAmount>/);
          expect(embedded?.xml).toMatch(/<ram:DuePayableAmount>0\.00<\/ram:DuePayableAmount>/);
          expect(await validateXml(embedded!.xml, "en16931", { requireAllRuleSets: true }))
            .toMatchObject({ errors: [], skipped: [] });
        }
        const number = invoiceNumber(invoice.sequence, invoice.documentNumber);
        const invoicePath = "/api/organizations/" + invoice.organizationId + "/saas/invoices";
        const actor = ["pi_Sepa", "pi_Recovery"].includes(invoice.paymentIntentId) ? "qa-payment-Sepa-" + suffix : "qa-payment-Card-" + suffix;
        const listed = await authed("get", invoicePath, actor);
        expect(listed.status, listed.text).toBe(200);
        expect(listed.body.invoices).toContainEqual(expect.objectContaining({
          id: invoice.id, number, periodStartsAt: expect.any(String), periodEndsAt: expect.any(String),
        }));
        const download = await authed("get", invoicePath + "/" + invoice.id, actor);
        expect(download.status).toBe(200);
        expect(download.body).toEqual(invoice.content);
        expect((await authed("get", invoicePath + "/" + invoice.id, outsider)).status).toBe(403);
        const message = capturedInvoices.find((value) => value.subject.endsWith(number));
        expect(message).toMatchObject({ to: invoice.recipient, attachments: [{ filename: "Bookity-" + number + ".pdf", content: invoice.content!.toString("base64") }] });
      }
      expect(await db.select().from(saasSubscriptions).where(inArray(saasSubscriptions.organizationId, [orgId, otherOrg]))).toEqual(snapshots);
      vi.stubEnv("BEAUTYHUB_STRIPE_TEST_SECRET_KEY", "sk_live_beautyhub_fixture");
      await expect(runNextTestApplicationPayment()).rejects.toThrow("Stripe-Testmodus");
    } finally {
      if (process.env.BOOKITY_QA_KEEP_TEST_INVOICES !== "1") {
        await db.delete(subscriptionInvoices).where(inArray(subscriptionInvoices.paymentIntentId, ["pi_Card", "pi_RenewalCard", "pi_Sepa", "pi_Recovery"]));
      }
      await rm(capture, { recursive: true, force: true });
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
      await db.update(users).set({ isPlatformAdmin: false }).where(eq(users.id, ownerId));
      if (cleanup.length) await db.delete(businessApplications).where(inArray(businessApplications.id, cleanup));
    }
  });

  it("rejects incomplete publication and does not leak draft profiles", async () => {
    expect((await authed("put", orgPath("/publication")).send({ locationId, published: true })).status).toBe(400);
    const workspace = await authed("get", orgPath("/workspace"));
    expect((await request(app).get(`/api/businesses/${workspace.body.locations[0].slug}`)).status).toBe(404);
  });
  it("saves resumable business identity and rejects invalid category or contact data", async () => {
    const profile = {
      name: `Test Studio ${suffix}`, description: "A real persisted test studio profile",
      contactEmail: "studio@example.com", phone: "+49 201 123456", website: "https://example.com", categoryId, onboardingStep: 2,
      socialUrl: "https://example.com/social", logoUrl: "https://example.com/logo.png",
    };
    expect((await authed("put", orgPath("/profile")).send({ ...profile, contactEmail: "invalid" })).status).toBe(400);
    expect((await authed("put", orgPath("/profile")).send({ ...profile, logoUrl: "javascript:alert(1)" })).status).toBe(400);
    expect((await authed("put", orgPath("/profile"), outsider).send(profile)).status).toBe(403);
    expect((await authed("put", orgPath("/profile")).send(profile)).status).toBe(200);
    expect((await authed("get", orgPath("/workspace"))).body.profile.onboardingStep).toBe(2);
  });
  it("validates structured arbitrary German locations, times and persisted settings", async () => {
    const location = {
      name: "Essen Standort", country: "DE", postalCode: "45127", city: "Essen", street: "Teststraße", houseNumber: "12a",
      addressExtra: "1. OG", district: "Mitte", timezone: "Europe/Berlin", latitude: null, longitude: null,
      leadTimeHours: 4, advanceBookingDays: 60, contactPreference: "email",
      openingHours: [{ weekday: 1, opens: "09:00", closes: "18:00" }],
    };
    expect((await authed("put", orgPath(`/locations/${locationId}`)).send({ ...location, postalCode: "123" })).status).toBe(400);
    expect((await authed("put", orgPath(`/locations/${locationId}`)).send({ ...location, openingHours: [{ weekday: 1, opens: "18:00", closes: "09:00" }] })).status).toBe(400);
    const saved = await authed("put", orgPath(`/locations/${locationId}`)).send(location);
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    expect(saved.body.locations[0]).toMatchObject({ city: "Essen", street: "Teststraße", houseNumber: "12a", leadTimeHours: 4 });
  });
  it("creates dynamic service groups, variants and eligible employee assignments", async () => {
    const group = await authed("post", orgPath("/service-categories")).send({ name: "Special treatments" });
    expect(group.status).toBe(201);
    const service = {
      name: "Facial Test", description: "Persisted facial", locationId, categoryId: group.body.serviceCategories[0].id,
      priceCents: 5500, durationMinutes: 45, preparationMinutes: 5, cleanupMinutes: 10,
      published: true, onlineBooking: false, employeeIds: [employeeId],
      variants: [{ name: "Extended", priceCents: 7500, durationMinutes: 60 }],
    };
    const res = await authed("post", orgPath("/services")).send(service);
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    serviceId = res.body.services[0].id;
    expect(res.body.services[0]).toMatchObject({ priceCents: 5500, onlineBooking: false, employeeIds: [employeeId] });
    expect(res.body.services[0].variants[0].id).toBeTruthy();
    expect((await authed("put", `/api/organizations/${otherOrg}/services/${serviceId}`, outsider).send(service)).status).toBe(400);
    const otherView = await authed("get", `/api/organizations/${otherOrg}/workspace`, outsider);
    const validOtherTenantInput = { ...service, locationId: otherView.body.locations[0].id, categoryId: null, employeeIds: [], variants: [] };
    expect((await authed("put", `/api/organizations/${otherOrg}/services/${serviceId}`, outsider).send(validOtherTenantInput)).status).toBe(404);
    expect((await authed("delete", `/api/organizations/${otherOrg}/services/${serviceId}`, outsider)).status).toBe(404);
  });
  it("edits prices/durations while preserving stable service and variant identifiers", async () => {
    const initial = (await authed("get", orgPath("/workspace"))).body.services[0];
    const { id: _id, archived: _archived, ...input } = initial;
    const res = await authed("put", orgPath(`/services/${serviceId}`)).send({ ...input, priceCents: 6500, durationMinutes: 50 });
    expect(res.status).toBe(200);
    expect(res.body.services[0]).toMatchObject({ id: serviceId, priceCents: 6500, durationMinutes: 50 });
    expect(res.body.services[0].variants[0].id).toBe(initial.variants[0].id);
  });
  it("creates immutable policy versions and rejects invalid percentages", async () => {
    const policy = { noticeHours: 48, rescheduleNoticeHours: 2, lateFeeType: "percentage", lateFeeValue: 50, noShowFeeType: "fixed", noShowFeeValue: 10000, waiverAllowed: true, exceptions: "Individual waiver after review" };
    expect((await authed("put", orgPath("/policy")).send({ ...policy, lateFeeValue: 101 })).status).toBe(400);
    expect((await authed("put", orgPath("/policy")).send({ ...policy, rescheduleNoticeHours: 721 })).status).toBe(400);
    const res = await authed("put", orgPath("/policy")).send(policy);
    expect(res.status).toBe(200);
    expect(res.body.policies).toHaveLength(2);
    expect(res.body.policies[0]).toMatchObject({ version: 2, noticeHours: 48, rescheduleNoticeHours: 2 });
    expect(res.body.policies[1].noticeHours).toBe(24);
  });
  it("publishes only explicitly and public cities/services reflect actual saved data", async () => {
    const res = await authed("put", orgPath("/publication")).send({ locationId, published: true });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const publicProfile = await request(app).get(`/api/businesses/${res.body.locations[0].slug}`);
    expect(publicProfile.status).toBe(200);
    expect(publicProfile.body).toMatchObject({ city: "Essen", isDemo: false, country: "DE",
      phone: "+49 201 123456", website: "https://example.com", socialUrl: "https://example.com/social", logoUrl: "https://example.com/logo.png" });
    expect(publicProfile.body).not.toHaveProperty("contactEmail");
    const reviews = await request(app).get(`/api/businesses/${res.body.locations[0].slug}/reviews`);
    expect(reviews.body).toEqual({ count: 0, average: null, reviews: [] });
    expect(publicProfile.body.services[0]).toMatchObject({ name: "Facial Test", priceCents: 6500 });
    expect((await request(app).get("/api/marketplace/summary")).body.cities).toContain("Essen");
  });
  it("discovers a published business under both selected categories and updates membership", async () => {
    const [primary] = await db.select().from(categories).where(eq(categories.id, categoryId));
    const [secondary] = await db.select().from(categories).where(eq(categories.slug, "haarentfernung"));
    const headers = { "X-Forwarded-For": "192.0.2.84" };
    const match = (category: string) => request(app).get("/api/businesses").set(headers).query({ category, city: "Essen" });
    for (const category of [primary!.slug, secondary!.slug]) {
      const response = await match(category);
      expect(response.status).toBe(200);
      expect(response.body.filter(({ id }: { id: string }) => id === locationId)).toHaveLength(1);
    }
    const catalog = await request(app).get("/api/categories").set(headers);
    expect(catalog.body).toHaveLength(10);
    expect(catalog.body).toContainEqual(expect.objectContaining({ slug: secondary!.slug, businessCount: 1 }));
    const workspace = await authed("get", orgPath("/workspace")).set(headers);
    expect(workspace.body.profile.categoryIds).toEqual([categoryId, secondary!.id]);
    const updated = await authed("put", orgPath("/profile")).set(headers).send({ ...workspace.body.profile, categoryIds: [categoryId] });
    expect(updated.status).toBe(200);
    expect(updated.body.profile.categoryIds).toEqual([categoryId]);
    expect((await match(secondary!.slug)).body).toEqual([]);
    expect((await match(primary!.slug)).body).toContainEqual(expect.objectContaining({ id: locationId }));
  });

  it("quotes a multi-service selection using persisted prices, durations and buffers", async () => {
    const listing = (await authed("get", orgPath("/workspace"))).body.locations.find((entry: { id: string }) => entry.id === locationId);
    const path = `/api/businesses/${listing.slug}/booking-quote`;
    const [variant] = await db.select().from(serviceVariants).where(eq(serviceVariants.serviceId, serviceId));
    const selection = { items: [{ serviceId }, { serviceId, variantId: variant!.id, priceCents: 1 }] };
    expect((await request(app).post(path).send(selection)).status).toBe(404);
    await db.update(services).set({ onlineBooking: true }).where(eq(services.id, serviceId));
    try {
      const response = await request(app).post(path).send(selection);
      expect(response.status).toBe(200);
      expect(response.headers["cache-control"]).toBe("no-store");
      expect(response.body).toMatchObject({
        priceCents: 14000, durationMinutes: 110, occupiedMinutes: 140,
        items: [{ variantId: null, priceCents: 6500 }, { variantId: variant!.id, priceCents: 7500 }],
      });
      await db.update(serviceVariants).set({ isAddOn: true }).where(eq(serviceVariants.id, variant!.id));
      try {
        const addOn = await request(app).post(path).send({ items: [{ serviceId, variantId: variant!.id }] });
        expect(addOn.status).toBe(200);
        expect(addOn.body).toMatchObject({ priceCents: 14000, durationMinutes: 110, occupiedMinutes: 125 });
      } finally {
        await db.update(serviceVariants).set({ isAddOn: false }).where(eq(serviceVariants.id, variant!.id));
      }
      expect((await request(app).post(path).send({ items: [] })).status).toBe(400);
      expect((await request(app).post(path).send({ items: [{ serviceId, variantId: randomUUID() }] })).status).toBe(404);
      const otherWorkspace = await authed("get", `/api/organizations/${otherOrg}/workspace`, outsider);
      expect((await request(app).post(`/api/businesses/${otherWorkspace.body.locations[0].slug}/booking-quote`).send(selection)).status).toBe(404);
    } finally {
      await db.update(services).set({ onlineBooking: false }).where(eq(services.id, serviceId));
    }
  });

  it("keeps Resend test delivery synthetic even when provided a real message", async () => {
    const send = vi.fn(async (_url: string, _init: RequestInit) => new Response(null, { status: 200 }));
    vi.stubEnv("BEAUTYHUB_BOOKING_EMAIL_MODE", "resend-test");
    vi.stubEnv("BEAUTYHUB_BOOKING_EMAIL_APP_URL", "http://localhost:18115/");
    vi.stubEnv("RESEND_API_KEY", "fake-test-token");
    vi.stubGlobal("fetch", send);
    try {
      const provider = configuredBookingEmailProvider();
      await provider!("fixture-transaction", { to: "customer@example.com", subject: "Private subject",
        text: "Private body", html: "<p>Private body</p>", calendar: "Private calendar" });
      expect(send).toHaveBeenCalledOnce();
      const request = send.mock.calls[0]!;
      expect(request[0]).toBe("https://api.resend.com/emails");
      expect(JSON.parse(String(request[1].body))).toEqual({
        from: "Bookity Test <onboarding@resend.dev>", to: ["delivered@resend.dev"],
        subject: "Bookity Versandtest", text: "Synthetische Testnachricht aus Bookity.",
      });
    } finally {
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
    }
  });

  it("allocates simultaneous automatic bookings across qualified staff and offers exact follow-on times", async () => {
    const [location] = await db.select().from(locations).where(eq(locations.id, locationId));
    const [employee] = await db.select().from(employees).where(eq(employees.id, employeeId));
    const [service] = await db.select().from(services).where(eq(services.id, serviceId));
    const day = new Date(Date.now() + 7 * 86400000);
    day.setUTCDate(day.getUTCDate() + (8 - day.getUTCDay()) % 7);
    const date = day.toISOString().slice(0, 10);
    const path = "/api/businesses/" + location!.slug;
    const items = [{ serviceId }];
    const workingHours = [{ weekday: 1, opens: "09:00", closes: "18:00" }];
    const extra = await db.insert(employees).values(Array.from({ length: 4 }, (_, index) => ({
      organizationId: orgId, locationId, displayName: "Parallel staff " + index, workingHours,
    }))).returning();
    const ids = extra.map(({ id }) => id);
    try {
      await db.insert(employeeServices).values(ids.map((id) => ({ employeeId: id, serviceId })));
      await db.update(employees).set({ workingHours }).where(eq(employees.id, employeeId));
      await db.update(services).set({ onlineBooking: true, durationMinutes: 45, preparationMinutes: 0, cleanupMinutes: 5 }).where(eq(services.id, serviceId));
      const slots = (professionalId?: string) => request(app).post(path + "/availability").send({ date, items, professionalId });
      const preview = await slots();
      expect(preview.status).toBe(200);
      const first = preview.body.slots[0];
      expect(preview.body.slots.filter((slot: { startsAt: string }) => slot.startsAt === first.startsAt)).toHaveLength(5);
      const actors = [owner, outsider];
      const methods = await Promise.all(actors.map((actor) => authed("post", "/api/me/payment-methods/simulated", actor)));
      const booked = await Promise.all(actors.map((actor, index) => authed("post", path + "/bookings", actor).send({
        items, employeeId: first.employeeId, autoAssign: true, startsAt: first.startsAt, expectedEndsAt: first.endsAt,
        expectedPriceCents: first.quote.priceCents, policyVersion: preview.body.policy.version,
        idempotencyKey: randomUUID(), paymentMethodId: methods[index]!.body.id, acceptPolicy: true,
      })));
      expect(booked.map(({ status }) => status)).toEqual([201, 201]);
      expect(booked[0]!.body.employeeId).not.toBe(booked[1]!.body.employeeId);
      const assigned = booked[0]!.body.employeeId;
      const specific = await slots(assigned);
      expect(specific.status).toBe(200);
      expect(specific.body.slots[0]).toMatchObject({ employeeId: assigned, startsAt: first.endsAt });
      expect(new Set(specific.body.slots.map((slot: { employeeId: string }) => slot.employeeId))).toEqual(new Set([assigned]));
      expect((await slots()).body.slots.filter((slot: { startsAt: string }) => slot.startsAt === first.startsAt)).toHaveLength(3);
    } finally {
      await db.delete(reservations).where(eq(reservations.locationId, locationId));
      await db.delete(employeeServices).where(inArray(employeeServices.employeeId, ids));
      await db.delete(employees).where(inArray(employees.id, ids));
      await db.update(employees).set({ workingHours: employee!.workingHours }).where(eq(employees.id, employeeId));
      await db.update(services).set({
        onlineBooking: service!.onlineBooking, durationMinutes: service!.durationMinutes,
        preparationMinutes: service!.preparationMinutes, cleanupMinutes: service!.cleanupMinutes,
      }).where(eq(services.id, serviceId));
    }
  });


  it("books, reschedules and cancels the same appointment shown to customer and business", async () => {
    const [location] = await db.select().from(locations).where(eq(locations.id, locationId));
    const [employee] = await db.select().from(employees).where(eq(employees.id, employeeId));
    const date = new Date(Date.now() + 7 * 86400000);
    date.setUTCDate(date.getUTCDate() + (8 - date.getUTCDay()) % 7);
    const day = date.toISOString().slice(0, 10);
    const business = `/api/businesses/${location!.slug}`;
    const settings = orgPath(`/locations/${locationId}/booking-settings`);
    const time = [{ weekday: 1, opens: "09:00", closes: "18:00" }];
    await db.update(services).set({ onlineBooking: true }).where(eq(services.id, serviceId));
    await db.update(employees).set({ workingHours: time }).where(eq(employees.id, employeeId));
    const [second] = await db.insert(employees).values({ organizationId: orgId, locationId, displayName: "Second booking employee", workingHours: time }).returning();
    await db.insert(employeeServices).values({ employeeId: second!.id, serviceId });
    const items = [{ serviceId }];
    try {
      const resource = await authed("post", settings + "/resources").send({ name: "QA chair", serviceIds: [serviceId] });
      expect(resource.status).toBe(201);
      const slots = async () => {
        const response = await request(app).post(business + "/availability").send({ date: day, items });
        expect(response.status).toBe(200);
        return response.body;
      };
      const modePath = orgPath("/online-scheduling-mode");
      expect((await authed("get", modePath)).body).toEqual({ strict: true });
      const strictSlots = (await slots()).slots.filter((slot: { employeeId: string }) => slot.employeeId === employeeId);
      expect(strictSlots.length).toBeGreaterThan(1);
      expect(Date.parse(strictSlots[1].startsAt) - Date.parse(strictSlots[0].startsAt)).toBe(65 * 60_000);
      expect((await authed("put", modePath, outsider).send({ strict: false, expectedStrict: true })).status).toBe(403);
      expect((await authed("put", modePath).send({ strict: false, expectedStrict: true })).body).toEqual({ strict: false });
      const initial = await slots();
      const withDate = await request(app).get("/api/businesses").query({ service: "Facial Test", date: day });
      expect(withDate.body).toEqual(expect.arrayContaining([expect.objectContaining({ id: locationId })]));
      const closedDate = new Date(+date + 86400000).toISOString().slice(0, 10);
      expect((await request(app).get("/api/businesses").query({ service: "Facial Test", date: closedDate })).body).toEqual([]);
      const first = initial.slots.find((slot: { employeeId: string }) => slot.employeeId === employeeId);
      const simultaneous = initial.slots.find((slot: { employeeId: string; startsAt: string }) =>
        slot.employeeId === second!.id && slot.startsAt === first.startsAt);
      expect(+new Date(first.endsAt) - +new Date(first.startsAt)).toBe(65 * 60000);
      const method = await authed("post", "/api/me/payment-methods/simulated");
      expect(method.status).toBe(200);
      expect((await authed("post", "/api/me/payment-methods/simulated").send({ cardNumber: "fake" })).status).toBe(400);
      const otherMethod = await authed("post", "/api/me/payment-methods/simulated", outsider);
      expect(otherMethod.status).toBe(200);
      const bookingPayload = { items, employeeId, paymentMethodId: method.body.id, acceptPolicy: true, startsAt: first.startsAt, idempotencyKey: randomUUID(),
        policyVersion: initial.policy.version, expectedPriceCents: initial.quote.priceCents };
      const reserve = (payload: typeof bookingPayload, user = owner) => authed("post", business + "/bookings", user).send(payload);
      const slotPath = settings + "/online-slots";
      const slotCall = (method: "post" | "put", actor = owner) =>
        authed(method, slotPath, actor).set("X-Forwarded-For", "192.0.2.86");
      const toggle = (enabled: boolean) => slotCall("put").send({ item: items[0], startsAt: first.startsAt, enabled });
      const inspectSlots = () => slotCall("post").send({ item: items[0], date: day });
      const staff = [employeeId, second!.id];
      await db.update(employees).set({ workingHours: [] }).where(inArray(employees.id, staff));
      try {
        expect((await inspectSlots()).body).toEqual({ starts: [], emptyReason: "no_working_hours" });
      } finally {
        await db.update(employees).set({ workingHours: time }).where(inArray(employees.id, staff));
      }
      await db.delete(employeeServices).where(and(eq(employeeServices.serviceId, serviceId), inArray(employeeServices.employeeId, staff)));
      try {
        expect((await inspectSlots()).body).toEqual({ starts: [], emptyReason: "no_assignment" });
      } finally {
        await db.insert(employeeServices).values(staff.map((id) => ({ employeeId: id, serviceId })));
      }

      expect((await slotCall("post", outsider).send({ item: items[0], date: day })).status).toBe(403);
      expect((await slotCall("post").send({ item: items[0], date: day })).body.starts)
        .toContainEqual({ startsAt: first.startsAt, endsAt: [first.endsAt], enabled: true });
      try {
        expect((await toggle(false)).status).toBe(204);
        expect((await toggle(false)).status).toBe(204);
        expect((await slotCall("post").send({ item: items[0], date: day })).body.starts)
          .toContainEqual({ startsAt: first.startsAt, endsAt: [first.endsAt], enabled: false });
        const visible = await request(app).post(business + "/availability").set("X-Forwarded-For", "192.0.2.86").send({ date: day, items });
        expect(visible.body.slots.some((slot: { startsAt: string }) => slot.startsAt === first.startsAt)).toBe(false);
        expect((await authed("post", business + "/bookings").set("X-Forwarded-For", "192.0.2.86").send(bookingPayload)).status).toBe(409);
      } finally {
        expect((await toggle(true)).status).toBe(204);
      }
      expect((await reserve({ ...bookingPayload, paymentMethodId: otherMethod.body.id })).status).toBe(412);
      expect((await reserve({ ...bookingPayload, acceptPolicy: false })).status).toBe(400);
      expect((await reserve({ ...bookingPayload, expectedPriceCents: 1 })).status).toBe(409);
      const [one, two] = await Promise.all([reserve(bookingPayload), reserve(bookingPayload)]);
      expect([one.status, two.status].sort()).toEqual([200, 201]);
      expect(one.body.id).toBe(two.body.id);
      const id = one.body.id;
      const shifted = new Date(Date.parse(first.startsAt) + 15 * 60_000).toISOString();
      expect(initial.slots).toContainEqual(expect.objectContaining({ employeeId, startsAt: shifted }));
      expect((await authed("post", business + "/bookings", outsider).set("X-Forwarded-For", "192.0.2.89")
        .send({ ...bookingPayload, startsAt: shifted, paymentMethodId: otherMethod.body.id, idempotencyKey: randomUUID() })).status).toBe(409);
      const upcoming = orgPath("/booking-calendar/upcoming");
      expect((await authed("get", upcoming).set("X-Forwarded-For", "192.0.2.89")).body).toEqual({
        count: 1, expectedCents: one.body.priceCents, appointments: [expect.objectContaining({ id })],
      });
      expect((await authed("get", upcoming, outsider).set("X-Forwarded-For", "192.0.2.89")).status).toBe(403);
      const [existing] = await db.select().from(reservations).where(eq(reservations.id, id));
      const clone = { ...existing!, id: randomUUID(), idempotencyKey: randomUUID() };
      await expect(db.transaction(async (tx) => {
        await tx.insert(reservations).values(clone);
      })).rejects.toMatchObject({ cause: { code: "23P01", constraint: "booking_staff_no_overlap" } });
      await expect(db.transaction(async (tx) => {
        await tx.insert(reservations).values({ ...clone, employeeId: second!.id, items: clone.items.map((line) => ({ ...line, employeeId: second!.id })) });
        await tx.insert(bookingResourceReservations).values({
          bookingId: clone.id, resourceId: resource.body.id, startsAt: clone.startsAt, endsAt: clone.endsAt,
        });
      })).rejects.toMatchObject({ cause: { code: "23P01", constraint: "booking_resource_no_overlap" } });
      expect((await reserve({ ...bookingPayload, idempotencyKey: randomUUID(), paymentMethodId: otherMethod.body.id }, outsider)).status).toBe(409);
      expect((await reserve({ ...bookingPayload, employeeId: simultaneous.employeeId, idempotencyKey: randomUUID(), paymentMethodId: otherMethod.body.id }, outsider)).status).toBe(409);
      expect((await authed("post", settings + "/blocks").send({ startsAt: first.startsAt, endsAt: first.endsAt, reason: "Holiday" })).status).toBe(409);
      const calendar = orgPath("/booking-calendar");
      const range = { from: new Date(+date - 86400000).toISOString(), to: new Date(+date + 86400000).toISOString() };
      expect((await authed("get", calendar).query(range)).body).toEqual([expect.objectContaining({ id, status: "confirmed" })]);
      expect((await authed("get", calendar, outsider).query(range)).status).toBe(403);
      expect((await authed("get", "/api/me/bookings", outsider)).body).toEqual([]);
      expect((await authed("post", `/api/me/bookings/${id}/cancel`, outsider)).status).toBe(404);
      expect((await authed("post", business + "/waitlist", outsider).send({ date: day })).status).toBe(204);
      expect((await authed("get", "/api/me/booking-waitlist", outsider)).body).toEqual([expect.objectContaining({ openedAt: null })]);
      expect((await authed("get", "/api/me/booking-waitlist")).body).toEqual([]);
      const blockCall = (method: "get" | "put" | "post" | "delete", path: string, actor = owner) =>
        authed(method, path, actor).set("X-Forwarded-For", "192.0.2.103");
      const blockPath = orgPath("/customer-booking-blocks");
      const blockedAccount = blockPath + "/" + ownerId;
      const reschedulePath = `/api/me/bookings/${id}`;
      const blockReason = "Abusive messages";
      expect((await blockCall("get", blockPath, outsider)).status).toBe(403);
      expect((await blockCall("get", "/api/admin/customer-booking-blocks")).status).toBe(403);
      expect((await blockCall("put", blockedAccount).send({ reason: blockReason })).status).toBe(204);
      try {
        expect((await blockCall("get", blockPath)).body.blocks).toContainEqual(expect.objectContaining({ userId: ownerId, reason: blockReason }));
        const denied = await blockCall("post", business + "/bookings").send({ ...bookingPayload, idempotencyKey: randomUUID() });
        expect(denied.status).toBe(403);
        expect(JSON.stringify(denied.body)).not.toContain(blockReason);
        expect((await blockCall("post", reschedulePath + "/availability").send({ date: day })).status).toBe(403);
        expect((await blockCall("post", reschedulePath + "/reschedule").send({ employeeId, startsAt: shifted })).status).toBe(403);
        expect((await blockCall("post", business + "/waitlist").send({ date: day })).status).toBe(403);
      } finally {
        expect((await blockCall("delete", blockedAccount)).status).toBe(204);
      }
      expect((await blockCall("post", reschedulePath + "/available-dates").send({ from: day })).body)
        .toContainEqual({ date: day, available: true });
      const alternative = (await blockCall("post", reschedulePath + "/availability").send({ date: day })).body.slots.find((slot: { startsAt: string; employeeId: string }) =>
        slot.employeeId === employeeId && slot.startsAt >= first.endsAt);
      await db.update(reservations).set({ policyNoticeHours: 720 }).where(eq(reservations.id, id));
      try {
        expect((await blockCall("post", reschedulePath + "/available-dates").send({ from: day })).status).toBe(409);
        expect((await blockCall("post", reschedulePath + "/reschedule").send({ employeeId, startsAt: alternative.startsAt })).status).toBe(409);
      } finally {
        await db.update(reservations).set({ policyNoticeHours: existing!.policyNoticeHours }).where(eq(reservations.id, id));
      }
      const moved = await authed("post", `/api/me/bookings/${id}/reschedule`).send({ employeeId, startsAt: alternative.startsAt });
      expect(moved.status).toBe(200);
      expect(moved.body.startsAt).toBe(alternative.startsAt);
      expect(moved.body.priceCents).toBe(one.body.priceCents);
      expect((await authed("get", calendar).query(range)).body[0].startsAt).toBe(alternative.startsAt);
      const officePath = `${calendar}/${id}`;
      const officeSlots = await authed("post", officePath + "/availability").send({ date: day });
      expect(officeSlots.status).toBe(200);
      const officeSlot = officeSlots.body.slots.find((slot: { startsAt: string; employeeId: string }) =>
        slot.employeeId === employeeId && slot.startsAt > alternative.startsAt);
      const officeMove = await authed("post", officePath + "/reschedule").send({
        startsAt: officeSlot.startsAt, employeeId, expectedStartsAt: alternative.startsAt, expectedEmployeeId: employeeId,
      });
      expect(officeMove.status).toBe(200);
      expect((await authed("get", "/api/me/bookings")).body).toEqual([
        expect.objectContaining({ id, startsAt: officeSlot.startsAt }),
      ]);

      vi.stubEnv("BEAUTYHUB_BOOKING_EMAIL_MODE", "capture");
      vi.stubEnv("BEAUTYHUB_BOOKING_EMAIL_APP_URL", "http://localhost:18082/");
      try {
        expect((await authed("post", `/api/me/bookings/${id}/cancel`)).status).toBe(204);
        const [notification] = await db.select({ payload: bookingNotifications.payload }).from(bookingNotifications)
          .innerJoin(bookingEvents, eq(bookingNotifications.eventId, bookingEvents.id))
          .where(and(eq(bookingEvents.bookingId, id), eq(bookingEvents.kind, "cancelled")));
        expect(notification?.payload).toMatchObject({
          to: `${owner}@example.com`,
          calendar: expect.stringContaining("STATUS:CANCELLED"),
        });
      } finally {
        vi.unstubAllEnvs();
      }
      expect((await authed("get", calendar).query(range)).body[0].status).toBe("cancelled");
      expect((await blockCall("get", "/api/me/bookings").query({ status: "active" })).body).toEqual([]);
      expect((await blockCall("get", "/api/me/bookings").query({ status: "cancelled" })).body)
        .toContainEqual(expect.objectContaining({ id, status: "cancelled" }));
      expect((await authed("get", `/api/me/bookings/${id}/events`)).body.map((event: { kind: string }) => event.kind))
        .toEqual(["confirmed", "rescheduled", "rescheduled", "cancelled"]);
      expect((await slots()).slots.some((slot: { startsAt: string; employeeId: string }) =>
        slot.startsAt === alternative.startsAt && slot.employeeId === employeeId)).toBe(true);
      const block = await authed("post", settings + "/blocks").send({ startsAt: first.startsAt, endsAt: first.endsAt, reason: "Holiday" });
      expect(block.status).toBe(201);
      expect((await slots()).slots.some((slot: { startsAt: string }) => slot.startsAt === first.startsAt)).toBe(false);
      expect((await authed("delete", settings + "/blocks/" + block.body.id)).status).toBe(204);
      expect((await authed("post", business + "/waitlist", outsider).send({ date: day })).status).toBe(204);
      expect((await authed("post", business + "/waitlist", outsider).send({ date: day })).status).toBe(204);
      expect((await authed("get", calendar + "/waitlist")).body).toHaveLength(1);
      expect((await authed("get", "/api/me/booking-waitlist", outsider)).body).toEqual([expect.objectContaining({ openedAt: expect.any(String) })]);
      expect((await authed("delete", `/api/me/booking-waitlist/${locationId}/${day}`, outsider)).status).toBe(204);
      expect((await authed("get", calendar + "/waitlist")).body).toEqual([]);
      const competition = await Promise.all([
        reserve({ ...bookingPayload, startsAt: first.startsAt, idempotencyKey: randomUUID() }),
        reserve({ ...bookingPayload, startsAt: first.startsAt, employeeId: simultaneous.employeeId,
          idempotencyKey: randomUUID(), paymentMethodId: otherMethod.body.id }, outsider),
      ]);
      expect(competition.map(({ status }) => status).sort()).toEqual([201, 409]);

    } finally {
      await db.delete(reservations).where(eq(reservations.locationId, locationId));
      await db.delete(paymentReferences).where(and(eq(paymentReferences.provider, "beautyhub-simulated"), eq(paymentReferences.userId, ownerId)));
      const [testOutsider] = await db.select({ id: users.id }).from(users).where(eq(users.externalIdentityId, outsider));
      if (testOutsider) await db.delete(paymentReferences).where(and(eq(paymentReferences.provider, "beautyhub-simulated"), eq(paymentReferences.userId, testOutsider.id)));
      await db.delete(employeeServices).where(eq(employeeServices.employeeId, second!.id));
      await db.delete(employees).where(eq(employees.id, second!.id));
      await db.update(employees).set({ workingHours: employee!.workingHours }).where(eq(employees.id, employeeId));
      await db.update(services).set({ onlineBooking: false }).where(eq(services.id, serviceId));
    }
  });

  it("quotes exact professional prices and keeps historical snapshots after an override changes", async () => {
    const [location] = await db.select().from(locations).where(eq(locations.id, locationId));
    const [employee] = await db.select().from(employees).where(eq(employees.id, employeeId));
    const [variant] = await db.select().from(serviceVariants).where(eq(serviceVariants.serviceId, serviceId));
    const date = new Date(Date.now() + 7 * 86400000);
    date.setUTCDate(date.getUTCDate() + (8 - date.getUTCDay()) % 7);
    const day = date.toISOString().slice(0, 10);
    const business = `/api/businesses/${location!.slug}`;
    const settings = orgPath(`/locations/${locationId}/professional-pricing`);
    const choices = { differentialPricing: true, allowProfessionalChoice: true, allowAnyProfessional: true };
    const offer = { employeeId, serviceId, variantId: variant!.id, priceCents: 8700, durationMinutes: 70 };
    await db.update(employees).set({ workingHours: [{ weekday: 1, opens: "09:00", closes: "18:00" }] }).where(eq(employees.id, employeeId));
    await db.update(services).set({ onlineBooking: true }).where(eq(services.id, serviceId));
    const [existingOrg] = await db.select({ bookingCardRequired: organizations.bookingCardRequired }).from(organizations).where(eq(organizations.id, orgId));
    try {
      await db.update(organizations).set({ bookingCardRequired: false }).where(eq(organizations.id, orgId));
      expect((await authed("put", settings, outsider).send(choices)).status).toBe(403);
      expect((await authed("put", `/api/organizations/${otherOrg}/locations/${locationId}/professional-pricing/overrides`, outsider).send(offer)).status).toBe(404);
      expect((await authed("put", settings).send(choices)).status).toBe(204);
      expect((await authed("put", settings + "/overrides").send(offer)).status).toBe(204);
      const items = [{ serviceId }, { serviceId, variantId: variant!.id }];
      const find = () => request(app).post(business + "/availability").send({ date: day, items, professionalId: employeeId });
      const response = await find();
      expect(response.status).toBe(200);
      expect(response.body.slots.length).toBeGreaterThan(0);
      const slot = response.body.slots[0];
      expect(slot).toMatchObject({ employeeId, quote: {
        priceCents: 15200, durationMinutes: 120, occupiedMinutes: 150,
        items: [expect.objectContaining({ priceCents: 6500, employeeId }), expect.objectContaining({ priceCents: 8700, employeeId })],
      } });
      const unavailable = await request(app).post(business + "/availability").send({ date: day, items, professionalId: randomUUID() });
      expect(unavailable.body.slots).toEqual([]);
      const payload = { items, employeeId, startsAt: slot.startsAt,
        idempotencyKey: randomUUID(), policyVersion: response.body.policy.version };
      expect((await authed("post", business + "/bookings").send({ ...payload, expectedPriceCents: response.body.quote.priceCents })).status).toBe(409);
      expect((await authed("post", business + "/bookings").send({ ...payload, expectedPriceCents: slot.quote.priceCents,
        expectedEndsAt: slot.startsAt })).status).toBe(409);
      const booked = await authed("post", business + "/bookings").send({ ...payload, expectedPriceCents: slot.quote.priceCents, expectedEndsAt: slot.endsAt });
      expect(booked.status).toBe(201);
      expect((await authed("put", settings + "/overrides").send({ ...offer, priceCents: 9000 })).status).toBe(204);
      expect((await authed("get", "/api/me/bookings")).body).toEqual([expect.objectContaining({ id: booked.body.id, priceCents: 15200 })]);
      expect((await authed("put", settings).send({ ...choices, differentialPricing: false, allowProfessionalChoice: false })).status).toBe(204);
      const automatic = await request(app).post(business + "/availability").send({ date: day, items });
      expect(automatic.body.professionalChoice).toEqual({ individual: false, any: true });
      expect(automatic.body.slots[0].quote.priceCents).toBe(14000);
    } finally {
      await db.update(organizations).set({ bookingCardRequired: existingOrg!.bookingCardRequired }).where(eq(organizations.id, orgId));
      await db.delete(reservations).where(eq(reservations.locationId, locationId));
      await db.delete(paymentReferences).where(and(eq(paymentReferences.userId, ownerId), eq(paymentReferences.provider, "beautyhub-simulated")));
      await authed("put", settings + "/overrides").send({ ...offer, priceCents: null, durationMinutes: null });
      await authed("put", settings).send({ ...choices, differentialPricing: false });
      await db.update(employees).set({ workingHours: employee!.workingHours }).where(eq(employees.id, employeeId));
      await db.update(services).set({ onlineBooking: false }).where(eq(services.id, serviceId));
    }
  });

  it("reserves successive services with different professionals and releases each hold on cancellation", async () => {
    const [location] = await db.select().from(locations).where(eq(locations.id, locationId));
    const [employee] = await db.select().from(employees).where(eq(employees.id, employeeId));
    const date = new Date(Date.now() + 7 * 86400000);
    date.setUTCDate(date.getUTCDate() + (8 - date.getUTCDay()) % 7);
    const day = date.toISOString().slice(0, 10);
    const url = `/api/businesses/${location!.slug}`;
    const workingHours = [{ weekday: 1, opens: "09:00", closes: "18:00" }];
    const [secondService] = await db.insert(services).values({
      locationId, name: "Second treatment", description: "Test treatment", published: true, priceCents: 2500, durationMinutes: 30, onlineBooking: true,
    }).returning();
    const [secondProfessional] = await db.insert(employees).values({
      locationId, organizationId: orgId, displayName: "Second professional", publicName: "Second professional", workingHours,
    }).returning();
    const items = [{ serviceId }, { serviceId: secondService!.id }];
    await db.insert(employeeServices).values({ employeeId: secondProfessional!.id, serviceId: secondService!.id });
    await db.update(employees).set({ workingHours }).where(eq(employees.id, employeeId));
    await db.update(services).set({ onlineBooking: true }).where(eq(services.id, serviceId));
    const reviewBookings: string[] = [];
    const allNotifications = () => db.select({ notification: bookingNotifications, event: bookingEvents })
      .from(bookingNotifications).innerJoin(bookingEvents, eq(bookingEvents.id, bookingNotifications.eventId))
      .innerJoin(reservations, eq(reservations.id, bookingEvents.bookingId)).where(eq(reservations.locationId, locationId));
    vi.stubEnv("BEAUTYHUB_BOOKING_EMAIL_MODE", "capture");
    vi.stubEnv("BEAUTYHUB_BOOKING_EMAIL_APP_URL", "http://localhost:18082/");
    try {
      const dates = await request(app).post(url + "/available-dates").send({ from: day, items });
      expect(dates.status).toBe(200);
      expect(dates.body).toHaveLength(7);
      expect(dates.body[0]).toEqual({ date: day, available: true });
      expect(dates.body.slice(1).every((entry: { available: boolean }) => !entry.available)).toBe(true);
      const response = await request(app).post(url + "/availability").send({ date: day, items });
      expect(response.status).toBe(200);
      const slot = response.body.slots[0];
      expect(slot).toMatchObject({ mixed: true, employeeId, quote: { priceCents: 9000, items: [
        expect.objectContaining({ employeeId }),
        expect.objectContaining({ employeeId: secondProfessional!.id }),
      ] } });
      const payment = await authed("post", "/api/me/payment-methods/simulated");
      const payload = { items, employeeId, startsAt: slot.startsAt, expectedEndsAt: slot.endsAt,
        expectedPriceCents: slot.quote.priceCents, paymentMethodId: payment.body.id, acceptPolicy: true,
        idempotencyKey: randomUUID(), policyVersion: response.body.policy.version, appointmentNote: "  Fragrance-free products, please.  " };
      expect((await authed("post", url + "/bookings").send({ ...payload, expectedProfessionals: [employeeId, employeeId] })).status).toBe(409);
      expect(await allNotifications()).toEqual([]);
      const bookingPayload = { ...payload, expectedProfessionals: [employeeId, secondProfessional!.id] };
      const booking = await authed("post", url + "/bookings").send(bookingPayload);
      expect(booking.status).toBe(201);
      expect((await authed("post", url + "/bookings").send(bookingPayload)).status).toBe(200);
      const notifications = await allNotifications();
      expect(notifications).toHaveLength(1);
      const confirmation = notifications[0]!.notification;
      expect(confirmation.payload.subject).toContain("wurde bestätigt");
      expect(confirmation.payload.to).toBe(owner + "@example.com");
      expect(confirmation.payload.text).toMatch(/^Bookity\n\nDein Termin/);
      expect(confirmation.payload.html).toContain("<strong>Bookity</strong>");
      expect(confirmation.payload.text).toContain("Second professional");
      expect(formatBookingEmailRange(new Date("2026-12-24T15:30:00Z"), new Date("2026-12-24T16:15:00Z"), "de", "Europe/Berlin"))
        .toBe("Donnerstag, 24. Dezember 2026 um 16:30 bis 17:15");
      expect(formatBookingEmailRange(new Date("2026-12-24T22:30:00Z"), new Date("2026-12-24T23:15:00Z"), "de", "Europe/Berlin"))
        .toBe("Donnerstag, 24. Dezember 2026 um 23:30 bis Freitag, 25. Dezember 2026 um 00:15");
      const english = formatBookingEmailRange(new Date("2026-12-24T15:30:00Z"), new Date("2026-12-24T16:15:00Z"), "en", "Europe/Berlin");
      expect(english).toMatch(/^Thursday, 24 December 2026.*16:30 to 17:15$/);
      expect(confirmation.payload.text).toContain("90,00");
      expect(confirmation.payload.html).toContain("http://localhost:18082/konto");
      expect(confirmation.payload.calendar).toContain("SEQUENCE:0");
      expect(confirmation.payload.text).not.toContain(payload.appointmentNote.trim());
      const failed = vi.fn(async () => { throw new Error("test failure"); });
      const now = new Date();
      expect(await deliverNextBookingEmail(failed, now)).toBe(true);
      const [scheduledRetry] = await allNotifications();
      expect(scheduledRetry!.notification).toMatchObject({
        status: "pending", attempts: 1, deliveredAt: null, availableAt: new Date(+now + 60_000),
      });
      const provider = vi.fn(async () => undefined);
      expect(await deliverNextBookingEmail(provider, new Date(+now + 59_999))).toBe(false);
      expect(provider).not.toHaveBeenCalled();
      expect(failed).toHaveBeenCalledExactlyOnceWith(confirmation.eventId, confirmation.payload);
      const recovered = await Promise.all([
        deliverNextBookingEmail(provider, new Date(+now + 60_000)),
        deliverNextBookingEmail(provider, new Date(+now + 60_000)),
      ]);
      expect(recovered.sort()).toEqual([false, true]);
      expect(provider).toHaveBeenCalledExactlyOnceWith(confirmation.eventId, confirmation.payload);
      expect((await allNotifications())[0]!.notification).toMatchObject({ status: "delivered", attempts: 2 });
      // An isolated clock keeps this fixture ahead of other queued messages.
      const clock = Date.UTC(2000, 0, 1);
      const [terminalEvent] = await db.insert(bookingEvents).values({ bookingId: booking.body.id, kind: "confirmed" }).returning();
      const eventId = terminalEvent!.id;
      await db.insert(bookingNotifications).values({ eventId, payload: confirmation.payload, availableAt: new Date(clock) });
      const brokenProvider = vi.fn(async () => { throw new Error("persistent test failure"); });
      const readTerminal = async () => (await db.select().from(bookingNotifications)
        .where(eq(bookingNotifications.eventId, eventId)))[0]!;
      try {
        const offsets = [0, 1, 3, 7, 15];
        for (const [index, minute] of offsets.entries()) {
          const due = new Date(clock + minute * 60_000);
          expect(await deliverNextBookingEmail(brokenProvider, due)).toBe(true);
          const isLast = index === offsets.length - 1;
          expect(await readTerminal()).toMatchObject({
            attempts: index + 1,
            status: isLast ? "failed" : "pending",
            availableAt: isLast ? due : new Date(clock + offsets[index + 1]! * 60_000),
            deliveredAt: null,
          });
        }
        const terminal = await readTerminal();
        const recoveredProvider = vi.fn(async () => undefined);
        expect(await deliverNextBookingEmail(recoveredProvider, new Date(clock + 31 * 60_000))).toBe(false);
        expect(await deliverNextBookingEmail(recoveredProvider, new Date(clock + 86400000))).toBe(false);
        expect(recoveredProvider).not.toHaveBeenCalled();
        expect(brokenProvider.mock.calls).toEqual(Array.from({ length: 5 }, () => [eventId, confirmation.payload]));
        expect(await readTerminal()).toEqual(terminal);
      } finally {
        await db.delete(bookingEvents).where(eq(bookingEvents.id, eventId));
      }
      expect(booking.body.appointmentNote).toBe("Fragrance-free products, please.");
      expect(booking.body.rescheduleNoticeHours).toBe(2);
      expect((await authed("get", "/api/me/bookings")).body[0].appointmentNote).toBe(booking.body.appointmentNote);
      expect((await authed("get", "/api/me/bookings", outsider)).body).toEqual([]);
      const staff = () => db.select().from(bookingStaffReservations).where(eq(bookingStaffReservations.bookingId, booking.body.id));
      const holds = (await staff()).sort((a, b) => a.position - b.position);
      expect(holds.map((hold) => hold.employeeId)).toEqual([employeeId, secondProfessional!.id]);
      expect(holds[0]!.endsAt).toEqual(holds[1]!.startsAt);
      const secondSlots = await request(app).post(url + "/availability").send({ date: day, items: [items[1]] });
      expect(secondSlots.body.slots.some((entry: { startsAt: string }) => entry.startsAt === holds[1]!.startsAt.toISOString())).toBe(false);
      const [stored] = await db.select().from(reservations).where(eq(reservations.id, booking.body.id));
      await expect(db.insert(reservations).values({ ...stored!, id: randomUUID(), idempotencyKey: randomUUID(),
        employeeId: secondProfessional!.id, items: [stored!.items[1]!],
        startsAt: holds[1]!.startsAt, endsAt: holds[1]!.endsAt,
      })).rejects.toMatchObject({ cause: { code: "23P01", constraint: "booking_staff_no_overlap" } });
      const moveUrl = `/api/me/bookings/${booking.body.id}`;
      const initialCalendar = await authed("get", moveUrl + "/calendar.ics");
      expect(initialCalendar.status).toBe(200);
      expect(initialCalendar.headers["content-type"]).toContain("text/calendar");
      expect(initialCalendar.text).toContain("UID:" + booking.body.id + "@appointments.beautyhub");
      expect(initialCalendar.text).toContain("SEQUENCE:0");
      expect(initialCalendar.text).toContain("Second treatment");
      expect(initialCalendar.text).not.toContain(payload.appointmentNote.trim());
      expect((await authed("get", moveUrl + "/calendar.ics", outsider)).status).toBe(404);
      const next = await authed("post", moveUrl + "/availability").send({ date: day });
      const later = next.body.slots.find((entry: { startsAt: string }) => entry.startsAt > slot.startsAt);
      expect(later.mixed).toBe(true);
      expect((await authed("post", moveUrl + "/reschedule").send({ startsAt: later.startsAt, employeeId })).status).toBe(200);
      expect((await staff()).find(({ position }) => position === 0)?.startsAt.toISOString()).toBe(later.startsAt);
      const updatedCalendar = await authed("get", moveUrl + "/calendar.ics");
      expect(updatedCalendar.text).toContain("SEQUENCE:1");
      expect(updatedCalendar.text).toContain("DTSTART:" + later.startsAt.replace(/[-:]|\.\d{3}/g, ""));
      await db.update(reservations).set({ policySnapshot: { ...stored!.policySnapshot, rescheduleNoticeHours: 720 } })
        .where(eq(reservations.id, booking.body.id));
      expect((await authed("post", moveUrl + "/availability").send({ date: day })).status).toBe(409);
      expect((await authed("post", moveUrl + "/reschedule").send({ startsAt: slot.startsAt, employeeId })).status).toBe(409);
      const [profile] = await db.select().from(users).where(eq(users.id, ownerId));
      const savedLanguage = await authed("patch", "/api/me").set("X-Forwarded-For", "192.0.2.89").send({
        displayName: profile!.displayName, phone: profile!.phone, emailNotifications: profile!.emailNotifications,
        marketingConsent: profile!.marketingConsent, emailLanguage: "en", bookingEmailsEnabled: true,
      });
      expect(savedLanguage.body.emailLanguage).toBe("en");
      try {
        expect((await authed("post", orgPath(`/booking-calendar/${booking.body.id}/status`)).set("X-Forwarded-For", "192.0.2.89")
          .send({ status: "cancelled" })).status).toBe(204);
        expect((await authed("get", orgPath("/booking-calendar/upcoming")).set("X-Forwarded-For", "192.0.2.89")).body)
          .toEqual({ count: 0, expectedCents: 0, appointments: [] });
      } finally {
        await db.update(users).set({ emailLanguage: profile!.emailLanguage }).where(eq(users.id, ownerId));
      }
      expect(await staff()).toEqual([]);
      const cancelledCalendar = await authed("get", moveUrl + "/calendar.ics");
      expect(cancelledCalendar.text).toContain("SEQUENCE:2");
      expect(cancelledCalendar.text).toContain("STATUS:CANCELLED");
      const lifecycle = await allNotifications();
      expect(lifecycle).toHaveLength(3);
      const cancellation = lifecycle.find(({ event }) => event.kind === "cancelled")!.notification;
      expect(cancellation.payload.subject).toContain("has been cancelled");
      expect(cancellation.payload.html).toContain('lang="en"');
      expect(cancellation.payload.text).toContain("Book a new appointment: http://localhost:18082/salons/");
      const captureDirectory = await mkdtemp(join(tmpdir(), "beautyhub-booking-capture-"));
      try {
        const capture = captureBookingEmails(captureDirectory);
        for (const { event, notification } of lifecycle) {
          await capture(event.id, notification.payload);
        }
        await capture(cancellation.eventId, cancellation.payload);
        expect((await readdir(captureDirectory)).sort()).toEqual(lifecycle.map(({ event }) => event.id + ".json").sort());
        for (const { event, notification } of lifecycle) {
          const message = JSON.parse(readFileSync(join(captureDirectory, event.id + ".json"), "utf8"));
          expect(message).toEqual(notification.payload);
          expect(message.to).toBe(`${owner}@example.com`);
        }
      } finally {
        await rm(captureDirectory, { recursive: true, force: true });
      }
      vi.stubEnv("BEAUTYHUB_BOOKING_EMAIL_MODE", "resend");
      vi.stubEnv("BEAUTYHUB_BOOKING_EMAIL_APP_URL", "https://beautyhub.example.com/");
      vi.stubEnv("BEAUTYHUB_BOOKING_EMAIL_FROM", "Bookity <appointments@example.com>");
      vi.stubEnv("RESEND_API_KEY", "fixture-key");
      const send = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 200 }));
      vi.stubGlobal("fetch", send);
      try {
        await configuredBookingEmailProvider()!(cancellation.eventId, cancellation.payload);
        expect(send).toHaveBeenCalledExactlyOnceWith("https://api.resend.com/emails", expect.objectContaining({
          method: "POST", headers: expect.objectContaining({ "Idempotency-Key": cancellation.eventId }),
        }));
        const [, init] = send.mock.calls[0]!;
        const outgoing = JSON.parse(init!.body as string);
        expect(outgoing.to).toEqual([cancellation.payload.to]);
        expect(Buffer.from(outgoing.attachments[0].content, "base64").toString()).toContain("STATUS:CANCELLED");
      } finally {
        vi.unstubAllGlobals();
        vi.stubEnv("BEAUTYHUB_BOOKING_EMAIL_MODE", "capture");
        vi.stubEnv("BEAUTYHUB_BOOKING_EMAIL_APP_URL", "http://localhost:18082/");
      }
      expect(lifecycle.find(({ event }) => event.kind === "rescheduled")?.notification.payload.calendar)
        .toContain("SEQUENCE:1");
      expect(lifecycle.find(({ event }) => event.kind === "cancelled")?.notification.payload.calendar)
        .toContain("STATUS:CANCELLED");
      const [paymentRecord] = await db.insert(appointmentPayments).values({
        bookingId: booking.body.id, actorId: ownerId, idempotencyKey: randomUUID(), kind: "deposit", method: "cash", amountCents: 1000,
      }).returning();
      await db.insert(appointmentRefunds).values({ paymentId: paymentRecord!.id, actorId: ownerId, idempotencyKey: randomUUID(),
        amountCents: 200, reason: "Internal cash note" });
      const history = await authed("get", moveUrl + "/payment-history");
      expect(history.status).toBe(200);
      expect(history.body).toMatchObject({ payments: [{ amountCents: 1000 }], refunds: [{ amountCents: 200 }] });
      expect(history.body.payments[0]).not.toHaveProperty("actorId");
      expect(history.body.refunds[0]).not.toHaveProperty("reason");
      expect((await authed("get", moveUrl + "/payment-history", outsider)).status).toBe(404);
      const [first, second, draft, cancelled, eligibleReview] = await db.insert(reservations).values(
        (["completed", "completed", "completed", "cancelled", "completed"] as const).map((status) => ({
          ...stored!, id: randomUUID(), idempotencyKey: randomUUID(), status,
        })),
      ).returning({ id: reservations.id });
      reviewBookings.push(first!.id, second!.id, draft!.id, cancelled!.id, eligibleReview!.id);
      await db.insert(bookingReviews).values([
        { bookingId: first!.id, comment: "First public review", reply: "Thank you", rating: 3, published: new Date(), createdAt: new Date(0) },
        { bookingId: second!.id, comment: "Second public review", rating: 5, published: new Date() },
        { bookingId: draft!.id, comment: "Private draft", rating: 1 },
        { bookingId: cancelled!.id, comment: "Cancelled booking", rating: 1, published: new Date() },
      ]);
      const sorted = await request(app).get(url + "/reviews").query({ sort: "lowest" });
      expect(sorted.body).toMatchObject({ count: 2, average: 4, reviews: [{ rating: 3, reply: "Thank you" }, { rating: 5 }] });
      expect(Object.keys(sorted.body.reviews[0]).sort()).toEqual(["comment", "date", "id", "rating", "reply"]);
      const highest = await request(app).get(url + "/reviews").query({ sort: "highest" });
      expect(highest.body.reviews[0].rating).toBe(5);
      const reviewPath = "/api/me/bookings/" + eligibleReview!.id + "/review";
      const submission = { rating: 4, comment: "  Verified visit  " };
      expect((await authed("post", reviewPath, outsider).send(submission)).status).toBe(404);
      expect((await authed("post", "/api/me/bookings/" + cancelled!.id + "/review").send(submission)).status).toBe(409);
      expect((await authed("post", reviewPath).send({ ...submission, rating: 6 })).status).toBe(400);
      const attempts = await Promise.all([submission, submission].map((body) => authed("post", reviewPath).send(body)));
      expect(attempts.map(({ status }) => status).sort()).toEqual([201, 409]);
      expect((await authed("get", "/api/me/bookings")).body).toContainEqual(
        expect.objectContaining({ id: eligibleReview!.id, reviewRating: 4 }));
      expect((await request(app).get(url + "/reviews")).body).toMatchObject({ count: 3, average: 4,
        reviews: expect.arrayContaining([expect.objectContaining({ rating: 4, comment: "Verified visit" })]) });
      const businessReviews = orgPath("/reviews");
      const listing = await authed("get", businessReviews);
      expect(listing.status).toBe(200);
      expect(listing.body.reviews).toHaveLength(3);
      expect(Object.keys(listing.body.reviews[0]).sort()).toEqual(["comment", "date", "id", "location", "rating", "reply"]);
      expect((await authed("get", businessReviews, outsider)).status).toBe(403);
      const reviewId = listing.body.reviews.find((row: { comment: string }) => row.comment === "Verified visit").id;
      const replyPath = businessReviews + "/" + reviewId + "/reply";
      const reply = { reply: "  Thanks for visiting  " };
      expect((await authed("put", replyPath, outsider).send(reply)).status).toBe(403);
      expect((await authed("put", "/api/organizations/" + otherOrg + "/reviews/" + reviewId + "/reply", outsider)
        .send(reply)).status).toBe(404);
      const [hidden] = await db.select({ id: bookingReviews.id }).from(bookingReviews).where(eq(bookingReviews.bookingId, draft!.id));
      expect((await authed("put", businessReviews + "/" + hidden!.id + "/reply").send(reply)).status).toBe(404);
      expect((await authed("put", replyPath).send(reply)).body.reply).toBe("Thanks for visiting");
      expect((await request(app).get(url + "/reviews")).body.reviews).toContainEqual(
        expect.objectContaining({ id: reviewId, reply: "Thanks for visiting" }));
      expect((await authed("put", replyPath).send({ reply: "" })).body.reply).toBe("");
      const reportPath = "/api/me/reviews/" + reviewId + "/report";
      const report = { reason: "personal_information", details: "  Please review the comment.  " };
      expect((await request(app).post(reportPath).send(report)).status).toBe(401);
      expect((await authed("post", reportPath, outsider).send({ reason: "invalid" })).status).toBe(400);
      expect((await authed("post", "/api/me/reviews/" + hidden!.id + "/report", outsider).send(report)).status).toBe(404);
      const reports = await Promise.all([report, report].map((body) => authed("post", reportPath, outsider).send(body)));
      expect(reports.map(({ status }) => status)).toEqual([204, 204]);
      expect((await authed("post", reportPath, outsider).send({ reason: "spam" })).status).toBe(204);
      expect(await db.select().from(bookingReviewReports).where(eq(bookingReviewReports.reviewId, reviewId)))
        .toEqual([expect.objectContaining({ reason: "personal_information", details: "Please review the comment." })]);
      expect((await request(app).get(url + "/reviews")).body).toMatchObject({ count: 3, average: 4,
        reviews: expect.arrayContaining([expect.objectContaining({ id: reviewId, comment: "Verified visit" })]) });
      const moderation = "/api/admin/review-moderation";
      const decision = moderation + "/" + reviewId;
      expect((await request(app).get(moderation)).status).toBe(401);
      expect((await authed("get", moderation)).status).toBe(403);
      expect((await authed("put", decision).send({ action: "hide" })).status).toBe(403);
      expect((await authed("get", "/api/me", worker)).status).toBe(200);
      await db.update(users).set({ isPlatformAdmin: true }).where(eq(users.externalIdentityId, worker));
      try {
        const queue = await authed("get", moderation, worker);
        expect(queue.status).toBe(200);
        expect(queue.body.reviews).toContainEqual(expect.objectContaining({ id: reviewId, hidden: false,
          report: { reason: "personal_information", details: "Please review the comment.", pendingCount: 1,
            reportedAt: expect.any(String) } }));
        expect((await authed("put", decision, worker).send({ action: "hide" })).status).toBe(204);
        expect((await request(app).get(url + "/reviews")).body).toMatchObject({ count: 2, average: 4 });
        expect((await request(app).get(url).set("X-Forwarded-For", "192.0.2.177")).body.reviewSummary).toEqual({ count: 2, average: 4 });
        expect((await request(app).get("/api/businesses").set("X-Forwarded-For", "192.0.2.177")).body).toContainEqual(
          expect.objectContaining({ id: locationId, reviewSummary: { count: 2, average: 4 } }));
        expect((await authed("put", replyPath).send(reply)).status).toBe(404);
        expect((await authed("post", reportPath, outsider).send(report)).status).toBe(404);
        expect((await authed("get", moderation, worker)).body.reviews).toContainEqual(
          expect.objectContaining({ id: reviewId, hidden: true, report: null }));
        expect((await authed("put", decision, worker).send({ action: "restore" })).status).toBe(204);
        expect((await request(app).get(url + "/reviews")).body).toMatchObject({ count: 3 });
        expect((await authed("post", reportPath).send({ reason: "spam" })).status).toBe(204);
        expect((await authed("put", decision, worker).send({ action: "dismiss" })).status).toBe(204);
        expect((await authed("get", moderation, worker)).body.reviews).toEqual([]);
        expect((await request(app).get(url + "/reviews")).body).toMatchObject({ count: 3 });
        const directory = "/api/admin/businesses";
        const businessDecision = directory + "/" + orgId;
        const platform = (method: "get" | "put", path: string, user = worker) =>
          authed(method, path, user).set("X-Forwarded-For", "192.0.2.71");
        expect((await platform("get", directory, owner)).status).toBe(403);
        expect((await platform("put", businessDecision, owner).send({ action: "suspend" })).status).toBe(403);
        const listed = await platform("get", directory);
        expect(listed.body.businesses).toContainEqual(expect.objectContaining({ id: orgId, locationCount: 1 }));
        expect((await platform("put", businessDecision).send({ action: "verify" })).body.verifiedAt).toBeTruthy();
        expect((await request(app).get(url)).body.verified).toBe(true);
        const suspensions = await Promise.all(["suspend", "suspend"].map((action) => platform("put", businessDecision).send({ action })));
        expect(suspensions.map(({ status }) => status)).toEqual([200, 200]);
        expect((await request(app).get(url)).status).toBe(404);
        expect((await request(app).get(url + "/reviews")).status).toBe(404);
        expect((await request(app).post(url + "/booking-quote").send({ items })).status).toBe(404);
        expect((await request(app).post(url + "/availability").send({ date: day, items })).status).toBe(404);
        expect((await platform("get", orgPath("/workspace"), owner)).status).toBe(200);
        expect((await platform("put", businessDecision).send({ action: "reactivate" })).body.suspendedAt).toBeNull();
        expect((await request(app).get(url)).body.verified).toBe(true);
        expect((await platform("put", businessDecision).send({ action: "unverify" })).body.verifiedAt).toBeNull();
        expect((await request(app).get(url)).body.verified).toBe(false);
        expect((await db.select({ action: auditEvents.action }).from(auditEvents).where(eq(auditEvents.targetId, orgId)))
          .filter(({ action }) => action.startsWith("platform.business.")).map(({ action }) => action).sort())
          .toEqual(["platform.business.reactivate", "platform.business.suspend", "platform.business.unverify", "platform.business.verify"]);
        const audit = await db.select({ action: auditEvents.action }).from(auditEvents).where(eq(auditEvents.targetId, reviewId));
        expect(audit.map(({ action }) => action).sort()).toEqual([
          "review_moderation_dismiss", "review_moderation_hide", "review_moderation_restore",
        ]);
      } finally {
        await db.update(users).set({ isPlatformAdmin: false }).where(eq(users.externalIdentityId, worker));
      }
      const campaigns = orgPath("/marketing-campaigns");
      const marketing = (method: "get" | "post" | "put", path: string, user = owner) =>
        authed(method, path, user).set("X-Forwarded-For", "192.0.2.65");
      const consentPath = "/api/me/business-marketing/" + orgId;
      const preferences = await marketing("get", "/api/me/business-marketing");
      expect(preferences.body).toContainEqual(expect.objectContaining({ organizationId: orgId, consent: false }));
      expect((await marketing("get", campaigns + "/audience").query({ segment: "repeat" })).body).toEqual({ count: 0 });
      expect((await marketing("put", consentPath, outsider).send({ consent: true })).status).toBe(404);
      expect((await marketing("put", consentPath).send({ consent: true })).status).toBe(204);
      expect((await marketing("get", campaigns + "/audience").query({ segment: "repeat" })).body).toEqual({ count: 1 });
      expect((await marketing("get", campaigns + "/audience", outsider).query({ segment: "repeat" })).status).toBe(403);
      expect((await marketing("get", "/api/organizations/" + otherOrg + "/marketing-campaigns/audience", outsider)
        .query({ segment: "completed" })).body).toEqual({ count: 0 });
      const campaignDraft = { title: "Retention draft", subject: "Studio update", body: "An example draft.", segment: "repeat" };
      const saved = await marketing("post", campaigns).send(campaignDraft);
      expect(saved.status).toBe(201);
      expect((await marketing("put", "/api/organizations/" + otherOrg + "/marketing-campaigns/" + saved.body.id, outsider)
        .send(campaignDraft)).status).toBe(404);
      expect((await marketing("put", campaigns + "/" + saved.body.id).send({ ...campaignDraft, subject: "Updated draft" })).status).toBe(200);
      expect((await marketing("get", campaigns)).body).toEqual([expect.objectContaining({ subject: "Updated draft" })]);
      const templatesPath = campaigns.replace("marketing-campaigns", "marketing-templates");
      const template = await marketing("post", templatesPath).send(campaignDraft);
      expect(template.status).toBe(201);
      expect((await marketing("get", templatesPath, outsider)).status).toBe(403);
      const otherTemplates = "/api/organizations/" + otherOrg + "/marketing-templates";
      expect((await marketing("get", otherTemplates, outsider)).body).toEqual([]);
      expect((await marketing("put", otherTemplates + "/" + template.body.id, outsider)
        .send(campaignDraft)).status).toBe(404);
      expect((await marketing("put", templatesPath + "/" + template.body.id)
        .send({ ...campaignDraft, subject: "Updated template" })).status).toBe(200);
      expect((await marketing("get", templatesPath)).body).toEqual([expect.objectContaining({ subject: "Updated template" })]);
      expect((await marketing("get", campaigns)).body).toEqual([expect.objectContaining({ subject: "Updated draft" })]);
      const capturePath = campaigns + "/" + saved.body.id + "/captures";
      const requestKey = { idempotencyKey: randomUUID() };
      vi.stubEnv("BEAUTYHUB_MARKETING_CAPTURE_APP_URL", "");
      expect((await marketing("post", capturePath).send(requestKey)).status).toBe(409);
      vi.stubEnv("BEAUTYHUB_MARKETING_CAPTURE_APP_URL", "http://localhost:18082/");
      expect((await marketing("post", capturePath, outsider).send(requestKey)).status).toBe(403);
      const captures = await Promise.all([requestKey, requestKey].map((body) => marketing("post", capturePath).send(body)));
      expect(captures.map(({ status }) => status).sort()).toEqual([200, 201]);
      expect(captures[0]!.body).toMatchObject({ count: 1 });
      expect(captures[0]!.body.id).toBe(captures[1]!.body.id);
      expect(captures[0]!.body).not.toHaveProperty("message");
      const captureId = captures[0]!.body.id;
      const [snapshot] = await db.select().from(marketingCaptures).where(eq(marketingCaptures.id, captureId));
      expect(snapshot?.subject).toBe("Updated draft");
      expect(snapshot?.message).toContain("http://localhost:18082/konto?business-marketing=" + orgId);
      expect(await db.select().from(marketingCapturedRecipients).where(eq(marketingCapturedRecipients.captureId, captureId)))
        .toEqual([expect.objectContaining({ userId: ownerId, email: owner + "@example.com" })]);
      expect((await marketing("put", consentPath).send({ consent: false })).status).toBe(204);
      expect((await marketing("get", campaigns + "/audience").query({ segment: "completed" })).body).toEqual({ count: 0 });
      const afterWithdrawal = await marketing("post", capturePath).send({ idempotencyKey: randomUUID() });
      expect(afterWithdrawal.status).toBe(201);
      expect(afterWithdrawal.body.count).toBe(0);
      const captureHistory = await marketing("get", capturePath);
      expect(captureHistory.body).toEqual(expect.arrayContaining([
        expect.objectContaining({ id: captureId, count: 1 }),
        expect.objectContaining({ id: afterWithdrawal.body.id, count: 0 }),
      ]));
      expect(captureHistory.body.every((entry: object) => !("email" in entry) && !("message" in entry))).toBe(true);
      const quotaPath = orgPath("/email-quota");
      const baselineQuota = (await marketing("get", quotaPath)).body;
      expect(baselineQuota.limit).toBe(1500);
      const quotaKey = { organizationId: orgId, periodEndsAt: new Date(baselineQuota.periodEndsAt) };
      const quotaScope = and(eq(emailQuotaUsage.organizationId, orgId), eq(emailQuotaUsage.periodEndsAt, quotaKey.periodEndsAt));
      try {
        expect((await marketing("put", consentPath).send({ consent: true })).status).toBe(204);
        await db.update(emailQuotaUsage).set({ essential: baselineQuota.limit - baselineQuota.optional - 1 }).where(quotaScope);
        const competing = await Promise.all([randomUUID(), randomUUID()].map((idempotencyKey) =>
          marketing("post", capturePath).send({ idempotencyKey })));
        expect(competing.map(({ status }) => status).sort()).toEqual([201, 409]);
        expect(competing.find(({ status }) => status === 409)?.body.code).toBe("EMAIL_QUOTA_EXCEEDED");
        expect((await marketing("get", quotaPath)).body).toMatchObject({ remaining: 0, used: 1500 });
        const previous = (await db.select().from(bookingNotifications)
          .where(eq(bookingNotifications.eventId, cancellation.eventId)))[0]!;
        await db.update(bookingNotifications).set({ status: "pending", availableAt: new Date(0) })
          .where(eq(bookingNotifications.eventId, cancellation.eventId));
        const local = await mkdtemp(join(tmpdir(), "bookity-quota-"));
        try {
          expect(await deliverNextBookingEmail(captureBookingEmails(local))).toBe(true);
          const captured = JSON.parse(readFileSync(join(local, cancellation.eventId + ".json"), "utf8"));
          expect(captured.subject).toContain("has been cancelled");
          expect((await marketing("get", quotaPath)).body).toMatchObject({ remaining: 0, used: 1501, essentialOverage: 1 });
        } finally {
          await rm(local, { recursive: true, force: true });
          await db.update(bookingNotifications).set(previous).where(eq(bookingNotifications.eventId, cancellation.eventId));
        }

        // Exercise the Resend queue with a mocked HTTP response. No network request can escape this test.
        vi.stubEnv("BEAUTYHUB_MARKETING_EMAIL_MODE", "resend");
        vi.stubEnv("BEAUTYHUB_BOOKING_EMAIL_MODE", "resend");
        vi.stubEnv("BEAUTYHUB_BOOKING_EMAIL_APP_URL", "https://bookity.example.com/");
        vi.stubEnv("BEAUTYHUB_BOOKING_EMAIL_FROM", "Bookity <appointments@example.com>");
        vi.stubEnv("RESEND_API_KEY", "fixture-key");
        const resend = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 200 }));
        vi.stubGlobal("fetch", resend);
        try {
          await db.update(emailQuotaUsage).set({ essential: 0, optional: 1499, essentialOverage: 0 }).where(quotaScope);
          const queued = await marketing("post", capturePath).send({ idempotencyKey: randomUUID(), send: true });
          expect(queued.status).toBe(201);
          expect(queued.body).toMatchObject({ deliveryMode: "resend", count: 1 });
          await db.update(emailQuotaUsage).set({ optional: 1500 }).where(quotaScope);
          expect(await deliverNextMarketingEmail(configuredBookingEmailProvider()!)).toBe(true);
          expect(resend).not.toHaveBeenCalled();
          await db.update(emailQuotaUsage).set({ optional: 1499 }).where(quotaScope);
          await db.update(marketingCapturedRecipients).set({ availableAt: new Date(0) })
            .where(eq(marketingCapturedRecipients.captureId, queued.body.id));
          expect(await deliverNextMarketingEmail(configuredBookingEmailProvider()!)).toBe(true);
          expect(resend).toHaveBeenCalledExactlyOnceWith("https://api.resend.com/emails", expect.objectContaining({
            headers: expect.objectContaining({ "Idempotency-Key": "marketing-" + queued.body.id + "-" + ownerId }),
          }));
          expect((await marketing("get", quotaPath)).body).toMatchObject({ used: 1500, remaining: 0 });
        } finally {
          vi.unstubAllGlobals();
          vi.stubEnv("BEAUTYHUB_MARKETING_EMAIL_MODE", "off");
          vi.stubEnv("BEAUTYHUB_BOOKING_EMAIL_MODE", "capture");
          vi.stubEnv("BEAUTYHUB_BOOKING_EMAIL_APP_URL", "http://localhost:18082/");
        }
      } finally {
        await db.update(emailQuotaUsage).set({ essential: baselineQuota.essential, optional: baselineQuota.optional,
          essentialOverage: baselineQuota.essentialOverage }).where(quotaScope);
        await marketing("put", consentPath).send({ consent: false });
      }
      const loyalty = orgPath("/loyalty");
      const balance = "/api/me/loyalty";
      expect((await authed("get", loyalty)).body).toEqual({ pointsPerVisit: 0 });
      expect((await authed("get", balance)).body).toEqual([]);
      expect((await authed("put", loyalty, outsider).send({ pointsPerVisit: 8 })).status).toBe(403);
      expect((await authed("put", loyalty).send({ pointsPerVisit: 1001 })).status).toBe(400);
      expect((await authed("put", loyalty).send({ pointsPerVisit: 8 })).body).toEqual({ pointsPerVisit: 8 });
      const completeVisit = async (daysAgo: number, userId: string | null, status: "completed" | "no_show", retry = false, single = false) => {
        const startsAt = new Date(Date.now() - daysAgo * 86400000);
        const item = stored!.items[0]!;
        const duration = single ? (item.preparationMinutes + item.durationMinutes + item.cleanupMinutes) * 60000
          : +stored!.endsAt - +stored!.startsAt;
        const [visit] = await db.insert(reservations).values({
          ...stored!, id: randomUUID(), idempotencyKey: randomUUID(), status: "confirmed",
          startsAt, endsAt: new Date(+startsAt + duration), userId,
          ...(single ? { items: [{ ...item, variantId: null, variantName: null }], priceCents: item.priceCents, durationMinutes: item.durationMinutes } : {}),
          ...(userId ? {} : { source: "walk_in" as const, guestName: "QA guest", paymentMethodId: null }),
        }).returning({ id: reservations.id });
        const path = orgPath("/booking-calendar/" + visit!.id + "/status");
        const response = await Promise.all(Array.from({ length: retry ? 2 : 1 }, () => authed("post", path).set("X-Forwarded-For", "192.0.2.68").send({ status })));
        expect(response.map((result) => result.status)).toEqual(retry ? [204, 204] : [204]);
        return visit!.id;
      };
      await completeVisit(5, ownerId, "completed", true);
      const guestVisit = await completeVisit(4, null, "completed");
      await completeVisit(3, ownerId, "no_show");
      expect((await authed("get", balance)).body).toEqual([expect.objectContaining({ organizationId: orgId, points: 8 })]);
      expect((await authed("get", balance, outsider)).body).toEqual([]);
      expect((await authed("put", loyalty).send({ pointsPerVisit: 3 })).status).toBe(200);
      await completeVisit(2, ownerId, "completed");
      expect((await authed("put", loyalty).send({ pointsPerVisit: 0 })).status).toBe(200);
      await completeVisit(1, ownerId, "completed");
      expect((await authed("get", balance)).body).toEqual([expect.objectContaining({ organizationId: orgId, points: 11 })]);
      const loyaltyRequest = (method: "get" | "post" | "put", path: string, user = owner) =>
        authed(method, path, user).set("X-Forwarded-For", "192.0.2.66");
      const rewards = balance + "/rewards";
      const exchange = rewards + "/" + orgId;
      expect((await loyaltyRequest("post", exchange).send({ requestId: randomUUID() })).status).toBe(409);
      expect((await loyaltyRequest("put", loyalty).send({ pointsPerVisit: 39 })).status).toBe(200);
      const payableVisit = await completeVisit(7, ownerId, "completed");
      const requestIds = [randomUUID(), randomUUID()];
      const exchanges = await Promise.all(requestIds.map((requestId) => loyaltyRequest("post", exchange).send({ requestId })));
      expect(exchanges.map((result) => result.status).sort()).toEqual([200, 409]);
      const issuedIndex = exchanges.findIndex((result) => result.status === 200);
      const reward = exchanges[issuedIndex]!.body;
      expect(reward).toMatchObject({ discountCents: 500, redeemedAt: null });
      expect((await loyaltyRequest("post", exchange).send({ requestId: requestIds[issuedIndex] })).body).toEqual(reward);
      expect((await loyaltyRequest("get", balance)).body).toEqual([expect.objectContaining({ organizationId: orgId, points: 0 })]);
      expect((await loyaltyRequest("get", rewards, outsider)).body).toEqual([]);
      const pay = (id: string, amountCents: number) => loyaltyRequest("post", orgPath("/booking-calendar/" + id + "/payments"))
        .send({ idempotencyKey: randomUUID(), amountCents, kind: "settlement", method: "cash", voucherCode: reward.code });
      expect((await pay(guestVisit, stored!.priceCents - 500)).status).toBe(409);
      expect((await pay(payableVisit, stored!.priceCents - 499)).status).toBe(409);
      expect((await pay(payableVisit, stored!.priceCents - 500)).status).toBe(201);
      expect((await loyaltyRequest("get", rewards)).body).toEqual([expect.objectContaining({ code: reward.code, redeemedAt: expect.any(String) })]);



      const packageRequest = (method: "get" | "post" | "put", path: string, user = owner) =>
        authed(method, path, user).set("X-Forwarded-For", "192.0.2.67");
      const packagePath = orgPath("/service-packages");
      const customerPath = "/api/me/service-packages";
      const offerInput = { name: "QA two-visit package", serviceId: stored!.items[0]!.serviceId,
        visits: 2, priceCents: 9900, validDays: 90 };
      expect((await packageRequest("post", packagePath, outsider).send(offerInput)).status).toBe(403);
      const offer = await packageRequest("post", packagePath).send(offerInput);
      expect(offer.status).toBe(201);
      expect((await packageRequest("get", customerPath + "/offers")).body).toContainEqual(expect.objectContaining({ id: offer.body.id }));
      const [offerLocation] = await db.select({ slug: locations.slug }).from(locations).where(eq(locations.id, locationId));
      const publicOffers = "/api/businesses/" + offerLocation!.slug + "/service-packages";
      expect((await request(app).get(publicOffers).set("X-Forwarded-For", "192.0.2.177")).body).toContainEqual(expect.objectContaining({
        id: offer.body.id, priceCents: offerInput.priceCents,
      }));
      const buy = customerPath + "/offers/" + offer.body.id;
      const purchaseInput = { requestId: randomUUID(), expectedPriceCents: offerInput.priceCents };
      expect((await packageRequest("post", buy).send({ ...purchaseInput, expectedPriceCents: 1 })).status).toBe(409);
      const purchases = await Promise.all([purchaseInput, purchaseInput].map((body) => packageRequest("post", buy).send(body)));
      expect(purchases.map(({ status }) => status)).toEqual([200, 200]);
      expect(purchases[0]!.body).toEqual(purchases[1]!.body);
      expect((await packageRequest("get", customerPath, outsider)).body).toEqual([]);
      expect((await packageRequest("put", packagePath + "/" + offer.body.id).send({ active: false })).status).toBe(200);
      expect((await packageRequest("post", buy).send({ ...purchaseInput, requestId: randomUUID() })).status).toBe(404);
      expect((await request(app).get(publicOffers).set("X-Forwarded-For", "192.0.2.177")).body).not.toContainEqual(expect.objectContaining({ id: offer.body.id }));
      const firstPackageVisit = await completeVisit(8, ownerId, "completed", false, true);
      const packagePayment = (id: string) => orgPath("/booking-calendar/" + id + "/payments");
      const apply = (id: string) => packageRequest("post", packagePayment(id) + "/package");
      expect((await apply(payableVisit)).status).toBe(409);
      expect((await Promise.all([apply(firstPackageVisit), apply(firstPackageVisit)])).map((result) => result.status)).toEqual([204, 204]);
      expect((await packageRequest("get", packagePayment(firstPackageVisit))).body)
        .toMatchObject({ packageCoveredCents: stored!.items[0]!.priceCents, outstandingCents: 0, paidCents: 0 });
      const nextVisit = await completeVisit(9, ownerId, "completed", false, true);
      const competingVisit = await completeVisit(10, ownerId, "completed", false, true);
      expect((await Promise.all([apply(nextVisit), apply(competingVisit)])).map((result) => result.status).sort()).toEqual([204, 409]);
      expect((await packageRequest("get", customerPath)).body).toEqual([expect.objectContaining({ remaining: 0 })]);
      const membership = await packageRequest("post", packagePath).send({ ...offerInput, name: "QA membership", kind: "membership" });
      expect(membership.status).toBe(201);
      const joinMembership = () => packageRequest("post", customerPath + "/offers/" + membership.body.id)
        .send({ ...purchaseInput, requestId: randomUUID() });
      const enrollments = await Promise.all([joinMembership(), joinMembership()]);
      expect(enrollments.map(({ status }) => status).sort()).toEqual([200, 409]);
      const enrolled = enrollments.find(({ status }) => status === 200)!;
      expect((await packageRequest("get", customerPath)).body).toContainEqual(
        expect.objectContaining({ id: enrolled.body.id, kind: "membership", remaining: 2 }));
      await db.update(customerPackages).set({ expiresAt: new Date(0) }).where(eq(customerPackages.id, enrolled.body.id));
      expect((await joinMembership()).status).toBe(200);

      const giftPath = orgPath("/pos-vouchers/gifts");
      expect((await packageRequest("post", giftPath, outsider).send({ discountCents: 1000 })).status).toBe(403);
      const giftInput = { discountCents: 1000, requestId: randomUUID() };
      const gift = await packageRequest("post", giftPath).send(giftInput);
      expect(gift.status).toBe(201);
      expect(gift.body).toMatchObject({ isGift: true, discountCents: 1000, code: expect.stringMatching(/^GESCHENK-[0-9A-F]{23}$/) });
      expect((await packageRequest("post", giftPath).send(giftInput)).body.code).toBe(gift.body.code);
      const giftPayment = (id: string) => packageRequest("post", packagePayment(id)).send({
        idempotencyKey: randomUUID(), amountCents: stored!.priceCents - 1000, kind: "settlement", method: "cash",
        voucherCode: gift.body.code,
      });
      expect((await giftPayment(guestVisit)).status).toBe(201);
      expect((await giftPayment(guestVisit)).status).toBe(409);
      const analyticsPath = orgPath("/analytics");
      const reportRequest = (path: string, user = owner) =>
        authed("get", path, user).set("X-Forwarded-For", "192.0.2.69");
      const reportFrom = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
      const reportTo = new Date(Date.now() + 90 * 86400000).toISOString().slice(0, 10);
      const reportDates = { from: reportFrom, to: reportTo };
      expect((await reportRequest(analyticsPath, outsider).query(reportDates)).status).toBe(403);
      expect((await reportRequest(analyticsPath).query({ from: reportTo, to: reportFrom })).status).toBe(400);
      const foreign = (await reportRequest("/api/organizations/" + otherOrg + "/workspace", outsider)).body.locations[0].id;
      expect((await reportRequest(analyticsPath).query({ ...reportDates, locationId: foreign })).status).toBe(404);
      const metrics = await reportRequest(analyticsPath).query({ ...reportDates, locationId });
      expect(metrics.status).toBe(200);
      expect(metrics.body.locations).toHaveLength(1);
      const sourceBookings = await db.select().from(reservations).where(eq(reservations.locationId, locationId));
      const sourcePayments = await db.select().from(appointmentPayments)
        .where(inArray(appointmentPayments.bookingId, sourceBookings.map(({ id }) => id)));
      const sourceRefunds = await db.select().from(appointmentRefunds)
        .where(inArray(appointmentRefunds.paymentId, sourcePayments.map(({ id }) => id)));
      expect(metrics.body.locations[0]).toMatchObject({ id: locationId, bookings: sourceBookings.length,
        completed: sourceBookings.filter((entry) => entry.status === "completed").length,
        receivedCents: sourcePayments.reduce((sum, entry) => sum + entry.amountCents, 0),
        refundedCents: sourceRefunds.reduce((sum, entry) => sum + entry.amountCents, 0),
      });
      const filtered = await reportRequest(analyticsPath).query({ ...reportDates, locationId, status: "completed" });
      expect(filtered.status).toBe(200);
      const completedRows = sourceBookings.filter((entry) => entry.status === "completed");
      expect(filtered.body.locations[0]).toMatchObject({
        bookings: completedRows.length, cancelled: 0, noShows: 0,
        completedValueCents: completedRows.reduce((sum, entry) => sum + entry.priceCents, 0),
        bookedValueCents: completedRows.reduce((sum, entry) => sum + entry.priceCents, 0),
        reservedMinutes: completedRows.reduce((sum, entry) => sum + Math.floor((+entry.endsAt - +entry.startsAt) / 60000), 0),
        completedServiceMinutes: completedRows.flatMap((entry) => entry.items).reduce((sum, line) => sum + line.durationMinutes, 0),
        voucherAppliedCents: expect.any(Number), outstandingCents: expect.any(Number),
      });
      const staffRows = filtered.body.staffByLocation as Array<{ locationId: string; bookedValueCents: number }>;
      expect(staffRows.every((row) => row.locationId === locationId)).toBe(true);
      expect(staffRows.reduce((sum, row) => sum + row.bookedValueCents, 0)).toBe(filtered.body.locations[0].bookedValueCents);
      const secondStaffBookings = sourceBookings.filter((entry) => entry.status === "completed" &&
        entry.items.some((line) => line.employeeId === secondProfessional!.id));
      expect(metrics.body.staff).toContainEqual(expect.objectContaining({ id: secondProfessional!.id,
        completed: secondStaffBookings.length,
        minutes: secondStaffBookings.flatMap(({ items }) => items).filter((line) => line.employeeId === secondProfessional!.id)
          .reduce((sum, line) => sum + line.durationMinutes, 0),
      }));
      expect(metrics.body.marketing).toEqual({ captures: 0, recipients: 0 });
      const download = await reportRequest("/api/me/export");
      expect(download.status).toBe(200);
      expect(download.headers["cache-control"]).toBe("no-store");
      expect(download.headers["content-disposition"]).toContain("attachment");
      expect(download.body.records.bookings).toContainEqual(expect.objectContaining({ id: stored!.id }));
      expect(download.body.records.bookings).not.toContainEqual(expect.objectContaining({ id: guestVisit }));
      const exportedBooking = download.body.records.bookings.find((row: { id: string }) => row.id === stored!.id);
      expect(exportedBooking).not.toHaveProperty("employeeId");
      expect(exportedBooking.items[0]).not.toHaveProperty("employeeId");
      expect(download.body.records.payments).toContainEqual(expect.objectContaining({ amountCents: 1000, bookingId: stored!.id }));
      expect(download.body.records.refunds).toContainEqual(expect.objectContaining({ amountCents: 200 }));
      expect(download.body.records.refunds[0]).not.toHaveProperty("reason");
      expect(download.body.records.paymentMethods[0]).not.toHaveProperty("providerCustomerId");
      const otherExport = await reportRequest("/api/me/export", outsider);
      expect(otherExport.body.records.bookings).toEqual([]);
      expect(otherExport.body.records.payments).toEqual([]);

      const money = (rows: { receivedCents: number; refundedCents: number }[]) => rows.reduce((sum, row) =>
        ({ received: sum.received + row.receivedCents, refunded: sum.refunded + row.refundedCents }), { received: 0, refunded: 0 });
      const totals = { received: metrics.body.locations[0].receivedCents, refunded: metrics.body.locations[0].refundedCents };
      expect(money(metrics.body.services)).toEqual(totals);
      expect(money(metrics.body.staff)).toEqual(totals);
      expect(metrics.body.services).toContainEqual(expect.objectContaining({ id: stored!.items[0]!.serviceId, receivedCents: expect.any(Number) }));
      expect(metrics.body.customers).toEqual({ new: 1, repeat: 0 });
      const lastVisit = sourceBookings.filter((row) => row.status === "completed" && row.userId === ownerId)
        .sort((left, right) => +right.startsAt - +left.startsAt)[0]!;
      const returnDay = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin", dateStyle: "short" }).format(lastVisit.startsAt);
      expect((await reportRequest(analyticsPath).query({ from: returnDay, to: returnDay, locationId })).body.customers)
        .toEqual({ new: 0, repeat: 1 });



      vi.stubEnv("BEAUTYHUB_BOOKING_EMAIL_MODE", "capture");
      vi.stubEnv("BEAUTYHUB_BOOKING_EMAIL_APP_URL", "http://localhost:18082/");
      vi.stubEnv("BEAUTYHUB_BOOKING_EMAIL_REMINDERS", "1");
      const [previousOptIn] = await db.select({ emailNotifications: users.emailNotifications, emailLanguage: users.emailLanguage }).from(users).where(eq(users.id, ownerId));
      try {
        await db.update(users).set({ emailNotifications: true }).where(eq(users.id, ownerId));
        const shift = (days: number) => {
          const startsAt = new Date(Date.now() + days * 86400000);
          return { startsAt, endsAt: new Date(+startsAt + +stored!.endsAt - +stored!.startsAt) };
        };
        const reminderBooking = await db.transaction(async (tx) => {
          const [visit] = await tx.insert(reservations).values({ ...stored!, ...shift(8), id: randomUUID(),
            idempotencyKey: randomUUID(), status: "confirmed" }).returning();
          await recordBookingEvent(tx, visit!, "confirmed");
          return visit!;
        });
        const reminderRows = () => db.select({ id: bookingNotifications.eventId, available: bookingNotifications.availableAt,
          payload: bookingNotifications.payload }).from(bookingNotifications).innerJoin(bookingEvents, eq(bookingEvents.id, bookingNotifications.eventId))
          .where(and(eq(bookingEvents.bookingId, reminderBooking.id), eq(bookingEvents.kind, "reminder")));
        const [originalReminder] = await reminderRows();
        expect(+originalReminder!.available).toBe(+reminderBooking.startsAt - 86400000);
        expect(originalReminder!.payload.subject).toContain("Erinnerung: Dein Termin");
        await db.transaction(async (tx) => {
          const [rescheduledVisit] = await tx.update(reservations).set(shift(10))
            .where(eq(reservations.id, reminderBooking.id)).returning();
          await recordBookingEvent(tx, rescheduledVisit!, "rescheduled");
        });
        const [replacement] = await reminderRows();
        expect(await reminderRows()).toHaveLength(1);
        expect(replacement!.id).not.toBe(originalReminder!.id);
        expect(+replacement!.available).toBeGreaterThan(+originalReminder!.available);
        await db.update(users).set({ emailNotifications: false }).where(eq(users.id, ownerId));
        const deliver = vi.fn(async () => undefined);
        for (let i = 0; i < 40 && await deliverNextBookingEmail(deliver, replacement!.available); i++) { /* drain due items */ }
        expect(await reminderRows()).toEqual([]);
        expect(deliver.mock.calls).not.toContainEqual([replacement!.id, replacement!.payload]);
        vi.stubEnv("BEAUTYHUB_BOOKING_EMAIL_MODE", "resend");
        vi.stubEnv("BEAUTYHUB_BOOKING_EMAIL_APP_URL", "https://bookity.example.invalid");
        vi.stubEnv("BEAUTYHUB_BOOKING_EMAIL_FROM", "Bookity <bookity@example.invalid>");
        vi.stubEnv("RESEND_API_KEY", "fixture");
        await db.update(users).set({ emailNotifications: true, emailLanguage: "en" }).where(eq(users.id, ownerId));
        await db.transaction(async (tx) => {
          const [visit] = await tx.update(reservations).set(shift(12)).where(eq(reservations.id, reminderBooking.id)).returning();
          await recordBookingEvent(tx, visit!, "rescheduled");
        });
        const [resendReminder] = await reminderRows();
        expect(resendReminder!.payload.subject).toContain("Reminder: Your appointment");
        expect(resendReminder!.payload.text).toContain("on behalf of");
        const captured = new Map<string, unknown>();
        vi.stubGlobal("fetch", vi.fn(async (url: string, options: RequestInit) => {
          expect(url).toBe("https://api.resend.com/emails");
          captured.set((options.headers as Record<string, string>)["Idempotency-Key"]!, JSON.parse(String(options.body)));
          return Response.json({ id: "fixture" });
        }));
        try {
          const provider = configuredBookingEmailProvider()!;
          for (let i = 0; i < 40 && await deliverNextBookingEmail(provider, new Date(+resendReminder!.available - 1)); i++) { /* drain earlier messages */ }
          expect(captured.has(resendReminder!.id)).toBe(false);
          expect(await deliverNextBookingEmail(provider, resendReminder!.available)).toBe(true);
          expect(captured.get(resendReminder!.id)).toMatchObject({
            subject: resendReminder!.payload.subject, text: resendReminder!.payload.text, html: resendReminder!.payload.html,
          });
          await db.update(users).set({ emailLanguage: "de" }).where(eq(users.id, ownerId));
          await db.transaction(async (tx) => {
            const [visit] = await tx.update(reservations).set(shift(14)).where(eq(reservations.id, reminderBooking.id)).returning();
            await recordBookingEvent(tx, visit!, "rescheduled");
          });
          const suppressed = (await reminderRows()).find((entry) => entry.id !== resendReminder!.id)!;
          expect(suppressed.payload.subject).toContain("Erinnerung:");
          await db.transaction(async (tx) => {
            const [visit] = await tx.update(reservations).set({ status: "cancelled" }).where(eq(reservations.id, reminderBooking.id)).returning();
            await recordBookingEvent(tx, visit!, "cancelled");
          });
          for (let i = 0; i < 40 && await deliverNextBookingEmail(provider, suppressed.available); i++) { /* drain due items */ }
          expect(captured.has(suppressed.id)).toBe(false);
          expect([...captured.values()]).toContainEqual(expect.objectContaining({ subject: expect.stringContaining("wurde storniert") }));
        } finally { vi.unstubAllGlobals(); }
        vi.stubEnv("BEAUTYHUB_BOOKING_EMAIL_MODE", "capture");
        vi.stubEnv("BEAUTYHUB_BOOKING_EMAIL_APP_URL", "http://localhost:18082/");
        vi.stubEnv("BEAUTYHUB_BOOKING_EMAIL_FOLLOW_UPS", "1");
        await db.update(users).set({ emailNotifications: true }).where(eq(users.id, ownerId));
        const followUps = () => db.select({ id: bookingNotifications.eventId, payload: bookingNotifications.payload,
          available: bookingNotifications.availableAt }).from(bookingNotifications)
          .innerJoin(bookingEvents, eq(bookingEvents.id, bookingNotifications.eventId))
          .innerJoin(reservations, eq(reservations.id, bookingEvents.bookingId))
          .where(and(eq(reservations.locationId, locationId), eq(bookingEvents.kind, "follow_up")));
        await completeVisit(11, ownerId, "completed");
        expect(await followUps()).toEqual([]);
        expect((await marketing("put", consentPath).send({ consent: true })).status).toBe(204);
        await completeVisit(12, ownerId, "completed");
        const [followUp] = await followUps();
        expect(followUp!.payload.text).toContain("business-marketing=" + orgId);
        expect((await marketing("put", consentPath).send({ consent: false })).status).toBe(204);
        for (let i = 0; i < 40 && await deliverNextBookingEmail(deliver, followUp!.available); i++) { /* drain due items */ }
        expect(await followUps()).toEqual([]);
        expect(deliver.mock.calls).not.toContainEqual([followUp!.id, followUp!.payload]);


      } finally {
        await db.update(users).set(previousOptIn!).where(eq(users.id, ownerId));
      }
    } finally {
      const offers = db.select({ id: servicePackages.id }).from(servicePackages).where(eq(servicePackages.organizationId, orgId));
      const purchased = db.select({ id: customerPackages.id }).from(customerPackages).where(inArray(customerPackages.packageId, offers));
      await db.delete(packageUses).where(inArray(packageUses.customerPackageId, purchased));
      await db.delete(customerPackages).where(inArray(customerPackages.packageId, offers));
      await db.delete(servicePackages).where(eq(servicePackages.organizationId, orgId));
      await db.delete(marketingCampaigns).where(eq(marketingCampaigns.organizationId, orgId));
      await db.delete(businessMarketingPreferences).where(eq(businessMarketingPreferences.organizationId, orgId));
      vi.unstubAllEnvs();
      if (reviewBookings.length) await db.delete(bookingReviews).where(inArray(bookingReviews.bookingId, reviewBookings));
      const bookingIds = db.select({ id: reservations.id }).from(reservations).where(eq(reservations.locationId, locationId));
      await db.delete(appointmentRefunds).where(inArray(appointmentRefunds.paymentId,
        db.select({ id: appointmentPayments.id }).from(appointmentPayments).where(inArray(appointmentPayments.bookingId, bookingIds))));
      await db.delete(appointmentPayments).where(inArray(appointmentPayments.bookingId, bookingIds));
      await db.delete(reservations).where(eq(reservations.locationId, locationId));
      await db.delete(paymentReferences).where(and(eq(paymentReferences.userId, ownerId), eq(paymentReferences.provider, "beautyhub-simulated")));
      await db.delete(employeeServices).where(eq(employeeServices.employeeId, secondProfessional!.id));
      await db.delete(employees).where(eq(employees.id, secondProfessional!.id));
      await db.delete(services).where(eq(services.id, secondService!.id));
      await db.update(employees).set({ workingHours: employee!.workingHours }).where(eq(employees.id, employeeId));
      await db.update(services).set({ onlineBooking: false }).where(eq(services.id, serviceId));
    }
  });

  it("isolates location inventory and serializes competing stock movements", async () => {
    const path = orgPath("/locations/" + locationId + "/inventory");
    const query = (method: "get" | "post" | "put", endpoint: string, user = owner) =>
      authed(method, endpoint, user).set("X-Forwarded-For", "192.0.2.64");
    const payload = { sku: " shampoo-1 ", name: "Salon shampoo", category: "Hair", supplier: "Supplier",
      imageUrl: "https://example.com/shampoo.png", unitCents: 1250, reorderAt: 3, purchaseCostCents: 450 };
    const [previousPlan] = await db.select().from(saasSubscriptions).where(eq(saasSubscriptions.organizationId, orgId));
    try {
      expect((await query("get", path, outsider)).status).toBe(403);
      expect((await query("get", "/api/organizations/" + otherOrg + "/locations/" + locationId + "/inventory", outsider)).status).toBe(404);
      expect((await query("post", path).send({ ...payload, imageUrl: "http://example.com/a.png" })).status).toBe(400);
      expect((await query("post", path).send({ ...payload, purchaseCostCents: -1 })).status).toBe(400);
      const product = await query("post", path).send(payload);
      expect(product.status).toBe(201);
      expect(product.body).toMatchObject({ sku: "SHAMPOO-1", stock: 0, reorderAt: 3, archived: false, purchaseCostCents: 450 });
      expect((await query("post", path).send({ ...payload, sku: "SHAMPOO-1" })).status).toBe(409);
      const movements = path + "/" + product.body.id + "/movements";
      const receipt = { idempotencyKey: randomUUID(), kind: "receipt", quantity: 10, reason: "Delivery 1" };
      const duplicates = await Promise.all([query("post", movements).send(receipt), query("post", movements).send(receipt)]);
      expect(duplicates.map(({ status }) => status).sort()).toEqual([200, 201]);
      expect(duplicates[0]!.body.id).toBe(duplicates[1]!.body.id);
      const corrections = await Promise.all([randomUUID(), randomUUID()].map((idempotencyKey) =>
        query("post", movements).send({ idempotencyKey, kind: "adjustment", quantity: -7, reason: "Count correction" })));
      expect(corrections.map(({ status }) => status).sort()).toEqual([201, 409]);
      const updated = await query("put", path + "/" + product.body.id).send({ ...payload, name: "Shampoo", archived: true });
      expect(updated.body).toMatchObject({ stock: 3, archived: true });
      expect((await query("post", movements).send({ ...receipt, idempotencyKey: randomUUID() })).status).toBe(409);
      expect((await query("get", movements)).body).toEqual(expect.arrayContaining([
        expect.objectContaining({ kind: "receipt", balance: 10 }),
        expect.objectContaining({ kind: "adjustment", balance: 3 }),
      ]));
      expect((await query("get", path)).body).toEqual([expect.objectContaining({ stock: 3, archived: true })]);
      const suppliers = path + "/suppliers";
      expect((await query("get", suppliers)).status).toBe(403);
      await db.update(saasSubscriptions).set({ planCode: "business_pro" }).where(eq(saasSubscriptions.organizationId, orgId));
      const supplier = await query("post", suppliers).send({ name: "QA Supplier", email: "orders@example.com", phone: "+49 201 123456" });
      expect(supplier.status).toBe(201);
      expect((await query("get", suppliers, outsider)).status).toBe(403);
      expect((await query("put", suppliers + "/" + supplier.body.id).send({ name: "Updated supplier" })).status).toBe(200);
      expect((await query("put", path + "/" + product.body.id).send({ ...payload, archived: false })).status).toBe(200);
      const second = await query("post", path).send({ ...payload, sku: "SOAP", name: "Soap", purchaseCostCents: null });
      const orders = path + "/purchase-orders";
      const purchase = { idempotencyKey: randomUUID(), supplierId: supplier.body.id,
        items: [{ productId: product.body.id, quantity: 2 }, { productId: second.body.id, quantity: 4 }] };
      const replies = await Promise.all([purchase, { ...purchase, items: [...purchase.items].reverse() }]
        .map((body) => query("post", orders).send(body)));
      expect(replies.map(({ status }) => status).sort()).toEqual([200, 201]);
      expect(replies[0]!.body.id).toBe(replies[1]!.body.id);
      expect(replies[0]!.body.supplierName).toBe("Updated supplier");
      expect(replies[0]!.body.items).toEqual(expect.arrayContaining([
        expect.objectContaining({ productId: product.body.id, purchaseCostCents: 450 }),
        expect.objectContaining({ productId: second.body.id, purchaseCostCents: null }),
      ]));
      expect((await query("put", path + "/" + product.body.id).send({ ...payload, purchaseCostCents: 600 })).status).toBe(200);
      const savedOrder = (await query("get", orders)).body.find((entry: { id: string }) => entry.id === replies[0]!.body.id);
      expect(savedOrder.items).toContainEqual(expect.objectContaining({ productId: product.body.id, purchaseCostCents: 450 }));
      const receivePath = orders + "/" + replies[0]!.body.id + "/status";
      expect((await query("put", path + "/" + second.body.id).send({ ...payload, sku: "SOAP", archived: true })).status).toBe(200);
      expect((await query("post", receivePath).send({ status: "received" })).status).toBe(409);
      expect((await query("get", path)).body).toEqual([
        expect.objectContaining({ stock: 3, archived: false }), expect.objectContaining({ stock: 0, archived: true }),
      ]);
      expect((await query("put", path + "/" + second.body.id).send({ ...payload, sku: "SOAP" })).status).toBe(200);
      const partialPath = orders + "/" + replies[0]!.body.id + "/receipts";
      const part = { idempotencyKey: randomUUID(), items: [{ productId: product.body.id, quantity: 1 }] };
      expect((await query("post", partialPath, outsider).send(part)).status).toBe(403);
      const partial = await Promise.all([part, part].map((delivery) => query("post", partialPath).send(delivery)));
      expect(partial.map(({ status }) => status).sort()).toEqual([200, 201]);
      expect(partial[0]!.body).toMatchObject({ status: "open", items: expect.arrayContaining([
        expect.objectContaining({ productId: product.body.id, receivedQuantity: 1 }),
        expect.objectContaining({ productId: second.body.id, receivedQuantity: 0 }),
      ]) });
      expect((await query("post", partialPath).send({ ...part, idempotencyKey: randomUUID(),
        items: [{ productId: product.body.id, quantity: 2 }] })).status).toBe(409);
      expect((await query("post", partialPath).send({ ...part, items: [{ productId: product.body.id, quantity: 2 }] })).status).toBe(409);
      const receipts = await Promise.all([1, 2].map(() => query("post", receivePath).send({ status: "received" })));
      expect(receipts.map(({ status }) => status)).toEqual([200, 200]);
      expect((await query("post", receivePath).send({ status: "cancelled" })).status).toBe(409);
      expect((await query("get", path)).body).toEqual(expect.arrayContaining([
        expect.objectContaining({ id: product.body.id, stock: 5 }), expect.objectContaining({ id: second.body.id, stock: 4 }),
      ]));
      expect((await query("get", movements)).body.filter((entry: { idempotencyKey: string }) => entry.idempotencyKey === replies[0]!.body.id))
        .toEqual([expect.objectContaining({ kind: "receipt", balance: 5 })]);
      const sales = orgPath("/locations/" + locationId + "/retail-sales");
      const requested = { method: "cash", idempotencyKey: randomUUID(), items: [
        { productId: product.body.id, description: "Client label ignored", unitCents: 1250, quantity: 4 },
      ] };
      expect((await query("post", sales).send({ ...requested, items: [{ ...requested.items[0], unitCents: 100 }] })).status).toBe(409);
      const rival = { ...requested, idempotencyKey: randomUUID() };
      const salesResults = await Promise.all([requested, rival].map((row) => query("post", sales).send(row)));
      expect(salesResults.map(({ status }) => status).sort()).toEqual([201, 409]);
      const sale = salesResults.find(({ status }) => status === 201)!.body;
      expect(sale).toMatchObject({ amountCents: 5000, items: [
        { productId: product.body.id, sku: "SHAMPOO-1", description: "Salon shampoo", unitCents: 1250, quantity: 4 },
      ] });
      expect((await query("post", sales).send(sale.idempotencyKey === requested.idempotencyKey ? requested : rival)).status).toBe(200);
      expect((await query("post", sales + "/" + sale.id + "/refunds").send({
        idempotencyKey: randomUUID(), reason: "Refund without merchandise receipt", amountCents: 5000,
      })).status).toBe(201);
      expect((await query("get", path)).body).toEqual(expect.arrayContaining([expect.objectContaining({ id: product.body.id, stock: 1 })]));
      const stockReport = await query("get", orgPath("/analytics")).query({ from: "2026-06-15", to: "2026-06-15", locationId });
      expect(stockReport.status).toBe(200);
      expect(stockReport.body.locations).toEqual([expect.objectContaining({
        id: locationId, units: 5, lowStock: 1, inventoryValueCents: 2400, unpricedUnits: 0,
      })]);
      expect((await query("get", movements)).body.filter((entry: { kind: string }) => entry.kind === "sale"))
        .toEqual([expect.objectContaining({ quantity: -4, balance: 1, idempotencyKey: sale.id })]);
    } finally {
      await db.update(saasSubscriptions).set({ planCode: previousPlan!.planCode }).where(eq(saasSubscriptions.organizationId, orgId));
      await db.delete(retailRefunds).where(inArray(retailRefunds.saleId,
        db.select({ id: retailSales.id }).from(retailSales).where(eq(retailSales.locationId, locationId))));
      await db.delete(retailSales).where(eq(retailSales.locationId, locationId));
      await db.delete(inventoryOrderReceipts).where(inArray(inventoryOrderReceipts.orderId,
        db.select({ id: inventoryOrders.id }).from(inventoryOrders).where(eq(inventoryOrders.locationId, locationId))));
      await db.delete(inventoryOrders).where(eq(inventoryOrders.locationId, locationId));
      await db.delete(inventorySuppliers).where(eq(inventorySuppliers.locationId, locationId));
      await db.delete(inventoryMovements).where(inArray(inventoryMovements.productId,
        db.select({ id: inventoryProducts.id }).from(inventoryProducts).where(eq(inventoryProducts.locationId, locationId))));
      await db.delete(inventoryProducts).where(eq(inventoryProducts.locationId, locationId));
    }
  });

  it("records tenant-scoped retail sales once and reflects them in daily reconciliation", async () => {
    const scope = "/locations/" + locationId;
    const path = orgPath(scope + "/retail-sales");
    const query = (method: "get" | "post", endpoint: string, user = owner) =>
      authed(method, endpoint, user).set("X-Forwarded-For", "192.0.2.63");
    const payload = { idempotencyKey: randomUUID(), method: "cash", items: [
      { description: "Shampoo", unitCents: 1250, quantity: 2 },
      { description: "Comb", unitCents: 375, quantity: 1 },
    ] };
    try {
      expect((await query("post", path, outsider).send(payload)).status).toBe(403);
      expect((await query("post", "/api/organizations/" + otherOrg + scope + "/retail-sales", outsider).send(payload)).status).toBe(404);
      expect((await query("post", path).send({ ...payload, items: [{ description: "Shampoo", unitCents: 1250.1, quantity: 1 }] })).status).toBe(400);
      const requests = await Promise.all([query("post", path).send(payload), query("post", path).send(payload)]);
      expect(requests.map(({ status }) => status).sort()).toEqual([200, 201]);
      expect(requests[0]!.body.id).toBe(requests[1]!.body.id);
      const sale = requests[0]!.body;
      expect(sale).toMatchObject({ locationId, amountCents: 2875, items: payload.items });
      expect((await query("post", path).send({ ...payload, method: "simulated_card" })).status).toBe(409);
      const receipt = path + "/" + sale.id + "/receipt";
      expect((await query("get", receipt, outsider)).status).toBe(403);
      const download = await query("get", receipt);
      expect(download.text).toContain("Shampoo | 2 x");
      expect(download.text).toContain("28,75");
      await db.update(retailSales).set({ createdAt: new Date("2026-06-15T21:59:59Z") }).where(eq(retailSales.id, sale.id));
      const report = await query("get", orgPath(scope + "/appointment-transactions")).query({ date: "2026-06-15" });
      expect(report.body).toMatchObject({
        count: 1, entries: [{ id: sale.id, bookingId: null, kind: "retail", amountCents: 2875 }],
        totals: [{ method: "cash", receivedCents: 2875, refundedCents: 0, discountCents: 0 }],
      });
      const balance = path + "/" + sale.id;
      const refundPath = balance + "/refunds";
      const refund = { idempotencyKey: randomUUID(), amountCents: 1000, reason: "Returned item" };
      expect((await query("post", refundPath, outsider).send(refund)).status).toBe(403);
      expect((await query("post", refundPath).send({ ...refund, reason: " " })).status).toBe(400);
      const attempts = await Promise.all([query("post", refundPath).send(refund), query("post", refundPath).send(refund)]);
      expect(attempts.map(({ status }) => status).sort()).toEqual([200, 201]);
      expect(attempts[0]!.body.id).toBe(attempts[1]!.body.id);
      expect((await query("post", refundPath).send({ ...refund, amountCents: 1001 })).status).toBe(409);
      const remainder = { ...refund, amountCents: 1875 };
      const rivals = await Promise.all([randomUUID(), randomUUID()].map((idempotencyKey) =>
        query("post", refundPath).send({ ...remainder, idempotencyKey })));
      expect(rivals.map(({ status }) => status).sort()).toEqual([201, 409]);
      expect((await query("get", balance)).body).toMatchObject({ refundableCents: 0, refunds: expect.arrayContaining([
        expect.objectContaining({ amountCents: 1000 }), expect.objectContaining({ amountCents: 1875 }),
      ]) });
      expect((await query("get", receipt)).text).toContain("Nach Erstattungen 0,00");
      await db.update(retailRefunds).set({ createdAt: new Date("2026-06-15T22:00:00Z") }).where(eq(retailRefunds.saleId, sale.id));
      const nextDay = await query("get", orgPath(scope + "/appointment-transactions")).query({ date: "2026-06-16" });
      expect(nextDay.body).toMatchObject({
        count: 2, entries: [expect.objectContaining({ kind: "retail_refund", paymentId: sale.id }),
          expect.objectContaining({ kind: "retail_refund", paymentId: sale.id })],
        totals: [{ method: "cash", receivedCents: 0, refundedCents: 2875, discountCents: 0 }],
      });
      const analytics = orgPath("/analytics");
      const byDay = (date: string) => query("get", analytics).query({ from: date, to: date, locationId });
      expect((await byDay("2026-06-15")).body.locations).toEqual([expect.objectContaining({ receivedCents: 2875, refundedCents: 0 })]);
      expect((await byDay("2026-06-16")).body.locations).toEqual([expect.objectContaining({ receivedCents: 0, refundedCents: 2875 })]);
      const vouchers = orgPath("/pos-vouchers");
      const code = "FIXTURE50";
      expect((await query("post", vouchers, outsider).send({ code, discountCents: 500 })).status).toBe(403);
      expect((await query("post", vouchers).send({ code: code.toLowerCase(), discountCents: 500 })).status).toBe(201);
      expect((await query("get", vouchers + "/" + code)).body).toMatchObject({ code, discountCents: 500 });
      const requested = { ...payload, idempotencyKey: randomUUID(), voucherCode: code };
      expect((await query("post", path).send({ ...requested, items: [{ description: "Comb", unitCents: 500, quantity: 1 }] })).status).toBe(409);
      expect((await query("get", vouchers + "/" + code)).status).toBe(200);
      const redemptions = await Promise.all([requested, { ...requested, idempotencyKey: randomUUID() }].map((value) =>
        query("post", path).send(value)));
      expect(redemptions.map(({ status }) => status).sort()).toEqual([201, 409]);
      const index = redemptions.findIndex(({ status }) => status === 201);
      expect(redemptions[index]!.body).toMatchObject({ amountCents: 2375, discountCents: 500, voucherCode: code });
      const replay = index === 0 ? requested : { ...requested, idempotencyKey: redemptions[index]!.body.idempotencyKey };
      expect((await query("post", path).send(replay)).status).toBe(200);
      expect((await query("get", vouchers + "/" + code)).status).toBe(404);
    } finally {
      await db.delete(retailRefunds).where(inArray(retailRefunds.saleId,
        db.select({ id: retailSales.id }).from(retailSales).where(eq(retailSales.locationId, locationId))));
      await db.delete(retailSales).where(eq(retailSales.locationId, locationId));
      await db.delete(posVouchers).where(eq(posVouchers.organizationId, orgId));
    }
  });

  it("adds tenant-private manual and walk-in appointments through the shared slot engine", async () => {
    const [location] = await db.select().from(locations).where(eq(locations.id, locationId));
    const [employee] = await db.select().from(employees).where(eq(employees.id, employeeId));
    const date = new Date(Date.now() + 7 * 86400000);
    date.setUTCDate(date.getUTCDate() + (8 - date.getUTCDay()) % 7);
    const day = date.toISOString().slice(0, 10);
    const calendar = orgPath("/booking-calendar");
    const availabilityBody = { locationId, date: day, items: [{ serviceId }], source: "manual" };
    const from = new Date(day + "T00:00:00Z").toISOString();
    const to = new Date(+new Date(from) + 86400000).toISOString();
    await db.update(employees).set({ workingHours: [{ weekday: 1, opens: "09:00", closes: "18:00" }] }).where(eq(employees.id, employeeId));
    try {
      expect((await authed("post", calendar + "/availability", outsider).send(availabilityBody)).status).toBe(403);
      expect((await authed("post", `/api/organizations/${otherOrg}/booking-calendar/availability`, outsider).send(availabilityBody)).status).toBe(404);
      expect((await request(app).post(`/api/businesses/${location!.slug}/availability`).send({ date: day, items: availabilityBody.items })).status).toBe(404);
      const ready = await authed("post", calendar + "/availability").send(availabilityBody);
      expect(ready.status).toBe(200);
      const first = ready.body.slots.find((slot: { employeeId: string }) => slot.employeeId === employeeId);
      const payload = { locationId, items: availabilityBody.items, employeeId, startsAt: first.startsAt,
        guestName: "Calendar-only guest", source: "manual", idempotencyKey: randomUUID() };
      const [created, replay] = await Promise.all([
        authed("post", calendar).send(payload), authed("post", calendar).send(payload),
      ]);
      expect([created.status, replay.status].sort()).toEqual([200, 201]);
      expect(created.body.id).toBe(replay.body.id);
      expect((await authed("post", calendar).send({ ...payload, idempotencyKey: randomUUID() })).status).toBe(409);
      expect((await authed("get", "/api/me/bookings")).body).toEqual([]);
      await db.update(services).set({ onlineBooking: true }).where(eq(services.id, serviceId));
      try {
        const publicSlots = await request(app).post(`/api/businesses/${location!.slug}/availability`)
          .send({ date: day, items: availabilityBody.items });
        expect(publicSlots.status).toBe(200);
        expect(publicSlots.body.slots.some((slot: { employeeId: string; startsAt: string }) =>
          slot.employeeId === employeeId && slot.startsAt === first.startsAt)).toBe(false);
      } finally {
        await db.update(services).set({ onlineBooking: false }).where(eq(services.id, serviceId));
      }
      expect((await authed("get", calendar).query({ from, to })).body).toEqual([
        expect.objectContaining({ id: created.body.id, customerName: "Calendar-only guest", source: "manual" }),
      ]);
      const movePath = `${calendar}/${created.body.id}`;
      const paymentPath = movePath + "/payments";
      const deposit = { idempotencyKey: randomUUID(), amountCents: 4000, method: "external_card", kind: "deposit" };
      expect((await authed("get", paymentPath, outsider)).status).toBe(403);
      expect((await authed("get", `/api/organizations/${otherOrg}/booking-calendar/${created.body.id}/payments`, outsider)).status).toBe(404);
      expect((await authed("post", paymentPath).send({ ...deposit, amountCents: 4000.5 })).status).toBe(400);
      expect((await authed("post", paymentPath).send({ ...deposit, kind: "settlement", amountCents: created.body.priceCents })).status).toBe(409);
      const rival = { ...deposit, idempotencyKey: randomUUID() };
      const deposits = await Promise.all([deposit, rival].map((entry) => authed("post", paymentPath).send(entry)));
      expect(deposits.map((entry) => entry.status).sort()).toEqual([201, 409]);
      const successfulDeposit = deposits[0]!.status === 201 ? deposit : rival;
      expect((await authed("post", paymentPath).send(successfulDeposit)).status).toBe(200);
      expect((await authed("post", paymentPath).send({ ...successfulDeposit, amountCents: 3999 })).status).toBe(409);
      const occupiedBefore = new Date(first.startsAt);
      const occupiedAfter = new Date(+occupiedBefore + 60 * 60 * 1000);
      const breaksPath = orgPath(`/staff-breaks/${employeeId}`);
      const clock = (value: Date) => new Intl.DateTimeFormat("sv-SE", { timeZone: location!.timezone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(value);
      expect((await authed("put", breaksPath).send([{ weekday: 1, begins: clock(occupiedBefore), ends: clock(occupiedAfter) }])).status).toBe(409);
      expect((await authed("get", breaksPath, outsider)).status).toBe(403);
      expect((await authed("put", breaksPath).send([{ weekday: 1, begins: "12:00", ends: "13:00" }])).status).toBe(200);
      const blockId = randomUUID();
      await pool.query(`insert into booking_blocks (id, location_id, employee_id, starts_at, ends_at, reason)
        values ($1, $2, $3, ($4::date + time '12:30') at time zone $5,
          ($4::date + time '13:30') at time zone $5, 'Capacity fixture')`, [blockId, locationId, employeeId, day, location!.timezone]);
      try {
        const capacity = await authed("get", orgPath("/analytics")).set("X-Forwarded-For", "192.0.2.75")
          .query({ from: day, to: day, locationId });
        expect(capacity.status).toBe(200);
        expect(capacity.body.locations).toEqual([expect.objectContaining({
          capacityMinutes: 450, occupiedMinutes: (Date.parse(first.endsAt) - Date.parse(first.startsAt)) / 60000,
        })]);
      } finally {
        await pool.query("delete from booking_blocks where id = $1", [blockId]);
      }
      const available = await authed("post", movePath + "/availability").send({ date: day });
      expect(available.status).toBe(200);
      expect(available.body.slots.some((entry: { startsAt: string }) => clock(new Date(entry.startsAt)) === "12:00")).toBe(false);
      const target = available.body.slots.find((entry: { employeeId: string; startsAt: string }) =>
        entry.employeeId === employeeId && entry.startsAt >= first.endsAt);
      const move = { employeeId, startsAt: target.startsAt, expectedEmployeeId: employeeId, expectedStartsAt: first.startsAt };
      expect((await authed("post", movePath + "/reschedule", outsider).send(move)).status).toBe(403);
      expect((await authed("post", movePath + "/reschedule").send(move)).status).toBe(200);
      expect((await authed("post", movePath + "/reschedule").send({ ...move, startsAt: first.startsAt })).status).toBe(409);
      expect((await authed("get", calendar).query({ from, to })).body[0].startsAt).toBe(target.startsAt);
      const crm = orgPath("/crm-customers");
      const customerFields = { name: "Private guest", email: "private@example.com", phone: "", contactPreference: "email", notes: "Internal preference", tags: ["repeat"] };
      const customer = await authed("post", crm).send(customerFields);
      expect(customer.status).toBe(201);
      const customerPath = crm + "/" + customer.body.id;
      expect((await authed("get", crm, outsider)).status).toBe(403);
      expect((await authed("get", `/api/organizations/${otherOrg}/crm-customers`, outsider).query({ q: "Private" })).body).toEqual([]);
      expect((await authed("get", crm).query({ q: "Private", tag: "repeat" })).body).toEqual([expect.objectContaining({ id: customer.body.id })]);
      expect((await authed("put", `/api/organizations/${otherOrg}/crm-customers/${customer.body.id}`, outsider)
        .send({ ...customerFields, revision: 0 })).status).toBe(404);
      expect((await authed("put", customerPath).send({ ...customerFields, revision: 0, notes: "Updated" })).status).toBe(200);
      expect((await authed("put", customerPath).send({ ...customerFields, revision: 0 })).status).toBe(409);
      const link = `${customerPath}/appointments/${created.body.id}`;
      expect((await authed("put", link)).status).toBe(204);
      expect((await authed("get", customerPath + "/appointments")).body.history).toEqual([
        expect.objectContaining({ bookingId: created.body.id, startsAt: target.startsAt }),
      ]);
      expect((await authed("get", crm).query({ minVisits: "1" })).body).toEqual([]);
      await db.update(reservations).set({ status: "completed" }).where(eq(reservations.id, created.body.id));
      const completedCapacity = await authed("get", orgPath("/analytics")).set("X-Forwarded-For", "192.0.2.75")
        .query({ from: day, to: day, locationId });
      expect(completedCapacity.body.locations).toEqual([expect.objectContaining({
        capacityMinutes: 480, occupiedMinutes: (Date.parse(first.endsAt) - Date.parse(first.startsAt)) / 60000,
      })]);
      const postCheckout = () => authed("post", paymentPath).set("X-Forwarded-For", "192.0.2.62");
      const settlement = { idempotencyKey: randomUUID(), method: "simulated_card", kind: "settlement", amountCents: created.body.priceCents - 4500, discountCents: 500, discountReason: "Courtesy adjustment" };
      expect((await postCheckout().send({ ...settlement, discountReason: " " })).status).toBe(400);
      expect((await postCheckout().send({ ...settlement, discountCents: 501 })).status).toBe(409);
      const settledResponses = await Promise.all([postCheckout().send(settlement), postCheckout().send(settlement)]);
      expect(settledResponses.map(({ status }) => status).sort()).toEqual([200, 201]);
      const settled = settledResponses[0]!;
      expect((await postCheckout().send({ ...settlement, discountReason: "Different reason" })).status).toBe(409);
      expect(settled.body.providerReference).toMatch(/^simulated:/);
      expect((await postCheckout().send({ ...settlement, idempotencyKey: randomUUID() })).status).toBe(409);
      expect((await authed("get", paymentPath)).body).toMatchObject({
        currency: "EUR", paidCents: created.body.priceCents - 500, discountCents: 500, outstandingCents: 0,
        entries: expect.arrayContaining([expect.objectContaining({ kind: "deposit", method: "external_card", providerReference: null }),
          expect.objectContaining({ kind: "settlement", method: "simulated_card" })]),
      });
      const receiptPath = paymentPath + "/" + settled.body.id + "/receipt";
      const refundPath = paymentPath + "/" + settled.body.id + "/refunds";
      const refund = { idempotencyKey: randomUUID(), amountCents: settlement.amountCents - 100, reason: "Service adjustment" };
      expect((await authed("get", receiptPath, outsider)).status).toBe(403);
      expect((await authed("post", refundPath, outsider).send(refund)).status).toBe(403);
      const competing = { ...refund, idempotencyKey: randomUUID() };
      const results = await Promise.all([refund, competing].map((value) => authed("post", refundPath).send(value)));
      expect(results.map(({ status }) => status).sort()).toEqual([201, 409]);
      const winner = results[0]!.status === 201 ? refund : competing;
      expect((await authed("post", refundPath).send(winner)).status).toBe(200);
      expect((await authed("post", refundPath).send({ ...winner, reason: "Changed reason" })).status).toBe(409);
      const receipt = await authed("get", receiptPath);
      expect(receipt.status).toBe(200);
      expect(receipt.headers["content-disposition"]).toContain("attachment");
      expect(receipt.text).toContain("Simulierte Kartenzahlung");
      expect(receipt.text).toContain("Rabatt 5,00");
      expect(receipt.text).toContain("Erstattung");
      expect((await authed("get", paymentPath)).body).toMatchObject({
        outstandingCents: 0, refundedCents: refund.amountCents, refunds: [expect.objectContaining({ reason: refund.reason })],
      });
      // Berlin's fall-back day has 25 hours. Count the payment on that local day
      // and the refund exactly at the next midnight on the following day.
      await db.update(appointmentPayments).set({ createdAt: new Date("2026-10-25T22:59:59Z") })
        .where(eq(appointmentPayments.id, settled.body.id));
      await db.update(appointmentRefunds).set({ createdAt: new Date("2026-10-25T23:00:00Z") })
        .where(eq(appointmentRefunds.paymentId, settled.body.id));
      const daily = (path: string, user = owner) => authed("get", path, user).set("X-Forwarded-For", "192.0.2.61");
      const transactions = orgPath("/locations/" + locationId + "/appointment-transactions");
      expect((await daily(transactions, outsider).query({ date: "2026-10-25" })).status).toBe(403);
      expect((await daily("/api/organizations/" + otherOrg + "/locations/" + locationId + "/appointment-transactions", outsider)
        .query({ date: "2026-10-25" })).status).toBe(404);
      expect((await daily(transactions).query({ date: "2026-02-30" })).status).toBe(400);
      const paymentDay = await daily(transactions).query({ date: "2026-10-25" });
      expect(paymentDay.status, JSON.stringify(paymentDay.body)).toBe(200);
      expect(paymentDay.body).toMatchObject({
        count: 1, timezone: "Europe/Berlin",
        totals: [{ method: "simulated_card", receivedCents: settlement.amountCents, refundedCents: 0, discountCents: 500 }],
        entries: [{ id: settled.body.id, bookingId: created.body.id, kind: "settlement", discountCents: 500 }],
      });
      const refundDay = await daily(transactions).query({ date: "2026-10-26" });
      expect(refundDay.body).toMatchObject({
        count: 1, totals: [{ method: "simulated_card", receivedCents: 0, refundedCents: refund.amountCents, discountCents: 0 }],
        entries: [{ paymentId: settled.body.id, kind: "refund" }],
      });
      const page = await daily(transactions).query({ date: "2026-10-26", page: 1 });
      expect(page.body).toMatchObject({ count: 1, entries: [], totals: refundDay.body.totals });
      expect((await authed("get", crm).query({ minVisits: "1" })).body).toEqual([
        expect.objectContaining({ id: customer.body.id, completedVisits: 1 }),
      ]);
      const source = await db.select().from(reservations).where(eq(reservations.id, created.body.id));
      const [voucherBooking] = await db.insert(reservations).values({
        ...source[0]!, id: randomUUID(), idempotencyKey: randomUUID(),
      }).returning();
      const voucherCode = "APPT500";
      const requestCheckout = (endpoint: string) => authed("post", endpoint).set("X-Forwarded-For", "192.0.2.62");
      expect((await requestCheckout(orgPath("/pos-vouchers")).send({ code: voucherCode, discountCents: 500 })).status).toBe(201);
      const checkout = requestCheckout(calendar + "/" + voucherBooking!.id + "/payments");
      const redeemed = await checkout.send({ voucherCode, idempotencyKey: randomUUID(), method: "cash",
        kind: "settlement", amountCents: voucherBooking!.priceCents - 500 });
      expect(redeemed.status).toBe(201);
      expect(redeemed.body).toMatchObject({ voucherCode, discountCents: 500, discountReason: "Gutschein " + voucherCode });
      expect((await authed("delete", link)).status).toBe(204);
      expect((await authed("get", customerPath + "/appointments")).body.history).toEqual([]);
      const pdf = Buffer.from("%PDF-1.7\n1 0 obj\n<<>>\nendobj\n%%EOF\n");
      const upload = (data: Buffer) => authed("post", customerPath + "/attachments")
        .set("Content-Type", "application/pdf").set("X-Attachment-Name", "private.pdf").send(data);
      expect((await upload(Buffer.from("not a PDF"))).status).toBe(400);
      const document = await upload(pdf);
      expect(document.status).toBe(201);
      const download = customerPath + "/attachments/" + document.body.id;
      const downloaded = await authed("get", download);
      expect(downloaded.status).toBe(200);
      expect(downloaded.headers["content-disposition"]).toContain("attachment");
      expect(downloaded.headers["content-length"]).toBe(String(pdf.length));
      expect((await authed("get", download, outsider)).status).toBe(403);
      expect((await authed("get", `/api/organizations/${otherOrg}/crm-customers/${customer.body.id}/attachments/${document.body.id}`, outsider)).status).toBe(404);
      expect((await authed("delete", download)).status).toBe(204);
      expect((await authed("get", download)).status).toBe(404);
      expect((await authed("put", breaksPath).send([])).status).toBe(200);
      expect((await authed("post", calendar + "/availability").send({ ...availabilityBody, source: "walk_in" })).status).toBe(400);
      vi.useFakeTimers({ toFake: ["Date"], now: +new Date(day + "T07:00:00Z") });
      try {
        const walkIn = await authed("post", calendar + "/availability").send({ ...availabilityBody, source: "walk_in" });
        expect(walkIn.status).toBe(200);
        const slot = walkIn.body.slots.find((entry: { employeeId: string; startsAt: string }) =>
          entry.employeeId === employeeId && entry.startsAt >= first.endsAt);
        const guest = await authed("post", calendar).send({ ...payload, source: "walk_in", startsAt: slot.startsAt,
          idempotencyKey: randomUUID(), guestName: "Walk-in guest" });
        expect(guest.status).toBe(201);
        expect((await authed("get", calendar).query({ from, to })).body).toEqual(expect.arrayContaining([
          expect.objectContaining({ id: guest.body.id, customerName: "Walk-in guest", source: "walk_in" }),
        ]));
      } finally { vi.useRealTimers(); }
    } finally {
      await db.delete(appointmentRefunds).where(inArray(appointmentRefunds.paymentId,
        db.select({ id: appointmentPayments.id }).from(appointmentPayments)
          .innerJoin(reservations, eq(reservations.id, appointmentPayments.bookingId)).where(eq(reservations.locationId, locationId))));
      await db.delete(appointmentPayments).where(inArray(appointmentPayments.bookingId,
        db.select({ id: reservations.id }).from(reservations).where(eq(reservations.locationId, locationId))));
      await db.delete(posVouchers).where(eq(posVouchers.organizationId, orgId));
      await db.delete(reservations).where(eq(reservations.locationId, locationId));
      await db.update(employees).set({ workingHours: employee!.workingHours }).where(eq(employees.id, employeeId));
    }
  });

  it("validates and persists gallery uploads with tenant and publication boundaries", async () => {
    const listing = (await authed("get", orgPath("/workspace"))).body.locations.find((entry: { id: string }) => entry.id === locationId);
    const manage = orgPath(`/locations/${locationId}/gallery`);
    const publicList = `/api/businesses/${listing.slug}/gallery`;
    const image = readFileSync(new URL("../../../../tests/fixtures/gallery-photo.png", import.meta.url));
    const tiny = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aB9sAAAAASUVORK5CYII=", "base64");
    const lookup = (path: string) => request(app).get(path).set("X-Forwarded-For", "192.0.2.85");
    const call = (method: "get" | "post" | "put" | "delete", path: string, user = owner) =>
      authed(method, path, user).set("X-Forwarded-For", "192.0.2.85");
    const upload = (bytes: Buffer, user = owner) => call("post", manage, user)
      .query({ alt: "Eingang" }).set("Content-Type", "image/png").send(bytes);
    expect((await upload(image, outsider)).status).toBe(403);
    const otherWorkspace = await authed("get", `/api/organizations/${otherOrg}/workspace`, outsider);
    const otherLocation = otherWorkspace.body.locations[0].id;
    const crossTenant = `/api/organizations/${otherOrg}/locations/${locationId}/gallery`;
    expect((await call("get", crossTenant, outsider)).status).toBe(404);
    expect((await upload(Buffer.from("not an image"))).status).toBe(400);
    expect((await upload(tiny)).status).toBe(400);
    expect((await upload(Buffer.alloc(3 * 1024 * 1024 + 1))).status).toBe(413);
    const created = await upload(image);
    expect(created.status).toBe(201);
    const photo = created.body;
    expect(photo).toEqual({ id: expect.any(String), alt: "Eingang" });
    expect((await call("get", manage)).body).toEqual([photo]);
    expect((await lookup(publicList)).body).toEqual([]);
    expect((await lookup(`/api/gallery/${photo.id}`)).status).toBe(404);
    const selection = manage + "/selection";
    expect((await call("put", selection).send({ photoIds: [photo.id] })).status).toBe(204);
    expect((await lookup(publicList)).body).toEqual([photo]);
    const placements = manage + "/assignments";
    const [product] = await db.insert(inventoryProducts).values({
      locationId, sku: "GALLERY-QA", name: "Gallery QA product", unitCents: 250,
    }).returning();
    const assign = (kind: "cover" | "service" | "product", targetId?: string) =>
      call("put", placements).send({ kind, photoId: photo.id, ...(targetId ? { targetId } : {}) });
    try {
      expect((await call("put", placements, outsider).send({ kind: "cover", photoId: photo.id })).status).toBe(403);
      expect((await call("put", `/api/organizations/${otherOrg}/locations/${otherLocation}/gallery/assignments`, outsider)
        .send({ kind: "cover", photoId: photo.id })).status).toBe(404);
      expect((await assign("service", randomUUID())).status).toBe(404);
      expect((await assign("cover")).status).toBe(204);
      expect((await assign("service", serviceId)).status).toBe(204);
      expect((await assign("product", product!.id)).status).toBe(204);
      const state = await call("get", placements);
      expect(state.body).toMatchObject({ coverPhotoId: photo.id, products: [{ id: product!.id, photoId: photo.id }] });
      expect(state.body.services).toContainEqual(expect.objectContaining({ id: serviceId, photoId: photo.id }));
      const detail = await lookup(`/api/businesses/${listing.slug}`);
      expect(detail.body).toMatchObject({ coverPhotoId: photo.id, coverPhotoAlt: "Eingang" });
      expect(detail.body.services).toContainEqual(expect.objectContaining({ id: serviceId, photoId: photo.id, photoAlt: "Eingang" }));
      expect(await lookup("/api/businesses").then((response) => response.body))
        .toContainEqual(expect.objectContaining({ id: locationId, coverPhotoId: photo.id }));

      const extra = [];
      for (let i = 0; i < 4; i++) {
        const uploaded = await upload(image);
        expect(uploaded.status).toBe(201);
        extra.push(uploaded.body);
      }
      expect((await call("put", selection).send({ photoIds: [photo.id, ...extra.map(({ id }) => id)] })).status).toBe(400);
      expect((await call("put", selection).send({ photoIds: [randomUUID()] })).status).toBe(404);
      expect((await call("put", selection, outsider).send({ photoIds: [photo.id] })).status).toBe(403);
      expect((await call("put", selection).send({ photoIds: [extra[0].id, photo.id] })).status).toBe(204);
      expect((await lookup(publicList)).body).toEqual([extra[0], photo]);
      const last = await Promise.all([upload(image), upload(image)]);
      expect(last.map(({ status }) => status).sort()).toEqual([201, 409]);

      const imagePath = `/api/gallery/${photo.id}`;
      const publicPhoto = await lookup(imagePath);
      expect(publicPhoto.status).toBe(200);
      expect(publicPhoto.headers["content-type"]).toBe("image/png");
      expect(publicPhoto.body).toEqual(image);
      expect((await call("delete", `/api/organizations/${otherOrg}/locations/${otherLocation}/gallery/${photo.id}`, outsider)).status).toBe(404);
      expect((await call("put", orgPath("/publication")).send({ locationId, published: false })).status).toBe(200);
      expect((await lookup(publicList)).status).toBe(404);
      expect((await lookup(imagePath)).status).toBe(404);
      expect((await call("get", `${manage}/${photo.id}`)).body).toEqual(image);
      expect((await call("put", orgPath("/publication")).send({ locationId, published: true })).status).toBe(200);
      expect((await call("delete", `${manage}/${photo.id}`)).status).toBe(204);
      expect((await lookup(imagePath)).status).toBe(404);
      const cleared = await call("get", placements);
      expect(cleared.body).toMatchObject({ coverPhotoId: null, products: [{ id: product!.id, photoId: null }] });
      expect(cleared.body.services).toContainEqual(expect.objectContaining({ id: serviceId, photoId: null }));
    } finally {
      await db.delete(inventoryProducts).where(eq(inventoryProducts.id, product!.id));
      await db.delete(galleryPhotos).where(eq(galleryPhotos.locationId, locationId));
    }
  });

  it("keeps favorites account-scoped, idempotent and limited to public locations", async () => {
    const list = "/api/me/favorites";
    const favorite = `${list}/${locationId}`;
    expect((await request(app).get(list)).status).toBe(401);
    const saves = await Promise.all([authed("put", favorite), authed("put", favorite)]);
    expect(saves.map((response) => response.status)).toEqual([204, 204]);
    expect((await authed("get", list)).body).toEqual([
      expect.objectContaining({ id: locationId, city: "Essen" }),
    ]);
    expect((await authed("get", list, outsider)).body).toEqual([]);
    expect((await authed("delete", favorite, outsider)).status).toBe(204);
    expect((await authed("get", list)).body).toHaveLength(1);
    expect((await authed("put", orgPath("/publication")).send({ locationId, published: false })).status).toBe(200);
    expect((await authed("get", list)).body).toEqual([]);
    expect((await authed("put", favorite, outsider)).status).toBe(404);
    expect((await authed("delete", favorite)).status).toBe(204);
    expect((await authed("delete", favorite)).status).toBe(204);
    expect((await authed("put", orgPath("/publication")).send({ locationId, published: true })).status).toBe(200);
    expect((await authed("get", list)).body).toEqual([]);
  });

  it("publishes only an active employee's explicit public name at their salon", async () => {
    const listing = (await authed("get", orgPath("/workspace"))).body.locations.find((entry: { id: string }) => entry.id === locationId);
    const profile = () => request(app).get(`/api/businesses/${listing.slug}`);
    expect((await profile()).body.staff).toEqual([]);
    const payload = { displayName: "Internal Staff Name", publicName: "  Alex  ", email: "private@example.com",
      phone: "1234", locationId, active: true, workingHours: [] };
    const created = await authed("post", orgPath("/employees")).send(payload);
    expect(created.status).toBe(201);
    const staffId = created.body.employees.find((entry: { publicName: string }) => entry.publicName === "Alex").id;
    expect((await profile()).body.staff).toEqual([{ id: staffId, name: "Alex" }]);
    const denied = await authed("put", orgPath(`/employees/${staffId}`), outsider).send({ ...payload, publicName: "" });
    expect(denied.status).toBe(403);
    expect((await profile()).body.staff).toEqual([{ id: staffId, name: "Alex" }]);
    expect((await authed("put", orgPath(`/employees/${staffId}`)).send({ ...payload, active: false })).status).toBe(200);
    expect((await profile()).body.staff).toEqual([]);
    expect((await authed("put", orgPath(`/employees/${staffId}`)).send({ ...payload, publicName: "" })).status).toBe(200);
    expect((await profile()).body.staff).toEqual([]);
  });
  it("creates staff with working-hour templates without granting account access implicitly", async () => {
    workerId = (await authed("get", "/api/me", worker)).body.id;
    const res = await authed("post", orgPath("/employees")).send({
      displayName: "Invited Worker", email: `${worker}@example.com`, phone: "", locationId, active: true,
      workingHours: [{ weekday: 1, opens: "10:00", closes: "16:00" }],
    });
    expect(res.status).toBe(201);
    expect(res.body.memberships).toHaveLength(1);
    expect(res.body.employees.find((entry: { email: string }) => entry.email === `${worker}@example.com`).workingHours).toHaveLength(1);
  });
  it("hashes invitation tokens and refuses the wrong verified recipient", async () => {
    const res = await authed("post", orgPath("/invitations")).send({ email: `${worker}@example.com`, role: "employee", locationId });
    expect(res.status).toBe(201);
    invitationToken = res.body.token;
    const [invite] = await db.select().from(staffInvitations).where(eq(staffInvitations.tokenHash, createHash("sha256").update(invitationToken).digest("hex")));
    expect(invite).toBeTruthy();
    expect(JSON.stringify(invite)).not.toContain(invitationToken);
    expect((await authed("post", "/api/invitations/accept", outsider).send({ token: invitationToken })).status).toBe(403);
  });
  it("atomically accepts a valid intended-recipient invitation only once", async () => {
    await authed("get", "/api/me", worker);
    await db.update(users).set({ accountDomain: null }).where(eq(users.externalIdentityId, worker));
    const results = await Promise.all([1, 2].map(() => authed("post", "/api/invitations/accept", worker).send({ token: invitationToken })));
    expect(results.map((r) => r.status).sort()).toEqual([200, 400]);
    const profile = await authed("get", "/api/me", worker);
    workerId = profile.body.id;
    const view = await authed("get", orgPath("/workspace"), worker);
    expect(view.status).toBe(200);
    expect(view.body.role).toBe("employee");
    expect(view.body.memberships).toEqual([]);
    expect(view.body.invitations).toEqual([]);
    expect(view.body.employees.every((employee: { userId: string }) => employee.userId === workerId)).toBe(true);
  });
  it("denies employee role escalation and revokes inactive membership access", async () => {
    const view = await authed("get", orgPath("/workspace"));
    const workerMembership = view.body.memberships.find((member: { userId: string }) => member.userId === workerId);
    expect((await authed("put", orgPath(`/members/${workerMembership.id}`), worker).send({ role: "manager", status: "active" })).status).toBe(403);
    const removed = await authed("put", orgPath(`/members/${workerMembership.id}`)).send({ role: "employee", status: "inactive" });
    expect(removed.status).toBe(200);
    expect((await authed("get", orgPath("/workspace"), worker)).status).toBe(403);
    expect((await db.select().from(auditEvents).where(and(eq(auditEvents.organizationId, orgId), eq(auditEvents.action, "membership.changed")))).length).toBeGreaterThan(0);
  });
  it("rejects expired invitations", async () => {
    const invite = await authed("post", orgPath("/invitations")).send({ email: `${worker}@example.com`, role: "employee", locationId });
    await db.update(staffInvitations).set({ expiresAt: new Date(0) }).where(eq(staffInvitations.tokenHash, createHash("sha256").update(invite.body.token).digest("hex")));
    expect((await authed("post", "/api/invitations/accept", worker).send({ token: invite.body.token })).status).toBe(400);
  });
  it("allows independent manager membership without allowing manager role grants or owner publication", async () => {
    const view = await authed("get", orgPath("/workspace"));
    const member = view.body.memberships.find((entry: { userId: string }) => entry.userId === workerId);
    expect((await authed("put", orgPath(`/members/${member.id}`)).send({ role: "manager", status: "active" })).status).toBe(200);
    expect((await authed("get", orgPath("/workspace"), worker)).body.role).toBe("manager");
    expect((await authed("put", orgPath(`/members/${member.id}`), worker).send({ role: "manager", status: "active" })).status).toBe(403);
    expect((await authed("post", orgPath("/invitations"), worker).send({ email: "another@example.com", role: "manager", locationId })).status).toBe(403);
    expect((await authed("put", orgPath("/publication"), worker).send({ locationId, published: false })).status).toBe(403);
    expect((await authed("get", "/api/admin/workspace", worker)).status).toBe(403);
    const service = view.body.services.find((entry: { id: string }) => entry.id === serviceId);
    const { id: _id, archived: _archived, ...data } = service;
    expect((await authed("put", orgPath(`/services/${serviceId}`), worker).send(data)).status).toBe(200);
    expect((await authed("get", `/api/organizations/${otherOrg}/workspace`, worker)).status).toBe(403);
  });
  it("keeps unpublished services out of discovery despite valid tenant data", async () => {
    const service = (await authed("get", orgPath("/workspace"))).body.services[0];
    const { id: _id, archived: _archived, variants: _variants, ...data } = service;
    const res = await authed("post", orgPath("/services")).send({ ...data, name: "Private Draft Treatment", published: false, variants: [] });
    expect(res.status).toBe(201);
    const publicView = await request(app).get(`/api/businesses/${res.body.locations[0].slug}`);
    expect(publicView.body.services.some((item: { name: string }) => item.name === "Private Draft Treatment")).toBe(false);
    expect((await request(app).get("/api/businesses").query({ q: "Private Draft Treatment" })).body).toEqual([]);
  });
  it("soft-archives services without losing stable references or exposing them publicly", async () => {
    expect((await authed("delete", orgPath(`/services/${serviceId}`))).status).toBe(200);
    const [service] = await db.select().from(services).where(eq(services.id, serviceId));
    expect(service?.archived).toBe(true);
    expect(service?.published).toBe(false);
    const view = await authed("get", orgPath("/workspace"));
    expect((await request(app).get(`/api/businesses/${view.body.locations[0].slug}`)).body.services).toEqual([]);
  });
  it("isolates payment references and provides export/deletion workflow without raw card data", async () => {
    expect((await authed("post", "/api/me/payment-methods").send({ cardNumber: "not-a-real-card", cvv: "not-a-cvv" })).status).toBe(404);
    await db.insert(paymentReferences).values({ userId: ownerId, provider: "test-unconfigured", providerCustomerId: "opaque-test-reference" });
    expect((await authed("get", "/api/me/payment-methods")).body).toHaveLength(1);
    expect((await authed("get", "/api/me/payment-methods", outsider)).body).toEqual([]);
    const exported = await authed("get", "/api/me/export");
    expect(exported.body.profile.id).toBe(ownerId);
    expect(exported.body.organizations.some((org: { id: string }) => org.id === otherOrg)).toBe(false);
    expect((await authed("post", "/api/me/deletion-requests")).status).toBe(200);
    expect((await authed("get", "/api/me")).body.deletionRequested).toBe(true);
    const columns = await pool.query("select column_name from information_schema.columns where table_name='payment_provider_references'");
    expect(columns.rows.map((row: { column_name: string }) => row.column_name)).not.toContain("card_number");
    expect(columns.rows.map((row: { column_name: string }) => row.column_name)).not.toContain("cvv");
  });
  it("activates a paid club invitation once after the matching signed Connect event", async () => {
    const buyerIdentity = "qa-club-buyer-" + suffix;
    const [buyer] = await db.insert(users).values({ externalIdentityId: buyerIdentity, accountDomain: "consumer",
      email: buyerIdentity + "@example.com", emailVerified: true }).returning();
    expect(buyer).toBeDefined();
    const [club] = await db.insert(customerClubs).values({ organizationId: orgId, name: "QA Club Pass", badgeLabel: "QA Paid" }).returning();
    const offer = { cents: 1599, days: 30, sellerName: "QA Studio", sellerAddress: "Teststr. 1, 45127 Essen",
      sellerEmail: "club@example.invalid", benefits: "Badge" };
    await db.insert(customerClubMemberships).values({ clubId: club!.id, userId: buyer!.id, state: "invited", passOffer: offer });
    vi.stubEnv("BEAUTYHUB_STRIPE_TEST_CLUB_PASSES", "1");
    vi.stubEnv("RENDER", "");
    vi.stubEnv("BEAUTYHUB_STRIPE_TEST_SECRET_KEY", "sk_test_bookity_fixture");
    vi.stubEnv("BEAUTYHUB_STRIPE_TEST_PUBLISHABLE_KEY", "pk_test_bookity_fixture");
    vi.stubEnv("BEAUTYHUB_STRIPE_TEST_WEBHOOK_SECRET", "whsec_application_fixture");
    vi.stubEnv("BEAUTYHUB_STRIPE_TEST_APP_URL", "http://localhost:18194");
    const secret = "whsec_connect_fixture";
    vi.stubEnv("BEAUTYHUB_STRIPE_TEST_CONNECT_WEBHOOK_SECRET", secret);
    const getBadge = () => authed("get", "/api/me/badges", buyerIdentity);
    const ip = { "X-Forwarded-For": "192.0.2.89" };
    const sessionId = "cs_test_ClubFixture";
    let paymentId = "";
    const checkout = vi.fn(async (_url: string, options: RequestInit) => {
      expect(new Headers(options.headers).get("Stripe-Account")).toBe("acct_ClubQA");
      const data = new URLSearchParams(String(options.body));
      expect(data.get("line_items[0][price_data][unit_amount]")).toBe("1599");
      paymentId = data.get("metadata[bookity_club_pass]")!;
      return Response.json({ id: sessionId, livemode: false, mode: "payment", status: "open", payment_status: "unpaid",
        amount_total: 1599, currency: "eur", url: "https://checkout.stripe.com/qa", metadata: { bookity_club_pass: paymentId } });
    });
    vi.stubGlobal("fetch", vi.fn(async (url: string, options: RequestInit) => {
      if (url === "https://api.stripe.com/v2/core/accounts") {
        expect(JSON.parse(String(options.body))).toMatchObject({
          identity: { country: "DE" },
          configuration: { merchant: { capabilities: { card_payments: { requested: true } } } },
        });
        return Response.json({ id: "acct_ClubQA", livemode: false });
      }
      if (url === "https://api.stripe.com/v1/accounts/acct_ClubQA")
        return Response.json({ id: "acct_ClubQA", country: "DE", charges_enabled: true, payouts_enabled: true });
      if (url === "https://api.stripe.com/v2/core/account_links") {
        expect(JSON.parse(String(options.body))).toMatchObject({ account: "acct_ClubQA" });
        return Response.json({ livemode: false, url: "https://connect.stripe.com/qa" });
      }
      return checkout(url, options);
    }));
    const webhook = (account: string, amount: number, signingKey = secret) => {
      const body = JSON.stringify({ livemode: false, type: "checkout.session.completed", account,
        data: { object: { id: sessionId, livemode: false, mode: "payment", status: "complete", payment_status: "paid",
          amount_total: amount, currency: "eur", metadata: { bookity_club_pass: paymentId } } } });
      const time = Math.floor(Date.now() / 1000);
      const signature = createHmac("sha256", signingKey).update(time + "." + body).digest("hex");
      return request(app).post("/api/webhooks/stripe-test-club-passes").set(ip).set("Content-Type", "application/json")
        .set("Stripe-Signature", "t=" + time + ",v1=" + signature).send(body);
    };
    try {
      const onboarding = await authed("post", orgPath("/club-passes/connect"));
      expect(onboarding.status).toBe(200);
      expect(onboarding.body.url).toBe("https://connect.stripe.com/qa");
      expect((await authed("get", orgPath("/club-passes"))).body).toMatchObject({ connected: true, ready: true });
      expect((await authed("put", "/api/me/clubs/" + club!.id, buyerIdentity).set(ip).send({ action: "accept" })).status).toBe(409);
      const start = () => authed("post", "/api/me/club-passes/" + club!.id + "/checkout", buyerIdentity).set(ip)
        .send({ expectedCents: 1599, expectedDays: 30 });
      expect((await start()).body.url).toBe("https://checkout.stripe.com/qa");
      expect((await start()).body.url).toBe("https://checkout.stripe.com/qa");
      expect(checkout).toHaveBeenCalledTimes(1);
      expect((await webhook("acct_ClubQA", 1599, "wrong")).status).toBe(400);
      expect((await webhook("acct_Foreign", 1599)).status).toBe(204);
      expect((await webhook("acct_ClubQA", 1)).status).toBe(409);
      expect((await getBadge()).body).not.toContainEqual(expect.objectContaining({ clubId: club!.id }));
      expect((await Promise.all([webhook("acct_ClubQA", 1599), webhook("acct_ClubQA", 1599)])).map(({ status }) => status)).toEqual([204, 204]);
      expect((await getBadge()).body).toContainEqual(expect.objectContaining({ clubId: club!.id, kind: "club" }));
      const [paid] = await db.select().from(clubPassPayments).where(eq(clubPassPayments.id, paymentId));
      expect(paid?.state).toBe("paid");
      const [membership] = await db.select().from(customerClubMemberships).where(eq(customerClubMemberships.clubId, club!.id));
      expect(+membership!.expiresAt! - +paid!.paidAt!).toBe(30 * 86400000);
      expect(await db.select().from(auditEvents).where(and(eq(auditEvents.action, "customer.club.pass_paid"),
        eq(auditEvents.targetId, paymentId)))).toHaveLength(1);
    } finally {
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
      await db.delete(auditEvents).where(eq(auditEvents.targetId, paymentId));
      await db.delete(clubPassPayments).where(eq(clubPassPayments.clubId, club!.id));
      await db.delete(customerClubs).where(eq(customerClubs.id, club!.id));
      await db.delete(clubConnectAccounts).where(eq(clubConnectAccounts.organizationId, orgId));
      await db.delete(users).where(eq(users.externalIdentityId, buyerIdentity));
    }
  });

  it("publishes only administrator-assigned homepage photos and clears placements on deletion", async () => {
    const path = "/api/admin/homepage-gallery";
    const publicPath = "/api/marketplace/homepage-images";
    const call = (method: "get" | "post" | "put" | "delete", route = path, actor = worker) =>
      authed(method, route, actor).set("X-Forwarded-For", "192.0.2.87");
    const read = (route: string) => request(app).get(route).set("X-Forwarded-For", "192.0.2.87");
    const photo = readFileSync(new URL("../../../../tests/fixtures/gallery-photo.png", import.meta.url));
    expect((await read(path)).status).toBe(401);
    expect((await call("get", path, owner)).status).toBe(403);
    await db.update(users).set({ isPlatformAdmin: true }).where(eq(users.id, workerId));
    let photoId: string | undefined;
    try {
      const uploaded = await call("post").query({ alt: "Homepage QA" }).set("Content-Type", "image/png").send(photo);
      expect(uploaded.status).toBe(201);
      photoId = uploaded.body.id;
      expect((await read(publicPath + "/" + photoId)).status).toBe(404);
      expect((await call("get", path + "/" + photoId)).status).toBe(200);
      expect((await call("put", path + "/placements/category:missing").send({ photoId })).status).toBe(404);
      for (const target of ["hero", "category:friseur"]) {
        expect((await call("put", path + "/placements/" + target).send({ photoId })).status).toBe(204);
      }
      expect((await read(publicPath)).body).toEqual(expect.arrayContaining([
        { target: "hero", id: photoId, alt: "Homepage QA" },
        { target: "category:friseur", id: photoId, alt: "Homepage QA" },
      ]));
      expect((await read(publicPath + "/" + photoId)).body).toEqual(photo);
      expect((await call("delete", path + "/" + photoId)).status).toBe(204);
      expect((await read(publicPath)).body).toEqual([{ target: "hero-slide", id: "main", alt: "Bookity-Hauptbild", durationSeconds: 6 }]);
      expect((await read(publicPath + "/" + photoId)).status).toBe(404);
      photoId = undefined;
    } finally {
      if (photoId) await call("delete", path + "/" + photoId);
      await db.update(users).set({ isPlatformAdmin: false }).where(eq(users.id, workerId));
    }
  });

  it("allows only platform administrators to publish and revert the palette", async () => {
    const publicPath = "/api/marketplace/appearance";
    const adminPath = "/api/admin/appearance";
    const headers = { "X-Forwarded-For": "192.0.2.88" };
    const read = () => request(app).get(publicPath).set(headers);
    const write = (actor = worker) => authed("put", adminPath, actor).set(headers);
    expect((await read()).body).toEqual({ palette: "classic" });
    expect((await request(app).put(adminPath).set(headers).send({ expected: "classic", palette: "cobalt" })).status).toBe(401);
    expect((await write(owner).send({ expected: "classic", palette: "cobalt" })).status).toBe(403);
    expect((await write(consumer).send({ expected: "classic", palette: "cobalt" })).status).toBe(403);
    await db.update(users).set({ isPlatformAdmin: true }).where(eq(users.id, workerId));
    try {
      expect((await write().send({ expected: "classic", palette: "invalid" })).status).toBe(400);
      expect((await write().send({ expected: "classic", palette: "cobalt" })).body).toEqual({ palette: "cobalt" });
      expect((await read()).body).toEqual({ palette: "cobalt" });
      expect((await write().send({ expected: "classic", palette: "classic" })).status).toBe(409);
      expect((await write().send({ expected: "cobalt", palette: "classic" })).status).toBe(200);
      expect((await read()).body).toEqual({ palette: "classic" });
    } finally {
      await db.update(platformSettings).set({ palette: "classic" });
      await db.update(users).set({ isPlatformAdmin: false }).where(eq(users.id, workerId));
    }
  });

  it("denies platform endpoints to guests, consumers and business owners", async () => {
    const headers = { "X-Forwarded-For": "192.0.2.82" };
    for (const path of ["/api/admin/platform-analytics", "/api/admin/customers", "/api/admin/platform-settings"]) {
      expect((await request(app).get(path).set(headers)).status).toBe(401);
      expect((await authed("get", path, consumer).set(headers)).status).toBe(403);
      expect((await authed("get", path, owner).set(headers)).status).toBe(403);
    }
    expect((await authed("put", "/api/admin/platform-settings", consumer).set(headers).send({})).status).toBe(403);
    expect((await authed("put", "/api/admin/platform-settings", owner).set(headers).send({})).status).toBe(403);
  });
  it("grants a business plan once without a billing event or reducing an active higher plan", async () => {
    const [original] = await db.select().from(saasSubscriptions).where(eq(saasSubscriptions.organizationId, orgId));
    const [organization] = await db.select().from(organizations).where(eq(organizations.id, orgId));
    const auditId = randomUUID();
    const path = "/api/admin/businesses/" + orgId + "/plan-grants/";
    const grant = (actor: string, requestId: string, planCode: string, applyPlanRules = false) => authed("put", path + requestId, actor)
      .set("X-Forwarded-For", "192.0.2.178").send({ planCode, days: 30, applyPlanRules });
    const targetId = orgId + "/" + auditId;
    const transitionId = randomUUID();
    await db.update(organizations).set({ keepsLegacyFeatures: true }).where(eq(organizations.id, orgId));
    await db.update(users).set({ isPlatformAdmin: true }).where(eq(users.id, workerId));
    try {
      expect((await grant(owner, auditId, "enterprise")).status).toBe(403);
      const billed = await db.select().from(saasChanges).where(eq(saasChanges.organizationId, orgId));
      expect((await Promise.all([grant(worker, auditId, "enterprise"), grant(worker, auditId, "enterprise")]))
        .map(({ status }) => status)).toEqual([204, 204]);
      expect((await grant(worker, randomUUID(), "starter")).status).toBe(409);
      const [active] = await db.select().from(saasSubscriptions).where(eq(saasSubscriptions.organizationId, orgId));
      expect(active).toMatchObject({ planCode: "enterprise", state: "active" });
      expect(await db.select().from(saasChanges).where(eq(saasChanges.organizationId, orgId))).toEqual(billed);
      expect(await db.select().from(auditEvents).where(eq(auditEvents.targetId, targetId))).toHaveLength(1);
      expect((await db.select().from(organizations).where(eq(organizations.id, orgId)))[0]?.keepsLegacyFeatures)
        .toBe(true);
      expect((await grant(worker, transitionId, "enterprise", true)).status).toBe(204);
      expect((await db.select().from(organizations).where(eq(organizations.id, orgId)))[0]?.keepsLegacyFeatures).toBe(false);
    } finally {
      await db.update(organizations).set({ keepsLegacyFeatures: organization?.keepsLegacyFeatures ?? false }).where(eq(organizations.id, orgId));
      await db.update(users).set({ isPlatformAdmin: false }).where(eq(users.id, workerId));
      if (original) await db.update(saasSubscriptions).set(original).where(eq(saasSubscriptions.organizationId, orgId));
      else await db.delete(saasSubscriptions).where(eq(saasSubscriptions.organizationId, orgId));
      await db.delete(auditEvents).where(inArray(auditEvents.targetId, [targetId, orgId + "/" + transitionId]));
    }
  });

  it("verifies company evidence and reserves a trial once across concurrent applications", async () => {
    const ids = Array.from({ length: 7 }, () => randomUUID());
    const path = (id: string) => "/api/admin/business-applications/" + id + "/company-trial-evidence";
    const payload = {
      evidence: { type: "name_address", legalForm: "sole", fullNames: ["Registered Test Person"] },
      history: "unknown", confirmed: true,
    };
    vi.stubEnv("BEAUTYHUB_COMPANY_TRIAL_HMAC_KEY", "");
    vi.stubEnv("BEAUTYHUB_ENFORCE_COMPANY_TRIALS", "1");
    await db.update(users).set({ isPlatformAdmin: true }).where(eq(users.id, workerId));
    try {
      await db.insert(businessApplications).values(ids.map((id) => ({
        id, status: "submitted" as const, businessName: "Verified company fixture", city: "Berlin",
        ownerName: "Registered Test Person", contactEmail: "company-review@example.invalid", teamSize: "1",
        initial: { postalCode: "10115", country: "DE", categoryIds: [categoryId] },
        details: { legalName: "Verified company fixture", legalForm: "Einzelunternehmen", representative: "Registered Test Person", street: "Fixture Street", houseNumber: "9", postalCode: "10115", city: "Berlin" },
      })));
      expect((await authed("put", path(ids[0]!), consumer).send(payload)).status).toBe(403);
      await expect(db.transaction((tx) => assertCompanyTrialAvailable(tx, ids[2]!))).rejects.toMatchObject({ code: "COMPANY_TRIAL_REVIEW_REQUIRED" });
      const [unknown, parallel] = await Promise.all(ids.slice(0, 2).map((id) => authed("put", path(id), worker).send(payload)));
      expect(parallel.status).toBe(200);
      expect(parallel.body.companyId).toBe(unknown.body.companyId);
      vi.stubEnv("BEAUTYHUB_COMPANY_TRIAL_HMAC_KEY", "12".repeat(32));
      const mismatch = await authed("put", path(ids[0]!), worker).send(payload);
      expect(mismatch.status).toBe(503);
      expect(mismatch.text).not.toContain("12".repeat(32));
      vi.stubEnv("BEAUTYHUB_COMPANY_TRIAL_HMAC_KEY", "");
      expect(unknown.status).toBe(200);
      expect(unknown.body).toMatchObject({ historyReviewed: false, trialUsed: false });
      await expect(db.transaction((tx) => assertCompanyTrialAvailable(tx, ids[0]!))).rejects.toMatchObject({ code: "COMPANY_TRIAL_REVIEW_REQUIRED" });

      const verified = await authed("put", path(ids[0]!), worker).send({ ...payload, history: "unused" });
      const same = await authed("put", path(ids[1]!), worker).send({ ...payload,
        evidence: { ...payload.evidence, fullNames: ["  REGISTERED  Test Person  "] } });
      expect(verified.body).toMatchObject({ companyId: unknown.body.companyId, historyReviewed: true, trialUsed: false });
      expect(same.body).toMatchObject(verified.body);
      expect(verified.text).not.toContain("Registered Test Person");

      await expect(db.transaction(async (tx) => {
        await assertCompanyTrialAvailable(tx, ids[0]!);
        throw new Error("test rollback");
      })).rejects.toThrow("test rollback");
      const attempts = await Promise.allSettled(ids.slice(0, 2).map((id) => db.transaction((tx) => assertCompanyTrialAvailable(tx, id))));
      expect(attempts.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
      expect(attempts).toContainEqual({ status: "rejected", reason: expect.objectContaining({ code: "COMPANY_TRIAL_ALREADY_USED" }) });
      const after = await authed("put", path(ids[1]!), worker).send({ ...payload, history: "unused" });
      expect(after.body).toMatchObject({ trialUsed: true });

      const historical = { ...payload, evidence: { ...payload.evidence, fullNames: ["Historical Fixture Person"] } };
      expect((await authed("put", path(ids[3]!), worker).send(historical)).body).toMatchObject({ historyReviewed: false });
      await db.update(businessApplications).set({ organizationId: orgId, status: "approved" }).where(eq(businessApplications.id, ids[3]!));
      const requestId = randomUUID();
      await db.insert(saasChanges).values({ organizationId: orgId, requestId, planCode: "professional", action: "trial",
        amountCents: 0, periodEndsAt: new Date("2025-01-15T00:00:00Z") });
      try {
        const automatic = await authed("put", path(ids[4]!), worker).send(historical);
        expect(automatic.status).toBe(200);
        expect(automatic.body).toMatchObject({ historyReviewed: true, trialUsed: true });
        await expect(db.transaction((tx) => assertCompanyTrialAvailable(tx, ids[4]!))).rejects.toMatchObject({ code: "COMPANY_TRIAL_ALREADY_USED" });
      } finally {
        await db.delete(saasChanges).where(eq(saasChanges.requestId, requestId));
      }

      await db.delete(businessApplications).where(eq(businessApplications.id, ids[3]!));
      const demo = { ...payload, evidence: { ...payload.evidence, fullNames: ["Historical Demo Person"] } };
      expect((await authed("put", path(ids[5]!), worker).send(demo)).body).toMatchObject({ historyReviewed: false });
      await db.update(businessApplications).set({ organizationId: orgId, status: "approved" }).where(eq(businessApplications.id, ids[5]!));
      const [staff] = await db.insert(platformStaff).values({ providerId: "trial-history-" + ids[5], displayName: "Trial history fixture" }).returning();
      try {
        await db.insert(platformBusinessAudit).values({ organizationId: orgId, staffId: staff!.id, action: "demo_granted",
          demoEndsAt: new Date("2025-01-15T00:00:00Z"), demoPlanCode: "business_pro" });
        const automatic = await authed("put", path(ids[6]!), worker).send(demo);
        expect(automatic.status).toBe(200);
        expect(automatic.body).toMatchObject({ historyReviewed: true, trialUsed: true });
      } finally {
        await db.delete(platformBusinessAudit).where(eq(platformBusinessAudit.staffId, staff!.id));
        await db.delete(platformStaff).where(eq(platformStaff.id, staff!.id));
      }
    } finally {
      const ownedVerifications = await db.select({ id: companyTrialVerifications.companyId }).from(companyTrialVerifications)
        .where(inArray(companyTrialVerifications.applicationId, ids));
      await db.delete(businessApplications).where(inArray(businessApplications.id, ids));
      if (ownedVerifications.length) await db.delete(companyTrialIdentities).where(inArray(companyTrialIdentities.id, ownedVerifications.map(({ id }) => id)));
      await db.update(users).set({ isPlatformAdmin: false }).where(eq(users.id, workerId));
      vi.unstubAllEnvs();
    }
  });


  it("previews company trials without exposing evidence or writing company data", async () => {
    const endpoint = "/api/admin/company-trial-preview";
    const seen = "00000000-0000-4000-8000-000000000001";
    const missing = "00000000-0000-4000-8000-000000000002";
    const companyIds = [seen, missing];
    const unknown = "qa-trial-preview-unknown-" + suffix;
    const call = (actor: string) => authed("get", endpoint, actor);

    expect((await request(app).get(endpoint)).status).toBe(401);
    expect((await call(unknown)).status).toBe(401);
    expect(await db.select().from(users).where(eq(users.externalIdentityId, unknown))).toEqual([]);
    expect((await call(consumer)).status).toBe(403);
    expect((await call(owner)).status).toBe(403);

    await db.insert(organizations).values([{ id: seen, name: "Trial preview fixture" }, { id: missing, name: "No-history fixture" }]);
    await db.update(users).set({ isPlatformAdmin: true }).where(eq(users.id, workerId));
    try {
      const trial = { organizationId: seen, requestId: randomUUID(), planCode: "professional", action: "trial", amountCents: 0, periodEndsAt: new Date("2025-01-15T00:00:00Z") } as const;
      await db.insert(saasChanges).values(trial);
      const [application] = await db.insert(businessApplications).values({
        organizationId: seen, status: "approved", businessName: "Trial preview fixture", city: "Berlin",
        ownerName: "Private Fixture", contactEmail: "trial-preview@example.invalid", teamSize: "1",
        initial: { postalCode: "10115", country: "DE", categoryIds: [categoryId] },
        details: { legalName: "Private Fixture", legalForm: "GbR", representative: "Private Fixture", street: "Private Street", houseNumber: "1", postalCode: "10115", city: "Berlin" },
      }).returning();
      const response = await call(worker);
      expect(response.status).toBe(200);
      expect(response.headers["cache-control"]).toBe("no-store");
      expect(response.body.companies).toEqual(expect.arrayContaining([
        expect.objectContaining({ organizationId: seen, applicationId: application!.id, trialCount: 1, identityEvidence: "name_address_declared", reviewReasons: ["identity_unverified"] }),
        expect.objectContaining({ organizationId: missing, trialCount: 0, identityEvidence: "no_suitable_evidence", reviewReasons: ["identity_unverified", "trial_history_missing"] }),
      ]));
      expect(response.text).not.toMatch(/Private Fixture|Private Street|trial-preview@example/);
      expect((await call(worker).query({ after: "invalid" })).status).toBe(400);
      expect(await db.select().from(saasChanges).where(inArray(saasChanges.organizationId, companyIds))).toEqual([expect.objectContaining(trial)]);
      expect((await db.select().from(businessApplications).where(eq(businessApplications.id, application!.id)))[0]).toEqual(application);
      expect(await db.select().from(saasSubscriptions).where(inArray(saasSubscriptions.organizationId, companyIds))).toEqual([]);
    } finally {
      await db.update(users).set({ isPlatformAdmin: false }).where(eq(users.id, workerId));
      await db.delete(businessApplications).where(eq(businessApplications.organizationId, seen));
      await db.delete(organizations).where(inArray(organizations.id, companyIds));
    }
  });


  it("limits the demo and filters internal CSV exports without changing the subscription", async () => {
    const ids = [randomUUID(), randomUUID()];
    const applicationId = randomUUID();
    const [reviewer, billing] = await db.insert(platformStaff).values([
      { providerId: "ops-demo-" + applicationId, roles: ["onboarding"], displayName: "Demo reviewer" },
      { providerId: "ops-billing-" + applicationId, roles: ["billing"], displayName: "Billing reviewer" },
    ]).returning();
    const endpoint = "/api/ops/businesses";
    try {
      await db.insert(organizations).values([
        { id: ids[0]!, name: "=Demo CSV Fixture" },
        { id: ids[1]!, name: "Pending CSV Fixture", firstPaymentPending: true },
      ]);
      const subscription = { organizationId: ids[0]!, planCode: "starter", state: "active", periodEndsAt: new Date(Date.now() + 86400000), cancelAtPeriodEnd: false, pendingPlanCode: null } as const;
      await db.insert(saasSubscriptions).values(subscription);
      await db.insert(businessApplications).values({ id: applicationId, organizationId: ids[1]!, businessName: "Pending CSV Fixture", city: "Berlin",
        ownerName: "QA", contactEmail: "fixture@example.invalid", teamSize: "1", status: "approved",
        initial: { country: "DE", postalCode: "10115", categoryIds: [categoryId] } });
      await db.insert(businessApplicationPayments).values({ applicationId, planCode: "professional", amountCents: 3999, method: "card", status: "processing" });
      expect((await request(app).get(endpoint)).status).toBe(401);
      expect((await authed("get", endpoint, consumer)).status).toBe(403);
      expect((await authed("get", endpoint + "/export", reviewer!.providerId)).status).toBe(403);
      const grant = (actor: string, company: string, id: string) => authed("put", endpoint + "/" + company + "/demo/" + id, actor).send({});
      expect((await grant(billing!.providerId, ids[0]!, randomUUID())).status).toBe(403);
      expect((await grant(reviewer!.providerId, ids[1]!, randomUUID())).status).toBe(409);
      const requestId = randomUUID();
      const start = Date.now();
      const first = await grant(reviewer!.providerId, ids[0]!, requestId);
      expect(first.status).toBe(200);
      expect(+new Date(first.body.expiresAt)).toBeGreaterThanOrEqual(start + 14 * 86400000);
      expect((await grant(reviewer!.providerId, ids[0]!, requestId)).body).toEqual(first.body);
      expect((await grant(reviewer!.providerId, ids[0]!, randomUUID())).status).toBe(409);
      expect((await loadSaasEntitlements(ids[0]!)).advancedExports).toBe("included");
      expect((await db.select().from(saasSubscriptions).where(eq(saasSubscriptions.organizationId, ids[0]!)))[0]).toEqual(subscription);
      expect(await db.select().from(saasChanges).where(eq(saasChanges.organizationId, ids[0]!))).toEqual([]);
      const active = await authed("get", endpoint, billing!.providerId).query({ plan: "demo", payment: "unknown", search: "CSV Fixture" });
      expect(active.body.rows).toMatchObject([{ id: ids[0], demoActive: true, plan: "starter", payment: "unknown" }]);
      const pending = await authed("get", endpoint, billing!.providerId).query({ payment: "processing", search: "CSV Fixture" });
      expect(pending.body.rows).toMatchObject([{ id: ids[1], payment: "processing" }]);
      const csv = await authed("get", endpoint + "/export", billing!.providerId).query({ plan: "demo", search: "CSV Fixture" });
      expect(csv.status).toBe(200);
      expect(csv.headers["content-disposition"]).toContain("bookity-betriebe.csv");
      expect(csv.text).toContain("'=Demo CSV Fixture");
      expect(csv.text).not.toContain("Pending CSV Fixture");
      const audit = await db.select().from(platformBusinessAudit).where(inArray(platformBusinessAudit.staffId, [reviewer!.id, billing!.id]));
      expect(audit).toHaveLength(2);
      expect(audit).toEqual(expect.arrayContaining([expect.objectContaining({ action: "csv_export", rowCount: 1 })]));
      await db.update(organizations).set({ demoAccessEndsAt: new Date(0) }).where(eq(organizations.id, ids[0]!));
      expect((await loadSaasEntitlements(ids[0]!)).advancedExports).toBe("upgrade");
      expect((await authed("get", endpoint, billing!.providerId).query({ plan: "demo", search: "CSV Fixture" })).body.rows).toEqual([]);
    } finally {
      await db.delete(platformBusinessAudit).where(inArray(platformBusinessAudit.staffId, [reviewer!.id, billing!.id]));
      await db.delete(businessApplications).where(eq(businessApplications.id, applicationId));
      await db.delete(organizations).where(inArray(organizations.id, ids));
      await db.delete(platformStaff).where(inArray(platformStaff.id, [reviewer!.id, billing!.id]));
    }
  });


  it("uses documented invoice due dates for the 7- and 30-day payment signals", async () => {
    const id = randomUUID();
    const [billing, reviewer] = await db.insert(platformStaff).values([
      { providerId: "invoice-billing-" + id, displayName: "Billing", roles: ["billing"] },
      { providerId: "invoice-review-" + id, displayName: "Reviewer", roles: ["onboarding"] },
    ]).returning();
    const endpoint = "/api/ops/businesses";
    const invoicePath = endpoint + "/" + id + "/invoices";
    const get = () => authed("get", endpoint, billing!.providerId).query({ search: id });
    try {
      await db.insert(organizations).values({ id, name: "Invoice fixture " + id });
      await db.insert(memberships).values({ organizationId: id, userId: ownerId, role: "owner" });
      expect((await get()).body.rows[0]).toMatchObject({ paymentSignal: "unknown", dueOn: null, daysOverdue: null });
      const oldest: string[] = [];
      for (const [days, signal] of [[6, "normal"], [7, "orange"], [29, "orange"], [30, "red"]] as const) {
        const { rows } = await db.execute<{ due: string }>(sql`select ((now() at time zone 'Europe/Berlin')::date - ${days}::integer)::text as due`);
        const dueOn = rows[0]!.due;
        const data = { reference: "Invoice-" + days, dueOn };
        expect((await authed("post", invoicePath, reviewer!.providerId).send(data)).status).toBe(403);
        const created = await authed("post", invoicePath, billing!.providerId).send(data);
        expect(created.status).toBe(201);
        oldest.push(created.body.id);
        expect((await get()).body.rows[0]).toMatchObject({ paymentSignal: signal, dueOn, daysOverdue: days });
        expect((await authed("post", invoicePath, billing!.providerId).send(data)).status).toBe(409);
      }
      const csv = await authed("get", endpoint + "/export", billing!.providerId).query({ search: id });
      expect(csv.text).toContain(';"30";"Rot";');
      const settle = () => authed("put", invoicePath + "/" + oldest.at(-1) + "/paid", billing!.providerId).send({});
      expect((await settle()).status).toBe(200);
      const [paid] = await db.select().from(platformInvoices).where(eq(platformInvoices.id, oldest.at(-1)!));
      expect(paid).toMatchObject({ paidBy: billing!.id, recordedBy: billing!.id, paidAt: expect.any(Date) });
      expect((await settle()).status).toBe(200);
      expect(await db.select().from(platformInvoices).where(eq(platformInvoices.id, oldest.at(-1)!))).toEqual([paid]);
      expect((await get()).body.rows[0]).toMatchObject({ paymentSignal: "orange", daysOverdue: 29 });

      const businessPath = "/api/organizations/" + id + "/saas";
      expect((await authed("get", businessPath + "/invoices")).body.invoices).toEqual([]);
      const pdf = await PDFDocument.create();
      pdf.addPage();
      const bytes = Buffer.from(await pdf.save());
      const metadata = { reference: "Externe Rechnung Ø-123", dueOn: "2099-12-01" };
      const upload = (identity: string, content: Buffer = bytes) => authed("post", invoicePath, identity)
        .set("Content-Type", "application/pdf").set("Bookity-Invoice-Metadata", encodeURIComponent(JSON.stringify(metadata))).send(content);
      expect((await upload(reviewer!.providerId)).status).toBe(403);
      expect((await upload(billing!.providerId, Buffer.from("Not a PDF"))).status).toBe(400);
      expect((await authed("get", businessPath + "/invoices")).body.invoices).toEqual([]);
      const uploaded = await upload(billing!.providerId);
      expect(uploaded.status, uploaded.text).toBe(201);
      expect((await upload(billing!.providerId)).status).toBe(409);
      const downloadPath = businessPath + "/external-invoices/" + uploaded.body.id;
      const listed = await authed("get", businessPath + "/invoices");
      expect(listed.body.invoices).toEqual([expect.objectContaining({ id: uploaded.body.id,
        number: metadata.reference, dueOn: metadata.dueOn, format: "external-pdf", canDownload: true, paidAt: null })]);
      const downloaded = await authed("get", downloadPath);
      expect(downloaded.status).toBe(200);
      expect(downloaded.headers["content-disposition"]).toMatch(/^attachment;/);
      expect(downloaded.headers["cache-control"]).toContain("no-store");
      expect(downloaded.body).toEqual(bytes);
      expect((await request(app).get(downloadPath)).status).toBe(401);
      expect((await authed("get", downloadPath, outsider)).status).toBe(403);
      expect((await authed("get", downloadPath.replace(id, otherOrg), outsider)).status).toBe(404);
      expect((await authed("get", businessPath + "/external-invoices/" + oldest[0])).status).toBe(404);
      expect((await authed("put", invoicePath + "/" + uploaded.body.id + "/paid", billing!.providerId).send({})).status).toBe(200);
      expect((await authed("get", businessPath + "/invoices")).body.invoices[0].paidAt).toEqual(expect.any(String));
    } finally {
      await db.delete(platformBusinessAudit).where(eq(platformBusinessAudit.staffId, billing!.id));
      await db.delete(platformInvoices).where(eq(platformInvoices.organizationId, id));
      await db.delete(organizations).where(eq(organizations.id, id));
      await db.delete(platformStaff).where(inArray(platformStaff.id, [billing!.id, reviewer!.id]));
    }
  });

  it("serializes support claims, handoffs and replies across four team accounts", async () => {
    const id = randomUUID();
    const prefix = "/api/ops/support-cases";
    const staff = await db.insert(platformStaff).values([1, 2, 3, 4].map((number) => ({
      providerId: "support-qa-" + id + "-" + number, displayName: "Support " + number, roles: ["support" as const],
    }))).returning();
    const call = (index: number, method: "get" | "post" | "put", tail = "") =>
      authed(method, prefix + tail, staff[index]!.providerId);
    try {
      expect((await request(app).get(prefix)).status).toBe(401);
      expect((await authed("get", prefix, consumer)).status).toBe(403);
      await db.insert(supportCases).values({ id, customerId: workerId, subject: "Support handoff fixture" });
      const casePath = "/" + id;
      expect((await call(0, "get").query({ queue: "unassigned" })).body.cases).toEqual(expect.arrayContaining([expect.objectContaining({ id })]));
      const claims = await Promise.all(staff.map((_, index) =>
        call(index, "put", casePath + "/assignment").send({ action: "claim", expectedRevision: 0 })));
      expect(claims.map((response) => response.status).sort()).toEqual([204, 409, 409, 409]);
      const winner = claims.findIndex((response) => response.status === 204);
      const target = (winner + 1) % staff.length;
      const third = (winner + 2) % staff.length;
      const fourth = (winner + 3) % staff.length;
      expect((await call(winner, "get").query({ queue: "mine" })).body.cases).toEqual(expect.arrayContaining([expect.objectContaining({ id })]));
      const draft = { body: "Old draft", requestId: randomUUID(), expectedRevision: 1 };
      expect((await call(third, "post", casePath + "/messages").send(draft)).status).toBe(409);
      expect((await call(fourth, "put", casePath + "/assignment").send({
        action: "transfer", target: staff[third]!.id, reason: "Unauthorized transfer", expectedRevision: 1,
      })).status).toBe(409);
      expect((await call(winner, "put", casePath + "/assignment").send({
        action: "transfer", target: staff[target]!.id, reason: "Shift handoff", expectedRevision: 1,
      })).status).toBe(204);
      expect((await call(winner, "post", casePath + "/messages").send(draft)).status).toBe(409);
      const answer = { body: "Customer-visible reply", requestId: randomUUID(), expectedRevision: 2 };
      const replies = await Promise.all([
        call(target, "post", casePath + "/messages").send(answer),
        call(target, "post", casePath + "/messages").send(answer),
      ]);
      expect(replies.map((response) => response.status)).toEqual([204, 204]);
      expect((await call(target, "post", casePath + "/messages").send({ ...answer, requestId: randomUUID() })).status).toBe(409);
      expect((await call(third, "put", casePath + "/assignment").send({
        action: "takeover", reason: "Covering the queue", expectedRevision: 3,
      })).status).toBe(204);
      expect((await call(target, "post", casePath + "/messages").send({ ...answer, requestId: randomUUID(), expectedRevision: 4 })).status).toBe(409);
      expect((await call(third, "put", casePath + "/state").send({ state: "resolved", expectedRevision: 4 })).status).toBe(204);
      const audit = await call(fourth, "get", casePath);
      expect(audit.body.assignments).toHaveLength(3);
      expect(audit.body.assignedStaffId).toBe(staff[third]!.id);
      expect(audit.body.messages.filter(({ kind }: { kind: string }) => kind === "staff")).toHaveLength(1);
      const customer = await authed("get", "/api/me/support-cases/" + id, worker);
      expect(customer.status).toBe(200);
      expect(customer.body).not.toHaveProperty("assignments");
      expect(customer.text).not.toContain("Shift handoff");
      expect(customer.text).toContain(answer.body);
      const latestReply = customer.body.messages.findLast((message: { kind: string }) => message.kind === "staff");
      const unread = (identity: string) => authed("get", "/api/me/support-cases/unread", identity);
      expect((await unread(worker)).body.cases).toContainEqual(expect.objectContaining({ id }));
      expect((await unread(outsider)).body.cases).not.toContainEqual(expect.objectContaining({ id }));
      const markRead = (identity: string) => authed("put", "/api/me/support-cases/" + id + "/read", identity)
        .send({ messageId: latestReply.id });
      expect((await markRead(outsider)).status).toBe(404);
      expect((await markRead(worker)).status).toBe(204);
      expect((await unread(worker)).body.cases).not.toContainEqual(expect.objectContaining({ id }));
      expect((await call(third, "get").query({ queue: "resolved" })).body.cases).toEqual(expect.arrayContaining([expect.objectContaining({ id })]));
    } finally {
      await db.delete(supportCases).where(eq(supportCases.id, id));
      await db.delete(platformStaff).where(inArray(platformStaff.id, staff.map(({ id: staffId }) => staffId)));
    }
  });


  it("previews and captures internal application messages once per request", async () => {
    const directory = await mkdtemp(join(tmpdir(), "beautyhub-ops-mail-"));
    const id = randomUUID();
    const prefix = "/api/ops/business-applications";
    const [reviewer, supportOnly] = await db.insert(platformStaff).values([
      { providerId: "ops-review-" + id, displayName: "Ops review fixture", roles: ["onboarding"] },
      { providerId: "ops-support-" + id, displayName: "Ops support fixture", roles: ["support"] },
    ]).returning();
    vi.stubEnv("BEAUTYHUB_BOOKING_EMAIL_MODE", "capture");
    vi.stubEnv("BEAUTYHUB_BOOKING_EMAIL_CAPTURE_DIR", directory);
    vi.stubEnv("BEAUTYHUB_BOOKING_EMAIL_APP_URL", "http://localhost:18094");
    try {
      await db.insert(businessApplications).values({ id, businessName: "Ops mail fixture", city: "Berlin", ownerName: "Local Fixture",
        contactEmail: "fixture@example.invalid", teamSize: "1", status: "received",
        initial: { country: "DE", postalCode: "10115", categoryIds: [categoryId], businessEmail: "ops-mail@example.invalid" } });
      expect((await authed("get", prefix, supportOnly!.providerId)).status).toBe(403);
      const send = (route: string, payload: object) => authed("post", prefix + "/" + id + "/" + route, reviewer!.providerId).send(payload);
      const invitation = { action: "invite", language: "en", note: "Local preview", requestId: randomUUID() };
      const preview = await send("mail-preview", { action: invitation.action, language: invitation.language, note: invitation.note });
      expect(preview.body).toMatchObject({ to: "ops-mail@example.invalid", version: "2", subject: "Bookity · Your Bookity business application – complete the next step" });
      expect(preview.body.text).toContain("[Invitation link]");
      expect(await readdir(directory)).toEqual([]);
      expect((await db.select().from(businessApplications).where(eq(businessApplications.id, id)))[0]!.status).toBe("received");
      const deliveries = await Promise.all([send("actions", invitation), send("actions", invitation)]);
      expect(deliveries.map((response) => response.status)).toEqual([200, 200]);
      expect(deliveries.map((response) => response.body.invitationPath).filter(Boolean)).toHaveLength(1);
      expect(await readdir(directory)).toEqual([invitation.requestId + ".json"]);
      const mail = JSON.parse(readFileSync(join(directory, invitation.requestId + ".json"), "utf8"));
      expect(mail.text).toMatch(/vollantrag#[A-Za-z0-9_-]{43}/);
      expect(mail.subject).toBe(preview.body.subject);
      expect(mail.html).toContain('<a href="http://localhost:18094' + deliveries.find((response) => response.body.invitationPath)!.body.invitationPath + '">Open full application</a>');
      const followUp = { action: "reject", language: "de", note: "<Prüfvermerk>", requestId: randomUUID() };
      vi.stubEnv("BEAUTYHUB_BOOKING_EMAIL_MODE", "resend");
      vi.stubEnv("BEAUTYHUB_BOOKING_EMAIL_APP_URL", "https://bookity.example.invalid");
      vi.stubEnv("BEAUTYHUB_ONBOARDING_APP_URL", "https://bookity.example.invalid");
      vi.stubEnv("BEAUTYHUB_BOOKING_EMAIL_FROM", "Bookity <bookity@example.invalid>");
      vi.stubEnv("RESEND_API_KEY", "fixture");
      const sendToResend = vi.fn(async (_url: string, options: RequestInit) => {
        expect(JSON.parse(String(options.body))).toMatchObject({
          to: ["ops-mail@example.invalid"],
          html: expect.stringMatching(/href="https:\/\/bookity\.example\.invalid\/betriebsantrag\/vollantrag#[A-Za-z0-9_-]{43}"/),
        });
        return Response.json({ id: "fixture" });
      });
      vi.stubGlobal("fetch", sendToResend);
      const sendInvitation = { ...invitation, requestId: randomUUID() };
      try {
        expect((await send("actions", sendInvitation)).body).toMatchObject({ status: "invited", delivery: "sent" });
        expect((await send("actions", sendInvitation)).body).toMatchObject({ delivery: "sent" });
        expect(sendToResend).toHaveBeenCalledTimes(1);
      } finally { vi.unstubAllGlobals(); }
      vi.stubEnv("BEAUTYHUB_BOOKING_EMAIL_MODE", "off");
      const manual = { ...invitation, requestId: randomUUID() };
      const manualResult = await send("actions", manual);
      expect(manualResult.status).toBe(200);
      expect(manualResult.headers["cache-control"]).toContain("no-store");
      expect(manualResult.body).toMatchObject({ status: "invited", delivery: "manual" });
      expect(manualResult.body.invitationPath).toMatch(/^\/betriebsantrag\/vollantrag#[A-Za-z0-9_-]{43}$/);
      expect(manualResult.body.invitationPath).not.toEqual(deliveries.find((response) => response.body.invitationPath)?.body.invitationPath);
      expect((await send("actions", manual)).body).not.toHaveProperty("invitationPath");
      expect(await readdir(directory)).toEqual([invitation.requestId + ".json"]);
      vi.stubEnv("BEAUTYHUB_BOOKING_EMAIL_MODE", "capture");
      expect((await send("actions", followUp)).body).toMatchObject({ status: "rejected", delivery: "captured" });
      const second = JSON.parse(readFileSync(join(directory, followUp.requestId + ".json"), "utf8"));
      expect(second.subject).toBe("Bookity · Entscheidung zum Betriebsantrag");
      expect(second.html).toContain("&lt;Prüfvermerk&gt;");
      const detail = await authed("get", prefix + "/" + id, reviewer!.providerId);
      expect(detail.body.timeline).toHaveLength(4);
      expect(detail.body.timeline).toEqual(expect.arrayContaining([expect.objectContaining({
        platformStaffId: reviewer!.id, id: invitation.requestId, mailTemplate: "invite:en:v2", mailDelivery: "captured",
      })]));
    } finally {
      vi.unstubAllEnvs();
      await db.delete(businessApplications).where(eq(businessApplications.id, id));
      await db.delete(platformStaff).where(inArray(platformStaff.id, [reviewer!.id, supportOnly!.id]));
      await rm(directory, { recursive: true, force: true });
    }
  });


  it("isolates staff from marketplace accounts and audits Owner-only role changes", async () => {
    const ownerProvider = "qa-ops-owner-" + suffix;
    const staffProvider = "user_" + suffix.replaceAll("-", "");
    const path = "/api/ops";
    const [platformOwner] = await db.insert(platformStaff).values({
      providerId: ownerProvider, displayName: "Ops owner fixture", isOwner: true,
    }).returning();
    const [marketplace] = await db.insert(users).values({
      externalIdentityId: "user_" + randomUUID().replaceAll("-", ""), accountDomain: "business",
      email: "ops-domain-test@example.invalid", emailVerified: true,
    }).returning();
    try {
      expect((await request(app).get(path + "/session")).status).toBe(401);
      expect((await authed("get", path + "/session", consumer)).status).toBe(403);
      expect((await authed("get", path + "/session", owner)).status).toBe(403);
      expect((await authed("get", path + "/session", ownerProvider)).body).toMatchObject({ isOwner: true });
      expect((await authed("post", path + "/team", ownerProvider).send({
        providerId: marketplace!.externalIdentityId, roles: ["support"],
      })).status).toBe(409);
      const add = await authed("post", path + "/team", ownerProvider).send({ providerId: staffProvider, roles: ["support", "support"] });
      expect(add.status).toBe(201);
      expect(add.body).toMatchObject({ active: true, isOwner: false, roles: ["support"] });
      expect(add.body).not.toHaveProperty("providerId");
      expect((await authed("get", path + "/session", staffProvider)).body.roles).toEqual(["support"]);
      expect((await authed("get", path + "/team", staffProvider)).status).toBe(403);
      expect((await authed("get", path + "/audit", staffProvider)).status).toBe(403);
      expect((await authed("get", "/api/me", staffProvider)).status).toBe(401);
      expect((await authed("get", "/api/admin/system", ownerProvider)).status).toBe(401);
      expect((await authed("get", "/api/organizations/" + orgId + "/workspace", staffProvider)).status).toBe(401);
      expect(await db.select().from(users).where(inArray(users.externalIdentityId, [staffProvider, ownerProvider]))).toEqual([]);

      const update = { active: false, roles: ["billing"] };
      expect((await authed("put", path + "/team/" + add.body.id, staffProvider).send(update)).status).toBe(403);
      expect((await authed("put", path + "/team/" + platformOwner!.id, ownerProvider).send(update)).status).toBe(409);
      expect((await authed("put", path + "/team/" + add.body.id, ownerProvider).send(update)).status).toBe(204);
      expect((await authed("put", path + "/team/" + add.body.id, ownerProvider).send(update)).status).toBe(204);
      expect((await authed("get", path + "/session", staffProvider)).status).toBe(403);
      expect((await authed("get", "/api/me", staffProvider)).status).toBe(401);
      const audit = await authed("get", path + "/audit", ownerProvider);
      expect(audit.body.rows).toHaveLength(2);
      expect(audit.body.rows.map(({ action }: { action: string }) => action)).toEqual(["staff_access_changed", "staff_added"]);
      expect(audit.body.rows[0]).toMatchObject({ actorId: platformOwner!.id, targetId: add.body.id, ...update });
    } finally {
      await db.delete(platformStaffAudit).where(eq(platformStaffAudit.actorId, platformOwner!.id));
      await db.delete(platformStaff).where(inArray(platformStaff.providerId, [ownerProvider, staffProvider]));
      await db.delete(users).where(eq(users.id, marketplace!.id));
    }
  });


  it("previews mixed accounts without writing identities, memberships or private data", async () => {
    const path = "/api/admin/account-migration-preview";
    const unknownIdentity = "qa-preview-unknown-" + suffix;
    const call = (actor: string) => authed("get", path, actor).set("X-Forwarded-For", "192.0.2.109");

    expect((await request(app).get(path).set("X-Forwarded-For", "192.0.2.109")).status).toBe(401);
    expect((await call(unknownIdentity)).status).toBe(401);
    expect(await db.select().from(users).where(eq(users.externalIdentityId, unknownIdentity))).toEqual([]);
    expect((await call(consumer)).status).toBe(403);
    expect((await call(owner)).status).toBe(403);

    await db.insert(favorites).values({ userId: ownerId, locationId }).onConflictDoNothing();
    await db.update(users).set({ isPlatformAdmin: true }).where(eq(users.id, workerId));
    try {
      const before = await db.select().from(users).where(eq(users.id, ownerId));
      const roles = await db.select().from(memberships).where(eq(memberships.userId, ownerId));
      const saved = await db.select().from(favorites).where(eq(favorites.userId, ownerId));
      const preview = await call(worker);
      expect(preview.status).toBe(200);
      expect(preview.headers["cache-control"]).toContain("no-store");
      expect(preview.body.accounts).toContainEqual(expect.objectContaining({
        id: ownerId, classification: "mixed", privateCounts: expect.objectContaining({ favorites: saved.length }),
        memberships: expect.arrayContaining([expect.objectContaining({ organizationId: orgId, role: "owner", status: "active" })]),
      }));
      expect(JSON.stringify(preview.body)).not.toContain(owner + "@example.com");
      expect((await call(worker).query({ after: "invalid" })).status).toBe(400);
      expect((await call(worker).query({ after: ownerId })).body.accounts)
        .not.toContainEqual(expect.objectContaining({ id: ownerId }));
      expect(await db.select().from(users).where(eq(users.id, ownerId))).toEqual(before);
      expect(await db.select().from(memberships).where(eq(memberships.userId, ownerId))).toEqual(roles);
      expect(await db.select().from(favorites).where(eq(favorites.userId, ownerId))).toEqual(saved);
      expect(before[0]?.accountDomain).toBeNull();
    } finally {
      await db.update(users).set({ isPlatformAdmin: false }).where(eq(users.id, workerId));
    }
  });

  it("enforces assigned account domains without changing legacy access", async () => {
    try {
      await db.update(users).set({ accountDomain: "business" }).where(eq(users.id, ownerId));
      expect((await authed("get", orgPath("/workspace"))).status).toBe(200);
      for (const path of [
        "/api/businesses/example/bookings",
        "/api/businesses/example/waitlist",
        "/api/me/payment-methods/simulated",
        "/api/me/bookings/example/reschedule",
      ]) {
        expect((await authed("post", path)).status).toBe(403);
      }

      await db.update(users).set({ accountDomain: "consumer" }).where(eq(users.id, ownerId));
      expect((await authed("get", "/api/me")).status).toBe(200);
      expect((await authed("get", orgPath("/workspace"))).status).toBe(403);
      expect((await authed("post", "/api/organizations").send({})).status).toBe(403);
      expect((await authed("post", "/api/invitations/accept").send({})).status).toBe(400);
    } finally {
      await db.update(users).set({ accountDomain: null }).where(eq(users.id, ownerId));
    }
    expect((await authed("get", orgPath("/workspace"))).status).toBe(200);
  });

  it("isolates customer administration and records one review without clearing the deletion request", async () => {
    const path = "/api/admin/customers";
    const review = path + "/" + ownerId + "/deletion-review";
    const call = (method: "get" | "put" | "post", url: string, actor = worker) =>
      authed(method, url, actor).set("X-Forwarded-For", "192.0.2.72");
    expect((await request(app).get(path)).status).toBe(401);
    expect((await call("get", path, owner)).status).toBe(403);
    expect((await call("put", review, owner)).status).toBe(403);
    await db.update(users).set({ isPlatformAdmin: true }).where(eq(users.id, workerId));
    try {
      const blocks = await call("get", "/api/admin/customer-booking-blocks");
      expect(blocks.status).toBe(200);
      expect(blocks.body).toEqual([]);
      const pending = await call("get", path).query({ scope: "pending", search: owner + "@example.com" });
      expect(pending.status).toBe(200);
      expect(pending.body.customers).toEqual([expect.objectContaining({ id: ownerId, activeOwnerships: 2, reviewedAt: null })]);
      const [customer] = pending.body.customers;
      expect(Object.keys(customer).sort()).toEqual(["activeOwnerships", "canRehearseErasure", "deletionRequestedAt", "email", "emailVerified", "id", "name", "reviewedAt"]);
      expect((await call("put", review).send({ requestedAt: new Date(0).toISOString() })).status).toBe(409);
      const attempts = await Promise.all([1, 2].map(() => call("put", review).send({ requestedAt: customer.deletionRequestedAt })));
      expect(attempts.map(({ status }) => status)).toEqual([200, 200]);
      expect(attempts[0]!.body).toEqual(attempts[1]!.body);
      expect(await db.select().from(deletionRequestReviews).where(eq(deletionRequestReviews.userId, ownerId)))
        .toEqual([expect.objectContaining({ reviewerId: workerId })]);
      await call("post", "/api/me/deletion-requests", owner);
      expect((await call("get", path).query({ scope: "pending", search: owner })).body.customers).toEqual([]);
      expect((await call("get", path).query({ scope: "reviewed", search: owner })).body.customers)
        .toEqual([expect.objectContaining({ id: ownerId, deletionRequestedAt: customer.deletionRequestedAt, reviewedAt: expect.any(String) })]);
      expect((await call("get", "/api/me", owner)).body.deletionRequested).toBe(true);
      const assessment = path + "/" + ownerId + "/deletion-assessment";
      expect((await call("get", assessment, owner)).status).toBe(403);
      const counts = await call("get", assessment);
      expect(counts.status).toBe(200);
      expect(counts.body).toMatchObject({ activeOwnerships: 2, paymentReferences: 1,
        businessActions: expect.any(Number), staffProfiles: expect.any(Number) });
      const withdraw = "/api/me/deletion-requests/withdraw";
      expect((await call("post", withdraw, owner).send({ requestedAt: new Date(0).toISOString() })).status).toBe(409);
      expect((await Promise.all([1, 2].map(() => call("post", withdraw, owner)
        .send({ requestedAt: customer.deletionRequestedAt })))).map(({ status }) => status)).toEqual([204, 204]);
      expect((await call("get", "/api/me", owner)).body).toMatchObject({ deletionRequested: false, deletionRequestedAt: null });
      expect((await call("get", assessment)).status).toBe(404);
      expect((await call("get", path).query({ scope: "reviewed", search: owner })).body.customers).toEqual([]);
      expect((await call("post", "/api/me/deletion-requests", owner)).status).toBe(200);
      expect((await call("post", withdraw, owner).send({ requestedAt: customer.deletionRequestedAt })).status).toBe(409);
      expect((await call("put", review).send({ requestedAt: customer.deletionRequestedAt })).status).toBe(409);
      expect((await call("get", path).query({ scope: "pending", search: owner })).body.customers)
        .toEqual([expect.objectContaining({ id: ownerId, reviewedAt: null })]);

    } finally {
      await db.update(users).set({ isPlatformAdmin: false }).where(eq(users.id, workerId));
    }
  });
  it("isolates support conversations and records replies and state changes", async () => {
    const mine = "/api/me/support-cases";
    const admin = "/api/admin/support-cases";
    const call = (method: "get" | "post" | "put", path: string, actor = owner) =>
      authed(method, path, actor).set("X-Forwarded-For", "192.0.2.73");
    const submission = { subject: "Synthetic booking question", body: "Please check my booking.", requestId: randomUUID() };
    expect((await request(app).get(mine)).status).toBe(401);
    const created = await Promise.all([submission, submission].map((entry) => call("post", mine).send(entry)));
    expect(created.map(({ status }) => status).sort()).toEqual([200, 201]);
    const id = created[0]!.body.id;
    expect((await call("get", mine, outsider)).body.cases).toEqual([]);
    expect((await call("get", mine + "/" + id, outsider)).status).toBe(404);
    expect((await call("post", mine + "/" + id + "/messages", outsider).send(submission)).status).toBe(400);
    expect((await call("post", mine + "/" + id + "/messages", outsider)
      .send({ body: "Other customer", requestId: randomUUID() })).status).toBe(404);
    expect((await call("get", admin)).status).toBe(403);
    await db.update(users).set({ isPlatformAdmin: true }).where(eq(users.id, workerId));
    try {
      expect((await call("get", admin, worker).query({ state: "open" })).body.cases)
        .toContainEqual(expect.objectContaining({ id }));
      const reply = { body: "Happy to help.", requestId: randomUUID() };
      const replies = await Promise.all([reply, reply].map((entry) => call("post", admin + "/" + id + "/messages", worker).send(entry)));
      expect(replies.map(({ status }) => status)).toEqual([204, 204]);
      const transition = (state: string) => call("put", admin + "/" + id + "/state", worker).send({ state });
      expect((await Promise.all([transition("resolved"), transition("resolved")])).map(({ status }) => status)).toEqual([204, 204]);
      expect((await call("post", mine + "/" + id + "/messages").send({ body: "Follow-up", requestId: randomUUID() })).status).toBe(409);
      expect((await transition("open")).status).toBe(204);
      const thread = await call("get", mine + "/" + id);
      expect(thread.body.messages.map(({ kind }: { kind: string }) => kind)).toEqual(["customer", "staff", "resolved", "reopened"]);
      expect(Object.keys(thread.body.messages[1]).sort()).toEqual(["body", "createdAt", "id", "kind"]);
      const downloaded = await call("get", "/api/me/export");
      expect(downloaded.body.records.supportCases).toEqual([expect.objectContaining({ id,
        messages: expect.arrayContaining([expect.objectContaining({ body: "Happy to help.", kind: "staff" })]) })]);
      expect(downloaded.body.records.supportCases[0].messages[1]).not.toHaveProperty("actorId");
      expect((await call("get", "/api/me/export", outsider)).body.records.supportCases).toEqual([]);

    } finally {
      await db.update(users).set({ isPlatformAdmin: false }).where(eq(users.id, workerId));
    }
  });
  it("erases only reviewed synthetic accounts and prevents their reprovisioning", async () => {
    const providerId = `qa-erasure-${randomUUID()}+clerk_test`;
    const profile = "/api/me";
    const call = (method: "get" | "post" | "put", path: string, actor = worker) =>
      authed(method, path, actor).set("X-Forwarded-For", "192.0.2.77");
    const { body: { id } } = await call("get", profile, providerId);
    const digest = createHash("sha256").update(providerId).digest("hex");
    const marker = eq(erasedTestIdentities.providerDigest, digest);
    const payment = eq(paymentReferences.userId, id);
    const route = `/api/admin/customers/${id}`;
    const erase = route + "/test-erasure";
    await db.update(users).set({ isPlatformAdmin: true }).where(eq(users.id, workerId));
    try {
      expect((await call("post", profile + "/support-cases", providerId)
        .send({ subject: "Synthetic erasure fixture", body: "Synthetic support data.", requestId: randomUUID() })).status).toBe(201);
      expect((await call("post", profile + "/deletion-requests", providerId)).status).toBe(200);
      const { body: { deletionRequestedAt: requestedAt } } = await call("get", profile, providerId);
      vi.stubEnv("BEAUTYHUB_TEST_ERASURE", "0");
      expect((await call("post", erase).send({ requestedAt })).status).toBe(404);
      vi.stubEnv("BEAUTYHUB_TEST_ERASURE", "1");
      vi.stubEnv("CLERK_SECRET_KEY", "sk_live_fixture");
      expect((await call("post", erase).send({ requestedAt })).status).toBe(404);
      vi.stubEnv("CLERK_SECRET_KEY", "sk_test_fixture");
      expect((await call("post", erase, owner).send({ requestedAt })).status).toBe(403);
      expect((await call("post", erase).send({ requestedAt })).status).toBe(409);
      expect((await call("put", route + "/deletion-review").send({ requestedAt })).status).toBe(200);
      const directory = await call("get", "/api/admin/customers").query({ scope: "reviewed", search: providerId });
      expect(directory.body.customers).toEqual([expect.objectContaining({ id, canRehearseErasure: true })]);
      expect((await call("post", erase).send({ requestedAt: new Date(0).toISOString() })).status).toBe(409);

      await db.insert(paymentReferences).values({ userId: id, provider: "test-retained", providerCustomerId: randomUUID() });
      expect((await call("post", erase).send({ requestedAt })).status).toBe(409);
      expect(await db.select().from(erasedTestIdentities).where(marker)).toHaveLength(0);
      expect((await call("get", profile, providerId)).status).toBe(200);
      await db.delete(paymentReferences).where(payment);

      expect((await call("post", erase).send({ requestedAt })).status).toBe(204);
      expect(await db.select().from(supportCases).where(eq(supportCases.customerId, id))).toHaveLength(0);
      expect(await db.select().from(erasedTestIdentities).where(marker))
        .toEqual([expect.objectContaining({ actorId: workerId })]);
      expect((await call("get", profile, providerId)).status).toBe(401);
      expect(await db.select().from(users).where(eq(users.externalIdentityId, providerId))).toHaveLength(0);
    } finally {
      vi.unstubAllEnvs();
      await db.delete(paymentReferences).where(payment);
      await db.delete(users).where(eq(users.id, id));
      await db.delete(erasedTestIdentities).where(marker);
      await db.update(users).set({ isPlatformAdmin: false }).where(eq(users.id, workerId));
    }
  });

  it("enforces SaaS trial, simulated billing and location limits for the business account", async () => {
    const saas = orgPath("/saas");
    const plans = "/api/admin/saas-plans";
    const subscriptionRequest = (method: "get" | "post" | "put", path: string, user = owner) =>
      authed(method, path, user).set("X-Forwarded-For", "192.0.2.70");
    const change = (body: object) => subscriptionRequest("post", saas + "/changes").send(body);
    const initial = await subscriptionRequest("get", saas);
    expect(initial.status).toBe(200);
    expect(initial.body).toMatchObject({ current: { state: "trial", planCode: "professional" },
      history: [expect.objectContaining({ action: "trial", amountCents: 0 })] });
    expect((await subscriptionRequest("get", saas, worker)).status).toBe(403);
    expect((await subscriptionRequest("get", saas, outsider)).status).toBe(403);
    expect((await subscriptionRequest("get", plans)).status).toBe(403);
    await db.update(saasSubscriptions).set({ periodEndsAt: new Date(0) }).where(eq(saasSubscriptions.organizationId, orgId));
    expect((await subscriptionRequest("get", saas)).body.current.state).toBe("expired");
    const location = {
      name: "SaaS location", country: "DE", postalCode: "45127", city: "Essen", street: "Teststraße", houseNumber: "12a",
      addressExtra: "", district: "", timezone: "Europe/Berlin", latitude: null, longitude: null,
      leadTimeHours: 4, advanceBookingDays: 60, contactPreference: "email", openingHours: [],
    };
    const createLocation = () => subscriptionRequest("post", orgPath("/locations")).send(location);
    expect((await createLocation()).body.code).toBe("SAAS_LOCATION_LIMIT");
    const starter = { action: "activate", planCode: "starter", expectedCents: 4999, requestId: randomUUID() };
    expect((await change({ ...starter, expectedCents: 1 })).status).toBe(409);
    expect((await Promise.all([change(starter), change(starter)])).map(({ status }) => status)).toEqual([204, 204]);
    expect((await createLocation()).body.code).toBe("SAAS_LOCATION_LIMIT");
    const gated = ["/marketing-campaigns", "/marketing-templates", "/loyalty"];
    const checkFeatures = async (actor: string, status: number) => {
      for (const path of gated) {
        const response = await subscriptionRequest("get", orgPath(path), actor);
        expect(response.status).toBe(status);
        if (actor === owner && status === 403) expect(response.body.code).toBe("SAAS_FEATURE_REQUIRED");
      }
    };
    const report = (actor = owner) => subscriptionRequest("get", orgPath("/analytics"), actor)
      .query({ from: "2026-01-01", to: "2026-01-31" });
    const reportExport = (actor = owner) => subscriptionRequest("get", orgPath("/analytics/export"), actor)
      .query({ from: "2026-01-01", to: "2026-01-31" });
    const visitFilter = () => subscriptionRequest("get", orgPath("/crm-customers")).query({ minVisits: "1" });
    await checkFeatures(owner, 403);
    expect((await visitFilter()).body.code).toBe("SAAS_FEATURE_REQUIRED");
    expect((await reportExport()).body.code).toBe("SAAS_FEATURE_REQUIRED");
    expect((await reportExport(outsider)).status).toBe(403);
    const starterReport = await report();
    expect(starterReport.status).toBe(200);
    expect(starterReport.body).toMatchObject({ staffAnalytics: "upgrade", staff: [], locations: expect.any(Array) });
    expect((await report(outsider)).status).toBe(403);
    expect((await subscriptionRequest("get", saas)).body.entitlements).toMatchObject({
      marketingCampaigns: "upgrade", loyaltyProgram: "upgrade", staffAnalytics: "upgrade",
      advancedExports: "upgrade", multiLocationAnalytics: "upgrade", staffCrmDelegation: "upgrade", advancedCrmFilters: "upgrade",
    });
    await db.update(organizations).set({ keepsLegacyFeatures: true }).where(eq(organizations.id, orgId));
    try {
      await checkFeatures(owner, 200);
      expect((await report()).body.staffAnalytics).toBe("legacy");
      expect((await visitFilter()).status).toBe(200);
      await checkFeatures(outsider, 403);
      expect((await subscriptionRequest("get", saas)).body.entitlements).toMatchObject({
        marketingCampaigns: "legacy", loyaltyProgram: "legacy", staffAnalytics: "legacy",
        advancedExports: "upgrade", multiLocationAnalytics: "legacy", staffCrmDelegation: "upgrade", advancedCrmFilters: "legacy",
      });
    } finally {
      await db.update(organizations).set({ keepsLegacyFeatures: false }).where(eq(organizations.id, orgId));
    }
    const [original] = await db.select().from(saasPlans).where(eq(saasPlans.code, "enterprise"));
    await db.update(users).set({ isPlatformAdmin: true }).where(eq(users.id, workerId));
    try {
      const { code: _code, ...terms } = original!;
      const enterprise = { ...terms, monthlyCents: 12345, locationLimit: initial.body.locationCount + 1 };
      expect((await subscriptionRequest("put", plans + "/enterprise", worker).send(enterprise)).status).toBe(200);
      expect((await change({ ...starter, requestId: randomUUID(), planCode: "enterprise", expectedCents: 12345 })).status).toBe(204);
      await checkFeatures(owner, 200);
      expect((await subscriptionRequest("get", saas)).body.entitlements).toMatchObject({
        marketingCampaigns: "included", loyaltyProgram: "included", staffAnalytics: "included",
        advancedExports: "included", multiLocationAnalytics: "included", staffCrmDelegation: "included", advancedCrmFilters: "included",
      });
      expect((await subscriptionRequest("get", saas)).body).toMatchObject({
        locationCount: initial.body.locationCount, locationLimit: enterprise.locationLimit, canAddLocation: true,
      });
      expect((await Promise.all([createLocation(), createLocation()])).map(({ status }) => status).sort()).toEqual([201, 409]);
      const exported = await reportExport();
      expect(exported.status).toBe(200);
      expect(exported.headers["content-type"]).toContain("text/csv");
      expect(exported.text).toContain("SaaS location");
      const availableLocations = (await report()).body.locations as { id: string }[];
      expect(availableLocations).toHaveLength(initial.body.locationCount + 1);
      const comparison = (locationIds: string) => subscriptionRequest("get", orgPath("/analytics"))
        .query({ from: "2026-01-01", to: "2026-01-31", locationIds });
      const both = availableLocations.map(({ id }) => id).join(",");
      expect((await comparison(both)).body.locations.map(({ id }: { id: string }) => id)).toEqual(availableLocations.map(({ id }) => id));
      expect((await comparison(locationId + "," + randomUUID())).status).toBe(404);
      expect((await subscriptionRequest("get", saas)).body).toMatchObject({
        locationCount: enterprise.locationLimit, locationLimit: enterprise.locationLimit, canAddLocation: false,
      });
      const [professional] = await db.select().from(saasPlans).where(eq(saasPlans.code, "business_pro"));
      const previous = (await subscriptionRequest("get", saas)).body.current;
      expect((await change({ action: "activate", planCode: "business_pro", expectedCents: professional!.monthlyCents, requestId: randomUUID() })).status).toBe(204);
      expect((await subscriptionRequest("get", saas)).body.current).toMatchObject({
        planCode: "enterprise", pendingPlanCode: "business_pro", periodEndsAt: previous.periodEndsAt,
      });
      const past = new Date(Date.now() - 60000);
      await db.update(saasSubscriptions).set({ periodEndsAt: past }).where(eq(saasSubscriptions.organizationId, orgId));
      await applyDueSaasDowngrades();
      expect((await subscriptionRequest("get", saas)).body.current).toMatchObject({ planCode: "business_pro", pendingPlanCode: null });
      const downgrade = { ...starter, requestId: randomUUID(), excludedLocationIds: [locationId] };
      expect((await change({ ...downgrade, excludedLocationIds: [] })).body.code).toBe("SAAS_LOCATION_SELECTION_REQUIRED");
      expect((await change({ ...downgrade, excludedLocationIds: [randomUUID()] })).body.code).toBe("SAAS_LOCATION_SELECTION_REQUIRED");
      expect((await change(downgrade)).status).toBe(204);
      expect((await change(downgrade)).status).toBe(204);
      expect((await change({ ...downgrade, excludedLocationIds: [randomUUID()] })).status).toBe(409);
      const pending = (await subscriptionRequest("get", saas)).body;
      expect(pending.current).toMatchObject({ planCode: "business_pro", pendingPlanCode: "starter" });
      expect(pending.locationCount).toBe(2);
      expect((await comparison(both)).status).toBe(200);
      const [branch] = await db.select().from(locations).where(eq(locations.id, locationId));
      const [policy] = await db.select().from(cancellationPolicies).where(eq(cancellationPolicies.organizationId, orgId));
      const startsAt = new Date(Date.now() + 86400000);
      const [appointment] = await db.insert(reservations).values({
        locationId, employeeId, guestName: "Downgrade booking fixture", source: "manual", idempotencyKey: randomUUID(),
        requestHash: "fixture", startsAt, endsAt: new Date(+startsAt + 1800000), items: [], priceCents: 0,
        durationMinutes: 30, policyVersion: policy!.version, policyNoticeHours: policy!.noticeHours, policySnapshot: policy!,
      }).returning();
      try {
        await db.update(locations).set({ published: true }).where(eq(locations.id, locationId));
        const availabilityPath = "/api/businesses/" + branch!.slug + "/availability";
        const selection = { items: [{ serviceId }], date: startsAt.toISOString().slice(0, 10) };
        expect((await request(app).post(availabilityPath).send(selection)).body.code).not.toBe("LOCATION_BOOKING_DISABLED");
        await db.update(saasSubscriptions).set({ periodEndsAt: past }).where(eq(saasSubscriptions.organizationId, orgId));
        await db.update(locations).set({ newBookingsBlockedAt: past }).where(eq(locations.id, locationId));
        expect((await request(app).post(availabilityPath).send(selection)).body.code).toBe("LOCATION_BOOKING_DISABLED");
        expect((await subscriptionRequest("post", orgPath("/booking-calendar/availability")).send({
          ...selection, locationId, source: "manual",
        })).body.code).toBe("LOCATION_BOOKING_DISABLED");
        await applyDueSaasDowngrades();
        expect((await subscriptionRequest("get", saas)).body).toMatchObject({
          current: { planCode: "starter", pendingPlanCode: null }, locationCount: 1,
        });
        expect((await db.select().from(reservations).where(eq(reservations.id, appointment!.id)))[0]).toEqual(appointment);
        const calendar = await subscriptionRequest("get", orgPath("/booking-calendar"))
          .query({ from: past.toISOString(), to: new Date(+startsAt + 86400000).toISOString() });
        expect(calendar.body).toContainEqual(expect.objectContaining({ id: appointment!.id, status: "confirmed" }));
      } finally {
        await db.delete(reservations).where(eq(reservations.id, appointment!.id));
        await db.update(locations).set({ published: branch!.published }).where(eq(locations.id, locationId));
      }
      expect((await createLocation()).body.code).toBe("SAAS_LOCATION_LIMIT");
      expect((await comparison(both)).body.code).toBe("SAAS_FEATURE_REQUIRED");
      expect((await comparison(locationId)).body.staffByLocation).toEqual([]);
      const starterLocations = (await report()).body.locations;
      expect(starterLocations).toHaveLength(1);
      const secondLocation = (await db.select({ id: locations.id }).from(locations)
        .where(and(eq(locations.organizationId, orgId), eq(locations.name, location.name))))[0]!;
      expect((await subscriptionRequest("get", orgPath("/analytics"))
        .query({ from: "2026-01-01", to: "2026-01-31", locationId: secondLocation.id })).body.locations)
        .toEqual([expect.objectContaining({ id: secondLocation.id })]);
      const beforeCancellation = (await subscriptionRequest("get", saas)).body.current;
      const cancellation = { action: "cancel", requestId: randomUUID(), feedback: "Fixture feedback" };
      expect((await change(cancellation)).status).toBe(204);
      expect((await change(cancellation)).status).toBe(204);
      expect((await subscriptionRequest("get", saas)).body.current).toMatchObject({
        state: "active", cancelAtPeriodEnd: true, periodEndsAt: beforeCancellation.periodEndsAt,
      });
      const [audit] = await db.select().from(saasChanges).where(eq(saasChanges.requestId, cancellation.requestId));
      expect(audit?.feedback).toBe(cancellation.feedback);
      await db.update(saasSubscriptions).set({ periodEndsAt: new Date(0) }).where(eq(saasSubscriptions.organizationId, orgId));
      expect((await createLocation()).body.code).toBe("SAAS_LOCATION_LIMIT");
      const final = (await subscriptionRequest("get", saas)).body;
      expect(final.current.state).toBe("cancelled");
      expect(final).toMatchObject({
        locationCount: initial.body.locationCount, locationLimit: initial.body.locationCount, canAddLocation: false,
      });
      expect(final.history.map((event: { amountCents: number }) => event.amountCents)).toEqual([0, 4999, professional!.monthlyCents, 12345]);
    } finally {
      await db.update(users).set({ isPlatformAdmin: false }).where(eq(users.id, workerId));
      const { code: _code, ...terms } = original!;
      await db.update(saasPlans).set(terms).where(eq(saasPlans.code, "enterprise"));
    }
  });
  it("delegates only selected branch contacts and preserves the existing private CRM", async () => {
    const headers = { "X-Forwarded-For": "192.0.2.118" };
    const [member] = await db.select().from(memberships)
      .where(and(eq(memberships.organizationId, orgId), eq(memberships.userId, workerId)));
    const [subscription] = await db.select().from(saasSubscriptions).where(eq(saasSubscriptions.organizationId, orgId));
    const [foreignLocation] = await db.select().from(locations).where(eq(locations.organizationId, otherOrg));
    const [branch, privateRow] = await db.insert(crmCustomers).values([
      { organizationId: orgId, locationId, name: "QA Branch Contact", tags: [], notes: "Manager-only notes" },
      { organizationId: orgId, name: "QA Unassigned Contact", tags: [] },
    ]).returning();
    const [secondLocation] = await db.select().from(locations).where(and(eq(locations.organizationId, orgId), eq(locations.name, "SaaS location")));
    const [secondRow] = await db.insert(crmCustomers).values({
      organizationId: orgId, locationId: secondLocation!.id, name: "QA Second Branch Contact", tags: [],
    }).returning();
    const grant = (id: string, actor = owner, method: "put" | "delete" = "put") =>
      authed(method, orgPath(`/crm-location-access/${member!.id}/locations/${id}`), actor).set(headers);
    const readBranch = () => authed("get", orgPath("/crm-branch-customers"), worker).set(headers).query({ q: "QA" });
    try {
      expect((await grant(locationId)).body.code).toBe("SAAS_FEATURE_REQUIRED");
      const [legacy] = await db.select({ flag: organizations.keepsLegacyFeatures }).from(organizations).where(eq(organizations.id, orgId));
      const starterPermissionPath = orgPath(`/staff-permissions/${member!.id}/${locationId}/services.edit`);
      const starterGrant = (enabled: boolean) => authed("put", starterPermissionPath, owner).set(headers).send({ enabled });
      try {
        await db.update(memberships).set({ role: "employee", status: "active" }).where(eq(memberships.id, member!.id));
        await db.update(organizations).set({ keepsLegacyFeatures: false }).where(eq(organizations.id, orgId));
        expect((await starterGrant(true)).body.code).toBe("SAAS_FEATURE_REQUIRED");
        await db.update(organizations).set({ keepsLegacyFeatures: true }).where(eq(organizations.id, orgId));
        expect((await starterGrant(true)).body.code).toBe("SAAS_FEATURE_REQUIRED");
        await db.update(organizations).set({ keepsLegacyFeatures: false }).where(eq(organizations.id, orgId));
        expect((await starterGrant(false)).status).toBe(204);
      } finally {
        await starterGrant(false);
        await db.update(organizations).set({ keepsLegacyFeatures: legacy!.flag }).where(eq(organizations.id, orgId));
      }
      expect((await authed("get", orgPath("/crm-customers"), owner).set(headers).query({ q: "QA" })).body)
        .toEqual(expect.arrayContaining([expect.objectContaining({ id: privateRow!.id })]));
      await db.update(saasSubscriptions).set({ state: "active", planCode: "business_pro", periodEndsAt: new Date(Date.now() + 86400000) })
        .where(eq(saasSubscriptions.organizationId, orgId));
      await db.update(memberships).set({ role: "employee", status: "active" }).where(eq(memberships.id, member!.id));
      const reportDates = { from: "2026-01-01", to: "2026-01-07" };
      const report = (route = "/analytics", actor = worker) => authed("get", orgPath(route), actor).set(headers).query(reportDates);
      const changeReport = (location: string, permission: string, enabled: boolean, actor = owner) =>
        authed("put", orgPath(`/staff-permissions/${member!.id}/${location}/${permission}`), actor).set(headers).send({ enabled });
      expect((await report()).status).toBe(403);
      expect((await changeReport(locationId, "reports.read", true, worker)).status).toBe(403);
      expect((await changeReport(foreignLocation!.id, "reports.read", true)).status).toBe(404);
      try {
        expect((await changeReport(locationId, "reports.read", true)).status).toBe(204);
        expect((await changeReport(locationId, "reports.read", true)).status).toBe(204);
        expect((await report()).body.locations).toEqual([expect.objectContaining({ id: locationId })]);
        expect((await report().query({ locationId: secondLocation!.id })).status).toBe(403);
        expect((await report("/analytics/export")).status).toBe(403);
        expect((await changeReport(locationId, "reports.export", true)).status).toBe(204);
        expect((await report("/analytics/export")).status).toBe(200);
        expect((await report("/analytics", owner)).status).toBe(200);
        expect((await authed("get", orgPath("/audit-history"), worker).set(headers)).status).toBe(403);
        const audit = await authed("get", orgPath("/audit-history"), owner).set(headers);
        expect(audit.status).toBe(200);
        expect(audit.body.length).toBeGreaterThan(6);
        const page = await authed("get", orgPath("/audit-history"), owner).set(headers).query({ limit: 6 });
        expect(page.status).toBe(200);
        expect(page.body).toEqual(audit.body.slice(0, 6));
        const older = await authed("get", orgPath("/audit-history"), owner).set(headers).query({ limit: 6, before: page.body[4].id });
        expect(older.status).toBe(200);
        expect(older.body).toEqual(audit.body.slice(5, 11));
        expect(audit.body.filter((entry: { targetId: string; action: string }) =>
          entry.targetId === `${member!.id}/${locationId}/reports.read` && entry.action === "staff.permission_granted")).toHaveLength(1);
        expect((await changeReport(locationId, "reports.read", false)).status).toBe(204);
        expect((await report()).status).toBe(403);
      } finally {
        await changeReport(locationId, "reports.read", false);
        await changeReport(locationId, "reports.export", false);
      }
      expect((await readBranch()).status).toBe(403);

      const contactRoute = "/crm-delegated-profiles";
      const r = (method: "put" | "get", path: string) => authed(method, orgPath(path), worker).set(headers);
      const contactData = { name: "QA Branch Updated", email: "", phone: "", contactPreference: "none", revision: 0 };
      expect((await r("get", contactRoute)).status).toBe(403);
      expect((await changeReport(locationId, "crm.edit", true)).status).toBe(204);
      expect((await r("get", contactRoute)).body).toEqual([{ id: branch!.id, name: branch!.name,
        email: "", phone: "", contactPreference: "none", revision: 0 }]);
      expect((await r("put", contactRoute + "/" + secondRow!.id).send(contactData)).status).toBe(404);
      expect((await r("put", contactRoute + "/" + branch!.id).send(contactData)).status).toBe(200);
      expect((await r("put", contactRoute + "/" + branch!.id).send(contactData)).status).toBe(409);
      expect((await db.select({ notes: crmCustomers.notes }).from(crmCustomers).where(eq(crmCustomers.id, branch!.id)))[0]?.notes)
        .toBe("Manager-only notes");
      await db.update(crmCustomers).set({ name: branch!.name }).where(eq(crmCustomers.id, branch!.id));
      expect((await changeReport(locationId, "crm.edit", false)).status).toBe(204);
      const serviceData = { name: "QA delegated service", description: "", locationId, categoryId: null,
        priceCents: 5000, durationMinutes: 30, preparationMinutes: 0, cleanupMinutes: 0,
        published: true, onlineBooking: false, employeeIds: [], variants: [] };
      const [service] = await db.insert(services).values(serviceData).returning();
      const [policy] = await db.select().from(cancellationPolicies).where(eq(cancellationPolicies.organizationId, orgId)).limit(1);
      const startsAt = new Date(Date.now() - 3 * 3600000);
      const endsAt = new Date(Date.now() - 2 * 3600000);
      const [visit] = await db.insert(reservations).values({
        locationId, employeeId, source: "walk_in", guestName: "QA delegated", startsAt, endsAt, idempotencyKey: randomUUID(), requestHash: "fixture",
        items: [{ serviceId: service!.id, variantId: null, variantName: null, name: serviceData.name, priceCents: 5000, durationMinutes: 30, preparationMinutes: 0, cleanupMinutes: 0 }],
        priceCents: 5000, durationMinutes: 30, policyVersion: policy!.version, policyNoticeHours: policy!.noticeHours, policySnapshot: policy!,
      }).returning();
      const serviceRoute = "/services/" + service!.id;
      const calendar = () => r("get", "/booking-calendar").query({ from: startsAt.toISOString(), to: new Date().toISOString() });
      const appointmentPath = "/booking-calendar/" + visit!.id;
      const post = (path: string) => authed("post", orgPath(path), worker).set(headers);
      const complete = () => post(appointmentPath + "/status").send({ status: "completed" });
      const payment = { idempotencyKey: randomUUID(), amountCents: 5000, method: "cash", kind: "settlement" };
      try {
        expect((await r("put", serviceRoute).send(serviceData)).status).toBe(403);
        expect((await changeReport(locationId, "services.edit", true)).status).toBe(204);
        expect((await r("put", serviceRoute).send({ ...serviceData, name: "QA delegated edit" })).status).toBe(200);
        expect((await calendar()).status).toBe(403);
        expect((await complete()).status).toBe(403);
        expect((await changeReport(locationId, "appointments.status", true)).status).toBe(204);
        expect((await calendar()).body).toEqual(expect.arrayContaining([expect.objectContaining({ id: visit!.id })]));
        expect((await complete()).status).toBe(204);
        expect((await r("get", "/booking-calendar/upcoming")).status).toBe(403);
        expect((await post(appointmentPath + "/payments").send(payment)).status).toBe(403);
        expect((await changeReport(locationId, "payments.record", true)).status).toBe(204);
        expect((await post(appointmentPath + "/payments").send({ ...payment, discountCents: 1, discountReason: "fixture" })).status).toBe(403);
        const paid = await post(appointmentPath + "/payments").send(payment);
        expect(paid.status).toBe(201);
        expect((await post(appointmentPath + "/payments/" + paid.body.id + "/refunds").send({})).status).toBe(403);
      } finally {
        for (const permission of ["services.edit", "appointments.status", "payments.record"]) {
          await changeReport(locationId, permission, false);
        }
        await db.delete(appointmentPayments).where(eq(appointmentPayments.bookingId, visit!.id));
        await db.delete(reservations).where(eq(reservations.id, visit!.id));
        await db.delete(services).where(eq(services.id, service!.id));
      }
      expect((await grant(locationId, worker)).status).toBe(403);
      expect((await grant(foreignLocation!.id)).status).toBe(404);
      expect((await grant(locationId)).status).toBe(204);
      expect((await readBranch()).body).toEqual([{ id: branch!.id, name: branch!.name,
        email: "", phone: "", contactPreference: "none" }]);
      expect((await authed("get", orgPath("/crm-customers/" + branch!.id + "/attachments"), worker).set(headers)).status).toBe(403);
      expect((await authed("put", orgPath("/crm-customers/" + branch!.id), worker).set(headers).send({})).status).toBe(403);
      expect((await Promise.all([grant(locationId), grant(secondLocation!.id)])).map(({ status }) => status)).toEqual([204, 204]);
      expect((await readBranch()).body.map((contact: { id: string }) => contact.id)).toEqual([branch!.id, secondRow!.id]);
      expect((await grant(locationId, owner, "delete")).status).toBe(204);
      expect((await readBranch()).body.map((contact: { id: string }) => contact.id)).toEqual([secondRow!.id]);
      const locationAudit = await db.select({ action: auditEvents.action }).from(auditEvents).where(and(
        eq(auditEvents.organizationId, orgId), eq(auditEvents.targetId, `${member!.id}/${locationId}`),
      ));
      expect(locationAudit.map(({ action }) => action).sort())
        .toEqual(["crm.location_access_granted", "crm.location_access_revoked"]);
      expect((await grant(secondLocation!.id, owner, "delete")).status).toBe(204);
      expect((await readBranch()).status).toBe(403);
    } finally {
      await grant(locationId, owner, "delete");
      await grant(secondLocation!.id, owner, "delete");
      await db.update(saasSubscriptions).set(subscription!).where(eq(saasSubscriptions.organizationId, orgId));
      await db.update(memberships).set({ role: member!.role, status: member!.status }).where(eq(memberships.id, member!.id));
      await db.delete(crmCustomers).where(inArray(crmCustomers.id, [branch!.id, privateRow!.id, secondRow!.id]));
    }
  });
  it("quotes a published multi-service bundle from tenant-scoped service and variant prices", async () => {
    const [originalPlan] = await db.select().from(saasSubscriptions).where(eq(saasSubscriptions.organizationId, orgId));
    await db.update(saasSubscriptions).set({ state: "active", planCode: "professional", periodEndsAt: new Date(Date.now() + 86400000) })
      .where(eq(saasSubscriptions.organizationId, orgId));
    const slug = "bundle-test-" + suffix;
    const [branch] = await db.insert(locations).values({
      organizationId: orgId, categoryId, slug, name: "Bundle location", description: "", city: "Essen",
      district: "", address: "", postalCode: "45127", imageKey: "illustration", published: true,
    }).returning();
    const [first, second] = await db.insert(services).values([
      { locationId: branch!.id, name: "First", description: "", priceCents: 5000, durationMinutes: 45, preparationMinutes: 5, published: true },
      { locationId: branch!.id, name: "Second", description: "", priceCents: 2000, durationMinutes: 20, cleanupMinutes: 5, published: true },
    ]).returning();
    const [variant] = await db.insert(serviceVariants).values({
      serviceId: second!.id, name: "Longer", priceCents: 3000, durationMinutes: 30,
    }).returning();
    const requested = new Date(Date.now() + 4 * 86400000);
    const date = requested.toISOString().slice(0, 10);
    const weekday = requested.getUTCDay() || 7;
    const schedule = { weekday, opens: "09:00", closes: "18:00" };
    await db.insert(openingHours).values({ locationId: branch!.id, ...schedule });
    const [professional] = await db.insert(employees).values({
      locationId: branch!.id, organizationId: orgId, displayName: "Bundle test staff", workingHours: [schedule],
    }).returning();
    await db.insert(employeeServices).values([first!, second!].map(({ id }) => ({ employeeId: professional!.id, serviceId: id })));
    const management = orgPath("/booking-bundles");
    const publicPath = "/api/businesses/" + slug + "/booking-bundles";
    const ip = { "X-Forwarded-For": "192.0.2.181" };
    const [emailProfile] = await db.select({ emailLanguage: users.emailLanguage, bookingEmailsEnabled: users.bookingEmailsEnabled })
      .from(users).where(eq(users.id, ownerId));
    await db.update(users).set({ emailLanguage: "de", bookingEmailsEnabled: true }).where(eq(users.id, ownerId));
    vi.stubEnv("BEAUTYHUB_BOOKING_EMAIL_MODE", "capture");
    vi.stubEnv("BEAUTYHUB_BOOKING_EMAIL_APP_URL", "https://beautyhub.example.com/");
    const messages = (id: string) => db.select({ kind: bookingEvents.kind, id: bookingEvents.id, payload: bookingNotifications.payload })
      .from(bookingNotifications).innerJoin(bookingEvents, eq(bookingNotifications.eventId, bookingEvents.id))
      .where(eq(bookingEvents.bookingId, id));
    const paymentHistory = (id: string) => authed("get", "/api/me/bookings/" + id + "/payment-history").set(ip);
    const catalog = () => request(app).get(publicPath).set(ip);
    const change = (method: "post" | "put", path: string, body: object, actor = owner) =>
      authed(method, path, actor).set(ip).send(body);
    const items = [{ serviceId: first!.id }, { serviceId: second!.id, variantId: variant!.id }];
    const terms = { name: "Two treatments", description: "Test", priceCents: 6500, items };
    const vouchers = await db.insert(posVouchers).values([
      { organizationId: orgId, code: "QA-CART-SAVE", discountCents: 1000 },
      { organizationId: orgId, code: "QA-CART-GIFT", discountCents: 7500, isGift: true },
      { organizationId: orgId, code: "QA-CART-EXPIRED", discountCents: 1000, expiresAt: new Date(0) },
      { organizationId: otherOrg, code: "QA-CART-FOREIGN", discountCents: 1000 },
      { organizationId: orgId, code: "QA-CART-USED", discountCents: 1000, redeemedAt: new Date() },
      { organizationId: orgId, code: "QA-CART-LOYALTY", discountCents: 1000, loyaltyOnly: true },
    ]).returning();
    await db.insert(loyaltyRedemptions).values({
      voucherId: vouchers[5]!.id, userId: workerId, organizationId: orgId, requestId: randomUUID(), points: 10,
    });
    try {
      expect((await change("post", management, { ...terms, locationId: branch!.id }, outsider)).status).toBe(403);
      expect((await change("post", management, { ...terms, locationId, items })).status).toBe(404);
      expect((await change("post", management, { ...terms, locationId: branch!.id,
        items: [{ serviceId: first!.id, variantId: variant!.id }, { serviceId: second!.id }] })).status).toBe(404);
      const created = await change("post", management, { ...terms, locationId: branch!.id });
      expect(created.status).toBe(201);
      const path = management + "/" + created.body.id;
      const quote = () => request(app).get(publicPath + "/" + created.body.id + "/quote").set(ip);
      expect((await catalog()).body).toEqual([]);
      expect((await quote()).status).toBe(404);
      expect((await change("put", path, { active: true })).status).toBe(204);
      expect((await catalog()).body).toEqual([expect.objectContaining({ id: created.body.id, priceCents: 6500 })]);
      expect((await quote()).body).toMatchObject({
        priceCents: 6500, comparisonCents: 8000, savingsCents: 1500, durationMinutes: 75, occupiedMinutes: 85,
        items: [expect.objectContaining({ name: "First", priceCents: 5000 }),
          expect.objectContaining({ name: "Second", variantName: "Longer", priceCents: 3000 })],
      });
      const voucherPath = publicPath + "/" + created.body.id + "/voucher-preview";
      const voucher = (code: string, actor = owner, expectedPriceCents = 6500) =>
        change("post", voucherPath, { code, expectedPriceCents }, actor);
      expect((await request(app).post(voucherPath).set(ip).send({ code: "QA-CART-SAVE", expectedPriceCents: 6500 })).status).toBe(401);
      const discount = await voucher("qa-cart-save");
      expect(discount.status).toBe(200);
      expect(discount.headers["cache-control"]).toBe("no-store");
      expect(discount.body).toEqual({ currency: "EUR", priceCents: 6500, discountCents: 1000, dueCents: 5500, remainingGiftCents: null });
      expect((await voucher("QA-CART-GIFT")).body).toMatchObject({ discountCents: 6500, dueCents: 0, remainingGiftCents: 1000 });
      for (const code of ["QA-CART-EXPIRED", "QA-CART-FOREIGN", "QA-CART-USED", "QA-CART-LOYALTY"]) {
        expect((await voucher(code)).body.code).toBe("VOUCHER_UNAVAILABLE");
      }
      expect((await voucher("QA-CART-LOYALTY", worker)).body.dueCents).toBe(5500);
      expect((await voucher("QA-CART-SAVE", owner, 8499)).body.code).toBe("BUNDLE_PRICE_CHANGED");
      expect((await voucher("QA-CART-GIFT")).body.remainingGiftCents).toBe(1000);
      const current = await db.select().from(posVouchers).where(inArray(posVouchers.id, vouchers.map(({ id }) => id)));
      expect(current).toEqual(expect.arrayContaining(vouchers));

      const availabilityPath = "/api/businesses/" + slug + "/availability";
      const available = (payload: object) => request(app).post(availabilityPath).set(ip).send({ date, ...payload });
      const cart = await available({ bundleId: created.body.id });
      expect(cart.status).toBe(200);
      expect(cart.body.bundle).toMatchObject({ priceCents: 6500 });
      expect(cart.body.slots[0]).toMatchObject({ quote: { priceCents: 8000, occupiedMinutes: 85 } });
      expect((await available({ items, bundleId: created.body.id })).status).toBe(400);
      expect((await available({ bundleId: randomUUID() })).status).toBe(404);
      const dates = await request(app).post("/api/businesses/" + slug + "/available-dates").set(ip)
        .send({ from: date, bundleId: created.body.id });
      expect(dates.body[0]).toEqual({ date, available: true });

      const method = await authed("post", "/api/me/payment-methods/simulated").set(ip);
      expect(method.status).toBe(200);
      const slot = cart.body.slots[0];
      const otherSlot = cart.body.slots.at(-1);
      const checkoutPath = "/api/businesses/" + slug + "/bookings";
      const purchase = (data: object) => change("post", checkoutPath, data);
      const checkout = {
        bundleId: created.body.id, bundleVersion: cart.body.bundle.version,
        employeeId: slot.employeeId, startsAt: slot.startsAt, expectedEndsAt: slot.endsAt,
        idempotencyKey: randomUUID(), paymentMethodId: method.body.id,
        policyVersion: cart.body.policy.version, acceptPolicy: true, expectedPriceCents: 6500,
        voucherCode: "QA-CART-GIFT", expectedDueCents: 0,
      };
      expect((await purchase({ ...checkout, expectedDueCents: 1 })).status).toBe(409);
      const [untouched] = await db.select().from(posVouchers).where(eq(posVouchers.id, vouchers[1]!.id));
      expect(untouched!.remainingCents).toBeNull();
      const differentTime = { ...checkout, startsAt: otherSlot.startsAt, expectedEndsAt: otherSlot.endsAt, idempotencyKey: randomUUID() };
      const concurrent = await Promise.all([purchase(checkout), purchase(differentTime)]);
      expect(concurrent.map(({ status }) => status).sort()).toEqual([201, 409]);
      const winner = concurrent[0]!.status === 201 ? 0 : 1;
      const winningData = winner === 0 ? checkout : differentTime;
      const booking = concurrent[winner]!.body;
      expect(booking.bundleCheckout).toMatchObject({ priceCents: 6500, dueCents: 0,
        voucher: { appliedCents: 6500, remainingGiftCents: 1000 } });
      expect((await purchase(winningData)).body).toEqual(booking);
      const de = (await messages(booking.id)).filter(({ kind }) => kind === "confirmed");
      expect(de).toHaveLength(1);
      expect(de[0]!.payload.text).toContain("Leistungspaket: Two treatments");
      expect(de[0]!.payload.text).toContain("Bei Buchung vor Ort fällig: 0,00");
      expect(de[0]!.payload.text).toContain("Gutscheinabzug: 65,00");
      expect(de[0]!.payload.text).toContain(booking.id);
      expect((await paymentHistory(booking.id)).body.payment).toMatchObject({
        paymentStatus: "no_amount_due", paidCents: 0, outstandingCents: 0,
      });
      const balance = orgPath("/booking-calendar/" + booking.id + "/payments");
      expect((await authed("get", balance).set(ip)).body).toMatchObject({ discountCents: 6500, outstandingCents: 0, paidCents: 0 });
      const occupancy = await db.select().from(reservations).where(eq(reservations.locationId, branch!.id));
      expect(occupancy).toHaveLength(1);
      const [gift] = await db.select().from(posVouchers).where(eq(posVouchers.id, vouchers[1]!.id));
      expect(gift).toMatchObject({ remainingCents: 1000, redeemedAt: null });
      const remaining = await authed("get", orgPath("/pos-vouchers/QA-CART-GIFT")).set(ip);
      expect(remaining.body.discountCents).toBe(1000);
      const unbooked = winner === 0 ? differentTime : checkout;
      await db.update(users).set({ emailLanguage: "en" }).where(eq(users.id, ownerId));
      const secondBooking = await purchase({ ...unbooked, idempotencyKey: randomUUID(), expectedDueCents: 5500 });
      expect(secondBooking.status).toBe(201);
      expect(secondBooking.body.bundleCheckout).toMatchObject({ dueCents: 5500, voucher: { appliedCents: 1000, remainingGiftCents: 0 } });
      expect((await paymentHistory(secondBooking.body.id)).body.payment).toMatchObject({
        paymentStatus: "due_in_person", paidCents: 0, outstandingCents: 5500,
      });
      const secondPath = orgPath("/booking-calendar/" + secondBooking.body.id + "/payments");
      const deposit = { idempotencyKey: randomUUID(), kind: "deposit", method: "cash", amountCents: 1000 };
      expect((await change("post", secondPath, deposit, outsider)).status).toBe(403);
      expect((await change("post", secondPath, { ...deposit, amountCents: 5501 })).status).toBe(409);
      expect((await change("post", secondPath, deposit)).status).toBe(201);
      expect((await change("post", secondPath, deposit)).status).toBe(200);
      expect((await paymentHistory(secondBooking.body.id)).body.payment).toMatchObject({
        paymentStatus: "partially_paid", paidCents: 1000, outstandingCents: 4500,
      });
      const [spent] = await db.select().from(posVouchers).where(eq(posVouchers.id, vouchers[1]!.id));
      expect(spent).toMatchObject({ remainingCents: 0, redeemedAt: expect.any(Date) });
      const [late] = await db.select().from(reservations).where(eq(reservations.id, secondBooking.body.id));
      await db.update(reservations).set({
        policyNoticeHours: 200, policySnapshot: { ...late!.policySnapshot, lateFeeType: "fixed", lateFeeValue: 400 },
      }).where(eq(reservations.id, late!.id));
      const cancel = (id: string) => change("post", "/api/me/bookings/" + id + "/cancel", {});
      const cancelled = await Promise.all([cancel(booking.id), cancel(booking.id), cancel(late!.id)]);
      expect(cancelled.map(({ status }) => status)).toEqual([204, 204, 204]);
      const firstMail = await messages(booking.id);
      const secondMail = await messages(late!.id);
      expect(firstMail.filter(({ kind }) => kind === "cancelled")).toHaveLength(1);
      const confirmed = secondMail.find(({ kind }) => kind === "confirmed")!.payload;
      const cancellation = secondMail.find(({ kind }) => kind === "cancelled")!.payload;
      expect(confirmed.subject).toContain("is confirmed");
      expect(confirmed.text).toContain("Balance due in person at booking:");
      expect(confirmed.text).toContain("55.00");
      expect(cancellation.subject).toContain("has been cancelled");
      expect(cancellation.text).toMatch(/Estimated cancellation fee:.*4\.00/);
      expect(cancellation.text).toMatch(/Credit returned to your gift voucher:.*6\.00/);
      expect(cancellation.calendar).toContain("STATUS:CANCELLED");
      expect(cancellation.text).not.toContain("Balance due in person at booking");
      const captureDirectory = await mkdtemp(join(tmpdir(), "beautyhub-package-email-"));
      try {
        const capture = captureBookingEmails(captureDirectory);
        for (const message of [...firstMail, ...secondMail]) await capture(message.id, message.payload);
        expect(await readdir(captureDirectory)).toHaveLength(firstMail.length + secondMail.length);
        const id = secondMail.find(({ kind }) => kind === "cancelled")!.id;
        expect(JSON.parse(readFileSync(join(captureDirectory, id + ".json"), "utf8"))).toEqual(cancellation);
      } finally {
        await rm(captureDirectory, { recursive: true, force: true });
      }
      const credits = await db.select().from(bookingVoucherCredits)
        .where(inArray(bookingVoucherCredits.bookingId, [booking.id, late!.id]));
      expect(credits).toHaveLength(2);
      expect(credits).toEqual(expect.arrayContaining([
        expect.objectContaining({ bookingId: booking.id, amountCents: 6500 }),
        expect.objectContaining({ bookingId: late!.id, amountCents: 600 }),
      ]));
      const [credited] = await db.select().from(posVouchers).where(eq(posVouchers.id, vouchers[1]!.id));
      expect(credited).toMatchObject({ remainingCents: 7100, redeemedAt: null });
      expect((await authed("get", "/api/me/bookings/" + late!.id + "/payment-history").set(ip)).body)
        .toMatchObject({ voucherCreditCents: 600 });
      expect((await authed("get", orgPath("/booking-calendar/" + late!.id + "/payments")).set(ip)).body)
        .toMatchObject({ discountCents: 400, outstandingCents: 0 });
      const third = await purchase({ ...winningData, idempotencyKey: randomUUID() });
      expect(third.status).toBe(201);
      const businessCancel = orgPath("/booking-calendar/" + third.body.id + "/status");
      const businessCancelled = await Promise.all([1, 2].map(() => change("post", businessCancel, { status: "cancelled" })));
      expect(businessCancelled.map(({ status }) => status)).toEqual([204, 204]);
      expect((await db.select().from(posVouchers).where(eq(posVouchers.id, vouchers[1]!.id)))[0]?.remainingCents).toBe(7100);
      expect((await db.select().from(bookingVoucherCredits).where(eq(bookingVoucherCredits.bookingId, third.body.id))))
        .toEqual([expect.objectContaining({ amountCents: 6500 })]);

      const promo = await purchase({ ...winningData, idempotencyKey: randomUUID(), voucherCode: "QA-CART-SAVE", expectedDueCents: 5500 });
      expect(promo.status).toBe(201);
      expect((await cancel(promo.body.id)).status).toBe(204);
      expect((await db.select().from(bookingVoucherCredits).where(eq(bookingVoucherCredits.bookingId, promo.body.id)))).toEqual([]);

      const due = await purchase({ ...winningData, idempotencyKey: randomUUID(), voucherCode: undefined, expectedDueCents: 6500 });
      expect(due.status).toBe(201);
      // A test fixture can complete an otherwise future visit to exercise settlement.
      await db.update(reservations).set({ status: "completed" }).where(eq(reservations.id, due.body.id));
      const settlementPath = orgPath("/booking-calendar/" + due.body.id + "/payments");
      const settlement = { kind: "settlement", method: "simulated_card", amountCents: 6500, idempotencyKey: randomUUID() };
      const recorded = await change("post", settlementPath, settlement);
      expect(recorded.status).toBe(201);
      expect((await paymentHistory(due.body.id)).body.payment).toMatchObject({ paymentStatus: "paid", paidCents: 6500, outstandingCents: 0 });
      const reversal = { idempotencyKey: randomUUID(), amountCents: 6500, reason: "Synthetic reversal" };
      const refundPath = settlementPath + "/" + recorded.body.id + "/refunds";
      expect((await change("post", refundPath, reversal)).status).toBe(201);
      expect((await change("post", refundPath, reversal)).status).toBe(200);
      expect((await paymentHistory(due.body.id)).body.payment).toMatchObject({ paymentStatus: "refunded", refundedCents: 6500 });

      const calendarList = () => authed("get", orgPath("/booking-calendar") + "?" + new URLSearchParams({
        from: new Date(Date.now() - 86400000).toISOString(),
        to: new Date(Date.now() + 8 * 86400000).toISOString(),
      })).set(ip);
      expect((await calendarList()).body).toEqual(expect.arrayContaining([
        expect.objectContaining({ id: due.body.id, payment: expect.objectContaining({ paymentStatus: "refunded", refundedCents: 6500 }) }),
        expect.objectContaining({ id: third.body.id, statusOrigin: "business" }),
        expect.objectContaining({ id: promo.body.id, statusOrigin: "customer" }),
      ]));
      const rulesPath = orgPath("/locations/" + branch!.id + "/calendar-rules");
      const closed = { fromDate: date, throughDate: date, kind: "closed" };
      const special = { fromDate: date, throughDate: date, kind: "special", opens: "12:00", closes: "15:00" };
      expect((await change("post", rulesPath + "/preview", closed, outsider)).status).toBe(403);
      const statusPath = orgPath("/booking-calendar/" + due.body.id + "/status");
      await db.update(reservations).set({ status: "confirmed" }).where(eq(reservations.id, due.body.id));
      expect((await change("post", statusPath, { status: "no_show" })).status).toBe(409);
      const preview = await change("post", rulesPath + "/preview", closed);
      expect(preview.body).toMatchObject({ affectedCount: 1, appointments: [{ id: due.body.id }] });
      expect((await change("post", rulesPath, { rule: closed, expectedAffectedCount: 0 })).status).toBe(409);
      const closure = await change("post", rulesPath, { rule: closed, expectedAffectedCount: 1 });
      expect(closure.status).toBe(201);
      const specialPreview = await change("post", rulesPath + "/preview", special);
      expect(specialPreview.status).toBe(200);
      expect((await change("post", rulesPath, { rule: special, expectedAffectedCount: specialPreview.body.affectedCount })).status).toBe(201);
      expect((await change("post", rulesPath + "/preview", special)).status).toBe(409);
      const listing = await authed("get", rulesPath + "?fromDate=" + date + "&throughDate=" + date).set(ip);
      expect(listing.body).toMatchObject({ rules: expect.arrayContaining([expect.objectContaining({ kind: "closed" }), expect.objectContaining({ kind: "special" })]) });
      expect((await available({ bundleId: created.body.id })).body.slots).toEqual([]);
      expect((await db.select().from(reservations).where(eq(reservations.id, due.body.id)))[0]?.status).toBe("confirmed");
      expect((await authed("delete", rulesPath + "/" + closure.body.rule.id).set(ip)).status).toBe(204);
      const specialSlots = (await available({ bundleId: created.body.id })).body.slots as { startsAt: string; endsAt: string }[];
      expect(specialSlots.length).toBeGreaterThan(0);
      const berlinTime = new Intl.DateTimeFormat("de-DE", { timeZone: "Europe/Berlin", hour: "2-digit", minute: "2-digit" });
      expect(specialSlots.every((slot) => berlinTime.format(new Date(slot.startsAt)) >= "12:00" &&
        berlinTime.format(new Date(slot.endsAt)) <= "15:00")).toBe(true);
      await db.update(reservations).set({ startsAt: new Date(Date.now() - 3 * 3600000), endsAt: new Date(Date.now() - 2 * 3600000) })
        .where(eq(reservations.id, due.body.id));
      const previousSimulation = process.env.BEAUTYHUB_SIMULATE_NO_SHOW_CHARGES;
      process.env.BEAUTYHUB_SIMULATE_NO_SHOW_CHARGES = "1";
      try {
        const noShow = await Promise.all([1, 2].map(() => change("post", statusPath, { status: "no_show" })));
        expect(noShow.map(({ status }) => status)).toEqual([204, 204]);
        expect(await db.select().from(bookingEvents).where(and(eq(bookingEvents.bookingId, due.body.id),
          eq(bookingEvents.kind, "no_show_charge_simulated")))).toEqual([expect.objectContaining({ estimatedFeeCents: 10000 })]);
      } finally {
        if (previousSimulation === undefined) delete process.env.BEAUTYHUB_SIMULATE_NO_SHOW_CHARGES;
        else process.env.BEAUTYHUB_SIMULATE_NO_SHOW_CHARGES = previousSimulation;
      }
      const events = await db.select().from(bookingEvents).where(and(eq(bookingEvents.bookingId, due.body.id), eq(bookingEvents.kind, "no_show")));
      expect(events).toEqual([expect.objectContaining({ estimatedFeeCents: 10000 })]);
      const reportDates = {
        from: new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10),
        to: new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10),
        locationId: branch!.id,
        status: "no_show",
      };
      const noShowReport = () => authed("get", orgPath("/analytics")).set(ip).query(reportDates);
      const report = await noShowReport();
      expect(report.status).toBe(200);
      expect(report.body.locations).toEqual([expect.objectContaining({
        estimatedNoShowFeesCents: 10000, receivedCents: 6500, refundedCents: 6500,
      })]);
      expect((await calendarList()).body).toEqual(expect.arrayContaining([
        expect.objectContaining({ id: due.body.id, noShowFeeCents: 10000, status: "no_show" }),
      ]));
      expect((await db.select().from(auditEvents).where(and(eq(auditEvents.targetId, due.body.id),
        eq(auditEvents.action, "booking.status.confirmed.no_show.business")))).length).toBe(1);

      const receiptPath = orgPath("/ancillary-receipts");
      const feeReceipt = { kind: "no_show", bookingId: due.body.id, amountCents: 4000, method: "cash" };
      const giftReceipt = { kind: "gift", voucherId: vouchers[1]!.id, locationId: branch!.id, amountCents: 5000, method: "bank_transfer" };
      expect((await change("post", receiptPath, feeReceipt, outsider)).status).toBe(403);
      expect((await change("post", receiptPath, { ...feeReceipt, amountCents: 11000 })).status).toBe(409);
      const receipts = await Promise.all([change("post", receiptPath, feeReceipt), change("post", receiptPath, feeReceipt)]);
      expect(receipts.map(({ status }) => status).sort()).toEqual([200, 201]);
      expect((await change("post", receiptPath, { ...feeReceipt, amountCents: 3999 })).status).toBe(409);
      expect((await change("post", receiptPath, giftReceipt)).status).toBe(201);
      expect((await noShowReport()).body.locations).toEqual([expect.objectContaining({ noShowReceivedCents: 4000, giftSaleReceivedCents: 0, receivedCents: 6500 })]);
      const { status: _filter, ...allDates } = reportDates;
      const allReceipts = await authed("get", orgPath("/analytics")).set(ip).query(allDates);
      expect(allReceipts.body.locations).toEqual([expect.objectContaining({ noShowReceivedCents: 4000, giftSaleReceivedCents: 5000 })]);
      expect((await change("post", statusPath, { status: "completed", correctNoShow: true })).status).toBe(409);
      await db.delete(ancillaryReceipts).where(eq(ancillaryReceipts.bookingId, due.body.id));
      await db.delete(appointmentRefunds).where(eq(appointmentRefunds.paymentId, recorded.body.id));
      await db.delete(appointmentPayments).where(eq(appointmentPayments.id, recorded.body.id));
      expect((await change("post", statusPath, { status: "completed", correctNoShow: true }, outsider)).status).toBe(403);
      const correct = await Promise.all([1, 2].map(() => change("post", statusPath, { status: "completed", correctNoShow: true })));
      expect(correct.map(({ status }) => status)).toEqual([204, 204]);
      expect((await noShowReport()).body.locations).toEqual([expect.objectContaining({ estimatedNoShowFeesCents: 0 })]);
      expect((await db.select().from(auditEvents).where(and(eq(auditEvents.targetId, due.body.id),
        eq(auditEvents.action, "booking.status.no_show.completed.business")))).length).toBe(1);
      expect((await db.select().from(appointmentPayments).where(eq(appointmentPayments.bookingId, due.body.id)))).toEqual([]);

      expect((await change("put", path, { ...terms, priceCents: 8400 })).status).toBe(204);
      expect((await available({ bundleId: created.body.id })).body.bundle.priceCents).toBe(8400);
      expect((await quote()).body).toMatchObject({ priceCents: 8400, comparisonCents: 8000, savingsCents: null });
      await db.update(locations).set({ differentialPricing: true }).where(eq(locations.id, branch!.id));
      expect((await quote()).body).toMatchObject({ priceCents: 8400, comparisonCents: null, savingsCents: null });
      await db.update(serviceVariants).set({ archived: true }).where(eq(serviceVariants.id, variant!.id));
      expect((await catalog()).body).toEqual([]);
      expect((await quote()).status).toBe(404);
      expect((await change("put", path, { active: false })).status).toBe(204);
    } finally {
      await db.update(saasSubscriptions).set(originalPlan!).where(eq(saasSubscriptions.organizationId, orgId));
      await db.delete(ancillaryReceipts).where(eq(ancillaryReceipts.locationId, branch!.id));
      const bookings = await db.select({ id: reservations.id }).from(reservations).where(eq(reservations.locationId, branch!.id));
      if (bookings.length) {
        const ids = bookings.map(({ id }) => id);
        const payments = db.select({ id: appointmentPayments.id }).from(appointmentPayments).where(inArray(appointmentPayments.bookingId, ids));
        await db.delete(appointmentRefunds).where(inArray(appointmentRefunds.paymentId, payments));
        await db.delete(appointmentPayments).where(inArray(appointmentPayments.bookingId, ids));
        await db.delete(reservations).where(inArray(reservations.id, ids));
      }
      vi.unstubAllEnvs();
      if (emailProfile) await db.update(users).set(emailProfile).where(eq(users.id, ownerId));
      await db.delete(posVouchers).where(inArray(posVouchers.id, vouchers.map(({ id }) => id)));
      await db.delete(employeeServices).where(eq(employeeServices.employeeId, professional!.id));
      await db.delete(employees).where(eq(employees.id, professional!.id));
      await db.delete(serviceVariants).where(eq(serviceVariants.id, variant!.id));
      await db.delete(locations).where(eq(locations.id, branch!.id));
    }
  });

  it("limits radius searches to nearby public coordinates and sorts by distance", async () => {
    const place = { organizationId: orgId, categoryId, name: "Geo QA", description: "", city: "Geo QA",
      district: "", address: "QA", postalCode: "00001", imageKey: "illustration", published: true };
    const fixtures = await db.insert(locations).values([
      { ...place, slug: "geo-closest-" + suffix, latitude: 51.45, longitude: 7.01 },
      { ...place, slug: "geo-near-" + suffix, latitude: 51.48, longitude: 7.01 },
      { ...place, slug: "geo-far-" + suffix, latitude: 52.51, longitude: 13.41 },
      { ...place, slug: "geo-missing-" + suffix },
      { ...place, slug: "geo-hidden-" + suffix, latitude: 51.46, longitude: 7.01, published: false },
    ]).returning({ id: locations.id, slug: locations.slug });
    try {
      const near = (radiusKm: number) => request(app).post("/api/businesses/nearby")
        .set("X-Forwarded-For", "192.0.2.120").send({ q: "Geo QA", latitude: 51.45, longitude: 7.01, radiusKm });
      const response = await near(10);
      expect(response.status).toBe(200);
      expect(response.headers["cache-control"]).toBe("no-store");
      expect(response.body.map((row: { slug: string }) => row.slug)).toEqual(fixtures.slice(0, 2).map(({ slug }) => slug));
      expect(response.body[0].distanceKm).toBeCloseTo(0);
      expect(response.body[1].distanceKm).toBeGreaterThan(3);
      expect((await near(101)).status).toBe(400);
    } finally {
      await db.delete(locations).where(inArray(locations.id, fixtures.map(({ id }) => id)));
    }
  });

  it("filters address suggestions by postcode and signs only unambiguous building coordinates", async () => {
    const { suggestAddresses, confirmsBuilding } = await import("../services/geocoding");
    const search = { street: "Kettwiger Straße", houseNumber: "2", postalCode: "45127" };
    const exact = { street: search.street, housenumber: "2", postcode: "45127", city: "Essen", suburb: "Stadtkern",
      country_code: "de", result_type: "building", formatted: "Kettwiger Straße 2, Essen", lat: 51.45, lon: 7.01,
      rank: { confidence_building_level: 0.9 } };
    const street = { ...exact, result_type: "street", housenumber: undefined };
    const fetch = vi.fn().mockResolvedValueOnce(Response.json({ results: [exact, street, { ...exact, postcode: "45128" }] }))
      .mockResolvedValueOnce(Response.json({ results: [exact, { ...exact, lat: 51.46 }] }))
      .mockResolvedValueOnce(Response.json({ results: [street] }))
      .mockResolvedValueOnce(new Response(null, { status: 503 }));
    vi.stubEnv("GEOAPIFY_API_KEY", "synthetic-geocoding-key");
    vi.stubGlobal("fetch", fetch);
    try {
      const first = await suggestAddresses(orgId, search);
      expect(first).toHaveLength(1);
      expect(first[0]).toMatchObject({ city: "Essen", district: "Stadtkern", position: { latitude: 51.45, longitude: 7.01 } });
      expect(confirmsBuilding(orgId, { ...search, city: "Essen" }, 51.45, 7.01, first[0]!.position!.token)).toBe(true);
      expect((await suggestAddresses(orgId, search)).every(({ position }) => !position)).toBe(true);
      expect((await suggestAddresses(orgId, { ...search, houseNumber: "" }))[0]?.position).toBeUndefined();
      await expect(suggestAddresses(orgId, search)).rejects.toMatchObject({ status: 503 });
    } finally { vi.unstubAllEnvs(); vi.unstubAllGlobals(); }
  });

  it("accepts only matching building-level geocodes and binds confirmation to the address", async () => {
    const { geocodeAddress, confirmsBuilding } = await import("../services/geocoding");
    const address = { city: "Essen", postalCode: "45127", street: "Teststraße", houseNumber: "12a" };
    const match = { lat: 51.45, lon: 7.01, formatted: "Teststraße 12a, Essen", city: "Essen", country_code: "de",
      street: "Teststraße", postcode: "45127", housenumber: "12a", result_type: "building",
      rank: { confidence_building_level: 0.95 } };
    const fetch = vi.fn(async () => Response.json({ results: [{ ...match, result_type: "street" },
      { ...match, housenumber: "14" }, match] }));
    vi.stubGlobal("fetch", fetch);
    vi.stubEnv("GEOAPIFY_API_KEY", "synthetic-geocoding-key");
    try {
      const { matches } = await geocodeAddress(orgId, address);
      expect(matches).toHaveLength(1);
      const [result] = matches;
      expect(confirmsBuilding(orgId, address, result!.latitude, result!.longitude, result!.token)).toBe(true);
      expect(confirmsBuilding(otherOrg, address, result!.latitude, result!.longitude, result!.token)).toBe(false);
      expect(confirmsBuilding(orgId, { ...address, houseNumber: "14" }, result!.latitude, result!.longitude, result!.token)).toBe(false);
    } finally {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
    }
  });

  it("offers distinct published locality options for a German postal code", async () => {
    const postalCode = "00001";
    const place = { organizationId: orgId, categoryId, name: "QA postal", description: "", city: "QA Stadt",
      district: "Nord", address: "QA", postalCode, imageKey: "illustration", published: true };
    const fixtures = await db.insert(locations).values([
      { ...place, slug: "qa-postal-a-" + suffix },
      { ...place, slug: "qa-postal-b-" + suffix },
      { ...place, slug: "qa-postal-c-" + suffix, district: "Süd" },
      { ...place, slug: "qa-postal-d-" + suffix, district: "Unveröffentlicht", published: false },
    ]).returning({ id: locations.id });
    try {
      const lookup = (value: string) => request(app).get("/api/postal-places/" + value).set("X-Forwarded-For", "192.0.2.119");
      expect((await lookup(postalCode)).body).toEqual([
        { city: "QA Stadt", district: "Nord" }, { city: "QA Stadt", district: "Süd" },
      ]);
      expect((await lookup("00002")).body).toEqual([]);
      expect((await lookup("1234")).status).toBe(400);
    } finally {
      await db.delete(locations).where(inArray(locations.id, fixtures.map(({ id }) => id)));
    }
  });

  it("reconciles platform aggregates and applies audited intake settings", async () => {
    const analytics = "/api/admin/platform-analytics";
    const settings = "/api/admin/platform-settings";
    const call = (method: "get" | "post" | "put", path: string, actor = worker) =>
      authed(method, path, actor).set("X-Forwarded-For", "192.0.2.74");
    expect((await request(app).get(analytics)).status).toBe(401);
    expect((await call("get", analytics, owner)).status).toBe(403);
    expect((await call("put", settings, owner)).status).toBe(403);
    expect((await call("get", "/api/admin/system", owner)).status).toBe(403);
    expect((await call("get", "/api/admin/system", consumer)).status).toBe(403);
    await db.update(users).set({ isPlatformAdmin: true }).where(eq(users.id, workerId));
    const open = { businessRegistrationOpen: true, supportIntakeOpen: true };
    const closed = { businessRegistrationOpen: false, supportIntakeOpen: false };
    try {
      const system = await call("get", "/api/admin/system", worker);
      expect(system.status).toBe(200);
      expect(system.body).toMatchObject({ name: "Bookity" });
      expect(system.body).not.toHaveProperty("stages");
      const date = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin", dateStyle: "short" }).format(new Date());
      const report = await call("get", analytics).query({ from: date, to: date });
      expect(report.status).toBe(200);
      expect(report.body.timezone).toBe("Europe/Berlin");
      const activations = await db.select().from(saasChanges).where(eq(saasChanges.action, "activate"));
      expect(report.body.billing).toEqual({ activations: activations.length,
        simulatedCents: activations.reduce((sum, row) => sum + row.amountCents, 0) });
      expect(report.body.business.total).toBe((await db.select().from(organizations).where(eq(organizations.isDemo, false))).length);
      const cases = await db.select().from(supportCases);
      expect(report.body.support).toEqual({ open: cases.filter((row) => row.state === "open").length,
        resolved: cases.filter((row) => row.state === "resolved").length });
      expect((await call("get", analytics).query({ from: "2025-01-01", to: "2026-01-02" })).status).toBe(400);
      const support = "/api/me/support-cases";
      const original = { subject: "Intake fixture", body: "Testing the pause.", requestId: randomUUID() };
      const caseReply = await call("post", support, owner).send(original);
      expect(caseReply.status).toBe(201);
      expect((await call("get", settings)).body.current).toEqual(open);
      const toggle = { expected: open, next: closed };
      expect((await Promise.all([toggle, toggle].map((body) => call("put", settings).send(body))))
        .map(({ status }) => status)).toEqual([204, 204]);
      expect((await call("put", settings).send({ expected: open, next: { ...open, supportIntakeOpen: false } })).status).toBe(409);
      expect((await call("post", "/api/business-applications", "qa-applicant-" + suffix).send({
        requestId: randomUUID(), businessName: "Paused fixture", ownerName: "QA Owner", city: "Essen", postalCode: "45127", country: "DE", categoryIds: [categoryId], teamSize: "1",
      })).body.code).toBe("PLATFORM_INTAKE_PAUSED");
      expect((await call("post", support, owner).send({ ...original, requestId: randomUUID() })).body.code).toBe("PLATFORM_INTAKE_PAUSED");
      expect((await call("post", support, owner).send(original)).status).toBe(200);
      expect((await call("post", support + "/" + caseReply.body.id + "/messages", owner)
        .send({ body: "Existing conversations continue.", requestId: randomUUID() })).status).toBe(204);
      expect((await call("put", settings).send({ expected: closed, next: open })).status).toBe(204);
      const review = await call("get", settings);
      expect(review.body.current).toEqual(open);
      expect(review.body.history).toHaveLength(2);
      expect((await db.select().from(platformSettingChanges)).every((row) => row.actorId === workerId)).toBe(true);
    } finally {
      await db.update(platformSettings).set(open).where(eq(platformSettings.id, 1));
      await db.delete(platformSettingChanges).where(eq(platformSettingChanges.actorId, workerId));
      await db.update(users).set({ isPlatformAdmin: false }).where(eq(users.id, workerId));
    }
  });
  it("erases a consumer and closes a business only after resolving each appointment", async () => {
    const customer = "erasure-customer-" + suffix;
    const operator = "erasure-ops-" + suffix;
    const reason = "= erasure QA " + suffix;
    const [person] = await db.insert(users).values({ externalIdentityId: customer, accountDomain: "consumer",
      displayName: "Erasure QA", email: "erasure-qa@example.com", emailVerified: true }).returning();
    const [ops] = await db.insert(platformStaff).values({ providerId: operator, displayName: "Erasure Ops", isOwner: true }).returning();
    const business = await legacyWorkspace(owner, { name: "Closure QA", categoryId });
    const [location] = await db.select().from(locations).where(eq(locations.organizationId, business.id)).limit(1);
    await db.update(locations).set({ published: true }).where(eq(locations.id, location!.id));
    const [employee] = await db.insert(employees).values({ organizationId: business.id, locationId: location!.id, displayName: "QA" }).returning();
    const [policy] = await db.select().from(cancellationPolicies).where(eq(cancellationPolicies.organizationId, business.id)).limit(1);
    const starts = new Date(Date.now() + 86400000);
    const [booking] = await db.insert(reservations).values({
      locationId: location!.id, employeeId: employee!.id, source: "manual", guestName: "Existing QA",
      startsAt: starts, endsAt: new Date(+starts + 3600000), items: [], priceCents: 5000, durationMinutes: 60,
      policyVersion: policy!.version, policySnapshot: policy!, policyNoticeHours: 24,
      idempotencyKey: randomUUID(), requestHash: "erasure-test",
    }).returning();
    const self = "/api/me/self-erasure";
    const closure = "/api/organizations/" + business.id + "/closure";
    const management = "/api/ops/business-closures/" + business.id;
    const fresh = { "x-test-fresh-sign-in": "yes" };
    try {
      expect((await authed("post", self, customer).send({ confirmed: true, reason })).status).toBe(403);
      expect((await authed("post", self, customer).set(fresh).send({ confirmed: true, reason })).status).toBe(204);
      expect((await authed("get", "/api/me", customer)).status).toBe(401);
      const [erased] = await db.select().from(users).where(eq(users.id, person!.id));
      expect(erased).toMatchObject({ email: "", bookingEmailsEnabled: false });
      expect(await db.select().from(accountErasureJobs).where(eq(accountErasureJobs.providerId, customer))).toHaveLength(1);
      const csv = await authed("get", "/api/ops/erasure-feedback", operator);
      expect(csv.text).toContain("'" + reason);
      expect(csv.text).not.toContain(customer);
      expect((await authed("post", closure, outsider).set(fresh).send({ confirmed: true })).status).toBe(403);
      expect((await request(app).get("/api/businesses/" + location!.slug)).status).toBe(200);
      expect((await authed("post", closure).set(fresh).send({ confirmed: true })).status).toBe(204);
      expect((await request(app).get("/api/businesses/" + location!.slug)).status).toBe(404);
      expect((await authed("get", closure)).body.requestedAt).toBeTruthy();
      expect((await authed("get", "/api/organizations/" + business.id + "/workspace")).body.code).toBe("BUSINESS_CLOSURE");
      expect((await authed("get", management + "/appointments", owner)).status).toBe(403);
      expect((await authed("get", management + "/appointments", operator)).body.rows).toHaveLength(1);
      expect((await authed("post", management + "/finalize", operator).set(fresh).send({ obligationsSettled: true })).status).toBe(409);
      const resolve = () => authed("post", management + "/appointments/" + booking!.id, operator).send({ action: "cancelled" });
      expect((await resolve()).status).toBe(204);
      expect((await resolve()).status).toBe(409);
      expect((await authed("post", management + "/finalize", operator).set(fresh).send({ obligationsSettled: true })).status).toBe(204);
      expect((await db.select().from(reservations).where(eq(reservations.id, booking!.id)))[0]?.status).toBe("cancelled");
      expect((await db.select().from(businessClosures).where(eq(businessClosures.organizationId, business.id)))[0]?.finalizedBy).toBe(ops!.id);
      expect((await authed("get", "/api/ops/business-closures?finalized=true", operator)).body.rows)
        .toEqual(expect.arrayContaining([expect.objectContaining({ id: business.id, finalizedBy: ops!.id })]));
    } finally {
      await db.delete(reservations).where(eq(reservations.id, booking!.id));
      await db.delete(businessClosures).where(eq(businessClosures.organizationId, business.id));
      await db.delete(platformStaff).where(eq(platformStaff.id, ops!.id));
      await db.delete(erasureFeedback).where(eq(erasureFeedback.reason, reason));
      await db.delete(accountErasureJobs).where(eq(accountErasureJobs.providerId, customer));
      await db.delete(erasedTestIdentities).where(eq(erasedTestIdentities.providerDigest, createHash("sha256").update(customer).digest("hex")));
      await db.delete(users).where(eq(users.id, person!.id));
      orgIds.push(business.id);
    }
  });

  it("preserves all original synthetic businesses and services", async () => {
    const originals = await db.select().from(locations).where(inArray(locations.slug, ["atelier-haar", "studio-ruhe", "nail-atelier"]));
    expect(originals).toHaveLength(3);
    const originalServices = await db.select().from(services).where(inArray(services.locationId, originals.map((loc) => loc.id)));
    expect(originalServices).toHaveLength(9);
  });
  it("settles email add-ons once and bills closed-period overage without charging the open period", async () => {
    const [organization] = await db.insert(organizations).values({ name: "QA email billing" }).returning();
    const id = organization!.id;
    const period = new Date(Date.now() + 10 * 86400000);
    const path = "/api/organizations/" + id + "/email-billing";
    await db.insert(memberships).values({ organizationId: id, userId: ownerId, role: "owner" });
    await db.insert(saasSubscriptions).values({ organizationId: id, planCode: "starter", state: "active", periodEndsAt: period });
    await db.insert(emailQuotaUsage).values([
      { organizationId: id, periodEndsAt: period, essential: 765, essentialOverage: 15 },
      { organizationId: id, periodEndsAt: new Date(+period - 20 * 86400000), essential: 25, essentialOverage: 25 },
    ]);
    const cors = (method: "get" | "post", tail = "", actor = owner) => authed(method, path + tail, actor);
    const quota = () => authed("get", "/api/organizations/" + id + "/email-quota");
    const balance = async () => (await cors("get")).body;
    const overage = (expectedCents: number) => ({ kind: "overage", expectedCents, requestId: randomUUID() });
    const [testSecret, testPublishable, testWebhook, testOrigin, billingFlag] = [
      "BEAUTYHUB_STRIPE_TEST_SECRET_KEY", "BEAUTYHUB_STRIPE_TEST_PUBLISHABLE_KEY", "BEAUTYHUB_STRIPE_TEST_WEBHOOK_SECRET",
      "BEAUTYHUB_STRIPE_TEST_APP_URL", "BEAUTYHUB_STRIPE_TEST_EMAIL_BILLING",
    ];
    vi.stubEnv(testSecret!, "sk_test_fixture");
    vi.stubEnv(testPublishable!, "pk_test_fixture");
    vi.stubEnv(testWebhook!, "whsec_fixture");
    vi.stubEnv(testOrigin!, "http://localhost:18123");
    vi.stubEnv(billingFlag!, "1");
    const sessions = new Map<string, { id: string; livemode: boolean; mode: string; status: string;
      payment_status: string; amount_total: number; currency: string; url: string; metadata: { bookity_email_quota: string } }>();
    const fetchStripe = vi.fn<typeof fetch>(async (url, init) => {
      const endpoint = new URL(String(url)).pathname;
      if (endpoint === "/v1/checkout/sessions") {
        const fields = new URLSearchParams(String(init?.body));
        const ref = fields.get("metadata[bookity_email_quota]")!;
        expect(new Headers(init?.headers).get("Idempotency-Key")).toBe("bookity-email-quota-" + ref);
        const sessionId = "cs_test_" + ref.replaceAll("-", "");
        const saved = sessions.get(sessionId) ?? { id: sessionId, livemode: false, mode: "payment",
          status: "open", payment_status: "unpaid", amount_total: Number(fields.get("line_items[0][price_data][unit_amount]")),
          currency: "eur", url: "https://checkout.stripe.com/c/pay/" + sessionId, metadata: { bookity_email_quota: ref } };
        sessions.set(sessionId, saved);
        return Response.json(saved);
      }
      const saved = sessions.get(endpoint.split("/").at(-1)!);
      return Response.json(saved, { status: saved ? 200 : 404 });
    });
    vi.stubGlobal("fetch", fetchStripe);
    try {
      expect((await balance()).unbilledCents).toBe(25);
      expect((await cors("post", "/checkout").send(overage(50))).status).toBe(409);
      expect((await cors("get", "", outsider)).status).toBe(403);
      const addon = { kind: "addon", units: 500, expectedCents: 500, requestId: randomUUID() };
      expect((await cors("post", "/checkout").send({ ...addon, expectedCents: 501 })).status).toBe(409);
      const started = await cors("post", "/checkout").send(addon);
      expect(started.status).toBe(200);
      const first = [...sessions.values()][0]!;
      expect((await cors("post", "/checkout").send(addon)).body.id).toBe(started.body.id);
      expect(sessions.size).toBe(1);
      expect((await quota()).body).toMatchObject({ addonUnits: 0, remaining: 0, essentialOverage: 15 });
      first.status = "complete";
      first.payment_status = "paid";
      first.amount_total--;
      const finish = (sessionId: string) => cors("post", "/complete").send({ sessionId });
      expect((await finish(first.id)).status).toBe(409);
      first.amount_total++;
      expect((await Promise.all([finish(first.id), finish(first.id)])).map(({ body }) => body.status)).toEqual(["paid", "paid"]);
      expect((await quota()).body).toMatchObject({ addonUnits: 500, remaining: 500, essentialOverage: 15 });
      await db.insert(emailQuotaUsage).values({
        organizationId: id, periodEndsAt: new Date(+period - 30 * 86400000), essential: 35, essentialOverage: 35,
      });
      const starts = await Promise.all([overage(60), overage(60)].map((purchase) => cors("post", "/checkout").send(purchase)));
      expect(starts.map(({ status }) => status).sort()).toEqual([200, 409]);
      const overageCheckout = [...sessions.values()][1]!;
      expect(overageCheckout.amount_total).toBe(60);
      overageCheckout.status = "expired";
      expect((await finish(overageCheckout.id)).body.status).toBe("expired");
      expect((await balance()).unbilledCents).toBe(60);
      expect((await cors("post", "/checkout").send(overage(60))).status).toBe(200);
      const replacement = [...sessions.values()][2]!;
      replacement.status = "complete";
      replacement.payment_status = "paid";
      expect((await finish(replacement.id)).body.status).toBe("paid");
      expect((await balance()).unbilledCents).toBe(0);
      expect((await quota()).body.essentialOverage).toBe(15);
    } finally {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
      await db.delete(memberships).where(eq(memberships.organizationId, id));
      await db.delete(organizations).where(eq(organizations.id, id));
    }
  });


  it("runs Business Pro winback once per inactivity period and rechecks consent, future bookings and quota", async () => {
    const [organization] = await db.insert(organizations).values({ name: "QA Winback" }).returning();
    const id = organization!.id;
    const providerId = "qa-winback-recipient-" + suffix;
    const [recipient] = await db.insert(users).values({
      externalIdentityId: providerId, email: providerId + "@example.com", displayName: "QA Winback Recipient",
      emailVerified: true, accountDomain: "consumer",
    }).returning();
    const slug = "qa-winback-" + suffix;
    const period = new Date(Date.now() + 10 * 86400000);
    const [branch] = await db.insert(locations).values({
      organizationId: id, slug, name: "Winback Studio", categoryId, city: "Essen", district: "", address: "",
      postalCode: "45127", description: "", imageKey: "illustration",
    }).returning();
    const [professional] = await db.insert(employees).values({
      organizationId: id, locationId: branch!.id, displayName: "QA Winback Staff",
    }).returning();
    const [policy] = await db.select().from(cancellationPolicies).where(eq(cancellationPolicies.organizationId, orgId)).limit(1);
    await db.insert(memberships).values({ organizationId: id, userId: ownerId, role: "owner" });
    await db.insert(saasSubscriptions).values({ organizationId: id, planCode: "professional", state: "active", periodEndsAt: period });
    const makeBooking = async (days: number, status: "confirmed" | "completed") => {
      const startsAt = new Date(Date.now() + days * 86400000);
      const [row] = await db.insert(reservations).values({
        locationId: branch!.id, employeeId: professional!.id, userId: recipient!.id, status, startsAt,
        endsAt: new Date(+startsAt + 1800000), items: [], priceCents: 0, durationMinutes: 30,
        policyVersion: policy!.version, policyNoticeHours: policy!.noticeHours, policySnapshot: policy!,
        idempotencyKey: randomUUID(), requestHash: "fixture",
      }).returning();
      return row!;
    };
    const booking = await makeBooking(-45, "completed");
    const path = "/api/organizations/" + id + "/customer-winback";
    const consent = (value: boolean) => authed("put", "/api/me/business-marketing/" + id, providerId).send({ consent: value });
    const settings = (inactivityDays: number, enabled = true) => authed("put", path).send({ enabled, inactivityDays });
    const origin = new URL("http://localhost:18124");
    const local = await mkdtemp(join(tmpdir(), "bookity-winback-"));
    const provider = vi.fn(captureBookingEmails(local));
    const run = (now = new Date()) => deliverNextWinbackEmail(provider, origin, now);
    const quotaScope = and(eq(emailQuotaUsage.organizationId, id), eq(emailQuotaUsage.periodEndsAt, period));
    const delivery = async () => (await db.select().from(winbackDeliveries).where(eq(winbackDeliveries.bookingId, booking.id)))[0];
    try {
      expect((await authed("get", path)).status).toBe(403);
      expect((await settings(30)).status).toBe(403);
      await db.update(saasSubscriptions).set({ planCode: "business_pro" }).where(eq(saasSubscriptions.organizationId, id));
      expect((await authed("get", path)).body).toEqual({ enabled: false, inactivityDays: 60 });
      expect((await settings(45)).status).toBe(400);
      expect((await settings(90)).body).toEqual({ enabled: true, inactivityDays: 90 });
      expect((await consent(true)).status).toBe(204);
      expect(await run()).toBe(false);
      expect((await settings(60)).status).toBe(200);
      expect(await run()).toBe(false);
      expect((await settings(30)).status).toBe(200);
      expect((await consent(false)).status).toBe(204);
      expect(await run()).toBe(false);
      expect((await consent(true)).status).toBe(204);
      const future = await makeBooking(5, "confirmed");
      expect(await run()).toBe(false);
      await db.update(reservations).set({ status: "cancelled" }).where(eq(reservations.id, future.id));
      await db.insert(emailQuotaUsage).values({ organizationId: id, periodEndsAt: period, essential: 3000 });
      expect(await run()).toBe(true);
      expect(await delivery()).toMatchObject({ attempts: 0, deliveredAt: null });
      expect(provider).not.toHaveBeenCalled();
      expect((await consent(false)).status).toBe(204);
      const afterQuotaRetry = new Date(Date.now() + 3600000 + 1000);
      await db.update(emailQuotaUsage).set({ essential: 2999 }).where(quotaScope);
      expect(await run(afterQuotaRetry)).toBe(false);
      expect(provider).not.toHaveBeenCalled();
      expect((await consent(true)).status).toBe(204);
      await Promise.all([run(afterQuotaRetry), run(afterQuotaRetry)]);
      expect(provider).toHaveBeenCalledTimes(1);
      expect(await delivery()).toMatchObject({ attempts: 1, deliveredAt: expect.any(Date) });
      const mails = await readdir(local);
      expect(mails).toEqual(["winback-" + booking.id + ".json"]);
      const message = JSON.parse(readFileSync(join(local, mails[0]!), "utf8"));
      expect(message.text).toContain("/konto?business-marketing=" + id);
      expect((await db.select().from(emailQuotaUsage).where(quotaScope))[0]!.optional).toBe(1);
      await db.update(emailQuotaUsage).set({ essential: 2998 }).where(quotaScope);
      expect(await run(afterQuotaRetry)).toBe(false);
      const next = await makeBooking(-35, "completed");
      expect(await run(afterQuotaRetry)).toBe(true);
      expect(provider).toHaveBeenCalledTimes(2);
      expect(provider.mock.calls[1]![0]).toBe("winback-" + next.id);
    } finally {
      await rm(local, { recursive: true, force: true });
      await db.delete(businessMarketingPreferences).where(eq(businessMarketingPreferences.organizationId, id));
      await db.delete(reservations).where(eq(reservations.locationId, branch!.id));
      await db.delete(employees).where(eq(employees.id, professional!.id));
      await db.delete(locations).where(eq(locations.id, branch!.id));
      await db.delete(memberships).where(eq(memberships.organizationId, id));
      await db.delete(organizations).where(eq(organizations.id, id));
      await db.delete(users).where(eq(users.id, recipient!.id));
    }
  });
});
