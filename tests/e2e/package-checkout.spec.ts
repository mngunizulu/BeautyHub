import { expect, test, type BrowserContext } from "@playwright/test";
import { randomUUID } from "node:crypto";

const ownerState = process.env.BEAUTYHUB_E2E_OWNER_STATE;
const customerState = process.env.BEAUTYHUB_E2E_CUSTOMER_STATE;
const organizationId = process.env.BEAUTYHUB_E2E_ORGANIZATION_ID;
const slug = process.env.BEAUTYHUB_E2E_SALON_SLUG;
const day = process.env.BEAUTYHUB_E2E_BOOKING_DATE;

async function issueVoucher(owner: BrowserContext, path: string, data: object) {
  const reply = await owner.request.post(path, { data });
  expect(reply.status()).toBe(201);
  return reply.json();
}

test("package checkout preserves gift balance and credits it only once on cancellation", async ({ browser, baseURL }) => {
  test.skip(process.env.BEAUTYHUB_E2E_PACKAGE_CHECKOUT !== "1" || !ownerState || !customerState || !organizationId || !slug || !day,
    "Use separate Clerk accounts and an isolated salon fixture with QA Paket A and QA Paket B.");
  test.setTimeout(60_000);

  const owner = await browser.newContext({ baseURL, storageState: ownerState });
  const customer = await browser.newContext({ baseURL, storageState: customerState });
  const org = "/api/organizations/" + organizationId;
  const title = "QA Kombipaket " + randomUUID().slice(0, 8);
  const code = "QA-PAKET-" + randomUUID().slice(0, 8).toUpperCase();
  try {
    const manager = await owner.newPage();
    await manager.goto(`/unternehmen/${organizationId}?bereich=marketing`);
    await manager.locator("#bundle-name").fill(title);
    await manager.locator("#bundle-price").fill("65,00");
    await manager.locator("#bundle-service-0").selectOption({ label: "QA Paket A" });
    await manager.locator("#bundle-service-1").selectOption({ label: "QA Paket B" });
    await manager.getByTestId("save-booking-bundle").click();
    const row = manager.getByRole("listitem").filter({ hasText: title });
    await row.getByRole("button", { name: "Veröffentlichen", exact: true }).click();
    await expect(row.getByRole("button", { name: "Pausieren", exact: true })).toBeVisible();

    const page = await customer.newPage();
    await page.goto("/salons/" + slug);
    await page.getByRole("button", { name: title, exact: true }).click();
    await expect(page.getByText(/Summe der Einzelpreise/)).toContainText("80,00");
    await expect(page.getByText(/Ersparnis/)).toContainText("15,00");
    await page.getByTestId("select-bundle-for-cart").click();
    await page.locator("#booking-date").fill(day!);
    await page.getByRole("combobox", { name: "Verfügbare Termine", exact: true }).click();
    await page.locator("[data-slot-key]").first().click();

    await issueVoucher(owner, org + "/pos-vouchers", { code, discountCents: 1000 });
    const due = page.getByText("Voraussichtlich zu zahlen", { exact: true }).locator("..");
    async function apply(voucher: string, amount: string) {
      await page.getByLabel("Gutscheincode", { exact: true }).fill(voucher);
      await page.getByTestId("check-package-voucher").click();
      await expect(due).toContainText(amount);
    }
    await apply(code, "55,00");
    await page.getByRole("button", { name: "Gutschein entfernen", exact: true }).click();
    await expect(due).toHaveCount(0);

    const gift = await issueVoucher(owner, org + "/pos-vouchers/gifts", { discountCents: 7500, requestId: randomUUID() });
    await apply(gift.code, "0,00");
    await page.getByTestId("setup-simulated-payment").click();
    await expect(page.getByText("Simulierte Zahlungsmethode hinterlegt.", { exact: true })).toBeVisible();
    await page.getByRole("checkbox", { name: /Ich akzeptiere/ }).check();
    const [booked] = await Promise.all([
      page.waitForResponse((response) => response.request().method() === "POST" && new URL(response.url()).pathname.endsWith("/bookings")),
      page.getByTestId("booking-confirm").click(),
    ]);
    expect(booked.status()).toBe(201);
    const booking = await booked.json();
    expect(booking.items).toHaveLength(2);
    expect(booking.bundleCheckout.dueCents).toBe(0);
    await expect(page.getByText(/Verbleibendes Gutscheinguthaben.*10,00/)).toBeVisible();

    const giftPath = org + "/pos-vouchers/" + gift.code;
    const remaining = await owner.request.get(giftPath);
    expect(remaining.status()).toBe(200);
    expect((await remaining.json()).discountCents).toBe(1000);
    await page.goto("/konto");
    await page.getByText("Zahlungsverlauf", { exact: true }).click();
    await expect(page.getByText("Kein offener Betrag", { exact: true })).toBeVisible();

    const cancelPath = `/api/me/bookings/${booking.id}/cancel`;
    page.once("dialog", (dialog) => dialog.accept());
    const [cancel] = await Promise.all([
      page.waitForResponse((response) => response.request().method() === "POST" && new URL(response.url()).pathname === cancelPath),
      page.getByRole("button", { name: "Stornieren", exact: true }).click(),
    ]);
    expect(cancel.status()).toBe(204);
    expect((await customer.request.post(cancelPath)).status()).toBe(204);
    const restored = await owner.request.get(giftPath);
    expect(restored.status()).toBe(200);
    expect((await restored.json()).discountCents).toBe(7500);

    await page.locator("select").filter({ has: page.locator('option[value="cancelled"]') }).selectOption("cancelled");
    await expect(page.locator('[data-status="cancelled"]')).toBeVisible();
    await page.getByText("Zahlungsverlauf", { exact: true }).click();
    await expect(page.getByText(/Gutschrift auf den Wertgutschein.*65,00/)).toBeVisible();
  } finally {
    await Promise.all([customer.close(), owner.close()]);
  }
});
