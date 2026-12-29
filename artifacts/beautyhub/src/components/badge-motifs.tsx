import { Award, Crown, Gem, Heart, Leaf, Medal, Shield, Sparkles, Star, Trophy } from 'lucide-react';
import { useLanguage } from '@/lib/language';

const motifs = [
  { icon: Star, name: 'Stern' }, { icon: Crown, name: 'Krone' }, { icon: Gem, name: 'Edelstein' },
  { icon: Heart, name: 'Herz' }, { icon: Leaf, name: 'Blatt' }, { icon: Sparkles, name: 'Glanz' },
  { icon: Medal, name: 'Medaille' }, { icon: Award, name: 'Rosette' }, { icon: Shield, name: 'Schild' },
  { icon: Trophy, name: 'Pokal' },
];

export type DisplayBadge = { name: string; kind: 'regular' | 'vip' | 'club'; label?: string; motif?: number };

export function BadgeMotif({ motif }: { motif?: number }) {
  const Icon = (motifs[motif ?? 0] ?? motifs[0]!).icon;
  return <span aria-hidden className="inline-grid size-7 shrink-0 place-items-center rounded-full bg-accent/25 text-foreground"
    data-motif={motif ?? 0}><Icon size={16} /></span>;
}

export function CustomerBadgeMark({ badge, showLabel = false }: { badge: DisplayBadge; showLabel?: boolean }) {
  const { t } = useLanguage();
  const label = (badge.label ?? (badge.kind === 'vip' ? 'VIP' : t('Stammkund:in', 'Regular customer'))) + ' · ' + badge.name;
  return <span role="img" aria-label={label} title={label} className="inline-flex max-w-full items-center gap-1.5 text-xs"><BadgeMotif motif={badge.motif} />{showLabel && <span className="min-w-0 break-words">{label}</span>}</span>;
}

export function BadgeMotifPicker({ label, value, onChange }: { label: string; value: number; onChange: (motif: number) => void }) {
  return <fieldset className="min-w-0 space-y-1">
    <legend className="text-sm">{label}</legend>
    <div className="flex flex-wrap gap-1">
      {motifs.map(({ name }, index) => <button key={name} type="button" aria-pressed={index === value} aria-label={name}
        title={name} onClick={() => onChange(index)}
        className="grid size-11 place-items-center rounded-lg border border-transparent aria-pressed:border-current">
        <BadgeMotif motif={index} />
      </button>)}
    </div>
  </fieldset>;
}
