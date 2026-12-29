import { createHash, randomBytes } from "node:crypto";
import { and, desc, eq, gt, inArray } from "drizzle-orm";
import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod/v4";
import { businessApplications as applications, businessApplicationEvents as events, categories, db } from "@workspace/db";
import { HttpError } from "../lib/http-error";
import { input } from "../lib/input";
import { configuredBookingEmailProvider } from "../services/booking-email-delivery";
import { onboardingOrigin } from "../services/business-enrollment";
import { requirePlatformIntake } from "../services/platform-settings";

const path = "/business-intake";
const digest = (token: string) => createHash("sha256").update(token).digest("hex");
const form = z.strictObject({
  requestId: z.uuid(), businessName: z.string().trim().min(2).max(120), ownerName: z.string().trim().min(2).max(120),
  contactEmail: z.email().max(254).transform((email) => email.toLowerCase()), country: z.literal("DE"),
  postalCode: z.string().regex(/^\d{5}$/), city: z.string().trim().min(1).max(120),
  street: z.string().trim().min(1).max(120), houseNumber: z.string().trim().min(1).max(20),
  phone: z.string().trim().regex(/^[+0-9 ()/.-]{6,40}$/),
  categoryIds: z.array(z.uuid()).min(1).max(10), teamSize: z.enum(["1", "2-4", "5-7", "8+"]),
  locationCount: z.number().int().min(1).max(1000), message: z.string().trim().max(1000).optional(),
  plan: z.enum(["starter", "professional", "business_pro", "enterprise", "demo"]).optional(), source: z.string().trim().max(120).optional(),
});
export const publicBusinessIntakeRouter = Router();
publicBusinessIntakeRouter.use(path, (_req, res, next) => { res.set("Cache-Control", "no-store"); next(); });
publicBusinessIntakeRouter.post(path, rateLimit({ windowMs: 3600000, limit: 12 }), async (req, res) => {
  const { requestId, businessName, city, ownerName, teamSize, contactEmail, ...initial } = input(form, req.body);
  const token = randomBytes(32).toString("base64url");
  const event = await db.transaction(async (tx) => {
    await requirePlatformIntake(tx, "businessRegistrationOpen");
    const selected = await tx.select({ id: categories.id }).from(categories).where(inArray(categories.id, initial.categoryIds));
    if (selected.length !== initial.categoryIds.length) throw new HttpError(400, "Ungültige Kategorieauswahl.");
    const [row] = await tx.insert(applications).values({ id: requestId, businessName, city, ownerName, teamSize, contactEmail, initial,
      trackingHash: digest(token), trackingExpiresAt: new Date(Date.now() + 30 * 86400000),
    }).onConflictDoNothing({ target: applications.id }).returning({ id: applications.id });
    if (!row) return undefined;
    const [record] = await tx.insert(events).values({ applicationId: row.id, action: "received", toStatus: "received" }).returning({ id: events.id });
    return record;
  });
  let emailSent = false;
  if (event) {
    try {
      const provider = configuredBookingEmailProvider();
      if (provider) {
        const url = new URL("/betriebsantrag/status#" + token, onboardingOrigin()).href;
        await provider(event.id, { to: contactEmail, calendar: "", subject: "Bookity · Betriebsantrag eingegangen",
          text: "Dein Betriebsantrag ist eingegangen. Vorgangsnummer " + requestId + "\nStatus abrufen: " + url,
          html: '<p>Dein Betriebsantrag ist eingegangen. Vorgangsnummer ' + requestId + '</p><p><a href="' + url + '">Status abrufen</a></p>' });
        emailSent = true;
      }
    } catch { /* The application remains recorded for administrative follow-up. */ }
  }
  res.status(202).json({ id: requestId, emailSent });
});
publicBusinessIntakeRouter.post(path + "/status", rateLimit({ windowMs: 60000, limit: 30 }), async (req, res) => {
  const { token } = input(z.strictObject({ token: z.string().regex(/^[A-Za-z0-9_-]{43}$/) }), req.body);
  const [row] = await db.select({ id: applications.id, status: applications.status, updatedAt: applications.updatedAt })
    .from(applications).where(and(eq(applications.trackingHash, digest(token)), gt(applications.trackingExpiresAt, new Date())));
  if (!row) throw new HttpError(404, "Statuslink ungültig oder abgelaufen.");
  const [feedback] = ["changes_requested", "rejected"].includes(row.status)
    ? await db.select({ note: events.note }).from(events).where(and(eq(events.applicationId, row.id), eq(events.toStatus, row.status))).orderBy(desc(events.createdAt), desc(events.id)).limit(1) : [];
  res.json({ ...row, feedback: feedback?.note ?? null });
});
