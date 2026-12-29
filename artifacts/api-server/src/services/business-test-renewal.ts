import { archiveSubscriptionInvoice } from "./subscription-invoices";
import { nextBillingMonth } from "./billing-schedule";
import { and, eq, inArray, isNotNull, isNull, lte, ne, or } from "drizzle-orm";
import { businessApplications, businessApplicationPayments, businessTestRenewals, businessClosures, db, organizations, saasChanges, saasSubscriptions } from "@workspace/db";
import { HttpError } from "../lib/http-error";
import type { BookingTransaction } from "./booking-quote";
import { lockSaasOrganization } from "./saas-subscriptions";
import { paymentIntent, stripeRequest, stripeTestConfig, type TestPaymentIntent } from "./stripe-test";

const renewals = businessTestRenewals;
const payments = businessApplicationPayments;
const open = ["queued", "processing"] as const;

export function localTestRenewalsEnabled() {
  if (process.env.BEAUTYHUB_STRIPE_TEST_RENEWALS !== "1") return false;
  const config = stripeTestConfig();
  return !!config && ["localhost", "127.0.0.1"].includes(config.origin.hostname);
}

// Call within the same organization lock as the tariff change.
export async function stopLocalTestRenewals(tx: BookingTransaction, organizationId: string, now: Date) {
  const [unsettled] = await tx.select({ id: renewals.id }).from(renewals).where(and(
    eq(renewals.organizationId, organizationId), inArray(renewals.status, open),
  )).limit(1);
  if (unsettled) throw new HttpError(409, "Eine Testverlängerung wird noch verarbeitet.");
  const applications = tx.select({ id: businessApplications.id }).from(businessApplications)
    .where(eq(businessApplications.organizationId, organizationId));
  await tx.update(payments).set({ renewalStoppedAt: now }).where(and(
    inArray(payments.applicationId, applications), isNotNull(payments.renewalConsentAt), isNull(payments.renewalStoppedAt),
  ));
}

function nextMonth(dueAt: Date, anchor: Date) {
  const year = dueAt.getUTCFullYear(), month = dueAt.getUTCMonth() + 1;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month, Math.min(lastDay, anchor.getUTCDate()),
    dueAt.getUTCHours(), dueAt.getUTCMinutes(), dueAt.getUTCSeconds()));
}

export async function runNextTestRenewal(now = new Date()) {
  if (!localTestRenewalsEnabled()) return false;
  const queued = await db.transaction(async (tx) => {
    const [job] = await tx.select().from(renewals).where(and(inArray(renewals.status, open), lte(renewals.nextCheckAt, now)))
      .orderBy(renewals.nextCheckAt).limit(1).for("update", { skipLocked: true });
    if (!job) return undefined;
    if (!job.providerIntentId && +now - +job.claimedAt >= 20 * 3600000) {
      await tx.update(renewals).set({ status: "review" }).where(eq(renewals.id, job.id));
      return undefined;
    }
    await tx.update(renewals).set({ nextCheckAt: new Date(+now + 60000) }).where(eq(renewals.id, job.id));
    return job;
  });
  const job = queued ?? await db.transaction(async (tx) => {
    const [candidate] = await tx.select({ organizationId: organizations.id, paymentId: payments.id,
      amountCents: payments.amountCents, dueAt: saasSubscriptions.periodEndsAt, planCode: payments.planCode })
      .from(payments).innerJoin(businessApplications, eq(businessApplications.id, payments.applicationId))
      .innerJoin(organizations, eq(organizations.id, businessApplications.organizationId))
      .innerJoin(saasSubscriptions, eq(saasSubscriptions.organizationId, organizations.id))
      .leftJoin(renewals, and(eq(renewals.organizationId, organizations.id), eq(renewals.dueAt, saasSubscriptions.periodEndsAt)))
      .where(and(eq(businessApplications.status, "approved"), eq(payments.status, "paid"),
        isNotNull(payments.providerCustomerId), isNotNull(payments.providerMethodId), isNotNull(payments.renewalConsentAt),
        isNull(payments.renewalStoppedAt), isNull(renewals.id), isNull(organizations.suspendedAt), eq(organizations.firstPaymentPending, false),
        eq(saasSubscriptions.state, "active"), eq(saasSubscriptions.cancelAtPeriodEnd, false), isNull(saasSubscriptions.pendingPlanCode),
        eq(saasSubscriptions.planCode, payments.planCode), lte(saasSubscriptions.periodEndsAt, now)))
      .orderBy(saasSubscriptions.periodEndsAt).limit(1).for("update", { of: organizations, skipLocked: true });
    if (!candidate) return undefined;
    // Confirm eligibility again after acquiring the organization lock.
    const [current] = await tx.select().from(saasSubscriptions).where(eq(saasSubscriptions.organizationId, candidate.organizationId));
    const [payment] = await tx.select().from(payments).where(eq(payments.id, candidate.paymentId));
    if (!current || !payment || payment.renewalStoppedAt || current.cancelAtPeriodEnd || current.pendingPlanCode || current.state !== "active" ||
        current.planCode !== candidate.planCode || +current.periodEndsAt !== +candidate.dueAt) return undefined;
    const { planCode: _planCode, ...row } = candidate;
    const [created] = await tx.insert(renewals).values({ ...row, status: "queued", claimedAt: now, nextCheckAt: new Date(+now + 60000) })
      .onConflictDoNothing().returning();
    return created;
  });
  if (!job) return false;
  if (!job.providerIntentId) {
    const [closure] = await db.select({ id: businessClosures.organizationId }).from(businessClosures)
      .where(eq(businessClosures.organizationId, job.organizationId));
    if (closure) {
      await db.update(renewals).set({ status: "review" }).where(and(eq(renewals.id, job.id), isNull(renewals.providerIntentId)));
      return false;
    }
  }
  const [payment] = await db.select().from(payments).where(eq(payments.id, job.paymentId));
  if (!payment?.providerCustomerId || !payment.providerMethodId) {
    await db.update(renewals).set({ status: "review" }).where(and(eq(renewals.id, job.id), ne(renewals.status, "paid")));
    return false;
  }
  const attempt = job.retryToken ?? job.id;
  const intent = job.providerIntentId
    ? await stripeRequest("payment_intents/" + job.providerIntentId, paymentIntent)
    : await stripeRequest("payment_intents", paymentIntent, {
      amount: String(job.amountCents), currency: "eur", customer: payment.providerCustomerId,
      payment_method: payment.providerMethodId, "payment_method_types[0]": payment.method, confirm: "true",
      off_session: "true", "metadata[beautyhub_payment]": attempt,
    }, "beautyhub-test-renewal-" + attempt);
  await reconcileTestRenewal(intent, now);
  return true;
}

