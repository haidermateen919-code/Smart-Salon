import React from 'react';
import { fmtClock } from '../lib/engine.js';

export const TONE = {
  emerald: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  amber: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  sky: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  red: 'bg-red-500/15 text-red-300 border-red-500/30',
  zinc: 'bg-zinc-500/15 text-zinc-300 border-zinc-500/30',
};

export function StatusBadge({ status, className = '' }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold tracking-wide ${TONE[status.tone] || TONE.zinc} ${className}`}>
      <span className={`h-1.5 w-1.5 rounded-full bg-current ${status.key === 'available' ? 'live-dot' : ''}`} />
      {status.label}
    </span>
  );
}

export function TokenNum({ n, className = '' }) {
  return <span className={`font-display font-bold ${className}`}>#{String(n).padStart(3, '0')}</span>;
}

export function Modal({ open, onClose, title, children, wide }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-0 sm:p-4" onClick={onClose}>
      <div
        className={`slide-up w-full ${wide ? 'max-w-2xl' : 'max-w-md'} max-h-[92vh] overflow-y-auto scroll-slim rounded-t-3xl sm:rounded-3xl border border-line bg-coal p-5 sm:p-6`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-start justify-between gap-4">
          <h3 className="font-display text-xl font-bold text-cream">{title}</h3>
          <button onClick={onClose} className="rounded-full border border-line px-2.5 py-1 text-sm text-muted hover:text-cream" aria-label="Close">✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Field({ label, children }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-muted">{label}</span>
      {children}
    </label>
  );
}

export const inputCls = 'w-full rounded-xl border border-line bg-ink px-3.5 py-2.5 text-sm text-cream placeholder:text-muted/60';

export function Btn({ children, onClick, variant = 'primary', className = '', disabled, type }) {
  const base = 'inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition active:scale-[.98] disabled:opacity-40 disabled:pointer-events-none';
  const styles = {
    primary: 'bg-gold text-ink hover:bg-goldlight',
    ghost: 'border border-line text-cream hover:border-gold/60 hover:text-goldlight',
    danger: 'bg-red-500/15 text-red-300 border border-red-500/30 hover:bg-red-500/25',
    subtle: 'bg-card text-cream border border-line hover:border-gold/50',
  };
  return <button type={type || 'button'} onClick={onClick} disabled={disabled} className={`${base} ${styles[variant]} ${className}`}>{children}</button>;
}

export function StatCard({ label, value, sub, accent }) {
  return (
    <div className="rounded-2xl border border-line bg-card p-4">
      <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">{label}</div>
      <div className="mt-1 font-display text-2xl font-bold" style={accent ? { color: accent } : undefined}>{value}</div>
      {sub && <div className="mt-0.5 text-xs text-muted">{sub}</div>}
    </div>
  );
}

export function Avatar({ name, color, size = 40 }) {
  const initials = (name || '?').split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase();
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-full font-bold text-ink"
      style={{ width: size, height: size, background: color || '#d4a24e', fontSize: size * 0.38 }}
    >{initials}</span>
  );
}

export function Empty({ title, sub }) {
  return (
    <div className="rounded-2xl border border-dashed border-line bg-card/50 p-8 text-center">
      <div className="font-display text-lg font-semibold text-cream">{title}</div>
      {sub && <div className="mt-1 text-sm text-muted">{sub}</div>}
    </div>
  );
}

export function fmtTime(ts) { return fmtClock(ts); }

export function BarChart({ data, color = '#d4a24e', height = 120 }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <div className="flex items-end gap-1.5" style={{ height }}>
      {data.map((d, i) => (
        <div key={i} className="flex flex-1 flex-col items-center gap-1.5" title={`${d.label}: ${d.value}`}>
          <div className="bar-anim w-full rounded-t-md" style={{ height: `${Math.max(4, (d.value / max) * (height - 22))}px`, background: color, opacity: 0.35 + 0.65 * (d.value / max) }} />
          <span className="text-[10px] text-muted">{d.label}</span>
        </div>
      ))}
    </div>
  );
}
