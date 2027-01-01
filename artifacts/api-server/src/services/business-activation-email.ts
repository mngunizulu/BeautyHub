import { renderApplicationMail } from "./application-mail";
import { and, eq, isNull, lte, or, lt } from "drizzle-orm";
import { businessApplications as applications, businessApplicationEvents as events, db, organizations } from "@workspace/db";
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
  const [business] = await db.select({ paymentPending: organizations.firstPaymentPending }).from(organizations)
    .where(eq(organizations.id, claimed.organizationId));
  const link = new URL("/unternehmen/" + claimed.organizationId, origin).href;
  await provider("business-activated-" + claimed.id, {
    to: claimed.initial.businessEmail ?? claimed.contactEmail, calendar: "",
    ...renderApplicationMail("approve", claimed.initial.language ?? "de", claimed.businessName,
      { link, paymentPending: business?.paymentPending }),
  });
  await db.transaction(async (tx) => {
    const [sent] = await tx.update(applications).set({ activationMailSentAt: new Date() })
      .where(and(eq(applications.id, claimed.id), isNull(applications.activationMailSentAt))).returning({ id: applications.id });
    if (sent) await tx.insert(events).values({ applicationId: claimed.id, action: "activation_mail_sent", fromStatus: "approved", toStatus: "approved" });
  });
}
