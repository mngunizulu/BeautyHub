import { and, eq } from "drizzle-orm";
import { z } from "zod/v4";
import { db, paymentReferences, type User } from "@workspace/db";
import { HttpError } from "../lib/http-error";
import { sandbox, stripeRequest, stripeTestConfig } from "./stripe-test";

export const stripeCustomerCardProvider = "stripe-test-customer-card";
export const bookingCardProviderPrefix = "stripe-test-booking-card:";
export const noShowAuthorizationVersion = "sandbox-no-show-v1";
export const cardSetupSessionId = z.string().regex(/^cs_test_[A-Za-z0-9]+$/);
const checkoutSession = sandbox.extend({
  id: cardSetupSessionId, mode: z.literal("setup"), status: z.string(), customer: z.string(),
  setup_intent: z.string().regex(/^seti_[A-Za-z0-9]+$/).nullish(), url: z.string().nullish(),
  metadata: z.object({ beautyhub_customer_card: z.uuid() }),
});
const mandate = sandbox.extend({ status: z.literal("succeeded"), customer: z.string(),
  payment_method: z.string().regex(/^pm_[A-Za-z0-9]+$/), usage: z.literal("off_session") });
const card = sandbox.extend({ customer: z.string(), type: z.literal("card") });
const stripeCustomer = sandbox.extend({ id: z.string().regex(/^cus_[A-Za-z0-9]+$/) });
const unavailable = () => new HttpError(409, "Die Stripe-Kartenhinterlegung ist hier nicht verfügbar.");

export function customerCardSetupEnabled() {
  if (process.env.BEAUTYHUB_STRIPE_TEST_CUSTOMER_CARDS !== "1") return false;
  const config = stripeTestConfig();
  if (!config) return false;
  const { origin } = config;
  if (process.env.RENDER !== "true") return ["localhost", "127.0.0.1"].includes(origin.hostname);

  const expected = process.env.BEAUTYHUB_STRIPE_TEST_CUSTOMER_CARDS_PREVIEW_ORIGIN?.trim();
  const actual = process.env.RENDER_EXTERNAL_URL?.trim();
  return origin.protocol === "https:" && !origin.port && origin.pathname === "/" &&
    /^[a-z0-9][a-z0-9-]*\.onrender\.com$/.test(origin.hostname) &&
    origin.origin === expected?.replace(/\/$/, "") && origin.origin === actual?.replace(/\/$/, "");
}

const referenceFor = (userId: string, provider: string) =>
  and(eq(paymentReferences.userId, userId), eq(paymentReferences.provider, provider));

export async function beginCustomerCardSetup(user: User, requestId: string, saveForFuture: boolean, booking?: { slug: string; organizationId: string }) {
  if (!customerCardSetupEnabled() || user.deletionRequestedAt) throw unavailable();
  if (!saveForFuture && !booking) throw new HttpError(400, "Bitte bestätige das Speichern für spätere Buchungen.");
  const provider = saveForFuture ? stripeCustomerCardProvider : bookingCardProviderPrefix + requestId;
  const filter = referenceFor(user.id, provider);
  let [reference] = await db.select().from(paymentReferences).where(filter);
  if (reference?.status === "active") throw new HttpError(409, "Für dieses Konto ist bereits eine Stripe-Testkarte hinterlegt.");
  if (!reference) {
    const customer = await stripeRequest("customers", stripeCustomer, {
      "metadata[beautyhub_customer_card_owner]": user.id,
    }, "beautyhub-customer-card-" + user.id + "-" + provider);
    [reference] = await db.insert(paymentReferences).values({
      userId: user.id, provider, providerCustomerId: customer.id,
      bookingOrganizationId: saveForFuture ? null : booking?.organizationId,
      bookingCardExpiresAt: saveForFuture ? null : new Date(Date.now() + 86400000),
      saveCardAcceptedAt: saveForFuture ? new Date() : null,
    }).onConflictDoNothing().returning();
    if (!reference) [reference] = await db.select().from(paymentReferences).where(filter);
  }
  if (!reference || reference.status !== "pending" ||
      !saveForFuture && (reference.bookingOrganizationId !== booking?.organizationId || !reference.bookingCardExpiresAt
        || +reference.bookingCardExpiresAt <= Date.now())) throw unavailable();
  if (saveForFuture && !reference.saveCardAcceptedAt) {
    await db.update(paymentReferences).set({ saveCardAcceptedAt: new Date() }).where(eq(paymentReferences.id, reference.id));
  }
  const returnUrl = new URL("/konto", stripeTestConfig()!.origin);
  if (booking) returnUrl.searchParams.set("buchung", booking.slug);
  const url = returnUrl.href;
  const checkout = await stripeRequest("checkout/sessions", checkoutSession, {
    mode: "setup", customer: reference.providerCustomerId, currency: "eur", "payment_method_types[0]": "card",
    "managed_payments[enabled]": "false", "metadata[beautyhub_customer_card]": reference.id,
    success_url: url + (booking ? "&" : "?") + "card_setup={CHECKOUT_SESSION_ID}", cancel_url: url,
  }, "beautyhub-customer-card-setup-" + reference.id + "-" + requestId);
  if (!checkout.url || new URL(checkout.url).origin !== "https://checkout.stripe.com") throw unavailable();
  return { url: checkout.url };
}

export async function finishCustomerCardSetup(user: User, sessionId: string) {
  if (!customerCardSetupEnabled() || user.deletionRequestedAt) throw unavailable();
  const session = await stripeRequest("checkout/sessions/" + cardSetupSessionId.parse(sessionId), checkoutSession);
  const scope = and(eq(paymentReferences.userId, user.id), eq(paymentReferences.id, session.metadata.beautyhub_customer_card));
  const [reference] = await db.select().from(paymentReferences).where(scope);
  if (!reference || (reference.provider !== stripeCustomerCardProvider && !reference.provider.startsWith(bookingCardProviderPrefix))
      || (reference.bookingCardExpiresAt && +reference.bookingCardExpiresAt <= Date.now())) throw unavailable();
  if (session.status !== "complete" || !session.setup_intent || session.customer !== reference.providerCustomerId ||
      session.metadata.beautyhub_customer_card !== reference.id) throw unavailable();
  const setup = await stripeRequest("setup_intents/" + session.setup_intent, mandate);
  const method = await stripeRequest("payment_methods/" + setup.payment_method, card);
  if (setup.customer !== reference.providerCustomerId || method.customer !== reference.providerCustomerId) throw unavailable();
  const [activated] = await db.update(paymentReferences).set({ status: "active", providerMethodId: method.id })
    .where(and(scope, eq(paymentReferences.status, "pending"))).returning({ id: paymentReferences.id });
  if (!activated) {
    const [existing] = await db.select().from(paymentReferences).where(scope);
    if (existing?.status !== "active" || existing.providerMethodId !== method.id) throw unavailable();
  }
}
