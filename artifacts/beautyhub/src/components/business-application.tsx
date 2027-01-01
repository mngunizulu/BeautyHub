import { useEffect, useState, type FormEvent } from 'react';
import { SignUp, useAuth } from '@clerk/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, Redirect } from 'wouter';
import { BusinessCategoryPicker } from '@/components/business-category-picker';
import { Field, FormStatus, Panel, PrimaryButton, inputCls } from '@/components/forms';
import { getBookingData, sendBookingData } from '@/lib/booking';
import { errorText } from '@/lib/api';
import { useLanguage } from '@/lib/language';
import { formatCents } from '@/lib/format';
import { basePath } from '@/lib/auth';

const path = '/api/business-applications';
const statuses: Record<string, [string, string]> = {
  received: ['Eingegangen', 'Received'], initial_review: ['In Erstprüfung', 'In initial review'], invited: ['Vollantrag eingeladen', 'Invited to complete'],
  submitted: ['Vollantrag eingereicht', 'Full application submitted'], awaiting_final: ['Endprüfung ausstehend', 'Awaiting final approval'], changes_requested: ['Rückfrage', 'Changes requested'],
  withdrawn: ['Zurückgezogen', 'Withdrawn'], rejected: ['Abgelehnt', 'Rejected'], approved: ['Freigegeben', 'Approved'],
};
type Application = { isDemo?: boolean; id: string; businessName: string; status: string; organizationId?: string | null; canWithdraw?: boolean; canSetUpPayment?: boolean; feedback?: string | null };
type FormInfo = { isDemo?: boolean; id: string; businessName: string; ownerName: string; postalCode: string; city: string; street?: string; houseNumber?: string; phone?: string; details?: Record<string, string> | null };

export function MyBusinessApplications() {
  const { t } = useLanguage();
  const list = useQuery({ queryKey: [path], queryFn: ({ signal }) => getBookingData<Application[]>(path, signal) });
  const withdraw = useMutation({ mutationFn: (id: string) => sendBookingData(path + '/' + id + '/withdraw'), onSuccess: () => list.refetch() });
  if (!list.data?.length) return list.isError ? <FormStatus error={errorText(list.error)} /> : null;
  return <Panel title={t('Meine Betriebsanträge', 'My business applications')}>
    <ul className="space-y-3">{list.data.map((row) => <li key={row.id} className="border-b border-border pb-2">
      <strong>{row.businessName}</strong> · {t(...(statuses[row.status] ?? [row.status, row.status]))}
      <p className="break-all text-xs text-muted-foreground">{row.id}</p>
      {row.feedback && <p className="whitespace-pre-wrap text-sm">{row.feedback}</p>}
      {row.canWithdraw && <button type="button" className="underline" disabled={withdraw.isPending} onClick={() => {
        if (window.confirm(t('Diesen Betriebsantrag zurückziehen?', 'Withdraw this business application?'))) withdraw.mutate(row.id);
      }}>{t('Antrag zurückziehen', 'Withdraw application')}</button>}
      {row.canSetUpPayment && <Link className="block underline" href={'/betriebsantrag/zahlung/' + row.id}>{t('Tarif und Test-Zahlungsmethode', 'Plan and test payment method')}</Link>}
      {row.organizationId && <Link className="underline" href={'/unternehmen/' + row.organizationId}>{t('Betrieb öffnen', 'Open business')}</Link>}
    </li>)}</ul>
    <FormStatus error={withdraw.error ? errorText(withdraw.error) : undefined} />
  </Panel>;
}

