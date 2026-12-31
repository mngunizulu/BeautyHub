import { renderConfiguredZugferd, sandboxZugferdEnabled } from "./subscription-zugferd";
import { loadSandboxInvoiceSettings, type InvoiceSettings } from "./zugferd-config";
import { and, asc, eq, lte, sql } from "drizzle-orm";
import { businessApplications, db, subscriptionInvoiceNumberSeries, subscriptionInvoices, users } from "@workspace/db";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import type { BookingTransaction } from "./booking-quote";
import type { BookingEmailProvider } from "./booking-email-delivery";

const dates = new Intl.DateTimeFormat("de-DE", { dateStyle: "medium", timeZone: "Europe/Berlin" });
const euros = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" });
const planLabels = { starter: "Starter", professional: "Business", business_pro: "Business Pro", enterprise: "Enterprise" };
type Receipt = {
  id: string; organizationId: string; applicationId: string; paymentIntentId: string;
  amountCents: number; planCode: keyof typeof planLabels; issuedAt: Date; periodStartsAt: Date; periodEndsAt: Date;
};
export const invoiceNumber = (sequence: number, stored?: string | null) => stored ?? ("TEST-" + String(sequence).padStart(7, "0"));

async function reserveInvoiceNumber(tx: BookingTransaction, { prefix, nextNumber }: InvoiceSettings["numbering"]) {
  const [reserved] = await tx.insert(subscriptionInvoiceNumberSeries)
    .values({ prefix, lastNumber: nextNumber })
    .onConflictDoUpdate({ target: subscriptionInvoiceNumberSeries.prefix,
      set: { lastNumber: sql`greatest(${subscriptionInvoiceNumberSeries.lastNumber} + 1, ${nextNumber})` },
    }).returning({ number: subscriptionInvoiceNumberSeries.lastNumber });
  return prefix + String(reserved!.number).padStart(7, "0");
}

async function createPdf(title: string, lines: string[]) {
  const doc = await PDFDocument.create();
  doc.setTitle(title);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const allowed = new Set(font.getCharacterSet());
  let page = doc.addPage([595, 842]);
  let y = 780;
  page.drawText(title, { x: 52, y, font: bold, size: 22, color: rgb(0.38, 0.12, 0.23) });
  y -= 42;
  for (const line of lines) {
    const clean = [...line.normalize("NFC")].map((char) => allowed.has(char.codePointAt(0)!) ? char : "?").join("");
    const rows = font.widthOfTextAtSize(clean, 11) <= 482 ? [clean] : (clean.match(/.{1,68}(?: |$)|.{1,68}/g) ?? []);
    for (const row of rows) {
      if (y < 56) { page = doc.addPage([595, 842]); y = 780; }
      page.drawText(row, { x: 52, y, font, size: 11 });
      y -= 17;
    }
  }
  return Buffer.from(await doc.save());
}

