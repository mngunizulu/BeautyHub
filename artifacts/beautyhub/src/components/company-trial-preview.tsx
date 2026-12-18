import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { FormStatus, Panel } from '@/components/forms';
import { errorText } from '@/lib/api';
import { getBookingData } from '@/lib/booking';

const path = '/api/admin/company-trial-preview';
const evidenceLabels = {
  register_declared: 'Registerangabe vorhanden, Nachweis prüfen',
  name_address_declared: 'Name und Anschrift angegeben, vollständigen bürgerlichen Namen und Nachweis prüfen',
  no_suitable_evidence: 'Geeigneter Firmennachweis fehlt',
};
const reasonLabels = {
  identity_unverified: 'Firmenidentität manuell prüfen',
  trial_history_missing: 'Trial-Historie fehlt',
  multiple_trial_entries: 'Mehrere Trial-Einträge prüfen',
};
const subscriptionLabels = { trial: 'Trial', active: 'Aktiv', cancelled: 'Gekündigt' };
const trialDate = new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin' });

type Company = {
  organizationId: string;
  applicationId: string | null;
  locationCount: number;
  trialCount: number;
  firstTrialAt: string | null;
  subscriptionState: keyof typeof subscriptionLabels | null;
  verifiedCompanyId: string | null;
  trialUsed: boolean;
  identityEvidence: keyof typeof evidenceLabels;
  reviewReasons: (keyof typeof reasonLabels)[];
};
type Preview = { companies: Company[]; nextCursor: string | null };

export function CompanyTrialPreview() {
  const [cursors, setCursors] = useState<string[]>([]);
  const after = cursors.at(-1);
  const query = useQuery({
    queryKey: [path, after],
    queryFn: ({ signal }) => getBookingData<Preview>(after ? path + '?' + new URLSearchParams({ after }) : path, signal),
  });
  const result = query.data;

  return <Panel title="Firmen-Trials prüfen">
    <p className="text-sm text-muted-foreground">Nur-Lese-Vorschau. Die Standortzahl umfasst die Filialen desselben Betriebs. Angaben aus dem Antrag müssen geprüft werden.</p>
    {query.isPending && <p role="status">Trial-Vorschau wird geladen …</p>}
    <FormStatus error={query.error ? errorText(query.error) : null} />
    {result?.companies.length === 0 && <p>Keine Betriebe auf dieser Seite.</p>}
    <ul className="mt-3 space-y-3">
      {result?.companies.map((company) => <li key={company.organizationId} className="space-y-1 rounded-xl border p-3 text-sm">
        <p className="font-semibold">{company.reviewReasons.length ? 'Manuelle Prüfung' : 'Firma geprüft'}</p>
        <p>Betrieb <span className="break-all font-mono">{company.organizationId}</span></p>
        {company.applicationId && <p>Antrag <span className="break-all font-mono">{company.applicationId}</span></p>}
        <p>{company.locationCount} {company.locationCount === 1 ? 'Standort' : 'Standorte'} · {company.trialCount} Trial-Einträge
          {company.firstTrialAt && ' · erster Eintrag am ' + trialDate.format(new Date(company.firstTrialAt))}</p>
        {company.subscriptionState && <p>Hinterlegter Abostatus {subscriptionLabels[company.subscriptionState]}</p>}
        {company.verifiedCompanyId
          ? <p>Firmenreferenz <span className="break-all font-mono">{company.verifiedCompanyId}</span>{company.trialUsed && ' · Trial bereits erfasst'}</p>
          : <p>{evidenceLabels[company.identityEvidence]}</p>}
        <ul className="list-disc pl-5">{company.reviewReasons.map((reason) => <li key={reason}>{reasonLabels[reason]}</li>)}</ul>
      </li>)}
    </ul>
    <div className="mt-3 flex flex-wrap gap-3">
      {!!cursors.length && <button type="button" className="underline" onClick={() => setCursors(cursors.slice(0, -1))}>Vorherige Trial-Seite</button>}
      {result?.nextCursor && <button type="button" className="underline" onClick={() => setCursors([...cursors, result.nextCursor!])}>Weitere Trial-Fälle</button>}
    </div>
  </Panel>;
}