export function BusinessApplicationForm() {
  const { t, language } = useLanguage();
  const [preferredPlan, setPreferredPlan] = useState(new URLSearchParams(location.search).get("tarif") === "demo" ? "demo" : "");
  const demo = useQuery({ queryKey: ['public-demo'], queryFn: ({ signal }) => getBookingData<{ days: number }>('/api/business-plans/demo', signal) });
  const plans = useQuery({ queryKey: ['public-business-plans'], queryFn: ({ signal }) =>
    getBookingData<{ code: string; name: string; monthlyCents: number | null; emailLimit: number | null }[]>('/api/business-plans', signal) });

  const qc = useQueryClient();
  const [categoryIds, setCategories] = useState<string[]>([]);
  const [requestId] = useState(() => crypto.randomUUID());
  const [attempted, setAttempted] = useState(false);
  const submit = useMutation({
    mutationFn: (data: object) => sendBookingData<{ id: string; emailSent: boolean }>("/api/business-intake", data),
    onSuccess: () => qc.invalidateQueries({ queryKey: [path] }),
  });
  const required = [
    ['businessName', t('Betriebsname', 'Business name')], ['ownerName', t('Inhaber:in oder vertretungsberechtigte Person', 'Owner or authorised representative')],
    ['postalCode', t('Postleitzahl', 'Postal code')], ['city', t('Ort', 'City')], ['street', t('Straße', 'Street')], ['houseNumber', t('Hausnummer', 'Building number')],
  ];
  function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAttempted(true);
    if (!categoryIds.length) return;
    const values = Object.fromEntries(new FormData(event.currentTarget).entries());
    submit.mutate({ ...values, requestId, language, country: 'DE', categoryIds, plan: values.plan || undefined, locationCount: Number(values.locationCount) });
  }
  return <Panel title={t('Betriebsantrag stellen', 'Apply for a business account')}>
    {submit.data ? <div role="status"><p>{t('Antrag eingereicht. Vorgangsnummer', 'Application submitted. Reference')} <strong className="break-all">{submit.data.id}</strong></p>
      {!submit.data.emailSent && <p>{t('Die Eingangs-E-Mail wurde nicht bestätigt. Bewahre die Vorgangsnummer auf.', 'Receipt email could not be confirmed. Keep the application reference.')}</p>}</div>
      : <form onSubmit={send} className="grid gap-4 sm:grid-cols-2">
        {required.map(([name, label]) => <Field key={name} id={'apply-' + name} label={label}>
          <input required name={name} id={'apply-' + name} className={inputCls} maxLength={name === 'postalCode' ? 5 : 120}
            inputMode={name === 'postalCode' ? 'numeric' : 'text'} pattern={name === 'postalCode' ? '[0-9]{5}' : undefined} />
        </Field>)}
        <Field id="apply-business-email" label={t('Geschäftliche E-Mail', 'Business email')}>
          <input required type="email" name="contactEmail" id="apply-business-email" className={inputCls} maxLength={254} />
        </Field>
        <Field id="apply-phone" label={t('Telefon', 'Phone')}><input required name="phone" type="tel" id="apply-phone" className={inputCls} placeholder="+49" maxLength={40} /></Field>
        <Field id="apply-country" label={t('Land', 'Country')}><input id="apply-country" className={inputCls} value={t('Deutschland', 'Germany')} readOnly /></Field>
        <Field id="apply-team" label={t('Wie viele Personen bieten Leistungen an, einschließlich Inhaber:in?', 'How many people provide services, including the owner?')}>
          <select required name="teamSize" id="apply-team" className={inputCls} defaultValue=""><option value="">{t('Bitte wählen', 'Please select')}</option>
            {['1', '2-4', '5-7', '8+'].map((value) => <option key={value}>{value}</option>)}</select>
        </Field>
        <Field id="apply-location-count" label={t('Anzahl der Standorte', 'Number of locations')}>
          <input required name="locationCount" id="apply-location-count" className={inputCls} type="number" min={1} max={1000} defaultValue={1} />
        </Field>
        <Field id="apply-message" label={t('Nachricht (optional)', 'Message (optional)')}>
          <textarea name="message" id="apply-message" className={inputCls} maxLength={1000} />
        </Field>
        <div>
          <div className="mb-1.5 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm">
            <label htmlFor="apply-plan" className="font-medium">{t('Gewünschter Tarif (optional)', 'Preferred plan (optional)')}</label>
            <Link href="/preise" target="_blank" rel="noopener" className="underline">{t('Preise', 'Pricing')}</Link>
          </div>
          <select name="plan" id="apply-plan" className={inputCls} value={preferredPlan} onChange={(event) => setPreferredPlan(event.target.value)}><option value="">{t('Noch unentschieden', 'Undecided')}</option>
            {demo.data && <option value="demo">{t("Demo", "Demo")} · 0 € · {demo.data.days} {t("Tage", "days")}</option>}
            {plans.data?.map((plan) => <option key={plan.code} value={plan.code}>{plan.name} · {plan.monthlyCents === null
              ? t('Auf Anfrage', 'On request') : formatCents(plan.monthlyCents, language) + ' / ' + t('Monat', 'month')}
              {plan.emailLimit !== null && ' · ' + plan.emailLimit.toLocaleString(language) + ' ' + t('E-Mails', 'emails')}</option>)}</select>
        </div>
        <Field id="apply-source" label={t('Wie hast du von uns erfahren? (optional)', 'How did you hear about us? (optional)')}>
          <input name="source" id="apply-source" className={inputCls} maxLength={120} />
        </Field>
        <div className="sm:col-span-2"><BusinessCategoryPicker value={categoryIds} onChange={setCategories}
          error={attempted && !categoryIds.length ? t('Bitte mindestens eine Kategorie auswählen.', 'Select at least one category.') : undefined} /></div>
        <p className="text-sm text-muted-foreground sm:col-span-2">{t('Du kannst den Erstantrag ohne Konto absenden. Den Statuslink erhältst du per E-Mail.', 'You can apply without an account. The tracking link comes by email.')}</p>
        <div><PrimaryButton pending={submit.isPending} testId="submit-business-application">{t('Antrag einreichen', 'Submit application')}</PrimaryButton></div>
        <FormStatus error={submit.error ? errorText(submit.error) : undefined} />
      </form>}
  </Panel>;
}

