import { stripeTestConfig } from "./stripe-test";

export function clubPassConfig() {
  if (process.env.BEAUTYHUB_STRIPE_TEST_CLUB_PASSES !== "1") return undefined;
  const config = stripeTestConfig();
  if (!config) return undefined;
  const { origin } = config;

  if (process.env.RENDER !== "true") {
    return ["localhost", "127.0.0.1"].includes(origin.hostname) ? config : undefined;
  }

  const approvedOrigin = process.env.BEAUTYHUB_STRIPE_TEST_CLUB_PASSES_PREVIEW_ORIGIN?.trim().replace(/\/$/, "");
  const serviceOrigin = process.env.RENDER_EXTERNAL_URL?.trim().replace(/\/$/, "");
  const connectSecret = process.env.BEAUTYHUB_STRIPE_TEST_CONNECT_WEBHOOK_SECRET;
  if (origin.protocol !== "https:" || origin.port || origin.pathname !== "/" ||
      !/^[a-z0-9][a-z0-9-]*\.onrender\.com$/.test(origin.hostname) ||
      origin.origin !== approvedOrigin || origin.origin !== serviceOrigin ||
      !/^whsec_\S+$/.test(connectSecret ?? "") || connectSecret === config.webhook) return undefined;

  return config;
}
