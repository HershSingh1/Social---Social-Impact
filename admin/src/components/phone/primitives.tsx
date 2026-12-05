import type { ReactNode } from 'react';
import { Icon, type IconName } from './Icon';

export type TagTone = 'green' | 'orange' | 'outline' | 'primary' | 'danger';

export function Tag({ tone, children }: { tone: TagTone; children: ReactNode }) {
  return <span className={`ph-tag ${tone}`}>{children}</span>;
}

/** Icon tile + title (+ detail) row used on the detail screens. `chevron` adds the trailing disclosure arrow. */
export function InfoRow({ icon, title, detail, chevron }: { icon: IconName; title: string; detail?: string | undefined; chevron?: boolean }) {
  return (
    <div className="ph-info">
      <span className="ph-tile"><Icon name={icon} size={18} /></span>
      <div className="ph-infotext"><div className="ph-subhead">{title}</div>{detail && <div className="ph-caption2">{detail}</div>}</div>
      {chevron && <Icon name="chevron-right" size={18} />}
    </div>
  );
}

/** Round avatar with initials; `tone` alternates the two tints the Figma avatars use. */
export function Avatar({ initials, tone = 'strong' }: { initials: string; tone?: 'rose' | 'amber' | 'strong' }) {
  return <span className={`ph-avatar ${tone}`}>{initials}</span>;
}

export function Segmented({ items, active, disabled }: { items: string[]; active: number; disabled?: string[] | undefined }) {
  return (
    <div className="ph-seg">
      {items.map((label, i) => <span key={label} className={i === active ? 'on' : ''} aria-disabled={disabled?.includes(label) || undefined} style={disabled?.includes(label) ? { opacity: 0.5 } : undefined}>{label}</span>)}
    </div>
  );
}

/** Top bar with back chevron, centred title/subtitle and a more button (Figma "Nav Bar", 52 px tall). */
export function NavBar({ title, subtitle }: { title: string; subtitle?: string | undefined }) {
  return (
    <div className="ph-nav">
      <span className="ph-nav-side"><Icon name="chevron-left" size={24} /></span>
      <div className="ph-nav-title"><div className="ph-headline">{title}</div>{subtitle && <div className="ph-caption">{subtitle}</div>}</div>
      <span className="ph-nav-side right"><Icon name="more" size={24} /></span>
    </div>
  );
}

export function Overline({ children }: { children: ReactNode }) {
  return <div className="ph-over">{children}</div>;
}
