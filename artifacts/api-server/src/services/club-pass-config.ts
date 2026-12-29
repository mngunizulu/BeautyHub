import { stripeTestConfig } from "./stripe-test";

export function clubPassConfig() {
  if (process.env.BEAUTYHUB_STRIPE_TEST_CLUB_PASSES !== "1" || process.env.RENDER === "true") return undefined;
  const config = stripeTestConfig();
  return config && ["localhost", "127.0.0.1"].includes(config.origin.hostname) ? config : undefined;
}
