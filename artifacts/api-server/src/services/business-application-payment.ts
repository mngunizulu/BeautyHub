import { archiveSubscriptionInvoice } from "./subscription-invoices";
import { freeBillingPeriod, nextBillingMonth, scheduledBillingEnabled } from "./billing-schedule";
import { configuredBookingEmailProvider } from "./booking-email-delivery";
import { and, eq, inArray, lte, or, isNull, notExists } from "drizzle-orm";
import { businessApplications as applications, businessApplicationEvents as events, businessApplicationPayments as payments, businessClosures, db, organizations, saasSubscriptions, users } from "@workspace/db";
import { HttpError } from "../lib/http-error";
import { activateFirstBusinessPlan, provisionBusiness } from "../routes/organizations";
import { reconcileTestRenewal } from "./business-test-renewal";
import { paymentIntent, stripeRequest, stripeTestConfig, type TestPaymentIntent } from "./stripe-test";

const retryWindow = 20 * 3600000;
const validIntentId = /^pi_[A-Za-z0-9]+$/;

export async function reconcileTestPayment(intent: TestPaymentIntent) {
  await db.transaction(async (tx) => {
    const id = intent.metadata.beautyhub_payment;
    const [lookup] = await tx.select({ applicationId: payments.applicationId }).from(payments).where(eq(payments.id, id));
    if (!lookup) return;
    // Maintain application → payment lock order shared by setup and approval.
    const [application] = await tx.select().from(applications).where(eq(applications.id, lookup.applicationId)).for("update");
    const [payment] = await tx.select().from(payments).where(eq(payments.id, id)).for("update");
    if (!application || !payment || application.status !== "approved" || !(payment.approvedBy || payment.approvedByStaff) ||
      !payment.firstAttemptAt || payment.status === "paid" || payment.status === "cancelled") return;
    if (payment.providerIntentId && payment.providerIntentId !== intent.id ||
        payment.providerCustomerId !== intent.customer || payment.amountCents !== intent.amount) {
      throw new HttpError(409, "Stripe-Testzahlung stimmt nicht mit dem freigegebenen Antrag überein.");
    }
    const status = intent.status === "succeeded" && intent.amount_received === payment.amountCents ? "paid"
      : intent.status === "processing" ? "processing"
      : (intent.status === "requires_action" || (intent.status === "requires_payment_method" && intent.last_payment_error?.code === "authentication_required")) ? "action_required"
      : intent.status === "requires_payment_method" || intent.status === "canceled" ? "failed" : "review";
    let billedOrganization = application.organizationId;
    if (status === "paid" && application.organizationId) {
      await activateFirstBusinessPlan(tx, application.organizationId, { code: payment.planCode, amountCents: payment.amountCents, requestId: payment.id,
        periodEndsAt: payment.firstDueAt ? nextBillingMonth(payment.firstDueAt, payment.firstDueAt) : undefined,
        cancelAtPeriodEnd: !!payment.subscriptionCancelledAt });
      await tx.update(organizations).set({ firstPaymentPending: false }).where(eq(organizations.id, application.organizationId));
    } else if (status === "paid") {
      if (!application.details || application.businessUserId !== payment.businessUserId || !payment.businessUserId)
        throw new HttpError(409, "Der freigegebene Antrag muss geprüft werden.");
      const [owner] = await tx.select().from(users).where(eq(users.id, payment.businessUserId));
      if (!owner || owner.accountDomain !== "business" || owner.deletionRequestedAt) throw new HttpError(409, "Das Geschäftskonto muss geprüft werden.");
      const organizationId = await provisionBusiness(tx, { name: application.businessName, categoryId: application.initial.categoryIds[0]!,
        categoryIds: application.initial.categoryIds, address: application.details, paidPlan: {
          code: payment.planCode, amountCents: payment.amountCents, requestId: payment.id,
        } }, owner, payment.approvedBy);
      billedOrganization = organizationId;
      await tx.update(applications).set({ organizationId, updatedAt: new Date() }).where(eq(applications.id, application.id));
    }
    if (status === "paid" && billedOrganization) {
      const [subscription] = await tx.select({ periodEndsAt: saasSubscriptions.periodEndsAt }).from(saasSubscriptions)
        .where(eq(saasSubscriptions.organizationId, billedOrganization));
      const issuedAt = new Date();
      await archiveSubscriptionInvoice(tx, { id: payment.id, organizationId: billedOrganization, applicationId: application.id,
        paymentIntentId: intent.id, amountCents: payment.amountCents, planCode: payment.planCode, issuedAt,
        periodStartsAt: payment.firstDueAt ?? issuedAt, periodEndsAt: subscription!.periodEndsAt });
    }
    if (status !== payment.status || intent.id !== payment.providerIntentId) {
      await tx.update(payments).set({ status, providerIntentId: intent.id, nextAttemptAt: null }).where(eq(payments.id, id));
      await tx.insert(events).values({ applicationId: application.id, action: "stripe_test_" + status, fromStatus: "approved", toStatus: "approved" });
    }
  });
}

export async function refreshTestPayment(id: string) {
  if (!validIntentId.test(id)) throw new HttpError(400, "Ungültige Zahlungsreferenz.");
  const intent = await stripeRequest("payment_intents/" + id, paymentIntent);
  if (!(await reconcileTestRenewal(intent))) await reconcileTestPayment(intent);
}

