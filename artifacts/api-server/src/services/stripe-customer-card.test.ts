import { afterEach, describe, expect, it, vi } from "vitest";
import { customerCardSetupEnabled } from "./stripe-customer-card";

const preview = "https://bookity-test.onrender.com";

function config(origin: string, render = false) {
  vi.stubEnv("BEAUTYHUB_STRIPE_TEST_CUSTOMER_CARDS", "1");
  vi.stubEnv("BEAUTYHUB_STRIPE_TEST_CUSTOMER_CARDS_PREVIEW_ORIGIN", "");
  vi.stubEnv("BEAUTYHUB_STRIPE_TEST_APP_URL", origin);
  vi.stubEnv("BEAUTYHUB_STRIPE_TEST_SECRET_KEY", "sk_test_fixture");
  vi.stubEnv("BEAUTYHUB_STRIPE_TEST_PUBLISHABLE_KEY", "pk_test_fixture");
  vi.stubEnv("BEAUTYHUB_STRIPE_TEST_WEBHOOK_SECRET", "whsec_fixture");
  vi.stubEnv("RENDER", render ? "true" : "");
  vi.stubEnv("RENDER_EXTERNAL_URL", render ? origin : "");
}

afterEach(() => vi.unstubAllEnvs());

describe("customer card sandbox scope", () => {
  it("preserves loopback testing and requires explicit activation", () => {
    config("http://localhost:18125");
    expect(customerCardSetupEnabled()).toBe(true);
    config("http://127.0.0.1:18125");
    expect(customerCardSetupEnabled()).toBe(true);
    vi.stubEnv("BEAUTYHUB_STRIPE_TEST_CUSTOMER_CARDS", "0");
    expect(customerCardSetupEnabled()).toBe(false);
  });

  it("accepts only the explicitly approved and matching Render service origin", () => {
    config(preview, true);
    expect(customerCardSetupEnabled()).toBe(false);
    vi.stubEnv("BEAUTYHUB_STRIPE_TEST_CUSTOMER_CARDS_PREVIEW_ORIGIN", preview);
    expect(customerCardSetupEnabled()).toBe(true);
    vi.stubEnv("RENDER_EXTERNAL_URL", "https://another-service.onrender.com");
    expect(customerCardSetupEnabled()).toBe(false);
    vi.stubEnv("RENDER_EXTERNAL_URL", preview);
    vi.stubEnv("RENDER", "");
    expect(customerCardSetupEnabled()).toBe(false);
    vi.stubEnv("RENDER", "true");
    vi.stubEnv("BEAUTYHUB_STRIPE_TEST_CUSTOMER_CARDS_PREVIEW_ORIGIN", preview + "/konto");
    expect(customerCardSetupEnabled()).toBe(false);
  });

  it("rejects lookalike domains, nonstandard ports, loopback on Render and live credentials", () => {
    for (const origin of [preview + ".example.org", preview + ":8443", "http://localhost:18125"]) {
      config(origin, true);
      vi.stubEnv("BEAUTYHUB_STRIPE_TEST_CUSTOMER_CARDS_PREVIEW_ORIGIN", origin);
      expect(customerCardSetupEnabled()).toBe(false);
    }
    config(preview, true);
    vi.stubEnv("BEAUTYHUB_STRIPE_TEST_CUSTOMER_CARDS_PREVIEW_ORIGIN", preview);
    vi.stubEnv("BEAUTYHUB_STRIPE_TEST_SECRET_KEY", "sk_live_fixture");
    expect(() => customerCardSetupEnabled()).toThrow("Stripe-Testmodus ist unvollständig konfiguriert");
  });
});
