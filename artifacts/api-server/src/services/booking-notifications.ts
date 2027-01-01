import { publicLocation } from "./marketplace-visibility";
import { loadTariffAccess } from "./saas-entitlements";
import { and, eq, inArray, sql } from "drizzle-orm";
import { bookingEvents, bookingNotifications, businessMarketingPreferences, locations, organizations, users, type reservations } from "@workspace/db";
import type { BookingTransaction } from "./booking-quote";
import { bookingCalendarFile } from "./booking-calendar-file";
import { estimatedFeeCents } from "./booking-policy";

type Booking = typeof reservations.$inferSelect;
type EventKind = typeof bookingEvents.$inferSelect.kind;

const copy = {
  de: {
    rescheduled: "Termin umgebucht",
    subjects: {
      confirmed: (name: string) => "Dein Termin bei " + name + " wurde bestätigt! 🎉",
      reminder: (name: string) => "Erinnerung: Dein Termin bei " + name + " steht bevor",
      cancelled: (name: string) => "Dein Termin bei " + name + " wurde storniert",
    },
    intros: {
      confirmed: "Vielen Dank für deine Buchung! Dein Termin ist bestätigt. Wir freuen uns auf deinen Besuch.",
      reminder: "Wir möchten dich an deinen bevorstehenden Termin erinnern und freuen uns auf deinen Besuch.",
      cancelled: "Dein Termin wurde storniert.",
    },
    businessLabel: "Betrieb", addressLabel: "Adresse", rebook: "Neuen Termin buchen",
    signature: (name: string) => "Viele Grüße, dein Team von " + name,
    footer: (name: string) => "Diese E-Mail wurde automatisch über Bookity im Auftrag von " + name + " versendet.",
    locale: "de-DE", greeting: "Hallo", booking: "Buchungsnummer", until: "bis", total: "Gesamtbetrag",
    manage: "Termin verwalten", calendar: "Kalenderdatei im Anhang.", review: "Termin bewerten",
    thanks: "Danke für deinen Besuch bei", unsubscribe: "Werbe-E-Mails abbestellen",
    terms: (hours: number, late: string, noShow: string) => `Stornofrist ${hours} Stunden. Späte Stornierung ${late}, Nichterscheinen ${noShow}.`,
  },
  en: {
    rescheduled: "Appointment rescheduled",
    subjects: {
      confirmed: (name: string) => "Your appointment at " + name + " is confirmed! 🎉",
      reminder: (name: string) => "Reminder: Your appointment at " + name + " is coming up",
      cancelled: (name: string) => "Your appointment at " + name + " has been cancelled",
    },
    intros: {
      confirmed: "Thank you for booking! Your appointment is confirmed. We look forward to seeing you.",
      reminder: "This is a reminder about your upcoming appointment. We look forward to seeing you.",
      cancelled: "Your appointment has been cancelled.",
    },
    businessLabel: "Business", addressLabel: "Address", rebook: "Book a new appointment",
    signature: (name: string) => "Best wishes, the team at " + name,
    footer: (name: string) => "This email was sent automatically through Bookity on behalf of " + name + ".",
    locale: "en-GB", greeting: "Hello", booking: "Booking reference", until: "to", total: "Total",
    manage: "Manage appointment", calendar: "Calendar file attached.", review: "Review appointment",
    thanks: "Thank you for visiting", unsubscribe: "Unsubscribe from marketing emails",
    terms: (hours: number, late: string, noShow: string) => `Cancellation notice: ${hours} hours. Late cancellation: ${late}. No-show: ${noShow}.`,
  },
};
const escapeHtml = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;")
  .replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

export function formatBookingEmailRange(startsAt: Date, endsAt: Date, language: keyof typeof copy, timeZone: string) {
  const { locale, until } = copy[language];
  const day = new Intl.DateTimeFormat(locale, { dateStyle: "full", timeZone });
  const dateTime = new Intl.DateTimeFormat(locale, { dateStyle: "full", timeStyle: "short", timeZone });
  const time = new Intl.DateTimeFormat(locale, { timeStyle: "short", timeZone });
  const end = day.format(startsAt) === day.format(endsAt) ? time.format(endsAt) : dateTime.format(endsAt);
  return dateTime.format(startsAt) + " " + until + " " + end + (timeZone === "Europe/Berlin" ? "" : " (" + timeZone + ")");
}