export async function runNextTestApplicationPayment(now = new Date()) {
  if (!stripeTestConfig()) return false;
  const job = await db.transaction(async (tx) => {
    const [row] = await tx.select({ payment: payments, recipient: users.email, verified: users.emailVerified }).from(payments)
      .innerJoin(applications, eq(applications.id, payments.applicationId))
      .leftJoin(users, eq(users.id, payments.businessUserId))
      .where(and(eq(applications.status, "approved"), eq(payments.status, "queued"),
        scheduledBillingEnabled() ? undefined : eq(payments.scheduledBilling, false),
        notExists(tx.select({ id: businessClosures.organizationId }).from(businessClosures)
          .where(eq(businessClosures.organizationId, applications.organizationId))),
        or(isNull(payments.nextAttemptAt), lte(payments.nextAttemptAt, now))))
      .orderBy(payments.nextAttemptAt, payments.id).limit(1).for("update", { of: payments, skipLocked: true });
    if (!row) return undefined;
    const { payment } = row;
    if (!(payment.approvedBy || payment.approvedByStaff) || !payment.providerCustomerId || !payment.providerMethodId || !payment.businessUserId ||
        (payment.firstAttemptAt && +now - +payment.firstAttemptAt >= retryWindow)) {
      await tx.update(payments).set({ status: "review", nextAttemptAt: null }).where(eq(payments.id, payment.id));
      await tx.insert(events).values({ applicationId: payment.applicationId, action: "stripe_test_review", fromStatus: "approved", toStatus: "approved" });
      return undefined;
    }
    if (payment.scheduledBilling) {
      if (!payment.freePeriodEndsAt || !payment.firstDueAt) throw new Error("Missing first billing schedule.");
      if (payment.method === "sepa_debit" && !payment.sepaNoticeSentAt) {
        const recipient = row.verified ? row.recipient : null;
        const provider = process.env.BEAUTYHUB_BOOKING_EMAIL_MODE === "capture" ? configuredBookingEmailProvider() : undefined;
        const due = new Date(Math.max(+payment.freePeriodEndsAt, +now + freeBillingPeriod + 60000));
        const amount = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" }).format(payment.amountCents / 100);
        const date = new Intl.DateTimeFormat("de-DE", { timeZone: "Europe/Berlin", dateStyle: "long", timeStyle: "short" }).format(due);
        try {
          if (!provider || !recipient) throw new Error("SEPA notice capture unavailable");
          await provider("sepa-first-debit-" + payment.id, {
            to: recipient, subject: "Bookity · Vorabinformation zur ersten SEPA-Testabbuchung",
            text: `Wir reichen die erste SEPA-Testabbuchung über ${amount} am ${date} (deutsche Zeit) ein. Referenz: ${payment.id}.`,
            html: "", calendar: "",
          });
          await tx.update(payments).set({ sepaNoticeSentAt: now, firstDueAt: due, nextAttemptAt: due }).where(eq(payments.id, payment.id));
          await tx.insert(events).values({ applicationId: payment.applicationId, action: "sepa_first_notice_recorded", fromStatus: "approved", toStatus: "approved" });
        } catch {
          await tx.update(payments).set({ nextAttemptAt: new Date(+now + 5 * 60000) }).where(eq(payments.id, payment.id));
        }
        return undefined;
      }
      const notBefore = Math.max(+payment.freePeriodEndsAt, +payment.firstDueAt,
        payment.sepaNoticeSentAt ? +payment.sepaNoticeSentAt + freeBillingPeriod : 0);
      if (+now < notBefore) {
        await tx.update(payments).set({ nextAttemptAt: new Date(notBefore) }).where(eq(payments.id, payment.id));
        return undefined;
      }
    }
    await tx.update(payments).set({ firstAttemptAt: payment.firstAttemptAt ?? now, nextAttemptAt: new Date(+now + 60000) })
      .where(eq(payments.id, payment.id));
    return payment;
  });
  if (!job) return false;
  const intent = await stripeRequest("payment_intents", paymentIntent, {
    amount: String(job.amountCents), currency: "eur", customer: job.providerCustomerId!,
    payment_method: job.providerMethodId!, "payment_method_types[0]": job.method, confirm: "true",
    off_session: "true", "metadata[beautyhub_payment]": job.id,
  }, "beautyhub-first-payment-" + job.id);
  // A webhook may win the race. Read the canonical state after any concurrent transition.
  await refreshTestPayment(intent.id);
  return true;
}

export async function recoverTestPayment(applicationId: string, userId: string) {
  const [row] = await db.select().from(payments).where(and(eq(payments.applicationId, applicationId),
    eq(payments.businessUserId, userId), inArray(payments.status, ["action_required", "processing", "paid"])));
  const config = stripeTestConfig();
  if (!row?.providerIntentId || !config) throw new HttpError(404, "Keine bestätigbare Testzahlung gefunden.");
  const intent = await stripeRequest("payment_intents/" + row.providerIntentId, paymentIntent);
  if (intent.customer !== row.providerCustomerId || intent.metadata.beautyhub_payment !== row.id)
    throw new HttpError(409, "Die Zahlungsreferenz konnte nicht bestätigt werden.");
  await reconcileTestPayment(intent);
  const reauthenticate = intent.status === "requires_payment_method" && intent.last_payment_error?.code === "authentication_required";
  return { status: intent.status, publishableKey: config.client,
    clientSecret: intent.status === "requires_action" || reauthenticate ? intent.client_secret : null,
    confirmMethod: reauthenticate && row.method === "card" ? row.providerMethodId : null };
}
