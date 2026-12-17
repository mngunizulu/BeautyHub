import { useLanguage } from '@/lib/language';
import { formatCents } from '@/lib/format';

export type PaymentSummary = {
  paymentStatus: 'due_in_person' | 'partially_paid' | 'paid' | 'no_amount_due' | 'refunded' | 'partially_refunded' | 'review_required';
  outstandingCents: number;
  paidCents: number;
  refundedCents: number;
};

export function BookingPaymentStatus({ payment }: { payment: PaymentSummary }) {
  const { t, language } = useLanguage();
  const labels = {
    due_in_person: t('Zahlung vor Ort offen', 'Payment due in person'),
    partially_paid: t('Teilweise bezahlt', 'Partly paid'),
    paid: t('Zahlung erfasst', 'Payment recorded'),
    no_amount_due: t('Kein offener Betrag', 'Nothing due'),
    refunded: t('Erstattet', 'Refunded'),
    partially_refunded: t('Teilweise erstattet', 'Partly refunded'),
    review_required: t('Zahlung zur Prüfung', 'Payment pending review'),
  };
  return <p className="font-medium">{labels[payment.paymentStatus]}
    {payment.outstandingCents > 0 && ['due_in_person', 'partially_paid'].includes(payment.paymentStatus)
      && ' · ' + formatCents(payment.outstandingCents, language)}
  </p>;
}
