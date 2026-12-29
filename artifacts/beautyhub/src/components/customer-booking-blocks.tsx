import { useId, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Field, FormStatus, Panel, PrimaryButton, inputCls } from '@/components/forms';
import { errorText } from '@/lib/api';
import { getBookingData, sendBookingData } from '@/lib/booking';

type Customer = { id: string; name: string | null; email: string | null };
type BookingStats = { bookings: number; cancellations: number; noShows: number };
type Block = {
  organizationId: string; organizationName: string; userId: string;
  name: string | null; email: string | null; reason: string; createdAt: string;
};

export function CustomerBookingBlocks({ organizationId }: { organizationId: string }) {
  const prefix = useId();
  const path = `/api/organizations/${organizationId}/customer-booking-blocks`;
  const queryClient = useQueryClient();
  const [userId, setUserId] = useState('');
  const [reason, setReason] = useState('');
  const list = useQuery({
    queryKey: [path], queryFn: ({ signal }) => getBookingData<{ blocks: Block[]; customers: Customer[] }>(path, signal),
  });
  const change = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason?: string }) =>
      sendBookingData(`${path}/${id}`, reason === undefined ? undefined : { reason }, reason === undefined ? 'DELETE' : 'PUT'),
    onSuccess: async (_result, { reason }) => {
      if (reason !== undefined) {
        setUserId('');
        setReason('');
      }
      await queryClient.invalidateQueries({ queryKey: [path] });
    },
  });
  const eligible = list.data?.customers.filter(({ id }) => !list.data.blocks.some((block) => block.userId === id));
  const selected = eligible?.some(({ id }) => id === userId);
  const statsPath = path + '/' + userId + '/stats';
  const stats = useQuery({ queryKey: [statsPath], enabled: !!selected,
    queryFn: ({ signal }) => getBookingData<BookingStats>(statsPath, signal), staleTime: 0 });
  return <Panel title="Kundensperren" className="mobile-workflow-panel">
    {list.isPending && <p role="status">Kundensperren werden geladen …</p>}
    {list.data && <BlockList blocks={list.data.blocks} onRemove={(id) => change.mutate({ id })} pending={change.isPending} />}
    {!!eligible?.length && <form className="mt-4 min-w-0 space-y-3 max-sm:[&>button]:w-full" onSubmit={(event) => {
      event.preventDefault();
      if (userId && reason.trim()) change.mutate({ id: userId, reason: reason.trim() });
    }}>
      <Field id={prefix + '-customer'} label="Kundenkonto">
        <select id={prefix + '-customer'} className={inputCls} value={userId} required
          onChange={(event) => setUserId(event.target.value)}>
          <option value="">Konto auswählen</option>
          {eligible.map(({ id, name, email }) => <option key={id} value={id}>{[name, email].filter(Boolean).join(' · ') || id}</option>)}
        </select>
      </Field>
      {selected && <section aria-label="Buchungszahlen für diesen Betrieb" className="space-y-2 rounded-xl border p-3">
        <p className="text-sm font-medium">Buchungszahlen für diesen Betrieb</p>
        {stats.isFetching && <p role="status">Buchungszahlen werden geladen …</p>}
        {stats.isError && <button type="button" className="text-sm underline" onClick={() => stats.refetch()}>Buchungszahlen erneut laden</button>}
        {!stats.isFetching && !stats.isError && stats.data && <dl className="grid gap-2 text-sm max-sm:[&>div]:flex max-sm:[&>div]:justify-between max-sm:[&>div]:gap-2 sm:grid-cols-3" data-testid="customer-block-stats">
          <div><dt>Buchungen</dt><dd className="font-semibold">{stats.data.bookings}</dd></div>
          <div><dt>Vom Kunden storniert</dt><dd className="font-semibold">{stats.data.cancellations}</dd></div>
          <div><dt>Nicht erschienen</dt><dd className="font-semibold">{stats.data.noShows}</dd></div>
        </dl>}
      </section>}
      <Field id={prefix + '-reason'} label="Sperrgrund">
        <textarea id={prefix + '-reason'} className={inputCls} required maxLength={1000} value={reason}
          onChange={(event) => setReason(event.target.value)} />
      </Field>
      <PrimaryButton testId="block-customer-booking" type="submit" pending={change.isPending} disabled={!userId || !reason.trim()}>Onlinebuchungen sperren</PrimaryButton>
    </form>}
    <FormStatus error={list.error || change.error ? errorText(list.error ?? change.error) : null} />
  </Panel>;
}

export function PlatformBookingBlocks() {
  const path = '/api/admin/customer-booking-blocks';
  const list = useQuery({ queryKey: [path], queryFn: ({ signal }) => getBookingData<Block[]>(path, signal) });
  return <Panel title="Kundensperren">
    {list.isPending && <p role="status">Kundensperren werden geladen …</p>}
    {list.data && <BlockList blocks={list.data} />}
    <FormStatus error={list.error ? errorText(list.error) : null} />
  </Panel>;
}

function BlockList({ blocks, onRemove, pending }: { blocks: Block[]; onRemove?: (id: string) => void; pending?: boolean }) {
  if (!blocks.length) return <p>Keine aktiven Kundensperren.</p>;
  return <ul className="divide-y divide-border">{blocks.map((block) =>
    <li key={`${block.organizationId}/${block.userId}`} className="min-w-0 space-y-1 py-3 [overflow-wrap:anywhere]">
      <p className="font-medium">{[block.name, block.email].filter(Boolean).join(' · ') || block.userId}</p>
      {!onRemove && <p>{block.organizationName}</p>}
      <p className="whitespace-pre-wrap break-words">{block.reason}</p>
      <p className="text-sm">{new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium', timeZone: 'Europe/Berlin' }).format(new Date(block.createdAt))}</p>
      {onRemove && <button className="min-h-11 text-sm underline" type="button" disabled={pending}
        onClick={() => onRemove(block.userId)}>Sperre aufheben</button>}
    </li>
  )}</ul>;
}