export async function recordBookingEvent(tx: BookingTransaction, booking: Booking, kind: Exclude<EventKind, "reminder" | "follow_up" | "no_show_charge_simulated">, estimatedFeeCentsValue?: number | null, voucherCreditCents = 0) {
  if (kind !== "confirmed") {
    const reminders = tx.select({ id: bookingEvents.id }).from(bookingEvents)
      .where(and(eq(bookingEvents.bookingId, booking.id), eq(bookingEvents.kind, "reminder")));
    await tx.delete(bookingNotifications).where(and(inArray(bookingNotifications.eventId, reminders),
      eq(bookingNotifications.status, "pending")));
  }
  const [event] = await tx.insert(bookingEvents).values({ bookingId: booking.id, kind,
    estimatedFeeCents: estimatedFeeCentsValue }).returning();
  const origin = process.env.BEAUTYHUB_BOOKING_EMAIL_APP_URL;
  const mode = process.env.BEAUTYHUB_BOOKING_EMAIL_MODE;
  if (!event || !origin || (mode !== "capture" && mode !== "http" && mode !== "resend" && mode !== "resend-test") || !booking.userId || kind === "no_show") return;
  const [profile] = await tx.select({ email: users.email, language: users.emailLanguage, bookingEmailsEnabled: users.bookingEmailsEnabled, name: users.displayName, remindersEnabled: users.emailNotifications, venue: locations, business: organizations,
    canRebook: kind === "cancelled" ? sql<boolean>`coalesce(${publicLocation}, false)` : sql<boolean>`false` })
    .from(users).innerJoin(locations, eq(locations.id, booking.locationId))
    .innerJoin(organizations, eq(organizations.id, locations.organizationId))
    .where(and(eq(users.id, booking.userId), eq(users.emailVerified, true)));
  if (!profile?.email || (!profile.bookingEmailsEnabled && kind !== "completed")) return;
  const { venue, business, language } = profile;
  const words = copy[language];
  const currency = new Intl.NumberFormat(words.locale, { style: "currency", currency: "EUR" });
  const euro = (cents: number) => currency.format(cents / 100);
  const manage = new URL("konto", origin.endsWith("/") ? origin : origin + "/");
  if (kind === "completed") {
    if (mode !== "capture" || process.env.BEAUTYHUB_BOOKING_EMAIL_FOLLOW_UPS !== "1" || !profile.remindersEnabled) return;
    const [preference] = await tx.select({ consent: businessMarketingPreferences.consent }).from(businessMarketingPreferences)
      .where(and(eq(businessMarketingPreferences.userId, booking.userId), eq(businessMarketingPreferences.organizationId, business.id)));
    if (!preference?.consent) return;
    if ((await loadTariffAccess(business.id, tx)).entitlements.reviewRequests === "upgrade") return;
    const [followUp] = await tx.insert(bookingEvents).values({ bookingId: booking.id, kind: "follow_up" })
      .returning({ id: bookingEvents.id });
    const preferenceLink = new URL(manage);
    preferenceLink.searchParams.set("business-marketing", business.id);
    const subject = words.thanks + " " + venue.name;
    await tx.insert(bookingNotifications).values({ eventId: followUp!.id,
      availableAt: new Date(Date.now() + 86400000),
      payload: { to: profile.email, subject, calendar: "",
        text: subject + "\n\n" + words.review + ": " + manage.href + "\n\n" + words.unsubscribe + ": " + preferenceLink.href,
        html: `<!doctype html><html lang="${language}"><meta charset="utf-8"><body><h1>${escapeHtml(subject)}</h1><p><a href="${escapeHtml(manage.href)}">${words.review}</a></p><p><a href="${escapeHtml(preferenceLink.href)}">${words.unsubscribe}</a></p></body></html>` } });
    return;
  }
  const [revision] = await tx.select({ count: sql<number>`count(*)::int` }).from(bookingEvents)
    .where(and(eq(bookingEvents.bookingId, booking.id), inArray(bookingEvents.kind, ["rescheduled", "cancelled"])));

  const address = [venue.address, venue.addressExtra, [venue.postalCode, venue.city].filter(Boolean).join(" "), venue.country].filter(Boolean).join(", ");
  const services = booking.items.map((line) => [line.name, line.variantName, line.professionalName, line.durationMinutes + " min", booking.bundleCheckout ? undefined : euro(line.priceCents)]
    .filter(Boolean).join(" · "));
  const policy = booking.policySnapshot;
  const lateFee = euro(estimatedFeeCents(booking.priceCents, { kind: policy.lateFeeType, value: policy.lateFeeValue }));
  const noShowFee = euro(estimatedFeeCents(booking.priceCents, { kind: policy.noShowFeeType, value: policy.noShowFeeValue }));
  const subject = kind === "rescheduled" ? words.rescheduled + " · " + venue.name : words.subjects[kind](venue.name);
  const reminderServices = booking.items.map((line) => [line.name, line.variantName, line.professionalName].filter(Boolean).join(" · "));
  const timeRange = formatBookingEmailRange(booking.startsAt, booking.endsAt, language, venue.timezone);
  const greeting = words.greeting + " " + profile.name + ",";
  const businessLine = words.businessLabel + ": " + venue.name;
  const addressLine = address && words.addressLabel + ": " + address;
  const reference = words.booking + " " + booking.id;
  const details = [
    greeting,
    kind !== "rescheduled" && words.intros[kind],
    reference,
    businessLine,
    timeRange,
    ...(booking.bundleCheckout ? [(language === "de" ? "Leistungspaket: " : "Service bundle: ") + booking.bundleCheckout.bundleName] : []),
    ...services,
    words.total + " " + euro(booking.priceCents),
    ...(booking.bundleCheckout?.voucher ? [
      (language === "de" ? "Gutscheinabzug: " : "Voucher deduction: ") + euro(booking.bundleCheckout.voucher.appliedCents),
    ] : []),
    ...(booking.bundleCheckout && kind !== "cancelled" ? [
      (language === "de" ? "Bei Buchung vor Ort fällig: " : "Balance due in person at booking: ") + euro(booking.bundleCheckout.dueCents),
    ] : []),
    ...(kind === "cancelled" && (booking.bundleCheckout || (estimatedFeeCentsValue ?? 0) > 0) ? [
      (language === "de" ? "Voraussichtliche Stornogebühr: " : "Estimated cancellation fee: ") + euro(estimatedFeeCentsValue ?? 0),
    ] : []),
    ...(voucherCreditCents > 0 ? [
      (language === "de" ? "Gutschrift auf deinen Wertgutschein: " : "Credit returned to your gift voucher: ") + euro(voucherCreditCents),
    ] : []),
    kind !== "cancelled" && words.terms(policy.noticeHours, lateFee, noShowFee),
    kind !== "cancelled" && policy.exceptions,
    addressLine,
    [business.phone, business.contactEmail].filter(Boolean).join(" · "),
  ].filter((line): line is string => !!line);
  const logo = /^https:\/\//i.test(business.logoUrl) ? `<img src="${escapeHtml(business.logoUrl)}" width="64" alt="" />` : "";
  const link = profile.canRebook && !business.firstPaymentPending
    ? { label: words.rebook, url: new URL("/salons/" + encodeURIComponent(venue.slug), origin) }
    : { label: words.manage, url: manage };
  const calendar = bookingCalendarFile({ id: booking.id, salon: venue.name, address, services,
    startsAt: booking.startsAt, endsAt: booking.endsAt, sequence: revision!.count, stamp: event.createdAt, cancelled: kind === "cancelled" });
  const render = (title: string, lines: string[], action: typeof link, attachment = "") => {
    const closing = [words.signature(venue.name), words.footer(venue.name)];
    return {
      to: profile.email!, subject: title, calendar: attachment,
      text: ["Bookity", title, ...lines, action.label + ": " + action.url.href, attachment && words.calendar, ...closing].filter(Boolean).join("\n\n"),
      html: '<!doctype html><html lang="' + language + '"><meta charset="utf-8"><body style="font-family:system-ui,sans-serif"><main style="max-width:38rem;margin:auto;padding:1rem"><p><strong>Bookity</strong></p>' +
        logo + "<h1>" + escapeHtml(title) + "</h1>" + lines.map((line) => "<p>" + escapeHtml(line) + "</p>").join("") +
        '<p><a href="' + escapeHtml(action.url.href) + '">' + action.label + "</a></p>" +
        (attachment ? "<p>" + words.calendar + "</p>" : "") + closing.map((line) => "<p>" + escapeHtml(line) + "</p>").join("") +
        "</main></body></html>",
    };
  };
  await tx.insert(bookingNotifications).values({ eventId: event.id, payload: render(subject, details, link, calendar) });
  const reminderAt = new Date(+booking.startsAt - 86400000);
  if (supportsBookingReminder(mode) && process.env.BEAUTYHUB_BOOKING_EMAIL_REMINDERS === "1" &&
      profile.remindersEnabled && kind !== "cancelled" && +reminderAt > Date.now()) {
    const [reminder] = await tx.insert(bookingEvents).values({ bookingId: booking.id, kind: "reminder" }).returning({ id: bookingEvents.id });
    await tx.insert(bookingNotifications).values({ eventId: reminder!.id, availableAt: reminderAt,
      payload: render(words.subjects.reminder(venue.name), [greeting, words.intros.reminder, businessLine, timeRange,
        ...reminderServices, addressLine].filter(Boolean), { label: words.manage, url: manage }) });
  }
}

export function supportsBookingReminder(mode: string | undefined) {
  return mode === "capture" || mode === "resend" || mode === "resend-test";
}
