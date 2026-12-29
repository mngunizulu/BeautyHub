import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { FormStatus, PrimaryButton, inputCls } from '@/components/forms';
import { errorText } from '@/lib/api';
import { sendBookingData } from '@/lib/booking';

export function CompanyTrialEvidence({ applicationId, internal = false }: { applicationId: string; internal?: boolean }) {
  const [type, setType] = useState('register');
  const save = useMutation({
    mutationFn: (data: FormData) => {
      const evidence = type === 'register'
        ? { type, office: data.get('office'), registerType: data.get('registerType'), number: data.get('number') }
        : { type, legalForm: data.get('legalForm'), fullNames: String(data.get('names') ?? '').split(/\r?\n/).map((name) => name.trim()).filter(Boolean) };
      return sendBookingData<{ historyReviewed: boolean; trialUsed: boolean }>(
        (internal ? '/api/ops/business-applications/' : '/api/admin/business-applications/') + applicationId + '/company-trial-evidence',
        { evidence, history: data.get('history'), confirmed: data.has('confirmed') }, 'PUT',
      );
    },
  });
  return <details className="my-4 rounded-xl border p-3">
    <summary className="cursor-pointer font-semibold">Firmennachweis für Trial bestätigen</summary>
    <form className="mt-3 space-y-3" onSubmit={(event) => {
      event.preventDefault();
      save.mutate(new FormData(event.currentTarget));
    }}>
      <label className="grid gap-1 text-sm">Nachweisart
        <select className={inputCls} value={type} onChange={(event) => { setType(event.target.value); save.reset(); }}>
          <option value="register">Geprüfter Registereintrag</option>
          <option value="name_address">Bürgerlicher Name und Anschrift</option>
        </select>
      </label>
      {type === 'register' ? <div className="grid gap-3 sm:grid-cols-3">
        <label className="grid gap-1 text-sm">Registerstelle<input name="office" className={inputCls} maxLength={160} required /></label>
        <label className="grid gap-1 text-sm">Registerart
          <select name="registerType" className={inputCls}>{['HRA', 'HRB', 'GsR', 'PR', 'GnR', 'VR'].map((value) => <option key={value}>{value}</option>)}</select>
        </label>
        <label className="grid gap-1 text-sm">Registernummer<input name="number" className={inputCls} maxLength={24} required /></label>
      </div> : <>
        <label className="grid gap-1 text-sm">Rechtsform
          <select name="legalForm" className={inputCls}><option value="sole">Einzelunternehmen</option><option value="gbr">GbR</option></select>
        </label>
        <label className="grid gap-1 text-sm">Vollständige bürgerliche Namen, jeweils eine Zeile
          <textarea name="names" className={inputCls} maxLength={4800} required />
        </label>
        <p className="text-sm">Bei einer GbR alle Gesellschafter:innen erfassen. Gleiche die Anschrift im Vollantrag mit dem Nachweis ab.</p>
      </>}
      <label className="grid gap-1 text-sm">Ergebnis der historischen Prüfung
        <select name="history" className={inputCls}>
          <option value="unknown">Noch zu prüfen</option><option value="unused">Kein vorheriger Trial belegt und Historie geprüft</option>
          <option value="used">Vorheriger Trial belegt</option>
        </select>
      </label>
      <label className="flex items-start gap-2 text-sm"><input name="confirmed" type="checkbox" required />Ich habe die Firmenidentität anhand des Nachweises geprüft.</label>
      <PrimaryButton testId="verify-company-trial" pending={save.isPending}>Nachweis bestätigen</PrimaryButton>
      <FormStatus error={save.error ? errorText(save.error) : null} success={save.data
        ? save.data.trialUsed ? 'Nachweis bestätigt. Trial bereits erfasst.'
          : save.data.historyReviewed ? 'Nachweis und Historie bestätigt.' : 'Nachweis bestätigt. Die Trial-Historie bleibt zur Prüfung offen.'
        : null} />
    </form>
  </details>;
}

