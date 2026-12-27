import { and, eq, inArray, lte, or, isNull, notExists } from "drizzle-orm";
import { businessApplications as applications, businessApplicationEvents as events, businessApplicationPayments as payments, businessClosures, db, organizations, users } from "@workspace/db";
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
      !payment.firstAttemptAt || payment.status === "paid") return;
    if (payment.providerIntentId && payment.providerIntentId !== intent.id ||
        payment.providerCustomerId !== intent.customer || payment.amountCents !== intent.amount) {
      throw new HttpError(409, "Stripe-Testzahlung stimmt nicht mit dem freigegebenen Antrag überein.");
    }
    const status = intent.status === "succeeded" && intent.amount_received === payment.amountCents ? "paid"
      : intent.status === "processing" ? "processing"
      : (intent.status === "requires_action" || (intent.status === "requires_payment_method" && intent.last_payment_error?.code === "authentication_required")) ? "action_required"
      : intent.status === "requires_payment_method" || intent.status === "canceled" ? "failed" : "review";
    if (status === "paid" && application.organizationId) {
      await activateFirstBusinessPlan(tx, application.organizationId, { code: payment.planCode, amountCents: payment.amountCents, requestId: payment.id });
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
      await tx.update(applications).set({ organizationId, updatedAt: new Date() }).where(eq(applications.id, application.id));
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
    const [row] = await tx.select({ payment: payments }).from(payments)
      .innerJoin(applications, eq(applications.id, payments.applicationId))
      .where(and(eq(applications.status, "approved"), eq(payments.status, "queued"),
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
