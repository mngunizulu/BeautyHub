import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Field, FormStatus, Panel, PrimaryButton, inputCls } from '@/components/forms';
import { getBookingData, sendBookingData } from '@/lib/booking';
import { errorText } from '@/lib/api';

type State = 'open' | 'resolved';
type Queue = 'unassigned' | 'mine' | 'team' | 'resolved';
const queues = { unassigned: 'Unzugewiesen', mine: 'Meine Fälle', team: 'Teamfälle', resolved: 'Erledigt' } as const;
type Assignment = { id: string; performedBy: string; previousStaffId: string | null; nextStaffId: string; reason: string | null; createdAt: string };
type Member = { id: string; name: string };
type Case = { id: string; subject: string; state: State; assignedStaffId?: string | null; assignedName?: string | null; revision?: number };
type Message = { id: string; kind: 'customer' | 'staff' | 'resolved' | 'reopened'; body: string; createdAt: string };
type Thread = Case & { messages: Message[]; hasOlder: boolean; assignments?: Assignment[] };
const label = { open: 'Offen', resolved: 'Geschlossen', customer: 'Kunde', staff: 'Bookity-Support',
  reopened: 'Anfrage wieder geöffnet' };
const dates = new Intl.DateTimeFormat('de-DE', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Berlin' });

export default function SupportPage({ admin = false, internalStaffId }: { admin?: boolean; internalStaffId?: string }) {
  const path = internalStaffId ? '/api/ops/support-cases' : admin ? '/api/admin/support-cases' : '/api/me/support-cases';
  const [queue, setQueue] = useState<Queue>('unassigned');
  const [filter, setFilter] = useState<State | ''>(admin ? 'open' : '');
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState(() => admin || internalStaffId ? '' : new URLSearchParams(location.search).get('anfrage') ?? '');
  const list = useQuery({
    queryKey: [path, internalStaffId ? queue : filter, offset],
    refetchInterval: internalStaffId ? 15000 : false,
    queryFn: ({ signal }) => getBookingData<{ cases: Case[]; hasMore: boolean }>(
      path + '?' + new URLSearchParams({ offset: String(offset), ...(internalStaffId ? { queue } : filter ? { state: filter } : {}) }), signal),
  });

  return <div className={internalStaffId ? "space-y-4" : "mx-auto max-w-5xl space-y-4 px-5 py-10"}>
    <h1 className="font-display text-4xl">{admin || internalStaffId ? 'Supportfälle' : 'Meine Supportanfragen'}</h1>
    <div className="grid gap-4 lg:grid-cols-[1fr_2fr]">
      <Panel title="Anfragen">
        {internalStaffId ? <Field id="support-queue" label="Warteschlange">
          <select id="support-queue" className={inputCls} value={queue} onChange={(event) => {
            setOffset(0); setQueue(event.target.value as Queue);
          }}>{Object.entries(queues).map(([key, title]) => <option key={key} value={key}>{title}</option>)}</select>
        </Field> : <Field id="support-filter" label="Status"><select id="support-filter" className={inputCls} value={filter}
          onChange={(event) => { setOffset(0); setFilter(event.target.value as State | ''); }}>
          <option value="">Alle</option><option value="open">Offen</option><option value="resolved">Geschlossen</option>
        </select></Field>}
        {list.isPending && <p role="status">Anfragen werden geladen …</p>}
        {list.data?.cases.length === 0 && <p>Keine passenden Anfragen.</p>}
        <FormStatus error={list.error ? errorText(list.error) : null} />
        <ul className="mt-2 space-y-2">
          {list.data?.cases.map((entry) => <li key={entry.id}>
            <button type="button" className="text-left underline" aria-pressed={selected === entry.id}
              onClick={() => setSelected(entry.id)}>{entry.subject} · {label[entry.state]}{internalStaffId && entry.assignedName && " · " + entry.assignedName}</button>
          </li>)}
        </ul>
        <div className="mt-3 flex gap-3">
          {offset > 0 && <button type="button" className="underline" onClick={() => setOffset(offset - 20)}>Zurück</button>}
          {list.data?.hasMore && <button type="button" className="underline" onClick={() => setOffset(offset + 20)}>Weitere Anfragen</button>}
        </div>
        {!admin && !internalStaffId && !!selected && <button type="button" className="mt-3 underline" onClick={() => setSelected('')}>Neue Anfrage</button>}
      </Panel>
      {selected ? <Conversation key={selected} path={path} id={selected} admin={admin} internalStaffId={internalStaffId} />
        : !admin && !internalStaffId ? <NewCase path={path} onCreate={(id) => { setFilter(''); setOffset(0); setSelected(id); }} />
        : <p>Wähle eine Anfrage aus.</p>}
    </div>
  </div>;
}

function NewCase({ path, onCreate }: { path: string; onCreate: (id: string) => void }) {
  const client = useQueryClient();
  const [requestId] = useState(() => crypto.randomUUID());
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const save = useMutation({
    mutationFn: () => sendBookingData<Case>(path, { subject, body, requestId }),
    onSuccess: async (entry) => { await client.invalidateQueries({ queryKey: [path] }); onCreate(entry.id); },
  });
  return <Panel title="Neue Anfrage">
    <form className="space-y-3" onSubmit={(event) => { event.preventDefault(); save.mutate(); }}>
      <fieldset disabled={save.isPending} className="space-y-3">
        <Field id="support-subject" label="Betreff"><input id="support-subject" className={inputCls}
          required maxLength={120} value={subject} onChange={(event) => setSubject(event.target.value)} /></Field>
        <Field id="support-body" label="Nachricht"><textarea id="support-body" className={inputCls}
          required maxLength={4000} rows={5} value={body} onChange={(event) => setBody(event.target.value)} /></Field>
        <PrimaryButton testId="create-support-case" pending={save.isPending} disabled={!subject.trim() || !body.trim()}>Anfrage senden</PrimaryButton>
      </fieldset>
      <FormStatus error={save.error ? errorText(save.error) : null} />
    </form>
  </Panel>;
}

function Conversation({ path, id, admin, internalStaffId }: { path: string; id: string; admin: boolean; internalStaffId?: string }) {
  const client = useQueryClient();
  const endpoint = path + '/' + id;
  const [offset, setOffset] = useState(0);
  const [body, setBody] = useState('');
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const [draftRevision, setDraftRevision] = useState<number>();
  const [handoffTarget, setHandoffTarget] = useState('');
  const [reason, setReason] = useState('');
  const team = useQuery({ queryKey: [path, 'team'], enabled: !!internalStaffId,
    queryFn: ({ signal }) => getBookingData<Member[]>(path + '/team', signal), refetchInterval: internalStaffId ? 15000 : false });
  const refresh = async () => { setOffset(0); await client.invalidateQueries({ queryKey: [path] }); };
  const thread = useQuery({ refetchInterval: internalStaffId ? 15000 : false, queryKey: [path, id, offset], queryFn: ({ signal }) => getBookingData<Thread>(endpoint + '?offset=' + offset, signal) });
  const latestReply = offset === 0 && thread.data?.messages.findLast((message) => message.kind === 'staff')?.id;
  useEffect(() => {
    if (admin || internalStaffId || !latestReply) return;
    void sendBookingData(endpoint + '/read', { messageId: latestReply }, 'PUT')
      .then(() => client.invalidateQueries({ queryKey: ['/api/me/support-cases/unread'] }))
      .catch(() => undefined);
  }, [admin, client, endpoint, internalStaffId, latestReply]);
  const reply = useMutation({
    mutationFn: () => sendBookingData(endpoint + '/messages', { body, requestId, ...(internalStaffId ? { expectedRevision: draftRevision } : {}) }),
    onError: internalStaffId ? refresh : undefined,
    onSuccess: async () => { setBody(''); setDraftRevision(undefined); setRequestId(crypto.randomUUID()); await refresh(); },
  });
  const status = useMutation({ mutationFn: (state: State) => sendBookingData(endpoint + '/state', { state, ...(internalStaffId ? { expectedRevision: thread.data?.revision } : {}) }, 'PUT'), onSuccess: refresh, onError: internalStaffId ? refresh : undefined });
  const assignment = useMutation({
    mutationFn: (action: 'claim' | 'transfer' | 'takeover') => sendBookingData(endpoint + '/assignment', {
      action, expectedRevision: thread.data?.revision, reason: action === 'claim' ? undefined : reason.trim(),
      target: action === 'transfer' ? handoffTarget : undefined,
    }, 'PUT'),
    onSuccess: async () => { setReason(''); setHandoffTarget(''); await refresh(); }, onError: refresh,
  });
  if (!thread.data) return <Panel title="Unterhaltung">
    {thread.isPending && <p role="status">Nachrichten werden geladen …</p>}
    <FormStatus error={thread.error ? errorText(thread.error) : null} />
  </Panel>;
  const currentState = thread.data.state;
  const mine = !!internalStaffId && thread.data.assignedStaffId === internalStaffId;
  const draftStale = !!internalStaffId && !!body && draftRevision !== thread.data.revision;
  const memberName = (id: string | null) => id ? team.data?.find((member) => member.id === id)?.name ?? id : 'Unzugewiesen';
  return <Panel title={thread.data.subject}>
    <p>{label[thread.data.state]}</p>
    {internalStaffId && <div className="my-3 space-y-3 rounded-xl border p-3">
      <p>Zuständig {thread.data.assignedName ?? 'Unzugewiesen'}</p>
      {!thread.data.assignedStaffId ? <PrimaryButton type="button" testId="ops-support-claim" pending={assignment.isPending}
        onClick={() => assignment.mutate('claim')}>Fall übernehmen</PrimaryButton> :
        <form className="space-y-2" onSubmit={(event) => { event.preventDefault(); assignment.mutate(mine ? 'transfer' : 'takeover'); }}>
          {mine && <Field id="support-assignee" label="Übergeben an"><select id="support-assignee" className={inputCls} value={handoffTarget} required
            onChange={(event) => setHandoffTarget(event.target.value)}>
            <option value="">Teammitglied auswählen</option>
            {team.data?.filter((member) => member.id !== internalStaffId).map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}
          </select></Field>}
          <Field id="support-handoff-reason" label="Interne Begründung"><input id="support-handoff-reason" className={inputCls} required
            maxLength={500} value={reason} onChange={(event) => setReason(event.target.value)} /></Field>
          <PrimaryButton testId="ops-support-handoff" pending={assignment.isPending} disabled={!reason.trim() || mine && !handoffTarget}>
            {mine ? 'Fall übergeben' : 'Zuständigkeit übernehmen'}
          </PrimaryButton>
        </form>}
      <FormStatus error={assignment.error || team.error ? errorText(assignment.error ?? team.error) : null} />
      {!!thread.data.assignments?.length && <details>
        <summary className="cursor-pointer">Zuständigkeitsverlauf</summary>
        <ul className="mt-2 space-y-1 text-sm">{thread.data.assignments.map((event) => <li key={event.id}>
          {dates.format(new Date(event.createdAt))} · {memberName(event.previousStaffId)} → {memberName(event.nextStaffId)}
          {' · durch '}{memberName(event.performedBy)}{event.reason && ' · ' + event.reason}
        </li>)}</ul>
      </details>}
    </div>}
    <div className="flex gap-3">
      {thread.data.hasOlder && <button type="button" className="underline" onClick={() => setOffset(offset + 50)}>Ältere Nachrichten</button>}
      {offset > 0 && <button type="button" className="underline" onClick={() => setOffset(offset - 50)}>Neuere Nachrichten</button>}
    </div>
    <ol className="my-4 space-y-3">{thread.data.messages.map((entry) => <li key={entry.id} className="rounded-xl border p-3">
      <p className="text-sm font-medium">{entry.kind === 'resolved' ? 'Anfrage geschlossen' : label[entry.kind]}
        {' · '}{dates.format(new Date(entry.createdAt))}</p>
      {entry.body && <p className="whitespace-pre-wrap break-words">{entry.body}</p>}
    </li>)}</ol>
    {thread.data.state === 'open' && (!internalStaffId || mine) && <form className="space-y-2" onSubmit={(event) => { event.preventDefault(); reply.mutate(); }}>
      <Field id="support-reply" label="Antwort"><textarea id="support-reply" className={inputCls}
        disabled={reply.isPending || status.isPending} required maxLength={4000} value={body}
        onChange={(event) => { if (!body) setDraftRevision(thread.data?.revision); setBody(event.target.value); }} /></Field>
      {draftStale && <button type="button" className="underline" onClick={() => {
        setDraftRevision(thread.data?.revision); reply.reset();
      }}>Verlauf geprüft · Entwurf weiterbearbeiten</button>}
      <PrimaryButton testId="send-support-reply" pending={reply.isPending} disabled={!body.trim() || status.isPending || draftStale}>Antwort senden</PrimaryButton>
    </form>}
    {(admin || mine) && <PrimaryButton type="button" variant="ghost" testId="change-support-state" pending={status.isPending} disabled={reply.isPending}
      onClick={() => status.mutate(currentState === 'open' ? 'resolved' : 'open')}>
      {thread.data.state === 'open' ? 'Anfrage schließen' : 'Anfrage wieder öffnen'}
    </PrimaryButton>}
    <FormStatus error={reply.error || status.error ? errorText(reply.error ?? status.error) : null} />
  </Panel>;
}
