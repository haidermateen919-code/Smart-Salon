import React, { useEffect, useMemo, useState } from 'react';
import { useStore, uid } from '../lib/store.jsx';
import { ACTIVE, fmtWait, inServiceTokens, predictDuration, salonStatus, waitingTokens } from '../lib/engine.js';
import { Avatar, BarChart, Btn, Empty, Field, Modal, StatCard, StatusBadge, inputCls } from './ui.jsx';
import { salonQrDataUrl, salonJoinUrl } from '../lib/qr.js';

/**
 * Salon Owner Dashboard (spec §8): profile, services, barbers, queue config,
 * customization, analytics. Plus Platform Admin (§10).
 */
export default function OwnerDashboard() {
  const { state, dispatch, now } = useStore();
  const salon = state.salons.find((s) => s.id === state.ownerSalonId) || state.salons[0];
  const [tab, setTab] = useState('overview');

  if (!salon) return <Empty title="No salon" sub="Create a salon first." />;

  const tabs = [
    ['overview', '📊 Overview'], ['services', '🧾 Services'], ['barbers', '✂️ Barbers'],
    ['settings', '⚙️ Settings & queue'], ['display', '🖥️ QR & display'], ['reviews', '⭐ Reviews'],
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold sm:text-4xl">Owner Dashboard</h1>
          <p className="mt-1 text-sm text-muted">Manage your salon, barbers, services and business performance.</p>
        </div>
        <select value={salon.id} onChange={(e) => dispatch({ type: 'SET_OWNER_SALON', payload: { salonId: e.target.value } })} className={`${inputCls} w-64`}>
          {state.salons.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </div>

      <div className="flex flex-wrap gap-2">
        {tabs.map(([k, label]) => (
          <button key={k} onClick={() => setTab(k)} className={`rounded-full border px-4 py-1.5 text-sm font-semibold ${tab === k ? 'border-gold bg-gold text-ink' : 'border-line text-muted hover:text-cream'}`}>{label}</button>
        ))}
      </div>

      {tab === 'overview' && <Overview salon={salon} now={now} />}
      {tab === 'services' && <ServicesTab salon={salon} />}
      {tab === 'barbers' && <BarbersTab salon={salon} />}
      {tab === 'settings' && <SettingsTab salon={salon} />}
      {tab === 'display' && <DisplayTab salon={salon} />}
      {tab === 'reviews' && <ReviewsTab salon={salon} />}
    </div>
  );
}

// ── Analytics (§8.5) ─────────────────────────────────────────────────────────
function Overview({ salon, now }) {
  const { state } = useStore();
  const today = new Date(now).toDateString();
  const tokens = state.tokens.filter((t) => t.salonId === salon.id);
  const todayTokens = tokens.filter((t) => new Date(t.createdAt).toDateString() === today);
  const completed = tokens.filter((t) => t.status === 'completed' && new Date(t.completedAt || 0).toDateString() === today);
  const avgDur = completed.length ? Math.round(completed.reduce((a, t) => a + (t.actualDuration || 0), 0) / completed.length) : 0;
  const walkins = todayTokens.filter((t) => t.source === 'walkin').length;
  const online = todayTokens.filter((t) => t.source === 'online').length;
  const noshows = todayTokens.filter((t) => t.status === 'noshow').length;

  const byHour = useMemo(() => {
    const buckets = Array.from({ length: 12 }, (_, i) => ({ label: `${9 + i}`, value: 0 }));
    for (const t of todayTokens) { const h = new Date(t.createdAt).getHours(); if (h >= 9 && h < 21) buckets[h - 9].value++; }
    return buckets;
  }, [todayTokens]);

  const byService = useMemo(() => {
    const map = {};
    for (const t of completed) map[t.serviceId] = (map[t.serviceId] || 0) + 1;
    return Object.entries(map).map(([id, value]) => ({ label: state.services.find((s) => s.id === id)?.name || id, value })).sort((a, b) => b.value - a.value).slice(0, 6);
  }, [completed, state.services]);

  const barberPerf = useMemo(() => {
    return state.barbers.filter((b) => b.salonId === salon.id).map((b) => {
      const done = completed.filter((t) => t.barberId === b.id);
      return { barber: b, done: done.length, avg: done.length ? Math.round(done.reduce((a, t) => a + (t.actualDuration || 0), 0) / done.length) : 0 };
    });
  }, [completed, state.barbers, salon.id]);

  const status = salonStatus(salon, state.barbers, state.tokens, new Date(now));
  const waiting = waitingTokens(state.tokens, salon.id).length;
  const inSvc = inServiceTokens(state.tokens, salon.id).length;

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Today's customers" value={todayTokens.length} sub={`${online} online · ${walkins} walk-in`} accent={salon.primaryColor} />
        <StatCard label="Completed services" value={completed.length} sub={`avg ${avgDur || '—'} min/service`} />
        <StatCard label="No-shows" value={noshows} sub={todayTokens.length ? `${Math.round((noshows / todayTokens.length) * 100)}% of today's tokens` : '—'} />
        <StatCard label="Live now" value={`${waiting} waiting`} sub={`${inSvc} in service · ${status.label}`} />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-3xl border border-line bg-card p-5">
          <h3 className="font-display text-lg font-bold">Busiest hours (today)</h3>
          <div className="mt-4"><BarChart data={byHour} color={salon.primaryColor} /></div>
        </section>
        <section className="rounded-3xl border border-line bg-card p-5">
          <h3 className="font-display text-lg font-bold">Service popularity (today)</h3>
          <div className="mt-4 space-y-2.5">
            {byService.map((s) => (
              <div key={s.label} className="flex items-center gap-3 text-sm">
                <span className="w-32 truncate text-muted">{s.label}</span>
                <div className="h-3 flex-1 overflow-hidden rounded-full bg-line"><div className="bar-anim h-full rounded-full" style={{ width: `${Math.max(6, (s.value / Math.max(1, byService[0]?.value || 1)) * 100)}%`, background: salon.primaryColor }} /></div>
                <span className="w-8 text-right font-bold">{s.value}</span>
              </div>
            ))}
            {!byService.length && <p className="text-sm text-muted">No completed services yet today.</p>}
          </div>
        </section>
      </div>

      <section className="rounded-3xl border border-line bg-card p-5">
        <h3 className="font-display text-lg font-bold">Barber performance (today)</h3>
        <div className="mt-3 overflow-x-auto scroll-slim">
          <table className="w-full min-w-[480px] text-sm">
            <thead><tr className="text-left text-xs uppercase tracking-wider text-muted"><th className="pb-2 pr-3">Barber</th><th className="pb-2 pr-3">Completed</th><th className="pb-2 pr-3">Avg duration</th><th className="pb-2">Predicted (adaptive)</th></tr></thead>
            <tbody>
              {barberPerf.map(({ barber, done, avg }) => {
                const svc = state.services.find((s) => s.salonId === salon.id && s.active);
                const pred = svc ? predictDuration({ salon, service: svc, barberId: barber.id, tokens: state.tokens }) : null;
                return (
                  <tr key={barber.id} className="border-t border-line">
                    <td className="py-2.5 pr-3"><span className="flex items-center gap-2"><Avatar name={barber.name} color={barber.color} size={26} />{barber.name}</span></td>
                    <td className="py-2.5 pr-3">{done}</td>
                    <td className="py-2.5 pr-3">{avg ? `${avg} min` : '—'}</td>
                    <td className="py-2.5">{pred ? `~${pred} min for ${svc.name}` : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-[11px] text-muted">Predictions use recency-weighted actual durations per barber + service. {salon.autoLearning ? 'Automatic learning is ON.' : 'Automatic learning is OFF — configured defaults are used.'}</p>
      </section>

      <section className="rounded-3xl border border-line bg-card p-5">
        <div className="flex items-center justify-between">
          <h3 className="font-display text-lg font-bold">Daily report</h3>
          <Btn variant="subtle" onClick={() => window.print()}>🖨 Print / save PDF</Btn>
        </div>
        <p className="mt-2 text-sm text-muted">
          {salon.name} · {new Date(now).toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} —
          {todayTokens.length} customers ({online} online, {walkins} walk-in), {completed.length} completed, avg {avgDur || '—'} min,
          {noshows} no-shows. Revenue estimate: ${completed.reduce((a, t) => a + (state.services.find((s) => s.id === t.serviceId)?.price || 0), 0)}.
        </p>
      </section>
    </div>
  );
}

// ── Services (§8.2) ──────────────────────────────────────────────────────────
function ServicesTab({ salon }) {
  const { state, dispatch } = useStore();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: '', description: '', price: 20, defaultDuration: 15 });
  const list = state.services.filter((s) => s.salonId === salon.id);

  const add = () => {
    if (!form.name.trim()) return;
    dispatch({ type: 'ADD_SERVICE', payload: { service: { id: uid(), salonId: salon.id, ...form, price: Number(form.price), defaultDuration: Number(form.defaultDuration), active: true } } });
    setForm({ name: '', description: '', price: 20, defaultDuration: 15 }); setOpen(false);
  };

  return (
    <div className="space-y-4">
      <div className="flex justify-between"><p className="text-sm text-muted">Each service has a price and a default duration used by the prediction engine.</p><Btn onClick={() => setOpen(true)}>＋ Add service</Btn></div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {list.map((s) => (
          <div key={s.id} className="rounded-3xl border border-line bg-card p-5">
            <div className="flex items-start justify-between gap-3">
              <div><div className="font-display text-lg font-bold">{s.name}</div><div className="text-xs text-muted">{s.description}</div></div>
              <span className="font-display text-xl font-bold" style={{ color: salon.primaryColor }}>${s.price}</span>
            </div>
            <div className="mt-3 flex items-center gap-2 text-xs">
              <span className="rounded-full border border-line px-2.5 py-1 text-muted">~{s.defaultDuration} min default</span>
              <button onClick={() => dispatch({ type: 'UPDATE_SERVICE', payload: { id: s.id, patch: { active: !s.active } } })} className={`rounded-full border px-2.5 py-1 font-semibold ${s.active ? 'border-emerald-500/40 text-emerald-300' : 'border-line text-muted'}`}>{s.active ? 'Active' : 'Inactive'}</button>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <label className="text-xs text-muted">Price $<input type="number" value={s.price} onChange={(e) => dispatch({ type: 'UPDATE_SERVICE', payload: { id: s.id, patch: { price: Number(e.target.value) } } })} className={`${inputCls} mt-1`} /></label>
              <label className="text-xs text-muted">Duration (min)<input type="number" value={s.defaultDuration} onChange={(e) => dispatch({ type: 'UPDATE_SERVICE', payload: { id: s.id, patch: { defaultDuration: Number(e.target.value) } } })} className={`${inputCls} mt-1`} /></label>
            </div>
            <Btn variant="danger" className="mt-3 w-full" onClick={() => dispatch({ type: 'REMOVE_SERVICE', payload: { id: s.id } })}>Remove service</Btn>
          </div>
        ))}
      </div>
      <Modal open={open} onClose={() => setOpen(false)} title="Add service">
        <div className="space-y-4">
          <Field label="Name"><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputCls} placeholder="e.g. Kids Haircut" /></Field>
          <Field label="Description"><input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className={inputCls} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Price ($)"><input type="number" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} className={inputCls} /></Field>
            <Field label="Default duration (min)"><input type="number" value={form.defaultDuration} onChange={(e) => setForm({ ...form, defaultDuration: e.target.value })} className={inputCls} /></Field>
          </div>
          <Btn className="w-full" onClick={add}>Add service</Btn>
        </div>
      </Modal>
    </div>
  );
}

// ── Barbers (§5) ─────────────────────────────────────────────────────────────
function BarbersTab({ salon }) {
  const { state, dispatch } = useStore();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: '', role: 'Barber', color: '#d4a24e' });
  const list = state.barbers.filter((b) => b.salonId === salon.id);
  const colors = ['#d4a24e', '#60a5fa', '#34d399', '#f472b6', '#a78bfa', '#fb923c', '#7dd3fc', '#f87171'];

  const add = () => {
    if (!form.name.trim()) return;
    dispatch({ type: 'ADD_BARBER', payload: { barber: { id: uid(), salonId: salon.id, ...form, active: true, onBreak: false } } });
    setForm({ name: '', role: 'Barber', color: '#d4a24e' }); setOpen(false);
  };

  return (
    <div className="space-y-4">
      <div className="flex justify-between"><p className="text-sm text-muted">Each barber has an independent queue, status and statistics. The owner controls all queues.</p><Btn onClick={() => setOpen(true)}>＋ Add barber</Btn></div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {list.map((b) => {
          const cur = inServiceTokens(state.tokens, salon.id, b.id)[0];
          const w = waitingTokens(state.tokens, salon.id, b.id).length;
          const done = state.tokens.filter((t) => t.barberId === b.id && t.status === 'completed').length;
          return (
            <div key={b.id} className="rounded-3xl border border-line bg-card p-5">
              <div className="flex items-center gap-3">
                <Avatar name={b.name} color={b.color} size={48} />
                <div className="flex-1"><div className="font-display text-lg font-bold">{b.name}</div><div className="text-xs text-muted">{b.role}</div></div>
                <span className={`rounded-full border px-2.5 py-1 text-[11px] font-bold ${b.active ? 'border-emerald-500/40 text-emerald-300' : 'border-line text-muted'}`}>{b.active ? 'Active' : 'Inactive'}</span>
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2 text-center text-xs">
                <div className="rounded-xl bg-ink/50 p-2.5"><div className="font-display text-lg font-bold">{cur ? `#${String(cur.number).padStart(3, '0')}` : '—'}</div><div className="text-muted">current</div></div>
                <div className="rounded-xl bg-ink/50 p-2.5"><div className="font-display text-lg font-bold">{w}</div><div className="text-muted">waiting</div></div>
                <div className="rounded-xl bg-ink/50 p-2.5"><div className="font-display text-lg font-bold">{done}</div><div className="text-muted">completed</div></div>
              </div>
              <div className="mt-4 flex gap-2">
                <Btn variant="subtle" className="flex-1" onClick={() => dispatch({ type: 'UPDATE_BARBER', payload: { id: b.id, patch: { active: !b.active } } })}>{b.active ? 'Deactivate' : 'Activate'}</Btn>
                <Btn variant="danger" onClick={() => dispatch({ type: 'REMOVE_BARBER', payload: { id: b.id } })}>Remove</Btn>
              </div>
            </div>
          );
        })}
      </div>
      <Modal open={open} onClose={() => setOpen(false)} title="Add barber">
        <div className="space-y-4">
          <Field label="Name"><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputCls} placeholder="e.g. Ahmed" /></Field>
          <Field label="Role"><input value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} className={inputCls} /></Field>
          <Field label="Avatar colour">
            <div className="flex gap-2">{colors.map((c) => <button key={c} onClick={() => setForm({ ...form, color: c })} className={`h-9 w-9 rounded-full ${form.color === c ? 'ring-2 ring-cream ring-offset-2 ring-offset-coal' : ''}`} style={{ background: c }} aria-label={c} />)}</div>
          </Field>
          <Btn className="w-full" onClick={add}>Add barber</Btn>
        </div>
      </Modal>
    </div>
  );
}

