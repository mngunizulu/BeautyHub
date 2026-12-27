import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Field, FormStatus, Panel, PrimaryButton, inputCls } from '@/components/forms';
import { getBookingData, sendBookingData } from '@/lib/booking';
import { errorText } from '@/lib/api';

type Settings = { enabled: boolean; inactivityDays: 30 | 60 | 90 };

export function CustomerWinback({ organizationId }: { organizationId: string }) {
  const path = '/api/organizations/' + organizationId + '/customer-winback';
  const query = useQuery({ queryKey: [path], queryFn: ({ signal }) => getBookingData<Settings>(path, signal) });
  return <Panel title="Automatische Kundenrückgewinnung">
    {query.isPending && <p role="status">Einstellungen werden geladen …</p>}
    {query.isError && <button type="button" className="underline" onClick={() => query.refetch()}>Einstellungen erneut laden</button>}
    {query.data && <WinbackForm path={path} initial={query.data} />}
  </Panel>;
}

function WinbackForm({ path, initial }: { path: string; initial: Settings }) {
  const client = useQueryClient();
  const [draft, setDraft] = useState<Settings>();
  const settings = draft ?? initial;
  const save = useMutation({
    mutationFn: () => sendBookingData<Settings>(path, settings, 'PUT'),
    onSuccess: (saved) => {
      client.setQueryData([path], saved);
      setDraft(undefined);
    },
  });
  return <form className="space-y-3" onSubmit={(event) => {
    event.preventDefault();
    if (draft) save.mutate();
  }}>
    <p className="text-sm">Bookity sendet höchstens eine Werbe-E-Mail pro Inaktivitätszeitraum. Die Frist beginnt mit dem letzten abgeschlossenen Termin. Einwilligung, neue Termine und Restkontingent werden vor dem Versand geprüft.</p>
    <fieldset disabled={save.isPending} className="space-y-3">
      <label className="flex items-center gap-2"><input type="checkbox" checked={settings.enabled}
        onChange={(event) => { save.reset(); setDraft({ ...settings, enabled: event.target.checked }); }} />Rückgewinnung aktivieren</label>
      <Field id="winback-days" label="Tage seit dem letzten abgeschlossenen Termin">
        <select id="winback-days" className={inputCls} value={settings.inactivityDays} onChange={(event) => {
          save.reset();
          setDraft({ ...settings, inactivityDays: Number(event.target.value) as Settings['inactivityDays'] });
        }}>
          {[30, 60, 90].map((days) => <option key={days} value={days}>{days} Tage</option>)}
        </select>
      </Field>
      <PrimaryButton testId="save-winback" pending={save.isPending} disabled={!draft}>Einstellung speichern</PrimaryButton>
    </fieldset>
    <FormStatus error={save.error ? errorText(save.error) : null} success={save.isSuccess ? 'Rückgewinnung gespeichert.' : null} />
  </form>;
}
