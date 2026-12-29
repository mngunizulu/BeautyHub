import { z } from "zod/v4";
import { rateLimit } from "express-rate-limit";
import { confirmsBuilding, geocodeAddress, geocodeInput, suggestAddresses, suggestionInput } from "../services/geocoding";
import { Router, type IRouter } from "express";
import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import {
  db, businessApplications, businessApplicationPayments, saasSubscriptions, saasChanges, organizations, memberships, categories, organizationCategories, locations, openingHours, employees, services, cancellationPolicies, auditEvents,
} from "@workspace/db";
import {
  SaveOrganizationProfileBody, SaveBusinessLocationBody,
  SetBusinessPublicationBody,
} from "@workspace/api-zod";
import { requireAuthentication, requireOrganization, allowRoles } from "../middlewares/authentication";
import { input, uuid, emailOrEmpty, validHours } from "../lib/input";
import { HttpError } from "../lib/http-error";
import { myOrganizations, workspace, publicationIssues } from "../services/workspace";
import type { BookingTransaction } from "../services/booking-quote";
import type { User } from "@workspace/db";
import { requireLocationCapacity, startSaasTrial } from "../services/saas-subscriptions";
import { staffRouter } from "./staff";
import { serviceAdminRouter } from "./service-admin";

const router: IRouter = Router();

async function selectedCategories(primary: string, all: string[] = [primary], tx: Pick<BookingTransaction, "select"> = db) {
  const ids = [...new Set(all)];
  if (ids.length !== all.length || !ids.includes(primary)) throw new HttpError(400, "Ungültige Kategorieauswahl.");
  const available = await tx.select({ id: categories.id }).from(categories).where(inArray(categories.id, ids));
  if (available.length !== ids.length) throw new HttpError(400, "Ungültige Unternehmenskategorie.");
  return ids.filter((id) => id !== primary);
}

const slugify = (name: string) => name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50) || "studio";
router.use("/organizations", requireAuthentication);
router.get("/organizations", async (req, res): Promise<void> => { res.json(await myOrganizations(req.identity!.id)); });
router.post("/organizations", async () => { throw new HttpError(403, "Bitte reiche einen Betriebsantrag unter Für Unternehmen ein.", "BUSINESS_APPLICATION_REQUIRED"); });

export async function provisionBusiness(tx: BookingTransaction, data: { name: string; categoryId: string; categoryIds?: string[]; pendingPayment?: boolean; demo?: { code: NonNullable<typeof organizations.$inferSelect["demoPlanCode"]>; endsAt: Date }; locationLimit?: number; paidPlan?: { code: "starter" | "professional" | "business_pro" | "enterprise"; amountCents: number; requestId: string }; address?: { street: string; houseNumber: string; postalCode: string; city: string } }, identity: User, actorId: string | null) {
    const additional = await selectedCategories(data.categoryId, data.categoryIds, tx);
    const [org] = await tx.insert(organizations).values({ name: data.name.trim(), firstPaymentPending: data.pendingPayment ?? false, contractLocationLimit: data.locationLimit, demoApplicationOnly: !!data.demo, demoPlanCode: data.demo?.code, demoAccessEndsAt: data.demo?.endsAt }).returning();
    if (data.paidPlan) await activateFirstBusinessPlan(tx, org!.id, data.paidPlan);
    else if (!data.pendingPayment && !data.demo) await startSaasTrial(tx, org!.id);
    if (additional.length) await tx.insert(organizationCategories).values(additional.map((categoryId) => ({ organizationId: org!.id, categoryId })));
    await tx.insert(memberships).values({ userId: identity.id, organizationId: org!.id, role: "owner" });
    const [location] = await tx.insert(locations).values({
      organizationId: org!.id, categoryId: data.categoryId, name: org!.name, slug: `${slugify(org!.name)}-${randomUUID().slice(0, 8)}`,
      description: "", district: "", address: data.address ? data.address.street + " " + data.address.houseNumber : "", postalCode: data.address?.postalCode ?? "", city: data.address?.city ?? "", street: data.address?.street ?? "", houseNumber: data.address?.houseNumber ?? "", imageKey: "illustration",
    }).returning();
    await tx.insert(employees).values({
      organizationId: org!.id, locationId: location!.id, userId: identity.id,
      displayName: identity.displayName, email: identity.email,
    });
    await tx.insert(cancellationPolicies).values({ organizationId: org!.id });
    if (actorId) await tx.insert(auditEvents).values({ organizationId: org!.id, actorId, action: "organization.created", targetId: org!.id });
    return org!.id;
}