export function FullBusinessApplication() {
  const { t } = useLanguage();
  const { isSignedIn } = useAuth();
  const [token] = useState(() => window.location.hash.slice(1) || sessionStorage.getItem('beautyhub-business-invitation') || '');
  const destination = basePath + '/betriebsantrag/vollantrag';
  const register = useMutation({ mutationFn: () => sendBookingData<{ url: string }>(path + '/register', { token }),
    onSuccess: ({ url }) => { sessionStorage.setItem('beautyhub-registration-return', 'application'); location.assign(url); } });
  useEffect(() => {
    if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return;
    sessionStorage.setItem('beautyhub-business-invitation', token);
    if (window.location.hash) history.replaceState(history.state, '', window.location.pathname + window.location.search);
  }, [token]);
  const form = useQuery({ queryKey: [path, 'full', token], enabled: !!isSignedIn && !!token,
    queryFn: () => sendBookingData<FormInfo>(path + '/open', { token }), retry: false });
  const submit = useMutation({ mutationFn: (details: object) => sendBookingData<Application>(path + '/submit', { token, details, confirmBusinessAccount: true, agreementVersion: "business-preview-2026-12-17" }), onSuccess: () => sessionStorage.removeItem('beautyhub-business-invitation') });
  const fields = [
    ['legalName', t('Rechtlicher Unternehmensname', 'Legal business name'), true],
    ['tradingName', t('Geschäftsname (falls abweichend)', 'Trading name (if different)'), false],
    ['phone', t('Geschäftstelefon', 'Business phone'), false],
    ['taxNumber', t('Steuernummer (sofern erforderlich)', 'Tax number (where required)'), false],
    ['legalForm', t('Rechtsform', 'Legal form'), true], ['representative', t('Vertretungsberechtigte Person', 'Authorised representative'), true],
    ['street', t('Straße', 'Street'), true], ['houseNumber', t('Hausnummer', 'Building number'), true],
    ['postalCode', t('Postleitzahl', 'Postal code'), true], ['city', t('Ort', 'City'), true],
    ['billingAddress', t('Abweichende Rechnungsanschrift', 'Different billing address'), false],
    ['register', t('Registergericht, Registerart und Nummer (z. B. Amtsgericht Essen HRB 12345)', 'Registry office, type and number (e.g. Amtsgericht Essen HRB 12345)'), false],
    ['vatId', t('USt-IdNr. (falls vorhanden)', 'VAT ID (if available)'), false],
    ['businessTaxId', t('Wirtschafts-Identifikationsnummer (falls vorhanden)', 'Business identification number (if available)'), false],
  ] as const;
  const defaults: Record<string, string> = form.data?.details ?? { legalName: form.data?.businessName ?? '',
    representative: form.data?.ownerName ?? '', postalCode: form.data?.postalCode ?? '', city: form.data?.city ?? '', street: form.data?.street ?? '', houseNumber: form.data?.houseNumber ?? '', phone: form.data?.phone ?? '' };
  return <main className="mx-auto max-w-3xl px-5 py-10"><Panel title={t('Betriebsantrag vervollständigen', 'Complete business application')}>
    {!token ? <p>{t('Bitte öffne den Einladungslink.', 'Open the invitation link to continue.')}</p>
      : !isSignedIn ? <div className="space-y-3">
        <PrimaryButton type="button" testId="register-invited-business" pending={register.isPending} onClick={() => register.mutate()}>{t('Geschäftskonto erstellen und Antrag vervollständigen', 'Create business account and complete application')}</PrimaryButton>
        <p><Link className="underline" href={'/sign-in?redirect_url=' + encodeURIComponent(destination)}>{t('Ich habe bereits ein Geschäftskonto', 'I already have a business account')}</Link></p>
        <FormStatus error={register.error ? errorText(register.error) : undefined} />
      </div>
      : submit.data ? <p role="status">{t('Vollantrag eingereicht. Vorgangsnummer', 'Full application submitted. Reference')} <strong className="break-all">{submit.data.id}</strong><br />{submit.data.isDemo ? t('Dein kostenloser Demo-Antrag wird geprüft.', 'Your free demo application is under review.') :
        <Link className="underline" href={'/betriebsantrag/zahlung/' + submit.data.id}>{t('Tarif und Test-Zahlungsmethode', 'Plan and test payment method')}</Link>}</p>
      : form.data ? <form className="grid gap-4 sm:grid-cols-2" onSubmit={(event) => {
        event.preventDefault(); submit.mutate(Object.fromEntries([...new FormData(event.currentTarget).entries()].filter(([name]) => name !== 'confirmBusinessAccount' && name !== 'previewTerms')));
      }}>
        <p className="text-sm text-muted-foreground sm:col-span-2">{t('Angaben aus dem Erstantrag sind vorausgefüllt. Ergänze fehlende Daten und korrigiere Abweichungen.', 'Details from the initial application are filled in. Complete missing details and correct any differences.')}</p>
        {fields.map(([name, label, required]) => <Field key={name} id={'full-' + name} label={label}>
          <input className={inputCls} id={'full-' + name} name={name} defaultValue={defaults[name]} required={required}
            maxLength={({ billingAddress: 300, register: 200, vatId: 30, businessTaxId: 30, houseNumber: 20, postalCode: 5 } as Record<string, number>)[name] ?? 120}
            pattern={name === 'postalCode' ? '[0-9]{5}' : undefined} />
        </Field>)}
        <Field id="full-civilNames" label={t('Bürgerliche Namen bei Einzelunternehmen oder GbR (je eine Zeile)', 'Full legal names for sole proprietors or civil-law partnerships (one per line)')}>
          <textarea className={inputCls} id="full-civilNames" name="civilNames" maxLength={4800} defaultValue={defaults.civilNames} />
        </Field>
        <label className="flex items-start gap-2 text-sm sm:col-span-2">
          <input className="mt-1" required type="checkbox" name="confirmBusinessAccount" />
          {t('Ich möchte dieses Konto nach der Freigabe als Geschäftskonto nutzen. Wenn ich bereits privat buche, verwende ich dafür ein separates Konto.', 'I want to use this account as a business account after approval. If I already book as a customer, I use a separate account for that.')}
        </label>
        <label className="flex items-start gap-2 text-sm sm:col-span-2"><input className="mt-1" required type="checkbox" name="previewTerms" />
          Ich akzeptiere die Bedingungen der Geschäftsvorschau. Der Betrieb bleibt bis zur Freigabe gesperrt. {form.data.isDemo ? 'Die Demo kostet 0 € und endet automatisch.' : 'Die einmalige Testzahlung wird im nächsten Schritt separat autorisiert. Es gibt keine automatische Verlängerung.'} Die Antragsdaten dienen der Prüfung und Einrichtung.
        </label>
        <div><PrimaryButton pending={submit.isPending} testId="submit-full-business-application">{t('Zur Prüfung einreichen', 'Submit for review')}</PrimaryButton></div>
        <FormStatus error={submit.error ? errorText(submit.error) : undefined} />
      </form> : form.isError ? <FormStatus error={errorText(form.error)} /> : <p role="status">{t('Einladung wird geprüft …', 'Checking invitation…')}</p>}
  </Panel></main>;
}

