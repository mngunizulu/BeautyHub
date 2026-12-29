import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import type { BusinessWorkspace } from '@workspace/api-client-react';
import { FormStatus, Panel } from '@/components/forms';
import { errorText } from '@/lib/api';
import { getBookingData, sendBookingData } from '@/lib/booking';

export type ReportGrant = { locationId: string; permission: keyof typeof labels };
type Assignment = ReportGrant & { membershipId: string };
type AuditItem = { id: string; action: string; targetId: string; actorId: string; createdAt: string };
const labels = { 'reports.read': 'Berichte ansehen', 'reports.export': 'Berichte exportieren',
  'crm.edit': 'Kundenkontakte bearbeiten', 'services.edit': 'Leistungen bearbeiten',
  'appointments.status': 'Terminstatus pflegen', 'payments.record': 'Terminzahlungen erfassen' } as const;

export function StaffPermissions({ workspace }: { workspace: BusinessWorkspace }) {
  const path = '/api/organizations/' + workspace.id + '/staff-permissions';
  const grants = useQuery({ queryKey: [path], queryFn: ({ signal }) => getBookingData<Assignment[]>(path, signal) });
  const save = useMutation({
    mutationFn: ({ membershipId, locationId, permission, enabled }: Assignment & { enabled: boolean }) =>
      sendBookingData([path, membershipId, locationId, permission].join('/'), { enabled }, 'PUT'),
    onSuccess: () => grants.refetch(),
  });
  const employees = workspace.memberships.filter(({ role, status }) => role === 'employee' && status === 'active');
  return <Panel title="Individuelle Filialrechte">
    <p className="mb-3 text-sm">Freigaben gelten pro Standort. Für CSV-Exporte sind beide Rechte und ein passender Tarif erforderlich.</p>
    {grants.isPending && <p role="status">Freigaben werden geladen …</p>}
    {grants.data && !employees.length && <p>Es gibt keine aktiven Mitarbeitenden mit Konto.</p>}
    {grants.data && employees.map((member) => <fieldset className="mb-3 rounded-xl border p-3" key={member.id} disabled={save.isPending}>
      <legend>{member.displayName}</legend>
      {workspace.locations.map((location) => <div key={location.id} className="my-2 flex flex-wrap gap-3">
        <strong>{location.name}</strong>
        {(Object.keys(labels) as ReportGrant['permission'][]).map((permission) => {
          const checked = grants.data?.some((grant) => grant.membershipId === member.id &&
            grant.locationId === location.id && grant.permission === permission);
          return <label key={permission} className="flex items-center gap-1">
            <input type="checkbox" checked={!!checked} onChange={(event) => save.mutate({
              membershipId: member.id, locationId: location.id, permission, enabled: event.target.checked,
            })} />{labels[permission]}
          </label>;
        })}
      </div>)}
    </fieldset>)}
    <FormStatus error={grants.error || save.error ? errorText(grants.error ?? save.error) : null} />
  </Panel>;
}

export function BusinessAudit({ workspace }: { workspace: BusinessWorkspace }) {
  const [before, setBefore] = useState('');
  const pageSize = 5;
  const params = new URLSearchParams({ limit: String(pageSize + 1) });
  if (before) params.set('before', before);
  const path = '/api/organizations/' + workspace.id + '/audit-history?' + params;
  const history = useQuery({ queryKey: [path], queryFn: ({ signal }) => getBookingData<AuditItem[]>(path, signal) });
  const names = new Map(workspace.memberships.map((member) => [member.userId, member.displayName]));
  const rows = history.data?.slice(0, pageSize) ?? [];
  return <Panel title="Auditverlauf">
    {history.isPending && <p role="status">Verlauf wird geladen …</p>}
    {history.data?.length === 0 && <p>Keine weiteren Einträge.</p>}
    <ul className="divide-y divide-border">{rows.map((entry) => <li key={entry.id} className="py-2 text-sm">
      <time dateTime={entry.createdAt}>{new Date(entry.createdAt).toLocaleString('de-DE')}</time>
      {' · '}{names.get(entry.actorId) ?? entry.actorId}{' · '}{entry.action}
      <p className="break-all text-muted-foreground">{entry.targetId}</p>
    </li>)}</ul>
    <div className="flex gap-3">
      {before && <button className="underline" onClick={() => setBefore('')}>Neueste Einträge</button>}
      {history.data && history.data.length > pageSize && <button type="button" className="underline" onClick={() => setBefore(rows[pageSize - 1]!.id)}>Ältere Einträge</button>}
    </div>
    <FormStatus error={history.error ? errorText(history.error) : null} />
  </Panel>;
}
