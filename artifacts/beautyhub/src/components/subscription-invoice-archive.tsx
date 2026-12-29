import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { customFetch } from '@workspace/api-client-react';
import { FormStatus, Panel, PrimaryButton } from '@/components/forms';
import { errorText } from '@/lib/api';
import { getBookingData } from '@/lib/booking';
import { formatCents } from '@/lib/format';

type Invoice = { id: string; number: string; name: string; amountCents: number; issuedAt: string; state: 'queued' | 'sent' | 'review' };
const path = '/api/ops/businesses/subscription-invoices';
const date = new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium', timeZone: 'Europe/Berlin' });
const delivery = { queued: 'Versand ausstehend', sent: 'Versand verarbeitet', review: 'Versand prüfen' };

export function SubscriptionInvoiceArchive() {
  const [pages, setPages] = useState<number[]>([]);
  const before = pages.at(-1);
  const list = useQuery({ queryKey: [path, before], refetchOnWindowFocus: 'always',
    queryFn: ({ signal }) => getBookingData<{ rows: Invoice[]; next: number | null }>(path + (before ? '?before=' + before : ''), signal) });
  const download = useMutation({ mutationFn: async (invoice: Invoice) => {
    const pdf = await customFetch<Blob>(path + '/' + invoice.id, { responseType: 'blob' });
    const url = URL.createObjectURL(pdf);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'Bookity-' + invoice.number + '.pdf';
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  } });
  return <Panel title="Abo-Rechnungen">
    <p className="text-sm text-muted-foreground">Archiv der Bookity-Rechnungen aus dem Stripe-Testmodus.</p>
    {list.isPending && <p role="status">Rechnungen werden geladen …</p>}
    {list.data?.rows.length === 0 && <p>Keine Abo-Rechnungen vorhanden.</p>}
    <ul className="mt-3 divide-y">{list.data?.rows.map((invoice) => <li key={invoice.id}
      className="flex flex-wrap items-center justify-between gap-3 py-3">
      <div className="min-w-0 break-words">
        <p className="font-semibold">{invoice.number} · {invoice.name}</p>
        <p className="text-sm">{date.format(new Date(invoice.issuedAt))} · {formatCents(invoice.amountCents)} · {delivery[invoice.state]}</p>
      </div>
      <PrimaryButton type="button" testId="download-subscription-invoice" variant="ghost" disabled={download.isPending}
        onClick={() => download.mutate(invoice)}>PDF herunterladen</PrimaryButton>
    </li>)}</ul>
    <div className="flex flex-wrap gap-3">
      {!!pages.length && <button className="underline" type="button" onClick={() => setPages(pages.slice(0, -1))}>Zurück</button>}
      {list.data?.next && <button className="underline" type="button" onClick={() => setPages([...pages, list.data!.next!])}>Weiter</button>}
    </div>
    <FormStatus error={list.error || download.error ? errorText(list.error ?? download.error) : null} />
  </Panel>;
}
