import { deliverNextSubscriptionInvoice } from "./services/subscription-invoices";
import { runAccountErasureMaintenance } from "./services/account-erasure";
import { runNextTestRenewal } from "./services/business-test-renewal";
import { applyDueSaasDowngrades } from "./services/saas-subscriptions";
import { deliverBusinessActivation } from "./services/business-activation-email";
import { runNextTestApplicationPayment } from "./services/business-application-payment";
import app from "./app";
import { configuredBookingEmailProvider, startBookingEmailDelivery } from "./services/booking-email-delivery";
import { logger } from "./lib/logger";
import { pool } from "@workspace/db";

const rawPort = process.env["PORT"];

if (!rawPort) {
  throw new Error(
    "PORT environment variable is required but was not provided.",
  );
}

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

const emailProvider = configuredBookingEmailProvider();
const stopDelivery = emailProvider ? startBookingEmailDelivery(emailProvider) : undefined;
let processingPayment = false;
const paymentTimer = setInterval(async () => {
  if (processingPayment) return;
  processingPayment = true;
  try { await runNextTestApplicationPayment(); }
  catch { logger.warn("Stripe test application payment could not be reconciled"); }
  try { await runNextTestRenewal(); }
  catch { logger.warn("Stripe test renewal could not be reconciled"); }
  try { await applyDueSaasDowngrades(); }
  catch { logger.warn("Scheduled SaaS downgrades could not be applied"); }
  try {
    const mode = process.env.BEAUTYHUB_BOOKING_EMAIL_MODE;
    if (emailProvider && (mode === "capture" || (mode === "resend" && process.env.BEAUTYHUB_SEND_STRIPE_TEST_INVOICES === "1")))
      await deliverNextSubscriptionInvoice(emailProvider, new Date(), mode === "capture");
  } catch { logger.warn("Subscription invoice email will retry"); }
  try { await deliverBusinessActivation(); }
  catch { logger.warn("Business activation email could not be delivered"); }
  try { await runAccountErasureMaintenance(); }
  catch { logger.warn("Account erasure maintenance will retry"); }
  finally { processingPayment = false; }
}, 5000);
paymentTimer.unref();
const server = app.listen(port, "0.0.0.0", () => {
  logger.info({ port }, "Server listening");
});
server.on("error", () => {
  logger.error("Unable to start API listener");
  process.exit(1);
});
for (const signal of ["SIGTERM", "SIGINT"]) {
  process.once(signal, () => {
    clearInterval(paymentTimer);
    server.close(() => { void Promise.resolve(stopDelivery?.()).then(() => pool.end()).finally(() => process.exit(0)); });
    setTimeout(() => process.exit(1), 10000).unref();
  });
}
