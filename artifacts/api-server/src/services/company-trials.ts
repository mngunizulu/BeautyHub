import { createHmac } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import { businessApplications, companyTrialIdentities, companyTrialVerifications, saasPlans } from "@workspace/db";
import { HttpError } from "../lib/http-error";
import type { BookingTransaction } from "./booking-quote";

type EvidenceFields = readonly string[];

export function companyEvidenceFingerprint(type: "register" | "name_address", fields: EvidenceFields) {
  const key = process.env.BEAUTYHUB_COMPANY_TRIAL_HMAC_KEY;
  if (!key || !/^[0-9a-f]{64}$/i.test(key))
    throw new HttpError(503, "Die Firmenprüfung ist in dieser Umgebung noch nicht eingerichtet.", "COMPANY_TRIAL_CONFIG_REQUIRED");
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

