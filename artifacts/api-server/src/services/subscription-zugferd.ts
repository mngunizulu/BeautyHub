import { loadSandboxInvoiceSettings } from "./zugferd-config";

const berlinDate = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin", dateStyle: "short" });

export function sandboxZugferdEnabled() {
  const app = process.env.BEAUTYHUB_BOOKING_EMAIL_APP_URL ?? "";
  return process.env.BEAUTYHUB_ZUGFERD_TEST_INVOICES === "1" &&
    process.env.BEAUTYHUB_BOOKING_EMAIL_MODE === "capture" && process.env.RENDER !== "true" &&
    URL.canParse(app) && ["localhost", "127.0.0.1"].includes(new URL(app).hostname);
}

export async function renderSandboxZugferd(input: {
  number: string; plan: string; amountCents: number; issuedAt: Date; periodStartsAt: Date; periodEndsAt: Date;
  buyer: { name: string; street: string; city: string; postalCode: string };
}) {
  if (!input.number.startsWith("TEST-") || !Number.isSafeInteger(input.amountCents) || input.amountCents <= 0 ||
      !Object.values(input.buyer).every((part) => part.trim())) throw new Error("Missing sandbox invoice data");
  const config = await loadSandboxInvoiceSettings();
  const { generate } = await import("@itegro/einvoice");
  const gross = (input.amountCents / 100).toFixed(2);
  const lastDay = new Date(berlinDate.format(input.periodEndsAt) + "T00:00:00Z");
  lastDay.setUTCDate(lastDay.getUTCDate() - 1);
  const { name, ...buyerAddress } = input.buyer;
  const { pdf } = await generate({
    profile: "en16931", number: input.number, currency: "EUR", prices: config.tax.priceBasis,
    issueDate: berlinDate.format(input.issuedAt), periodStart: berlinDate.format(input.periodStartsAt),
    periodEnd: lastDay.toISOString().slice(0, 10), prepaidAmount: gross,
    seller: {
      name: config.seller.name,
      address: config.seller.address,
      vatId: config.seller.vatId || undefined,
      taxNumber: config.seller.taxNumber || undefined,
      legalRegistration: { id: config.seller.registerNumber },
      contact: { name: config.seller.name, email: config.email.replyToAddress || config.email.fromAddress },
    },
    buyer: { name, address: { ...buyerAddress, country: "DE" } },
    notes: ["Stripe-Sandbox. Testrechnung ohne tatsächliche Zahlung. Nicht zur Buchhaltung."],
    lines: [{ name: "Bookity Abo · " + input.plan, quantity: 1, unit: "C62", unitPrice: gross,
      vat: { category: "S", rate: config.tax.domesticRatePercent } }],
  }, { watermark: "TESTRECHNUNG", requireAllRuleSets: true });
  return Buffer.from(pdf);
}
