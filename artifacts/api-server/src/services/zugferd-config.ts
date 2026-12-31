import { readFile } from "node:fs/promises";
import { z } from "zod/v4";

const required = z.string().trim().min(1).max(200);
const optionalEmail = z.union([z.literal(""), z.email()]);
export const invoiceSettings = z.strictObject({
  seller: z.strictObject({
    name: required,
    address: z.strictObject({
      street: required, postalCode: z.string().regex(/^\d{5}$/), city: required, country: z.literal("DE"),
    }),
    vatId: z.string().trim().regex(/^(?:DE\d{9})?$/),
    taxNumber: z.string().trim().max(40),
    registerCourt: required,
    registerNumber: required,
  }),
  tax: z.strictObject({
    priceBasis: z.enum(["net", "gross"]),
    domesticTreatment: z.enum(["standard", "exempt", "out-of-scope"]),
    domesticRatePercent: z.number().min(0).max(100).nullable(),
    domesticTaxNote: z.string().trim().max(500),
    customerMarkets: z.enum(["de-only", "international-review"]),
  }),
  numbering: z.strictObject({
    prefix: z.string().trim().regex(/^[A-Z0-9][A-Z0-9_-]{0,20}$/i).refine((value) => !value.toUpperCase().startsWith("TEST")),
    nextNumber: z.number().int().min(1).max(2147483646),
  }),
  email: z.strictObject({
    fromAddress: z.email(),
    replyToAddress: optionalEmail,
  }),
}).superRefine(({ seller, tax }, context) => {
  if (!seller.vatId && !seller.taxNumber) {
    context.addIssue({ code: "custom", path: ["seller", "vatId"], message: "USt-IdNr. oder Steuernummer erforderlich." });
  }
  if (tax.domesticTreatment === "standard" && !(tax.domesticRatePercent && tax.domesticRatePercent > 0)) {
    context.addIssue({ code: "custom", path: ["tax", "domesticRatePercent"], message: "Positiven bestätigten Steuersatz eintragen." });
  }
  if (tax.domesticTreatment !== "standard" && (tax.domesticRatePercent !== null || !tax.domesticTaxNote)) {
    context.addIssue({ code: "custom", path: ["tax", "domesticTaxNote"], message: "Steuerhinweis angeben und Satz auf null setzen." });
  }
});

export type InvoiceSettings = z.infer<typeof invoiceSettings>;

export function invoiceSettingsProblems(value: unknown): string[] {
  const result = invoiceSettings.safeParse(value);
  return result.success ? [] : [...new Set(result.error.issues.map((issue) => issue.path.join(".") || "(Datei)"))];
}

const sandboxSettings = z.strictObject({
  mode: z.literal("sandbox"),
  settings: invoiceSettings.safeExtend({
    tax: invoiceSettings.shape.tax.extend({
      priceBasis: z.literal("gross"),
      domesticTreatment: z.literal("standard"),
      domesticRatePercent: z.number().positive().max(100),
      customerMarkets: z.literal("de-only"),
    }),
    numbering: z.strictObject({ prefix: z.string().regex(/^TEST-[A-Z0-9]+-$/), nextNumber: z.number().int().min(1).max(2147483646) }),
    email: z.strictObject({
      fromAddress: z.email().endsWith(".invalid"),
      replyToAddress: z.union([z.literal(""), z.email().endsWith(".invalid")]),
    }),
  }),
});

export async function loadSandboxInvoiceSettings(file = process.env.BEAUTYHUB_ZUGFERD_TEST_CONFIG_PATH) {
  if (!file) throw new Error("Missing sandbox invoice configuration path");
  const document: unknown = JSON.parse(await readFile(file, "utf8"));
  return sandboxSettings.parse(document).settings;
}