export async function archiveSubscriptionInvoice(tx: BookingTransaction, receipt: Receipt) {
  const [business] = await tx.select({ name: businessApplications.businessName, details: businessApplications.details,
    initial: businessApplications.initial, city: businessApplications.city, email: users.email, verified: users.emailVerified })
    .from(businessApplications).leftJoin(users, eq(users.id, businessApplications.businessUserId))
    .where(eq(businessApplications.id, receipt.applicationId));
  if (!business) throw new Error("Missing subscription invoice account");
  const customerName = business.details?.legalName || business.name;
  const recipient = business.verified ? business.email : null;
  const { applicationId: _applicationId, planCode, periodStartsAt, periodEndsAt, ...fields } = receipt;
  const zugferd = sandboxZugferdEnabled();
  const [record] = await tx.insert(subscriptionInvoices).values({ ...fields, customerName, recipient, periodStartsAt, periodEndsAt, format: zugferd ? "zugferd-test" : "test-pdf",
    state: recipient ? "queued" : "review" }).onConflictDoNothing().returning({ sequence: subscriptionInvoices.sequence });
  if (!record) return;
  if (zugferd) {
    try {
      if (business.details?.billingAddress?.trim()) throw new Error("Structured billing address required");
      const config = await loadSandboxInvoiceSettings();
      await tx.transaction(async (invoiceTx) => {
        const documentNumber = await reserveInvoiceNumber(invoiceTx, config.numbering);
        const content = await renderConfiguredZugferd(config, {
          number: documentNumber, plan: planLabels[planCode], amountCents: receipt.amountCents,
          issuedAt: receipt.issuedAt, periodStartsAt, periodEndsAt,
          watermark: "TESTRECHNUNG",
          note: "Stripe-Sandbox. Testrechnung ohne tatsächliche Zahlung. Nicht zur Buchhaltung.",
          buyer: {
            name: customerName,
            street: [business.details?.street, business.details?.houseNumber].filter(Boolean).join(" "),
            city: business.details?.city ?? "",
            postalCode: business.details?.postalCode ?? "",
          },
        });
        await invoiceTx.update(subscriptionInvoices).set({ content, documentNumber }).where(eq(subscriptionInvoices.id, receipt.id));
      });
    } catch {
      await tx.update(subscriptionInvoices).set({ state: "review" }).where(eq(subscriptionInvoices.id, receipt.id));
    }
    return;
  }
  const address = business.details?.billingAddress || [
    [business.details?.street ?? business.initial.street, business.details?.houseNumber ?? business.initial.houseNumber].filter(Boolean).join(" "),
    [business.details?.postalCode ?? business.initial.postalCode, business.details?.city ?? business.city].filter(Boolean).join(" "),
    business.initial.country,
  ].filter(Boolean).join("\n");
  const content = await createPdf("Bookity · Testrechnung " + invoiceNumber(record.sequence), [
    "Stripe-Sandbox · ohne tatsächliche Abbuchung · nicht zur Buchhaltung",
    "", "Asart GmbH · Bookity", "Schwanhildenstr. 36", "45141 Essen, Deutschland",
    "", "Rechnungsempfänger", customerName, ...address.split(/\r?\n/),
    "", "Erstellt am " + dates.format(receipt.issuedAt),
    "Bookity Abo · " + planLabels[planCode],
    "Leistungszeitraum: " + dates.format(periodStartsAt) + " bis " + dates.format(periodEndsAt) + " (exklusive)",
    "Bezahlter Testbetrag: " + euros.format(receipt.amountCents / 100),
    "Stripe-Testreferenz: " + receipt.paymentIntentId,
  ]);
  await tx.update(subscriptionInvoices).set({ content }).where(eq(subscriptionInvoices.id, receipt.id));
}

export async function deliverNextSubscriptionInvoice(provider: BookingEmailProvider, now = new Date(), allowSandboxZugferd = false) {
  return db.transaction(async (tx) => {
    const [invoice] = await tx.select().from(subscriptionInvoices)
      .where(and(eq(subscriptionInvoices.state, "queued"), lte(subscriptionInvoices.nextAttemptAt, now),
        allowSandboxZugferd && sandboxZugferdEnabled() ? undefined : eq(subscriptionInvoices.format, "test-pdf")))
      .orderBy(asc(subscriptionInvoices.nextAttemptAt), asc(subscriptionInvoices.sequence)).limit(1).for("update", { skipLocked: true });
    if (!invoice) return false;
    const where = eq(subscriptionInvoices.id, invoice.id);
    if (!invoice.recipient || !invoice.content) {
      await tx.update(subscriptionInvoices).set({ state: "review" }).where(where);
      return true;
    }
    const number = invoiceNumber(invoice.sequence, invoice.documentNumber);
    try {
      await provider("bookity-subscription-invoice-" + invoice.id, {
        to: invoice.recipient, subject: "Bookity · Testrechnung " + number,
        text: invoice.format === "zugferd-test"
          ? "Im Anhang findest du die ZUGFeRD-Testrechnung zu deinem Bookity-Abo. Es wurde kein echtes Geld abgebucht."
          : "Im Anhang findest du die Testrechnung zu deinem Bookity-Abo. Es wurde kein echtes Geld abgebucht.",
        html: "", calendar: "", attachments: [{ filename: "Bookity-" + number + ".pdf", content: invoice.content.toString("base64") }],
      });
    } catch {
      const attempts = invoice.attempts + 1;
      await tx.update(subscriptionInvoices).set({ attempts, state: attempts >= 5 ? "review" : "queued",
        nextAttemptAt: new Date(+now + 60000 * 2 ** attempts) }).where(where);
      return true;
    }
    await tx.update(subscriptionInvoices).set({ state: "sent", attempts: invoice.attempts + 1 }).where(where);
    return true;
  });
}
