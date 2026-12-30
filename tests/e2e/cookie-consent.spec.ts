import { expect, test } from "@playwright/test";

const optionalHosts = /^https:\/\/fonts\.(googleapis|gstatic)\.com\//;
const preference = "beautyhub-cookie-consent-v1";

test.beforeEach(async ({ page }) => {
  await page.route("**/api/**", async (route) => {
    await route.fulfill({ status: 503, json: { error: "API unavailable in standalone frontend test" } });
  });
});

test("rejects optional requests, persists the decision and applies subsequent changes", async ({ page }) => {
  const requests: string[] = [];
  await page.route(optionalHosts, async (route) => {
    requests.push(route.request().url());
    await route.fulfill({ contentType: "text/css", body: "" });
  });
  const googleFonts = page.locator('head link[href^="https://fonts.googleapis.com"]');
  const notice = page.getByRole("complementary", { name: "Cookies und externe Inhalte" });
  const settings = page.getByRole("button", { name: "Cookie-Einstellungen" });
  const dialog = page.getByRole("dialog", { name: "Cookie-Einstellungen" });

  await page.goto("/");
  await expect(notice).toBeVisible();
  await expect(page.getByTestId("link-home")).toBeVisible();
  await expect(googleFonts).toHaveCount(0);
  expect(requests).toEqual([]);

  await notice.getByRole("button", { name: "Optionale ablehnen" }).click();
  await expect(notice).toHaveCount(0);
  await page.reload();
  await expect(settings).toBeAttached();
  await expect(notice).toHaveCount(0);
  await expect(googleFonts).toHaveCount(0);
  expect(await page.evaluate((key) => localStorage.getItem(key), preference)).toBe("rejected");
  expect(requests).toEqual([]);

  await settings.click();
  await expect(dialog.getByText("Externe Schriftarten sind deaktiviert.")).toBeVisible();
  await dialog.getByRole("button", { name: "Optionale erlauben" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(settings).toBeFocused();
  await expect(googleFonts).toHaveCount(1);
  await expect.poll(() => requests.length).toBe(1);

  await page.reload();
  await expect(googleFonts).toHaveCount(1);
  await expect.poll(() => requests.length).toBe(2);
  await expect(notice).toHaveCount(0);
  await settings.click();
  await expect(dialog.getByText("Externe Schriftarten sind erlaubt.")).toBeVisible();
  await dialog.getByRole("button", { name: "Optionale ablehnen" }).click();
  await expect(googleFonts).toHaveCount(0);

  await page.goto("/salons");
  await expect(page.getByRole("heading", { name: "Services", exact: true })).toBeVisible();
  await expect(googleFonts).toHaveCount(0);
  expect(requests).toHaveLength(2);
  expect(await page.evaluate((key) => localStorage.getItem(key), preference)).toBe("rejected");
});

test("shows English choices and leaves optional requests blocked when settings are dismissed", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("beautyhub-language", "en"));
  await page.goto("/");
  const notice = page.getByRole("complementary", { name: "Cookies and external content" });
  const settings = page.getByRole("button", { name: "Cookie settings" });
  await expect(notice).toBeVisible();
  await settings.click();
  const dialog = page.getByRole("dialog", { name: "Cookie settings" });
  await expect(dialog.getByRole("button", { name: "Reject optional" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Allow optional" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(notice).toBeVisible();
  await expect(page.locator('head link[href^="https://fonts.googleapis.com"]')).toHaveCount(0);
  expect(await page.evaluate((key) => localStorage.getItem(key), preference)).toBeNull();
});


test("collects site statistics only after separate consent and stops after revocation", async ({ page }) => {
  const events: string[] = [];
  await page.route("**/api/site-statistics", async (route) => {
    events.push(route.request().postDataJSON().event);
    await route.fulfill({ status: 204 });
  });
  const settings = page.getByRole("button", { name: "Cookie-Einstellungen" });
  const statistics = page.getByRole("checkbox", { name: /Website-Statistik erlauben/ });
  await page.goto("/");
  await page.getByRole("button", { name: "Optionale ablehnen" }).click();
  expect(events).toEqual([]);

  await settings.click();
  await expect(statistics).not.toBeChecked();
  await statistics.check();
  await page.keyboard.press("Escape");
  await page.reload();
  await expect.poll(() => events).toEqual(["home_view"]);

  await settings.click();
  await expect(statistics).toBeChecked();
  await statistics.uncheck();
  await page.keyboard.press("Escape");
  await page.goto("/salons");
  await expect(page.getByRole("heading", { name: "Services", exact: true })).toBeVisible();
  expect(events).toEqual(["home_view"]);
});