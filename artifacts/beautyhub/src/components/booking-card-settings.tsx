import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getGetOrganizationWorkspaceQueryKey } from '@workspace/api-client-react';
import { FormStatus, Panel, PrimaryButton } from '@/components/forms';
import { getBookingData, sendBookingData } from '@/lib/booking';
import { errorText } from '@/lib/api';

export function BookingCardSettings({ organizationId }: { organizationId: string }) {
  const cache = useQueryClient();
  const path = '/api/organizations/' + organizationId + '/booking-card';
  const query = useQuery({ queryKey: [path], queryFn: ({ signal }) => getBookingData<{ required: boolean | null }>(path, signal) });
  const [draft, setDraft] = useState<boolean>();
  const required = draft ?? query.data?.required ?? false;
  const save = useMutation({
    mutationFn: async (value: boolean) => { await sendBookingData(path, { required: value }, 'PUT'); return value; },
    onSuccess: async () => { await Promise.all([query.refetch(), cache.invalidateQueries({ queryKey: getGetOrganizationWorkspaceQueryKey(organizationId) })]); setDraft(undefined); },
  });
  return <Panel title="Kartenpflicht für Online-Buchungen">
    {query.data && <>
      <label className="flex items-start gap-2">
        <input type="checkbox" checked={required} disabled={save.isPending} onChange={(event) => {
          save.reset(); setDraft(event.target.checked);
        }} />Kartenhinterlegung für Buchungen verlangen
      </label>
      <p className="mt-2 text-sm text-muted-foreground">Gilt für neue Online-Buchungen an allen Standorten. Die Behandlung wird vor Ort bezahlt.</p>
      {query.data.required === null && <p className="text-sm">Bis zur ersten Speicherung folgt die Kartenpflicht der hinterlegten Ausfallgebühr.</p>}
      <PrimaryButton type="button" testId="save-booking-card-setting" pending={save.isPending} disabled={required === query.data.required}
        onClick={() => save.mutate(required)}>Kartenpflicht speichern</PrimaryButton>
    </>}
    <FormStatus error={query.error || save.error ? errorText(query.error ?? save.error) : null}
      success={save.isSuccess ? (save.data ? 'Kartenpflicht gespeichert.' : 'Kartenpflicht entfernt.') : null} />
  </Panel>;
}