export function BusinessRegistration() {
  const { isLoaded, isSignedIn } = useAuth();
  const [invited] = useState(() => new URLSearchParams(location.search).has("__clerk_ticket"));
  const destination = sessionStorage.getItem('beautyhub-registration-return') === 'staff'
    ? '/einladung' : '/betriebsantrag/vollantrag';
  if (!isLoaded) return <p role="status">Registrierung wird geladen …</p>;
  if (isSignedIn) return <Redirect to={destination} />;
  if (!invited) return <main className="mx-auto max-w-xl px-5 py-10"><Panel title="Geschäftskonto registrieren">
    <p>Öffne die Einladung aus dem Betriebsantrag oder von deinem Betrieb.</p>
  </Panel></main>;
  return <main className="mx-auto max-w-xl px-5 py-10"><Panel title="Geschäftskonto registrieren">
    <SignUp routing="path" path={basePath + '/geschaeftsregistrierung'} forceRedirectUrl={basePath + destination} />
  </Panel></main>;
}

export function BusinessApplicationTracking() {
  const { t } = useLanguage();
  const [token] = useState(() => window.location.hash.slice(1));
  useEffect(() => {
    if (location.hash) history.replaceState(history.state, '', location.pathname);
  }, []);
  const result = useQuery({ queryKey: ['business-intake-status', token], enabled: !!token, retry: false,
    queryFn: () => sendBookingData<Application>('/api/business-intake/status', { token }) });
  return <main className="mx-auto max-w-xl px-5 py-10"><Panel title={t('Betriebsantrag verfolgen', 'Track business application')}>
    {!token ? <p>{t('Öffne den Statuslink aus deiner E-Mail.', 'Open the tracking link from your email.')}</p>
      : result.data ? <><p>{t(...(statuses[result.data.status] ?? [result.data.status, result.data.status]))}</p>
        <p className="break-all text-sm">{result.data.id}</p>{result.data.feedback && <p className="whitespace-pre-wrap">{result.data.feedback}</p>}</>
      : result.error ? <FormStatus error={errorText(result.error)} /> : <p role="status">{t('Status wird geladen …', 'Loading status…')}</p>}
  </Panel></main>;
}
