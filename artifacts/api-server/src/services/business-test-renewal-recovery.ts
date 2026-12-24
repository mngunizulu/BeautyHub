import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { z } from "zod/v4";
import { auditEvents, businessApplicationPayments, businessApplications, businessTestRenewals,
  db, memberships, organizations, saasSubscriptions } from "@workspace/db";
import { HttpError } from "../lib/http-error";
import type { BookingTransaction } from "./booking-quote";
import { localTestRenewalsEnabled } from "./business-test-renewal";
import { lockSaasOrganization } from "./saas-subscriptions";
import { paymentIntent, sandbox, stripeRequest, stripeTestConfig } from "./stripe-test";

const jobs = businessTestRenewals;
const payments = businessApplicationPayments;
const methods = z.enum(["card", "sepa_debit"]);
type Method = z.infer<typeof methods>;
export const recoverySessionId = z.string().regex(/^cs_test_[A-Za-z0-9]+$/);
const intentId = z.string().regex(/^pi_[A-Za-z0-9]+$/);
const recoverySession = sandbox.extend({
  id: recoverySessionId, mode: z.literal("setup"), customer: z.string(), status: z.string(),
  setup_intent: z.string().regex(/^seti_[A-Za-z0-9]+$/).nullish(), url: z.string().nullish(),
  metadata: z.object({ renewal: z.uuid(), previous_intent: intentId, authorised_method: methods }),
});
const mandate = sandbox.extend({ status: z.literal("succeeded"), customer: z.string(),
  payment_method: z.string().regex(/^pm_[A-Za-z0-9]+$/), usage: z.literal("off_session") });
const paymentMethod = sandbox.extend({ customer: z.string(), type: methods });
const unavailable = () => new HttpError(409, "Für diese Testverlängerung kann die Zahlungsmethode derzeit nicht geändert werden.");

async function scope(database: Pick<BookingTransaction, "select">, organizationId: string, renewalId: string, userId: string) {
  const [row] = await database.select({ job: jobs, payment: payments, subscription: saasSubscriptions,
    suspendedAt: organizations.suspendedAt, firstPaymentPending: organizations.firstPaymentPending })
    .from(jobs).innerJoin(payments, eq(payments.id, jobs.paymentId))
    .innerJoin(businessApplications, and(eq(businessApplications.id, payments.applicationId),
      eq(businessApplications.organizationId, jobs.organizationId), eq(businessApplications.status, "approved")))
    .innerJoin(organizations, eq(organizations.id, jobs.organizationId))
    .innerJoin(saasSubscriptions, eq(saasSubscriptions.organizationId, organizations.id))
    .innerJoin(memberships, and(eq(memberships.organizationId, organizations.id), eq(memberships.userId, userId),
      eq(memberships.role, "owner"), eq(memberships.status, "active")))
    .where(and(eq(jobs.id, renewalId), eq(jobs.organizationId, organizationId), eq(payments.businessUserId, userId)));
  if (!row) throw new HttpError(404, "Testverlängerung nicht gefunden.");
  return row;
}

function recoverable(row: Awaited<ReturnType<typeof scope>>) {
  const { job, payment, subscription } = row;
  return !row.suspendedAt && !row.firstPaymentPending && job.status === "failed" && job.providerIntentId &&
    payment.status === "paid" && payment.renewalConsentAt && !payment.renewalStoppedAt && payment.providerCustomerId &&
    subscription.state === "active" && !subscription.cancelAtPeriodEnd && !subscription.pendingPlanCode &&
    subscription.planCode === payment.planCode && +subscription.periodEndsAt === +job.dueAt;
}

export async function beginTestRenewalRecovery(organizationId: string, renewalId: string, userId: string,
  request: { requestId: string; method: Method; expectedAmountCents: number }) {
  if (!localTestRenewalsEnabled()) throw unavailable();
  const row = await scope(db, organizationId, renewalId, userId);
  if (!recoverable(row) || row.job.amountCents !== request.expectedAmountCents) throw unavailable();
  const callback = new URL("/unternehmen/" + organizationId, stripeTestConfig()!.origin).href + "?bereich=organisation";
  const session = await stripeRequest("checkout/sessions", recoverySession, {
    mode: "setup", customer: row.payment.providerCustomerId!, currency: "eur", "payment_method_types[0]": request.method,
    "managed_payments[enabled]": "false", "metadata[renewal]": renewalId,
    "metadata[previous_intent]": row.job.providerIntentId!, "metadata[authorised_method]": request.method,
    success_url: callback + "&renewal_session={CHECKOUT_SESSION_ID}", cancel_url: callback,
  }, "beautyhub-renewal-setup-" + renewalId + "-" + request.requestId);
  if (!session.url || new URL(session.url).origin !== "https://checkout.stripe.com") throw unavailable();
  return { url: session.url };
}

export async function finishTestRenewalRecovery(organizationId: string, userId: string, sessionId: string) {
  if (!localTestRenewalsEnabled()) throw unavailable();
  const session = await stripeRequest("checkout/sessions/" + recoverySessionId.parse(sessionId), recoverySession);
  const { renewal, previous_intent: previousIntent, authorised_method: kind } = session.metadata;
  const row = await scope(db, organizationId, renewal, userId);
  if (row.job.recoverySessionId === session.id) return;
  if (!recoverable(row) || session.status !== "complete" || !session.setup_intent ||
      session.customer !== row.payment.providerCustomerId || previousIntent !== row.job.providerIntentId) throw unavailable();
  const setup = await stripeRequest("setup_intents/" + session.setup_intent, mandate);
  const method = await stripeRequest("payment_methods/" + setup.payment_method, paymentMethod);
  if (setup.customer !== session.customer || method.customer !== session.customer || method.type !== kind) throw unavailable();

  await db.transaction(async (tx) => {
    await lockSaasOrganization(tx, organizationId);
    const current = await scope(tx, organizationId, renewal, userId);
    if (current.job.recoverySessionId === session.id) return;
    if (!recoverable(current) || current.job.providerIntentId !== previousIntent) throw unavailable();
    const path = "payment_intents/" + previousIntent;
    const previous = await stripeRequest(path, paymentIntent);
    if (previous.customer !== session.customer || previous.amount !== row.job.amountCents ||
        previous.metadata.beautyhub_payment !== (row.job.retryToken ?? renewal) || previous.amount_received !== 0 ||
        !["requires_payment_method", "requires_action", "canceled"].includes(previous.status)) throw unavailable();
    if (previous.status !== "canceled") {
      const cancelled = await stripeRequest(path + "/cancel", paymentIntent, { cancellation_reason: "requested_by_customer" },
        "beautyhub-renewal-cancel-" + previousIntent);
      if (cancelled.status !== "canceled" || cancelled.amount_received !== 0) throw unavailable();
    }
    const now = new Date();
    await tx.update(payments).set({ method: kind, providerMethodId: method.id }).where(eq(payments.id, current.payment.id));
    await tx.update(jobs).set({ status: "queued", providerIntentId: null, retryToken: randomUUID(),
      recoverySessionId: session.id, claimedAt: now, nextCheckAt: now }).where(eq(jobs.id, renewal));
    await tx.insert(auditEvents).values({ organizationId, actorId: userId, targetId: renewal,
      action: "stripe_test_renewal.payment_method_reauthorised" });
  });
}
