import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getBookingData } from '@/lib/booking';
import { errorText } from '@/lib/api';

type PreviewAccount = {
  id: string;
  classification: 'mixed' | 'business_only_candidate';
  privateCounts: Record<string, number>;
  memberships: { organizationId: string; role: string; status: string }[];
  staffLinks: { id: string; organizationId: string; locationId: string; active: boolean }[];
  pendingInvitations: number;
  blockers: string[];
};
type PreviewPage = { accounts: PreviewAccount[]; nextCursor: string | null };

const countLabels: Record<string, string> = {
  bookings: 'Buchungen', paymentReferences: 'Zahlungsreferenzen', packages: 'Kundenpakete',
  supportCases: 'Supportfälle', favorites: 'Favoriten', waitlist: 'Wartelisteneinträge',
  loyaltyAwards: 'Punktevergaben', loyaltyRedemptions: 'Punkteeinlösungen',
  policyAcceptances: 'Richtlinienakzeptanzen', marketingPreferences: 'Marketingpräferenzen',
  bookingBlocks: 'Buchungssperren', reviewReports: 'Bewertungsmeldungen',
};
const blockerLabels: Record<string, string> = {
  platform_admin: 'Plattformadmin', deletion_requested: 'Offene Löschanfrage',
  identity_unverified: 'E-Mail im gespeicherten Profil unverifiziert',
  staff_without_active_membership: 'Aktives Mitarbeiterprofil ohne aktive Firmenmitgliedschaft',
  pending_invitations: 'Offene Einladungen der Identität', support_context_review: 'Kontext der Supportfälle prüfen',
};
const roles: Record<string, string> = { owner: 'Inhaber', manager: 'Leitung', employee: 'Mitarbeitende' };
const states: Record<string, string> = { active: 'aktiv', inactive: 'inaktiv', removed: 'entfernt' };
const endpoint = '/api/admin/account-migration-preview';

export function AccountMigrationPreview() {
  const [open, setOpen] = useState(false);
  const [history, setHistory] = useState<string[]>([]);
  const cursor = history.at(-1);
  const preview = useQuery({
    queryKey: [endpoint, cursor],
    enabled: open,
    gcTime: 0,
    queryFn: ({ signal }) => getBookingData<PreviewPage>(cursor ? endpoint + '?after=' + encodeURIComponent(cursor) : endpoint, signal),
  });

  return <details className="space-y-3 rounded-xl border border-border bg-card p-4" onToggle={(event) => {
    const expanded = event.currentTarget.open;
    setOpen(expanded);
    if (!expanded) setHistory([]);
  }}>
    <summary className="cursor-pointer font-semibold">Kontentrennung · Nur-Lese-Vorschau</summary>
    {open && <>
      <p className="text-sm text-muted-foreground">Momentaufnahme bestehender Konten mit aktivem Firmenbezug. Zielidentität und Freigabe müssen für jeden Fall separat geprüft werden.</p>
      {preview.isPending && <p role="status">Vorschau wird geladen …</p>}
      {preview.isError && <p role="alert">{errorText(preview.error)}</p>}
      {preview.data?.accounts.length === 0 && <p>Keine weiteren Konten mit aktivem Firmenbezug gefunden.</p>}
      {preview.data?.accounts.map((account) => <details key={account.id} className="space-y-2 rounded-lg border border-border p-3">
        <summary className="cursor-pointer break-all text-sm">
          {account.classification === 'mixed' ? 'Mischkonto' : 'Geschäftliche Nutzung · Prüffall'} · {account.id}
        </summary>
        <p className="text-sm">Offene Einladungen · {account.pendingInvitations}</p>
        {!!account.blockers.length && <ul aria-label="Manuell zu prüfen" className="list-disc space-y-1 pl-5 text-sm">
          {account.blockers.map((blocker) => <li key={blocker}>{blockerLabels[blocker] ?? blocker}</li>)}
        </ul>}
        {!!Object.keys(account.privateCounts).length && <dl className="grid gap-1 text-sm sm:grid-cols-2" aria-label="Private Datensätze">
          {Object.entries(account.privateCounts).map(([kind, total]) => <div key={kind} className="flex justify-between gap-2">
            <dt>{countLabels[kind] ?? kind}</dt><dd>{total}</dd>
          </div>)}
        </dl>}
        {!!account.memberships.length && <ul aria-label="Firmenmitgliedschaften" className="space-y-1 break-all text-sm">
          {account.memberships.map((member) => <li key={member.organizationId}>
            {roles[member.role] ?? member.role} · {states[member.status] ?? member.status} · Firma {member.organizationId}
          </li>)}
        </ul>}
        {!!account.staffLinks.length && <ul aria-label="Mitarbeiterzuordnungen" className="space-y-1 break-all text-sm">
          {account.staffLinks.map((staff) => <li key={staff.id}>
            Mitarbeitendenprofil {staff.id} · Standort {staff.locationId} · Firma {staff.organizationId} · {staff.active ? 'aktiv' : 'inaktiv'}
          </li>)}
        </ul>}
      </details>)}
      <div className="flex flex-wrap gap-4 text-sm">
        {cursor && <button type="button" className="underline" onClick={() => setHistory((previous) => previous.slice(0, -1))}>Zurück</button>}
        {preview.data?.nextCursor && <button type="button" className="underline" onClick={() => {
          const next = preview.data?.nextCursor;
          if (next) setHistory((previous) => [...previous, next]);
        }}>Weitere Konten</button>}
      </div>
    </>}
  </details>;
}
