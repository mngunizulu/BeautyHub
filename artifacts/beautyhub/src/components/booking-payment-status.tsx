import { useLanguage } from '@/lib/language';
import { formatCents } from '@/lib/format';

export type PaymentSummary = {
  paymentStatus: 'due_in_person' | 'partially_paid' | 'paid' | 'no_amount_due' | 'refunded' | 'partially_refunded' | 'review_required';
  outstandingCents: number;
  paidCents: number;
  refundedCents: number;
};

export function BookingPaymentStatus({ payment, calendar = false }: { payment: PaymentSummary; calendar?: boolean }) {
  const { t, language } = useLanguage();
  const labels = {
    due_in_person: calendar ? t('Zahlung offen', 'Payment due') : t('Zahlung vor Ort offen', 'Payment due in person'),
    partially_paid: t('Teilweise bezahlt', 'Partly paid'),
    paid: calendar ? t('Zahlung erhalten', 'Payment received') : t('Zahlung erfasst', 'Payment recorded'),
    no_amount_due: calendar ? t('Gedeckt', 'Covered') : t('Kein offener Betrag', 'Nothing due'),
    refunded: t('Erstattet', 'Refunded'),
    partially_refunded: t('Teilweise erstattet', 'Partly refunded'),
    review_required: t('Zahlung zur Prüfung', 'Payment pending review'),
  };
  return <p className={calendar ? 'market-status' : 'font-medium'} data-status={calendar && payment.paymentStatus === 'paid' ? 'confirmed' : undefined}>{labels[payment.paymentStatus]}
    {payment.outstandingCents > 0 && ['due_in_person', 'partially_paid'].includes(payment.paymentStatus)
      && ' · ' + formatCents(payment.outstandingCents, language)}
  </p>;
}