export async function activateFirstBusinessPlan(tx: BookingTransaction, organizationId: string, plan: { code: "starter" | "professional" | "business_pro" | "enterprise"; amountCents: number; requestId: string; periodEndsAt?: Date; cancelAtPeriodEnd?: boolean }) {
      const now = new Date();
      const lastDay = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 2, 0)).getUTCDate();
      const periodEndsAt = plan.periodEndsAt ?? new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, Math.min(now.getUTCDate(), lastDay),
        now.getUTCHours(), now.getUTCMinutes(), now.getUTCSeconds()));
      const { code: planCode, amountCents, requestId } = plan;
      await tx.insert(saasSubscriptions).values({ organizationId, planCode, state: "active", periodEndsAt, cancelAtPeriodEnd: plan.cancelAtPeriodEnd ?? false });
      await tx.insert(saasChanges).values({ organizationId, requestId, action: "activate", planCode, amountCents, periodEndsAt });
}

router.use("/organizations/:organizationId", requireOrganization);
router.post("/organizations/:organizationId/geocode", allowRoles("owner", "manager"),
  rateLimit({ windowMs: 60_000, limit: 10, keyGenerator: (req) => req.identity!.id }),
  async (req, res) => {
    res.json(await geocodeAddress(uuid(req.params.organizationId), input(geocodeInput, req.body)));
  });
router.get("/organizations/:organizationId/address-suggestions", allowRoles("owner", "manager"),
  rateLimit({ windowMs: 60_000, limit: 20, keyGenerator: (req) => req.identity!.id }),
  async (req, res) => {
    res.json(await suggestAddresses(uuid(req.params.organizationId), input(suggestionInput, req.query)));
  });
const bookingCardPath = "/organizations/:organizationId/booking-card";
router.get(bookingCardPath, allowRoles("owner", "manager"), async (req, res) => {
  const [business] = await db.select({ required: organizations.bookingCardRequired }).from(organizations)
    .where(eq(organizations.id, uuid(req.params.organizationId)));
  res.json({ required: business?.required ?? null });
});
router.put(bookingCardPath, allowRoles("owner"), async (req, res) => {
  const organizationId = uuid(req.params.organizationId);
  const { required } = input(z.strictObject({ required: z.boolean() }), req.body);
  await db.transaction(async (tx) => {
    const [prior] = await tx.select({ required: organizations.bookingCardRequired }).from(organizations)
      .where(eq(organizations.id, organizationId)).for("update");
    if (prior?.required === required) return;
    if (!required || prior?.required === false) {
      const [latest] = await tx.select().from(cancellationPolicies).where(eq(cancellationPolicies.organizationId, organizationId))
        .orderBy(desc(cancellationPolicies.version)).limit(1);
      if (latest && (latest.lateFeeValue || latest.noShowFeeValue)) {
        const { id: _id, createdAt: _createdAt, ...policy } = latest;
        await tx.insert(cancellationPolicies).values({ ...policy, version: latest.version + 1, lateFeeValue: 0, noShowFeeValue: 0 });
      }
    }
    await tx.update(organizations).set({ bookingCardRequired: required }).where(eq(organizations.id, organizationId));
    await tx.insert(auditEvents).values({ organizationId, actorId: req.identity!.id,
      targetId: organizationId, action: required ? "booking.card_required" : "booking.card_optional" });
  });
  res.status(204).end();
});

router.get("/organizations/:organizationId/onboarding-status", async (req, res) => {
  const [row] = await db.select({ pending: organizations.firstPaymentPending,
    demoEndsAt: organizations.demoAccessEndsAt, demoOnly: organizations.demoApplicationOnly, applicationId: businessApplications.id, paymentStatus: businessApplicationPayments.status, freePeriodEndsAt: businessApplicationPayments.freePeriodEndsAt, plan: businessApplicationPayments.planCode })
    .from(organizations).leftJoin(businessApplications, eq(businessApplications.organizationId, organizations.id))
    .leftJoin(businessApplicationPayments, eq(businessApplicationPayments.applicationId, businessApplications.id))
    .where(eq(organizations.id, uuid(req.params.organizationId)));
  res.json(row ?? { pending: false });
});
router.get("/organizations/:organizationId/workspace", async (req, res): Promise<void> => {
  res.json(await workspace(uuid(req.params.organizationId), req.organizationRole!, req.identity!.id));
});
router.use("/organizations/:organizationId", serviceAdminRouter);
router.use("/organizations/:organizationId", staffRouter);

router.put("/organizations/:organizationId/profile", allowRoles("owner", "manager"), async (req, res): Promise<void> => {
  const orgId = uuid(req.params.organizationId);
  const data = input(SaveOrganizationProfileBody.strict(), req.body);
  if (data.name.trim().length < 2) throw new HttpError(400, "Unternehmensname benötigt mindestens zwei Zeichen.");
  emailOrEmpty(data.contactEmail);
  if (data.website && !/^https?:\/\/[^.\s]+\.[^\s]+$/.test(data.website)) throw new HttpError(400, "Website muss eine vollständige http(s)-Adresse sein.");
  for (const url of [data.socialUrl, data.logoUrl]) {
    if (url && (!URL.canParse(url) || new URL(url).protocol !== "https:")) {
      throw new HttpError(400, "Logo und Social-Media-Link benötigen eine vollständige HTTPS-Adresse.");
    }
  }
  const additional = await selectedCategories(data.categoryId, data.categoryIds);
  const [live] = await db.select().from(locations).where(and(eq(locations.organizationId, orgId), eq(locations.published, true)));
  if (live && (!data.description.trim() || !data.contactEmail || !data.phone)) throw new HttpError(400, "Veröffentlichte Profile benötigen Beschreibung und Kontaktdaten. Bitte zuerst unveröffentlichen.");
  const { categoryId, categoryIds, onboardingStep, ...profile } = data;
  await db.transaction(async (tx) => {
    await tx.update(organizations).set({ ...profile, name: data.name.trim(), onboardingStep: String(onboardingStep) }).where(eq(organizations.id, orgId));
    await tx.update(locations).set({ description: data.description, categoryId }).where(eq(locations.organizationId, orgId));
    if (categoryIds !== undefined) {
      await tx.delete(organizationCategories).where(eq(organizationCategories.organizationId, orgId));
      if (additional.length) await tx.insert(organizationCategories).values(additional.map((categoryId) => ({ organizationId: orgId, categoryId })));
    } else {
      await tx.delete(organizationCategories).where(and(eq(organizationCategories.organizationId, orgId), eq(organizationCategories.categoryId, categoryId)));
    }
  });
  res.json(await workspace(orgId, req.organizationRole!, req.identity!.id));
});

