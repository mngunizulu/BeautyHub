import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clubPassConfig } from "./club-pass-config";

const preview = "https://bookity-qa.onrender.com";

beforeEach(() => {
  vi.stubEnv("BEAUTYHUB_STRIPE_TEST_CLUB_PASSES", "1");
  vi.stubEnv("BEAUTYHUB_STRIPE_TEST_CLUB_PASSES_PREVIEW_ORIGIN", preview);
  vi.stubEnv("BEAUTYHUB_STRIPE_TEST_APP_URL", preview);
  vi.stubEnv("BEAUTYHUB_STRIPE_TEST_SECRET_KEY", "sk_test_fixture");
  vi.stubEnv("BEAUTYHUB_STRIPE_TEST_PUBLISHABLE_KEY", "pk_test_fixture");
  vi.stubEnv("BEAUTYHUB_STRIPE_TEST_WEBHOOK_SECRET", "whsec_billing_fixture");
  vi.stubEnv("BEAUTYHUB_STRIPE_TEST_CONNECT_WEBHOOK_SECRET", "whsec_connect_fixture");
  vi.stubEnv("RENDER", "true");
  vi.stubEnv("RENDER_EXTERNAL_URL", preview);
});

afterEach(() => vi.unstubAllEnvs());

describe("Club Pass sandbox scope", () => {
  it("allows the explicitly approved Render preview and preserves local testing", () => {
    expect(clubPassConfig()?.origin.origin).toBe(preview);
    vi.stubEnv("RENDER", "");
    expect(clubPassConfig()).toBeUndefined();
    vi.stubEnv("BEAUTYHUB_STRIPE_TEST_APP_URL", "http://localhost:18094");
    vi.stubEnv("BEAUTYHUB_STRIPE_TEST_CONNECT_WEBHOOK_SECRET", "");
    expect(clubPassConfig()?.origin.origin).toBe("http://localhost:18094");
  });

  it.each([
    ["BEAUTYHUB_STRIPE_TEST_CLUB_PASSES", "0"],
    ["BEAUTYHUB_STRIPE_TEST_CLUB_PASSES_PREVIEW_ORIGIN", ""],
    ["RENDER_EXTERNAL_URL", "https://other.onrender.com"],
    ["BEAUTYHUB_STRIPE_TEST_APP_URL", preview + "/konto"],
    ["BEAUTYHUB_STRIPE_TEST_CONNECT_WEBHOOK_SECRET", ""],
    ["BEAUTYHUB_STRIPE_TEST_CONNECT_WEBHOOK_SECRET", "whsec_billing_fixture"],
  ])("blocks the feature when %s is %s", (key, value) => {
    vi.stubEnv(key, value);
    expect(clubPassConfig()).toBeUndefined();
  });

  it("blocks non-Render origins even when the URLs match", () => {
    const otherOrigin = preview + ".example.org";
    vi.stubEnv("BEAUTYHUB_STRIPE_TEST_APP_URL", otherOrigin);
    vi.stubEnv("BEAUTYHUB_STRIPE_TEST_CLUB_PASSES_PREVIEW_ORIGIN", otherOrigin);
    vi.stubEnv("RENDER_EXTERNAL_URL", otherOrigin);
    expect(clubPassConfig()).toBeUndefined();
  });

  it("rejects live Stripe credentials", () => {
    vi.stubEnv("BEAUTYHUB_STRIPE_TEST_SECRET_KEY", "sk_live_fixture");
    expect(() => clubPassConfig()).toThrow("Stripe-Testmodus ist unvollständig konfiguriert");
  });
});