export async function reconcileTestRenewal(intent: TestPaymentIntent, now = new Date()) {
  const id = intent.metadata.beautyhub_payment;
  return db.transaction(async (tx) => {
    const [lookup] = await tx.select({ id: renewals.id, organizationId: renewals.organizationId }).from(renewals)
      .where(or(eq(renewals.id, id), eq(renewals.retryToken, id)));
    if (!lookup) return false;
    await lockSaasOrganization(tx, lookup.organizationId);
    const [job] = await tx.select().from(renewals).where(eq(renewals.id, lookup.id)).for("update");
    if (!job || (job.retryToken ?? job.id) !== id || job.status === "paid" || job.status === "failed") return true;
    const [payment] = await tx.select().from(payments).where(eq(payments.id, job.paymentId));
    if (!payment || intent.customer !== payment.providerCustomerId || intent.amount !== job.amountCents ||
        (job.providerIntentId && job.providerIntentId !== intent.id)) {
      throw new HttpError(409, "Die Stripe-Testzahlung passt nicht zur Verlängerung.");
    }
    let status: typeof renewals.$inferSelect.status = intent.status === "processing" ? "processing"
      : ["canceled", "requires_payment_method", "requires_action"].includes(intent.status) ? "failed" : "review";
    if (intent.status === "succeeded" && intent.amount_received === job.amountCents) {
      const [current] = await tx.select().from(saasSubscriptions).where(eq(saasSubscriptions.organizationId, job.organizationId));
      const [initial] = await tx.select({ createdAt: saasChanges.createdAt }).from(saasChanges)
        .where(and(eq(saasChanges.organizationId, job.organizationId), eq(saasChanges.requestId, payment.id)));
      const scheduledEnd = payment.firstDueAt ? nextBillingMonth(job.dueAt, payment.firstDueAt)
        : nextMonth(job.dueAt, initial?.createdAt ?? job.dueAt);
      let invoiceEnd = scheduledEnd;
      if (current && initial && current.state === "active" && !current.cancelAtPeriodEnd && !current.pendingPlanCode &&
          current.planCode === payment.planCode && +current.periodEndsAt === +job.dueAt) {
        const periodEndsAt = scheduledEnd > now ? scheduledEnd : payment.firstDueAt ? nextBillingMonth(now, payment.firstDueAt) : nextMonth(now, initial.createdAt);
        invoiceEnd = periodEndsAt;
        await tx.update(saasSubscriptions).set({ periodEndsAt }).where(eq(saasSubscriptions.organizationId, job.organizationId));
        await tx.insert(saasChanges).values({ organizationId: job.organizationId, requestId: job.id,
          action: "activate", planCode: current.planCode, amountCents: job.amountCents, periodEndsAt });
        status = "paid";
      }
      await archiveSubscriptionInvoice(tx, { id: job.id, organizationId: job.organizationId, applicationId: payment.applicationId,
        paymentIntentId: intent.id, amountCents: job.amountCents, planCode: payment.planCode, issuedAt: now,
        periodStartsAt: job.dueAt, periodEndsAt: invoiceEnd });
    }
    await tx.update(renewals).set({ status, providerIntentId: intent.id, nextCheckAt: new Date(+now + 60000) }).where(eq(renewals.id, job.id));
    return true;
  });
}