// ── Settings & queue config (§8.1, §8.3, §8.4, §6.5) ─────────────────────────
function SettingsTab({ salon }) {
  const { dispatch } = useStore();
  const patch = (p) => dispatch({ type: 'UPDATE_SALON', payload: { id: salon.id, patch: p } });
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  const toggleDay = (d) => {
    const cur = salon.weeklyHolidays || [];
    patch({ weeklyHolidays: cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d] });
  };

  const toggleReminder = (m) => {
    const cur = salon.reminderMins || [];
    patch({ reminderMins: cur.includes(m) ? cur.filter((x) => x !== m) : [...cur, m].sort((a, b) => b - a) });
  };

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <section className="space-y-4 rounded-3xl border border-line bg-card p-5">
        <h3 className="font-display text-lg font-bold">Salon profile</h3>
        <Field label="Salon name"><input value={salon.name} onChange={(e) => patch({ name: e.target.value })} className={inputCls} /></Field>
        <Field label="Tagline"><input value={salon.tagline} onChange={(e) => patch({ tagline: e.target.value })} className={inputCls} /></Field>
        <Field label="Description"><textarea value={salon.description} onChange={(e) => patch({ description: e.target.value })} className={inputCls} rows={3} /></Field>
        <Field label="Address"><input value={salon.address} onChange={(e) => patch({ address: e.target.value })} className={inputCls} /></Field>
        <Field label="Phone"><input value={salon.phone} onChange={(e) => patch({ phone: e.target.value })} className={inputCls} /></Field>
        <Field label="Cover image URL"><input value={salon.cover} onChange={(e) => patch({ cover: e.target.value })} className={inputCls} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Opens at"><input type="number" min="0" max="23" value={salon.openHour} onChange={(e) => patch({ openHour: Number(e.target.value) })} className={inputCls} /></Field>
          <Field label="Closes at"><input type="number" min="1" max="24" value={salon.closeHour} onChange={(e) => patch({ closeHour: Number(e.target.value) })} className={inputCls} /></Field>
        </div>
        <Field label="Weekly holidays (closed days)">
          <div className="flex flex-wrap gap-2">
            {days.map((d, i) => (
              <button key={d} onClick={() => toggleDay(i)} className={`rounded-full border px-3.5 py-1.5 text-sm font-semibold ${(salon.weeklyHolidays || []).includes(i) ? 'border-red-500/50 bg-red-500/15 text-red-300' : 'border-line text-muted'}`}>{d}</button>
            ))}
          </div>
        </Field>
      </section>

      <div className="space-y-6">
        <section className="space-y-4 rounded-3xl border border-line bg-card p-5">
          <h3 className="font-display text-lg font-bold">Queue configuration</h3>
          <Toggle label="Online tokens enabled" desc="Customers can join from home" value={salon.onlineTokensEnabled} onChange={(v) => patch({ onlineTokensEnabled: v })} />
          <Toggle label="Walk-ins enabled" desc="Barbers can add customers manually" value={salon.walkinEnabled} onChange={(v) => patch({ walkinEnabled: v })} />
          <Toggle label="Queue paused" desc="Stop accepting new tokens (existing queue continues)" value={salon.queuePaused} onChange={(v) => patch({ queuePaused: v })} />
          <Toggle label="Salon active" desc="Visible in discovery" value={salon.active} onChange={(v) => patch({ active: v })} />
          <Field label="Maximum waiting capacity"><input type="number" min="1" max="100" value={salon.maxWaiting} onChange={(e) => patch({ maxWaiting: Number(e.target.value) })} className={inputCls} /></Field>
          <Field label="No-show after (minutes)"><input type="number" min="1" max="60" value={salon.noShowAfterMin} onChange={(e) => patch({ noShowAfterMin: Number(e.target.value) })} className={inputCls} /></Field>
          <Field label="Reminder timings (minutes before turn)">
            <div className="flex gap-2">
              {[15, 10, 5].map((m) => (
                <button key={m} onClick={() => toggleReminder(m)} className={`rounded-full border px-4 py-1.5 text-sm font-semibold ${(salon.reminderMins || []).includes(m) ? 'border-gold bg-gold text-ink' : 'border-line text-muted'}`}>{m} min</button>
              ))}
            </div>
          </Field>
        </section>

        <section className="space-y-4 rounded-3xl border border-line bg-card p-5">
          <h3 className="font-display text-lg font-bold">Smart timing (§6.5)</h3>
          <Toggle label="Automatic learning" desc="Predictions adapt from actual completed service durations (recency-weighted, per barber + service)" value={salon.autoLearning} onChange={(v) => patch({ autoLearning: v })} />
          <p className="text-xs text-muted">When off, estimates use each service's configured default duration. When on, the engine blends recent actuals — e.g. a barber averaging 14 min on haircuts will show ~14 min, not the 15 min default.</p>
        </section>

        <section className="space-y-4 rounded-3xl border border-line bg-card p-5">
          <h3 className="font-display text-lg font-bold">Branding (§8.4)</h3>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Primary colour"><input type="color" value={salon.primaryColor} onChange={(e) => patch({ primaryColor: e.target.value })} className={`${inputCls} h-11 cursor-pointer`} /></Field>
            <Field label="Secondary colour"><input type="color" value={salon.secondaryColor} onChange={(e) => patch({ secondaryColor: e.target.value })} className={`${inputCls} h-11 cursor-pointer`} /></Field>
          </div>
          <p className="text-xs text-muted">Your brand colour is used across the customer app, queue screens and the 3D salon accents — every salon has its own identity.</p>
        </section>
      </div>
    </div>
  );
}

