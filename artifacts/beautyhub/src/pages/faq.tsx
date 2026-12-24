import { Link } from 'wouter';
import { useLanguage } from '@/lib/language';

export default function Faq() {
  const { t } = useLanguage();
  const entries = [
    [t('Wie buche ich einen Termin?', 'How do I book an appointment?'), t('Öffne unter Services einen Betrieb. Wähle eine Leistung, ein Datum, eine freie Uhrzeit und bei Bedarf eine Fachkraft.', 'Open a business under Services. Choose a service, date, free time and, if desired, a professional.')],
    [t('Wo kann ich einen Termin ändern?', 'Where can I change an appointment?'), t('Öffne im Konto Meine Termine. Dort findest du Umbuchen oder Stornieren, soweit die Fristen es erlauben.', 'Open My appointments in your account. Reschedule or cancel within the applicable time limits.')],
    [t('Wann bezahle ich meine Behandlung?', 'When do I pay for my treatment?'), t('Die Behandlung bezahlst du vor Ort beim Betrieb. Die Buchungsbedingungen nennen mögliche Gebühren bei Nichterscheinen.', 'Pay the business at the venue. The booking terms show any applicable no-show fees.')],
    [t('Wie melde ich einen Betrieb an?', 'How do I register a business?'), t('Reiche unter Für Unternehmen einen Erstantrag ein. Nach der Prüfung erhältst du eine Einladung zum Vollantrag.', 'Apply under For businesses. After review, you will receive an invitation to complete the application.')],
    [t('Warum finde ich keine freien Zeiten?', 'Why are no times available?'), t('Wähle einen anderen Tag oder eine andere Fachkraft. Die Zeiten hängen von Arbeitszeiten, Pausen, Leistungsdauer und bestehenden Buchungen ab.', 'Try a different day or professional. Availability depends on working hours, breaks, service duration and existing bookings.')],
  ];
  return <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
    <h1 className="mb-6 font-display text-4xl">{t('Häufige Fragen', 'Frequently asked questions')}</h1>
    <div className="space-y-3">{entries.map(([question, answer]) => <details key={question} className="rounded-xl border border-border p-4">
      <summary className="cursor-pointer font-medium">{question}</summary><p className="mt-2">{answer}</p>
    </details>)}</div>
    <div className="mt-6 flex flex-wrap gap-4">
      <Link href="/konto/support" className="underline">{t('Support kontaktieren', 'Contact support')}</Link>
      <Link href="/preise" className="underline">{t('Preise und Pakete', 'Pricing and plans')}</Link>
    </div>
  </main>;
}