async function saveLocation(req: Parameters<import("express").RequestHandler>[0], create: boolean): Promise<void> {
  const orgId = uuid(req.params.organizationId);
  const data = input(SaveBusinessLocationBody.strict(), req.body);
  if (data.name.trim().length < 2) throw new HttpError(400, "Standortname benötigt mindestens zwei Zeichen.");
  validHours(data.openingHours);
  try { new Intl.DateTimeFormat("de-DE", { timeZone: data.timezone }); } catch { throw new HttpError(400, "Ungültige IANA-Zeitzone."); }
  if ((data.latitude == null) !== (data.longitude == null)) throw new HttpError(400, "Koordinaten müssen als vollständiges Paar angegeben werden.");
  const [reference] = await db.select().from(locations).where(eq(locations.organizationId, orgId)).orderBy(asc(locations.createdAt), asc(locations.id));
  if (!reference) throw new HttpError(404, "Standort nicht gefunden.");
  let locationId = create ? randomUUID() : uuid(req.params.locationId);
  const [existing] = create ? [] : await db.select().from(locations).where(and(eq(locations.id, locationId), eq(locations.organizationId, orgId)));
  if (!create && !existing) throw new HttpError(404, "Standort nicht gefunden.");
  if (existing?.published && (!data.city.trim() || !data.street.trim() || !data.houseNumber.trim() || !/^\d{5}$/.test(data.postalCode) || !data.openingHours.length)) {
    throw new HttpError(400, "Veröffentlichte Standorte benötigen vollständige Adresse und Öffnungszeiten.");
  }
  const { openingHours: hours, ...fields } = data;
  const token = req.get("X-Geocode-Confirmation");
  const samePosition = existing && data.latitude === existing.latitude && data.longitude === existing.longitude;
  const addressChanged = existing && ["street", "houseNumber", "postalCode", "city"].some((key) => {
    const field = key as "street" | "houseNumber" | "postalCode" | "city";
    return data[field].trim() !== existing[field].trim();
  });
  const building = token && fields.latitude != null && fields.longitude != null
    && confirmsBuilding(orgId, fields, fields.latitude, fields.longitude, token);
  if (token && !building) throw new HttpError(409, "Die Adressprüfung ist abgelaufen oder die Adresse wurde geändert.");
  if (!building && addressChanged && samePosition) {
    fields.latitude = null;
    fields.longitude = null;
  }
  const coordinateQuality = building ? "building"
    : fields.latitude == null ? null
    : samePosition && !addressChanged ? existing.coordinateQuality : "manual";
  await db.transaction(async (tx) => {
    if (create) {
      await requireLocationCapacity(tx, orgId);
      const [location] = await tx.insert(locations).values({
        ...fields, coordinateQuality, organizationId: orgId, categoryId: reference.categoryId,
        description: reference.description, imageKey: "illustration", address: `${data.street} ${data.houseNumber}`.trim(),
        slug: `${slugify(data.name)}-${randomUUID().slice(0, 8)}`, id: locationId,
      }).returning();
      locationId = location!.id;
    } else {
      await tx.update(locations).set({ ...fields, coordinateQuality, address: `${data.street} ${data.houseNumber}`.trim() }).where(eq(locations.id, locationId));
      await tx.delete(openingHours).where(eq(openingHours.locationId, locationId));
    }
    if (hours.length) await tx.insert(openingHours).values(hours.map((hour) => ({ ...hour, locationId })));
  });
}
router.post("/organizations/:organizationId/locations", allowRoles("owner", "manager"), async (req, res): Promise<void> => {
  await saveLocation(req, true);
  res.status(201).json(await workspace(uuid(req.params.organizationId), req.organizationRole!, req.identity!.id));
});
router.put("/organizations/:organizationId/locations/:locationId", allowRoles("owner", "manager"), async (req, res): Promise<void> => {
  await saveLocation(req, false);
  res.json(await workspace(uuid(req.params.organizationId), req.organizationRole!, req.identity!.id));
});
router.put("/organizations/:organizationId/publication", allowRoles("owner"), async (req, res): Promise<void> => {
  const orgId = uuid(req.params.organizationId);
  const data = input(SetBusinessPublicationBody.strict(), req.body);
  await db.transaction(async (tx) => {
    const [org] = await tx.select().from(organizations).where(eq(organizations.id, orgId)).for("update");
    const [location] = await tx.select().from(locations).where(and(eq(locations.id, data.locationId), eq(locations.organizationId, orgId)));
    if (!location) throw new HttpError(404, "Standort nicht gefunden.");
    if (data.published) {
      if (org?.firstPaymentPending) throw new HttpError(409, "Veröffentlichung nach bestätigter Erstzahlung möglich.", "FIRST_PAYMENT_PENDING");
      const catalog = await tx.select().from(services).where(eq(services.locationId, location.id));
      const staff = await tx.select().from(employees).where(eq(employees.locationId, location.id));
      const hours = await tx.select().from(openingHours).where(eq(openingHours.locationId, location.id));
      const issues = publicationIssues(org!, location, catalog, staff);
      if (!hours.length) issues.push("Öffnungszeiten fehlen.");
      if (issues.length) throw new HttpError(400, issues.join(" "), "INCOMPLETE_BUSINESS");
    }
    await tx.update(locations).set({ published: data.published }).where(eq(locations.id, location.id));
    await tx.insert(auditEvents).values({ organizationId: orgId, actorId: req.identity!.id, action: data.published ? "location.published" : "location.unpublished", targetId: location.id });
  });
  res.json(await workspace(orgId, req.organizationRole!, req.identity!.id));
});
export default router;