function Toggle({ label, desc, value, onChange }) {
  return (
    <button onClick={() => onChange(!value)} className="flex w-full items-center justify-between gap-4 rounded-2xl border border-line bg-ink/40 px-4 py-3 text-left">
      <span><span className="block text-sm font-semibold">{label}</span><span className="block text-xs text-muted">{desc}</span></span>
      <span className={`relative h-6 w-11 shrink-0 rounded-full transition ${value ? 'bg-gold' : 'bg-line'}`}>
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-cream transition-all ${value ? 'left-[22px]' : 'left-0.5'}`} />
      </span>
    </button>
  );
}

// ── QR & public display (§2.3, §7.4) ─────────────────────────────────────────
function DisplayTab({ salon }) {
  const [qr, setQr] = useState(null);
  useEffect(() => { salonQrDataUrl(salon.id).then(setQr).catch(() => {}); }, [salon.id]);
  const status = salonStatus(salon, useStore().state.barbers, useStore().state.tokens, new Date());
  const waiting = waitingTokens(useStore().state.tokens, salon.id);
  const inSvc = inServiceTokens(useStore().state.tokens, salon.id);

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <section className="rounded-3xl border border-line bg-card p-5 text-center">
        <h3 className="font-display text-lg font-bold">Salon QR code</h3>
        <p className="mt-1 text-sm text-muted">Print and display at reception. Customers scan → your salon opens → they join the queue.</p>
        {qr ? <img src={qr} alt="Salon QR" className="mx-auto mt-4 h-56 w-56 rounded-2xl bg-white p-2" /> : <div className="mx-auto mt-4 h-56 w-56 animate-pulse rounded-2xl bg-line" />}
        <p className="mt-3 break-all text-xs text-muted">{salonJoinUrl(salon.id)}</p>
        <div className="mt-4 flex justify-center gap-2">
          <Btn variant="subtle" onClick={() => { const a = document.createElement('a'); a.href = qr; a.download = `${salon.name}-qr.png`; a.click(); }}>⬇ Download QR</Btn>
          <Btn variant="subtle" onClick={() => window.print()}>🖨 Print</Btn>
        </div>
        <p className="mt-3 text-[11px] text-muted">QR scanning is optional — it must never block customers who simply walk in.</p>
      </section>

      <section className="rounded-3xl border border-line bg-card p-5">
        <h3 className="font-display text-lg font-bold">Public queue display</h3>
        <p className="mt-1 text-sm text-muted">Anonymous token numbers only — no names or phone numbers are ever shown publicly (§10 privacy).</p>
        <div className="mt-4 rounded-2xl bg-ink p-5 text-center" style={{ border: `2px solid ${salon.primaryColor}` }}>
          <div className="font-display text-2xl font-bold">{salon.name}</div>
          <div className="mt-2"><StatusBadge status={status} /></div>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <div className="rounded-xl bg-card p-4"><div className="text-[11px] uppercase tracking-wider text-muted">Now serving</div>
              <div className="mt-1 space-y-1">{inSvc.map((t) => <div key={t.id} className="font-display text-2xl font-bold text-sky-300">#{String(t.number).padStart(3, '0')}</div>)}{!inSvc.length && <div className="text-muted">—</div>}</div>
            </div>
            <div className="rounded-xl bg-card p-4"><div className="text-[11px] uppercase tracking-wider text-muted">Waiting</div>
              <div className="mt-1 flex flex-wrap justify-center gap-1.5">{waiting.slice(0, 8).map((t) => <span key={t.id} className="rounded-lg border border-line px-2 py-1 font-display font-bold">#{String(t.number).padStart(3, '0')}</span>)}{!waiting.length && <span className="text-muted">—</span>}</div>
            </div>
          </div>
          <div className="mt-3 text-xs text-muted">Scan the QR code to join the queue from your phone</div>
        </div>
      </section>
    </div>
  );
}

// ── Reviews (§9) ─────────────────────────────────────────────────────────────
function ReviewsTab({ salon }) {
  const { state, dispatch } = useStore();
  const [rating, setRating] = useState(5);
  const [text, setText] = useState('');
  const list = state.reviews.filter((r) => r.salonId === salon.id);
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <section className="space-y-4 rounded-3xl border border-line bg-card p-5">
        <h3 className="font-display text-lg font-bold">Leave a review</h3>
        <div className="flex gap-1">{[1, 2, 3, 4, 5].map((n) => <button key={n} onClick={() => setRating(n)} className={`text-3xl ${n <= rating ? 'text-gold' : 'text-line'}`}>★</button>)}</div>
        <Field label="Your experience"><textarea value={text} onChange={(e) => setText(e.target.value)} className={inputCls} rows={3} placeholder="How was your visit?" /></Field>
        <Btn onClick={() => { if (!text.trim()) return; dispatch({ type: 'ADD_REVIEW', payload: { review: { id: uid(), salonId: salon.id, author: 'You', rating, text: text.trim(), at: Date.now() } } }); setText(''); }}>Submit review</Btn>
      </section>
      <section className="space-y-3">
        {list.map((r) => (
          <div key={r.id} className="rounded-2xl border border-line bg-card p-4">
            <div className="flex justify-between"><span className="font-semibold">{r.author}</span><span className="text-goldlight">{'★'.repeat(r.rating)}{'☆'.repeat(5 - r.rating)}</span></div>
            <p className="mt-1 text-sm text-muted">{r.text}</p>
          </div>
        ))}
        {!list.length && <Empty title="No reviews yet" sub="Be the first to review this salon." />}
      </section>
    </div>
  );
}

// ── Platform Admin (§10) ─────────────────────────────────────────────────────
export function AdminPanel() {
  const { state, dispatch } = useStore();
  const salon = state.salons.find((s) => s.id === state.adminSalonId) || state.salons[0];
  const totalTokens = state.tokens.length;
  const activeTokens = state.tokens.filter((t) => ACTIVE.includes(t.status)).length;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-bold sm:text-4xl">Platform Admin</h1>
        <p className="mt-1 text-sm text-muted">Registered salons, accounts and platform operations.</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Registered salons" value={state.salons.length} />
        <StatCard label="Barbers" value={state.barbers.length} />
        <StatCard label="Tokens (all time)" value={totalTokens} sub={`${activeTokens} active now`} />
        <StatCard label="Reviews" value={state.reviews.length} />
      </div>
      <section className="rounded-3xl border border-line bg-card p-5">
        <h3 className="font-display text-lg font-bold">Salons</h3>
        <div className="mt-3 overflow-x-auto scroll-slim">
          <table className="w-full min-w-[560px] text-sm">
            <thead><tr className="text-left text-xs uppercase tracking-wider text-muted"><th className="pb-2 pr-3">Salon</th><th className="pb-2 pr-3">Barbers</th><th className="pb-2 pr-3">Services</th><th className="pb-2 pr-3">Tokens</th><th className="pb-2 pr-3">Status</th><th className="pb-2">Actions</th></tr></thead>
            <tbody>
              {state.salons.map((s) => (
                <tr key={s.id} className="border-t border-line">
                  <td className="py-3 pr-3 font-semibold">{s.name}</td>
                  <td className="py-3 pr-3">{state.barbers.filter((b) => b.salonId === s.id).length}</td>
                  <td className="py-3 pr-3">{state.services.filter((x) => x.salonId === s.id).length}</td>
                  <td className="py-3 pr-3">{state.tokens.filter((t) => t.salonId === s.id).length}</td>
                  <td className="py-3 pr-3">{s.active ? <span className="text-emerald-300">Active</span> : <span className="text-muted">Suspended</span>}</td>
                  <td className="py-3"><button onClick={() => dispatch({ type: 'UPDATE_SALON', payload: { id: s.id, patch: { active: !s.active } } })} className="rounded-lg border border-line px-3 py-1.5 text-xs font-semibold text-muted hover:text-cream">{s.active ? 'Suspend' : 'Activate'}</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      {salon && (
        <section className="rounded-3xl border border-line bg-card p-5">
          <h3 className="font-display text-lg font-bold">Queue operations — {salon.name}</h3>
          <p className="mt-1 text-sm text-muted">Full control over every barber queue (owner-level override).</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Btn variant="subtle" onClick={() => dispatch({ type: 'UPDATE_SALON', payload: { id: salon.id, patch: { queuePaused: !salon.queuePaused } } })}>{salon.queuePaused ? '▶ Resume queue' : '⏸ Pause queue'}</Btn>
            <Btn variant="danger" onClick={() => {
              state.tokens.filter((t) => t.salonId === salon.id && ACTIVE.includes(t.status)).forEach((t) => dispatch({ type: 'SET_STATUS', payload: { tokenId: t.id, status: 'cancelled' } }));
            }}>Clear active queue</Btn>
          </div>
        </section>
      )}
    </div>
  );
}
