import { createHmac, randomBytes } from "node:crypto";
import { and, eq, isNull, sql } from "drizzle-orm";
import { businessApplications, companyTrialIdentities, companyTrialKey, companyTrialVerifications, saasPlans } from "@workspace/db";
import { HttpError } from "../lib/http-error";
import type { BookingTransaction } from "./booking-quote";

type EvidenceFields = readonly string[];

async function activeCompanyTrialKey(tx: BookingTransaction) {
  const configured = process.env.BEAUTYHUB_COMPANY_TRIAL_HMAC_KEY?.trim().toLowerCase() || undefined;
  if (configured && !/^[0-9a-f]{64}$/.test(configured))
    throw new HttpError(503, "Der hinterlegte Schlüssel für die Firmenprüfung ist ungültig.", "COMPANY_TRIAL_CONFIG_REQUIRED");
  const read = async () => (await tx.select({ secret: companyTrialKey.secret }).from(companyTrialKey)
    .where(eq(companyTrialKey.id, "active")))[0]?.secret;
  let stored = await read();
  if (!stored) {
    await tx.execute(sql`select pg_advisory_xact_lock(1110716)`);
    stored = await read();
    if (!stored) {
      const existing = configured ? [] : await tx.select({ id: companyTrialIdentities.id }).from(companyTrialIdentities).limit(1);
      if (existing.length) throw new HttpError(503, "Für vorhandene Firmennachweise wird der bisherige Schlüssel benötigt.", "COMPANY_TRIAL_CONFIG_REQUIRED");
      stored = configured ?? randomBytes(32).toString("hex");
      await tx.insert(companyTrialKey).values({ id: "active", secret: stored });
    }
  }
  if (configured && configured !== stored)
    throw new HttpError(503, "Der hinterlegte Schlüssel stimmt nicht mit dem bestehenden Firmenabgleich überein.", "COMPANY_TRIAL_CONFIG_REQUIRED");
  return stored;
}

export async function companyEvidenceFingerprint(tx: BookingTransaction, type: "register" | "name_address", fields: EvidenceFields) {
  const key = await activeCompanyTrialKey(tx);
  const values = fields.map((value) => value.normalize("NFKC").trim().replace(/\s+/gu, " ").toLocaleLowerCase("de-DE"));
  return createHmac("sha256", Buffer.from(key, "hex")).update(JSON.stringify([type, "DE", ...values])).digest("hex");
}

export async function assertCompanyTrialAvailable(tx: BookingTransaction, applicationId: string, explicitDemo = false) {
  if (process.env.BEAUTYHUB_ENFORCE_COMPANY_TRIALS !== "1") return;
  const [plan] = await tx.select({ trialDays: saasPlans.trialDays }).from(saasPlans).where(eq(saasPlans.code, "professional")).for("share");
  if (!explicitDemo && plan?.trialDays === 0) return;

  const [verification] = await tx.select({ companyId: companyTrialVerifications.companyId, updatedAt: businessApplications.updatedAt,
    verifiedAt: companyTrialVerifications.verifiedAt })
    .from(companyTrialVerifications).innerJoin(businessApplications, eq(businessApplications.id, companyTrialVerifications.applicationId))
    .where(eq(companyTrialVerifications.applicationId, applicationId));
  if (!verification || verification.verifiedAt < verification.updatedAt)
    throw new HttpError(409, "Vor Vergabe eines Trials muss der aktuelle Firmennachweis geprüft werden.", "COMPANY_TRIAL_REVIEW_REQUIRED");
  const [claim] = await tx.update(companyTrialIdentities).set({ consumedAt: new Date() })
    .where(and(eq(companyTrialIdentities.id, verification.companyId), eq(companyTrialIdentities.historyReviewed, true),
      isNull(companyTrialIdentities.consumedAt))).returning({ id: companyTrialIdentities.id });
  if (claim) return;

  const [company] = await tx.select().from(companyTrialIdentities).where(eq(companyTrialIdentities.id, verification.companyId));
  if (company?.consumedAt)
    throw new HttpError(409, "Für diese Firma wurde bereits ein Trial erfasst.", "COMPANY_TRIAL_ALREADY_USED");
  throw new HttpError(409, "Die Trial-Historie der Firma muss manuell geprüft werden.", "COMPANY_TRIAL_REVIEW_REQUIRED");
}

