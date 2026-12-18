import { and, eq, isNull, lte, or, lt } from "drizzle-orm";
import { businessApplications as applications, businessApplicationEvents as events, db } from "@workspace/db";
import { configuredBookingEmailProvider } from "./booking-email-delivery";
import { onboardingOrigin } from "./business-enrollment";

export async function deliverBusinessActivation() {
  const provider = configuredBookingEmailProvider();
  if (!provider) return;
  const origin = onboardingOrigin();
  const claimed = await db.transaction(async (tx) => {
    const [row] = await tx.select().from(applications).where(and(eq(applications.status, "approved"),
      eq(applications.activationMailQueued, true), isNull(applications.activationMailSentAt),
      lt(applications.activationMailAttempts, 5),
      or(isNull(applications.activationMailRetryAt), lte(applications.activationMailRetryAt, new Date()))))
      .limit(1).for("update", { skipLocked: true });
    if (!row?.organizationId) return undefined;
    await tx.update(applications).set({ activationMailAttempts: row.activationMailAttempts + 1,
      activationMailRetryAt: new Date(Date.now() + 2 ** row.activationMailAttempts * 60000) }).where(eq(applications.id, row.id));
    return row;
  });
  if (!claimed?.organizationId) return;
  const url = new URL("/unternehmen/" + claimed.organizationId, origin).href;
  await provider("business-activated-" + claimed.id, {
    to: claimed.initial.businessEmail ?? claimed.contactEmail, calendar: "", subject: "BeautyHub · Geschäftskonto freigegeben",
    text: "Dein Geschäftskonto wurde freigegeben. Du kannst dein Dashboard öffnen: " + url +
      "\nDer Stand deiner Erstzahlung und der Veröffentlichung ist im Dashboard ersichtlich.",
    html: '<p>Dein Geschäftskonto wurde freigegeben.</p><p><a href="' + url + '">Betriebsdashboard öffnen</a></p>',
  });
  await db.transaction(async (tx) => {
    const [sent] = await tx.update(applications).set({ activationMailSentAt: new Date() })
      .where(and(eq(applications.id, claimed.id), isNull(applications.activationMailSentAt))).returning({ id: applications.id });
    if (sent) await tx.insert(events).values({ applicationId: claimed.id, action: "activation_mail_sent", fromStatus: "approved", toStatus: "approved" });
  });
}
