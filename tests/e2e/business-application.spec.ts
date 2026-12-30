import { expect, test } from "@playwright/test";

test("offers registration first and shows actionable invitation errors", async ({ page }) => {
  const token = "x".repeat(43);
  await page.route("**/api/**", (route) => route.fulfill({ status: 503, json: { error: "API unavailable in standalone frontend test" } }));
  let attempts = 0;
  await page.route("**/api/business-applications/register", async (route) => {
    expect(route.request().postDataJSON()).toEqual({ token });
    attempts += 1;
    if (attempts === 1) {
      await route.fulfill({ status: 404, json: { error: "Betriebsantrag nicht gefunden." } });
      return;
    }
    await route.fulfill({ json: { url: new URL("/geschaeftsregistrierung?fixture=1", page.url()).href } });
  });
  await page.goto("/betriebsantrag/vollantrag#" + token);
  const register = page.getByRole("button", { name: "Geschäftskonto erstellen und Antrag vervollständigen" });
  await expect(register).toBeVisible();
  await expect(page.getByRole("link", { name: "Ich habe bereits ein Geschäftskonto" })).toBeVisible();
  await expect(page).toHaveURL(/\/betriebsantrag\/vollantrag$/);
  await register.click();
  await expect(page.getByText("Betriebsantrag nicht gefunden.", { exact: true })).toBeVisible();
  await register.click();
  await expect(page).toHaveURL(/\/geschaeftsregistrierung\?fixture=1$/);
});
