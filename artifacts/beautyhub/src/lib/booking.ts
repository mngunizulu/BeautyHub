import type { PaymentSummary } from "@/components/booking-payment-status";
import { customFetch } from '@workspace/api-client-react';

export interface SelectionItem { serviceId: string; variantId?: string }
export interface QuoteLine {
  name: string; variantName: string | null; employeeId?: string; professionalName?: string; priceCents: number; durationMinutes: number;
}
export interface BookingQuote {
  priceCents: number; durationMinutes: number; occupiedMinutes: number; items: QuoteLine[];
}
export interface Slot {
  employeeId: string; employeeName: string; startsAt: string; endsAt: string;
  professionalTitle?: string; professionalPhotoUrl?: string; mixed?: boolean; quote?: BookingQuote;
}
export interface BookingPolicy {
  version: number; noticeHours: number; rescheduleNoticeHours?: number;
  lateFeeType: 'fixed' | 'percentage'; lateFeeValue: number;
  noShowFeeType: 'fixed' | 'percentage'; noShowFeeValue: number; exceptions: string;
}
export type BookingCartBundle = { id: string; name: string; priceCents: number; items: QuoteLine[] };

export const noShowAuthorizationVersion = 'sandbox-no-show-v1';

export interface Availability {
  stripeCustomerCards?: boolean; cardRequired?: boolean | null;
  bundle?: Pick<BookingCartBundle, 'id' | 'name' | 'priceCents'> & { version: string };
  quote: BookingQuote;
  professionalChoice?: { individual: boolean; any: boolean };
  slots: Slot[];
  policy: BookingPolicy | null;
}
export interface Booking {
  id: string; locationId: string; employeeId: string; startsAt: string; endsAt: string;
  rescheduleNoticeHours?: number;
  effectiveRescheduleNoticeHours?: number;
  reviewRating?: number | null;
  appointmentNote?: string | null;
  status: 'confirmed' | 'cancelled' | 'completed' | 'no_show';
  statusOrigin?: 'customer' | 'business' | null; payment?: PaymentSummary;
  noShowFeeCents?: number | null;
  items: { name: string; variantName: string | null; serviceId: string; variantId: string | null; employeeId?: string; professionalName?: string }[];
  bundleCheckout?: { bundleName: string; priceCents: number; dueCents: number;
    voucher: { appliedCents: number; remainingGiftCents: number | null } | null } | null;
  priceCents: number; salon: string; slug: string; timezone: string; employeeName?: string; customerName?: string; source?: 'online' | 'manual' | 'walk_in';
}
export const myBookingsKey = ['/api/me/bookings'] as const;
export const statusLabel = { confirmed: 'Bestätigt', cancelled: 'Storniert', completed: 'Abgeschlossen', no_show: 'Nicht erschienen' };
export const appointmentLabel = (date: string, zone: string, language: 'de' | 'en' = 'de') => new Intl.DateTimeFormat(language === 'en' ? 'en-GB' : 'de-DE', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: zone,
}).format(new Date(date));
export const dateInZone = (zone: string) => new Intl.DateTimeFormat('sv-SE', {
  year: 'numeric', month: '2-digit', day: '2-digit', timeZone: zone,
}).format(new Date());
export const getBookingData = <T>(path: string, signal?: AbortSignal) => customFetch<T>(path, { signal });
export const sendBookingData = <T>(path: string, body?: unknown, method = 'POST') =>
  customFetch<T>(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });
