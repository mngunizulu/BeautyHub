import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod/v4";
import { HttpError } from "../lib/http-error";

export type StripeTestConfig = {
  key: string;
  webhook: string;
  client: string;
  origin: URL;
};

export function stripeTestConfig(): StripeTestConfig | undefined {
  const key = process.env.BEAUTYHUB_STRIPE_TEST_SECRET_KEY;
  if (!key) return undefined;
  const webhook = process.env.BEAUTYHUB_STRIPE_TEST_WEBHOOK_SECRET;
  const client = process.env.BEAUTYHUB_STRIPE_TEST_PUBLISHABLE_KEY;
  const rawUrl = process.env.BEAUTYHUB_STRIPE_TEST_APP_URL;
  const origin = rawUrl && URL.canParse(rawUrl) ? new URL(rawUrl) : undefined;
  const missing = [
    !/^(sk|rk|rkcs)_test_/.test(key) ? "BEAUTYHUB_STRIPE_TEST_SECRET_KEY" : "",
    !webhook?.startsWith("whsec_") ? "BEAUTYHUB_STRIPE_TEST_WEBHOOK_SECRET" : "",
    !client?.startsWith("pk_test_") ? "BEAUTYHUB_STRIPE_TEST_PUBLISHABLE_KEY" : "",
    !origin || origin.username || origin.password || origin.search || origin.hash ||
      !(origin.protocol === "https:" ||
        (origin.protocol === "http:" && ["localhost", "127.0.0.1"].includes(origin.hostname))) ? "BEAUTYHUB_STRIPE_TEST_APP_URL" : "",
  ].filter(Boolean);
  if (missing.length) {
    throw new HttpError(503, `Stripe-Testmodus ist unvollständig konfiguriert: ${missing.join(", ")}`);
  }
  return { key, webhook: webhook!, client: client!, origin: origin! };
}

export async function stripeRequest<T>(path: string, schema: z.ZodType<T>, fields?: Record<string, string>, idempotencyKey?: string, connectedAccount?: string) {
  const config = stripeTestConfig();
  if (!config) throw new HttpError(503, "Stripe-Testmodus ist nicht eingerichtet.");
  // Checkout setup uses the versioned payment_method_types contract.
  const response = await fetch("https://api.stripe.com/v1/" + path, {
    method: fields ? "POST" : "GET",
    headers: { "Stripe-Version": "2025-02-24.acacia", Authorization: "Bearer " + config.key,
      ...(fields ? { "Content-Type": "application/x-www-form-urlencoded" } : {}),
      ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
      ...(connectedAccount ? { "Stripe-Account": connectedAccount } : {}) },
    body: fields ? new URLSearchParams(fields) : undefined,
    signal: AbortSignal.timeout(8000), redirect: "error",
  });
  const result = await response.json();
  const rejected = z.object({ error: z.object({ payment_intent: z.unknown().optional() }) }).safeParse(result);
  const parsed = schema.safeParse(response.ok ? result : rejected.data?.error.payment_intent);
  if (!parsed.success) throw new HttpError(502, "Stripe-Testanfrage konnte nicht bestätigt werden.");
  return parsed.data;
}

export const sandbox = z.object({ id: z.string(), livemode: z.literal(false) });
export const paymentIntent = sandbox.extend({
  id: z.string().regex(/^pi_[A-Za-z0-9]+$/), customer: z.string(), amount: z.number().int(),
  amount_received: z.number().int(), currency: z.literal("eur"), status: z.string(),
  metadata: z.object({ beautyhub_payment: z.uuid() }), last_payment_error: z.object({ code: z.string().optional() }).nullish(), client_secret: z.string().nullable().optional(),
});
export type TestPaymentIntent = z.infer<typeof paymentIntent>;

export function verifyStripeTestEvent(raw: Buffer, signature: string, secret: string, now = Date.now()) {
  const parts = signature.split(",").map((part) => part.trim());
  const timestamp = parts.find((part) => /^t=\d+$/.test(part))?.slice(2);
  if (!timestamp || Math.abs(now / 1000 - Number(timestamp)) > 300) throw new HttpError(400, "Ungültige Stripe-Signatur.");
  const expected = createHmac("sha256", secret).update(timestamp + ".").update(raw).digest();
  if (!parts.some((part) => /^v1=[a-f0-9]{64}$/.test(part) &&
    timingSafeEqual(expected, Buffer.from(part.slice(3), "hex")))) throw new HttpError(400, "Ungültige Stripe-Signatur.");
  try {
    return z.object({ livemode: z.literal(false), type: z.string(), data: z.object({ object: z.unknown() }) }).parse(JSON.parse(raw.toString("utf8")));
  } catch {
    throw new HttpError(400, "Nur gültige Stripe-Testereignisse werden akzeptiert.");
  }
}
