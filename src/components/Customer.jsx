import React, { useEffect, useMemo, useState } from 'react';
import { useStore, uid } from '../lib/store.jsx';
import {
  ACTIVE, estimateWait, estimateForToken, fmtWait, fmtClock, fmtTimer, inServiceTokens,
  isWithinHours, predictDuration, salonStatus, suggestBarber, waitingTokens,
} from '../lib/engine.js';
import { Avatar, Btn, Empty, Field, Modal, StatCard, StatusBadge, TokenNum, inputCls } from './ui.jsx';
import Salon3D from './Salon3D.jsx';
import { salonQrDataUrl, salonJoinUrl } from '../lib/qr.js';

// ── Salon discovery (§2.1) ───────────────────────────────────────────────────
export function Discover({ onOpen }) {
  const { state, dispatch, now } = useStore();
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState('all');

  const rows = useMemo(() => {
    return state.salons
      .filter((s) => !q || s.name.toLowerCase().includes(q.toLowerCase()) || s.address.toLowerCase().includes(q.toLowerCase()))
      .map((s) => {
        const status = salonStatus(s, state.barbers, state.tokens, new Date(now));
        const barbers = state.barbers.filter((b) => b.salonId === s.id && b.active);
        const services = state.services.filter((x) => x.salonId === s.id && x.active);
        const best = services.length ? suggestBarber({ salon: s, service: services[0], barbers: state.barbers, tokens: state.tokens, services: state.services }) : null;
        return { s, status, barbers, services, best };
      })
      .filter(({ s, status }) => {
        if (filter === 'available') return status.key === 'available';
        if (filter === 'favourites') return state.favourites.includes(s.id);
        return true;
      });
  }, [state, q, filter, now]);

  const favRows = rows.filter(({ s }) => state.favourites.includes(s.id));

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-3xl font-bold sm:text-4xl">Find your salon</h1>
          <p className="mt-1 text-sm text-muted">Live availability — know before you leave home.</p>
        </div>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search salons or areas…" className={`${inputCls} sm:w-72`} />
      </div>

      <div className="flex gap-2">
        {[['all', 'All salons'], ['available', 'Available now'], ['favourites', '♥ Favourites']].map(([k, label]) => (
          <button key={k} onClick={() => setFilter(k)} className={`rounded-full border px-4 py-1.5 text-sm font-semibold ${filter === k ? 'border-gold bg-gold text-ink' : 'border-line text-muted hover:text-cream'}`}>{label}</button>
        ))}
      </div>

      {(filter === 'favourites' ? favRows : rows).length === 0 && (
        <Empty title="No salons found" sub={filter === 'favourites' ? 'Tap ♥ on a salon to save it here.' : 'Try a different search.'} />
      )}

      <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        {(filter === 'favourites' ? favRows : rows).map(({ s, status, barbers, services, best }) => (
          <article key={s.id} className="group overflow-hidden rounded-3xl border border-line bg-card transition hover:border-gold/50">
            <div className="relative h-40">
              <img src={s.cover} alt={s.name} className="h-full w-full object-cover opacity-80 transition group-hover:scale-[1.03]" loading="lazy" />
              <div className="absolute inset-0 bg-gradient-to-t from-ink via-ink/30 to-transparent" />
              <div className="absolute left-4 top-4"><StatusBadge status={status} /></div>
              <button
                onClick={() => dispatch({ type: 'TOGGLE_FAVOURITE', payload: { salonId: s.id } })}
                className={`absolute right-4 top-4 rounded-full border px-3 py-1.5 text-sm ${state.favourites.includes(s.id) ? 'border-gold bg-gold text-ink' : 'border-line bg-ink/70 text-cream'}`}
                aria-label="Save favourite"
              >♥</button>
              <div className="absolute bottom-3 left-4 right-4 flex items-end justify-between gap-3">
                <div>
                  <h2 className="font-display text-xl font-bold leading-tight">{s.name}</h2>
                  <p className="text-xs text-cream/70">{s.tagline}</p>
                </div>
                <span className="shrink-0 rounded-full bg-ink/80 px-2.5 py-1 text-xs font-semibold text-goldlight">★ {s.rating} ({s.reviewsCount})</span>
              </div>
            </div>
            <div className="space-y-3 p-4">
              <p className="text-xs text-muted">📍 {s.address}</p>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="rounded-full border border-line px-2.5 py-1 text-muted">🕘 {s.openHour}:00 – {s.closeHour}:00</span>
                <span className="rounded-full border border-line px-2.5 py-1 text-muted">✂️ {barbers.length} barber{barbers.length === 1 ? '' : 's'} active</span>
                <span className="rounded-full border border-line px-2.5 py-1 text-muted">🧾 {services.length} services</span>
                {best && <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 font-semibold text-emerald-300">⏱ ~{fmtWait(best.est.minutes)} wait</span>}
              </div>
              <div className="flex gap-2 pt-1">
                <Btn className="flex-1" onClick={() => onOpen(s.id)}>View salon & join queue</Btn>
                <a href={s.mapsUrl} target="_blank" rel="noreferrer" className="inline-flex items-center rounded-xl border border-line px-3.5 text-sm font-semibold text-muted hover:text-cream">Maps</a>
              </div>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}

// ── Salon profile + live availability + join flow (§2.2–2.4) ─────────────────
export function SalonProfile({ salonId, onBack, autoJoin }) {
  const { state, dispatch, now } = useStore();
  const salon = state.salons.find((s) => s.id === salonId);
  const [joinOpen, setJoinOpen] = useState(!!autoJoin);
  const [view, setView] = useState(state.show3D ? '3d' : 'list');
  const [qr, setQr] = useState(null);

  useEffect(() => { salonQrDataUrl(salonId).then(setQr).catch(() => {}); }, [salonId]);

  if (!salon) return <Empty title="Salon not found" sub="It may have been removed." />;

  const status = salonStatus(salon, state.barbers, state.tokens, new Date(now));
  const barbers = state.barbers.filter((b) => b.salonId === salon.id && b.active);
  const services = state.services.filter((s) => s.salonId === salon.id && s.active);
  const waiting = waitingTokens(state.tokens, salon.id);
  const inSvc = inServiceTokens(state.tokens, salon.id);
  const reviews = state.reviews.filter((r) => r.salonId === salon.id);
  const canJoin = salon.onlineTokensEnabled && !salon.queuePaused && status.key !== 'full' && status.key !== 'closed';

  return (
    <div className="space-y-6">
      <button onClick={onBack} className="text-sm font-semibold text-muted hover:text-goldlight">← All salons</button>

      <div className="overflow-hidden rounded-3xl border border-line bg-card">
        <div className="relative h-52 sm:h-64">
          <img src={salon.cover} alt={salon.name} className="h-full w-full object-cover" />
          <div className="absolute inset-0 bg-gradient-to-t from-ink via-ink/40 to-transparent" />
          <div className="absolute bottom-4 left-5 right-5 flex flex-wrap items-end justify-between gap-3">
            <div>
              <div className="mb-2 flex items-center gap-2"><StatusBadge status={status} />
                <span className="rounded-full border border-line bg-ink/70 px-2.5 py-1 text-[11px] font-semibold text-muted">
                  {isWithinHours(salon, new Date(now)) ? 'Open now' : 'Outside opening hours'}
                </span>
              </div>
              <h1 className="font-display text-3xl font-bold sm:text-4xl">{salon.name}</h1>
              <p className="text-sm text-cream/80">{salon.tagline}</p>
            </div>
            <div className="flex gap-2">
              <button onClick={() => dispatch({ type: 'TOGGLE_FAVOURITE', payload: { salonId: salon.id } })} className={`rounded-xl border px-3.5 py-2 text-sm font-semibold ${state.favourites.includes(salon.id) ? 'border-gold bg-gold text-ink' : 'border-line bg-ink/70 text-cream'}`}>♥ {state.favourites.includes(salon.id) ? 'Saved' : 'Save'}</button>
              <a href={salon.mapsUrl} target="_blank" rel="noreferrer" className="rounded-xl border border-line bg-ink/70 px-3.5 py-2 text-sm font-semibold text-cream">📍 Directions</a>
            </div>
          </div>
        </div>
        <div className="grid gap-4 p-5 sm:grid-cols-3">
          <StatCard label="Waiting now" value={waiting.length} sub={`${inSvc.length} in service`} accent={salon.primaryColor} />
          <StatCard label="Active barbers" value={barbers.filter((b) => !b.onBreak).length} sub={`of ${barbers.length} on roster`} />
          <StatCard label="Open hours" value={`${salon.openHour}:00 – ${salon.closeHour}:00`} sub={salon.weeklyHolidays?.length ? `Closed: ${salon.weeklyHolidays.map((d) => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d]).join(', ')}` : 'Open 7 days'} />
        </div>
        <p className="px-5 pb-5 text-sm leading-relaxed text-muted">{salon.description}</p>
      </div>

      <div className="grid gap-6 lg:grid-cols-5">
        {/* Left: services + barbers + join */}
        <div className="space-y-6 lg:col-span-3">
          <section className="rounded-3xl border border-line bg-card p-5">
            <h2 className="font-display text-xl font-bold">Services & prices</h2>
            <div className="mt-3 divide-y divide-line">
              {services.map((s) => (
                <div key={s.id} className="flex items-center justify-between gap-3 py-3">
                  <div>
                    <div className="font-semibold">{s.name}</div>
                    <div className="text-xs text-muted">{s.description} · ~{s.defaultDuration} min</div>
                  </div>
                  <div className="font-display text-lg font-bold" style={{ color: salon.primaryColor }}>${s.price}</div>
                </div>
              ))}
              {!services.length && <p className="py-4 text-sm text-muted">No active services right now.</p>}
            </div>
          </section>

          <section className="rounded-3xl border border-line bg-card p-5">
            <h2 className="font-display text-xl font-bold">Barbers</h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {barbers.map((b) => {
                const cur = inServiceTokens(state.tokens, salon.id, b.id)[0];
                const est = services[0] ? estimateWait({ salon, service: services[0], barberId: b.id, tokens: state.tokens, services: state.services }) : null;
                return (
                  <div key={b.id} className="flex items-center gap-3 rounded-2xl border border-line bg-ink/40 p-3">
                    <Avatar name={b.name} color={b.color} />
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold leading-tight">{b.name} <span className="text-xs font-normal text-muted">· {b.role}</span></div>
                      <div className="text-xs text-muted">
                        {b.onBreak ? '☕ On break' : cur ? `✂️ Serving #${String(cur.number).padStart(3, '0')}` : '🟢 Available'}
                        {est && !b.onBreak ? ` · ~${fmtWait(est.minutes)} wait` : ''}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="rounded-3xl border border-line bg-card p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-xl font-bold">Live salon view</h2>
              <div className="flex gap-2">
                <button onClick={() => setView('list')} className={`rounded-full border px-3.5 py-1.5 text-sm font-semibold ${view === 'list' ? 'border-gold bg-gold text-ink' : 'border-line text-muted'}`}>Queue list</button>
                <button onClick={() => setView('3d')} className={`rounded-full border px-3.5 py-1.5 text-sm font-semibold ${view === '3d' ? 'border-gold bg-gold text-ink' : 'border-line text-muted'}`}>3D salon</button>
              </div>
            </div>
            <div className="mt-4">
              {view === '3d'
                ? (
                  <React.Suspense fallback={<div className="flex h-[340px] items-center justify-center rounded-2xl border border-line bg-ink text-sm text-muted">Loading 3D salon…</div>}>
                    <Salon3D salon={salon} barbers={state.barbers} tokens={state.tokens} services={state.services} />
                  </React.Suspense>
                )
                : <LiveQueueList salon={salon} />}
            </div>
          </section>

          <section className="rounded-3xl border border-line bg-card p-5">
            <h2 className="font-display text-xl font-bold">Reviews</h2>
            <div className="mt-3 space-y-3">
              {reviews.map((r) => (
                <div key={r.id} className="rounded-2xl border border-line bg-ink/40 p-3.5">
                  <div className="flex items-center justify-between"><span className="font-semibold">{r.author}</span><span className="text-goldlight">{'★'.repeat(r.rating)}{'☆'.repeat(5 - r.rating)}</span></div>
                  <p className="mt-1 text-sm text-muted">{r.text}</p>
                </div>
              ))}
              {!reviews.length && <p className="text-sm text-muted">No reviews yet.</p>}
            </div>
          </section>
        </div>

        {/* Right: join panel + QR */}
        <aside className="space-y-6 lg:col-span-2">
          <div className="rounded-3xl border p-5" style={{ borderColor: salon.primaryColor + '55', background: `linear-gradient(160deg, ${salon.primaryColor}14, transparent 60%)` }}>
            <h2 className="font-display text-xl font-bold">Join the queue</h2>
            <p className="mt-1 text-sm text-muted">Get a digital token from home and arrive when your turn approaches.</p>
            <Btn className="mt-4 w-full" disabled={!canJoin} onClick={() => setJoinOpen(true)}>
              {canJoin ? 'Get my token' : status.key === 'full' ? 'Queue full — try later' : salon.queuePaused ? 'Queue paused' : 'Currently closed'}
            </Btn>
            {!salon.onlineTokensEnabled && <p className="mt-2 text-xs text-muted">Online tokens are disabled for this salon — walk in to join.</p>}
            <div className="mt-5 border-t border-line pt-4 text-center">
              <div className="text-xs font-semibold uppercase tracking-wider text-muted">Scan at the salon (QR)</div>
              {qr ? <img src={qr} alt="Salon QR code" className="mx-auto mt-2 h-36 w-36 rounded-xl bg-white p-1.5" /> : <div className="mx-auto mt-2 h-36 w-36 animate-pulse rounded-xl bg-line" />}
              <p className="mt-2 break-all text-[11px] text-muted">{salonJoinUrl(salon.id)}</p>
              <p className="mt-1 text-[11px] text-muted">QR is optional — you can also just open this page.</p>
            </div>
          </div>

          <div className="rounded-3xl border border-line bg-card p-5">
            <h3 className="font-display text-lg font-bold">Salon info</h3>
            <dl className="mt-3 space-y-2.5 text-sm">
              <div className="flex justify-between gap-3"><dt className="text-muted">Address</dt><dd className="text-right">{salon.address}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-muted">Phone</dt><dd>{salon.phone}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-muted">Walk-ins</dt><dd>{salon.walkinEnabled ? 'Welcome' : 'Online only'}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-muted">Queue capacity</dt><dd>{salon.maxWaiting} waiting</dd></div>
            </dl>
          </div>
        </aside>
      </div>

      <JoinModal open={joinOpen} onClose={() => setJoinOpen(false)} salon={salon} />
    </div>
  );
}

export function LiveQueueList({ salon }) {
  const { state, now } = useStore();
  const waiting = waitingTokens(state.tokens, salon.id);
  const inSvc = inServiceTokens(state.tokens, salon.id);
  const barberName = (id) => state.barbers.find((b) => b.id === id)?.name || 'Any barber';
  const svcName = (id) => state.services.find((s) => s.id === id)?.name || 'Service';

  return (
    <div className="space-y-2">
      {inSvc.map((t) => (
        <div key={t.id} className="flex items-center justify-between rounded-2xl border border-sky-500/30 bg-sky-500/10 px-4 py-3">
          <div className="flex items-center gap-3">
            <TokenNum n={t.number} className="text-lg text-sky-300" />
            <div>
              <div className="text-sm font-semibold">{svcName(t.serviceId)}</div>
              <div className="text-xs text-muted">with {barberName(t.barberId)}</div>
            </div>
          </div>
          <div className="text-right">
            <span className="rounded-full bg-sky-500/20 px-2.5 py-1 text-[11px] font-bold text-sky-300">IN SERVICE</span>
            <div className="mt-1 font-mono text-xs text-muted">{t.startedAt ? fmtTimer(now - t.startedAt) : '00:00'}</div>
          </div>
        </div>
      ))}
      {waiting.map((t, i) => (
        <div key={t.id} className="flex items-center justify-between rounded-2xl border border-line bg-ink/40 px-4 py-3">
          <div className="flex items-center gap-3">
            <span className="flex h-7 w-7 items-center justify-center rounded-full border border-line text-xs font-bold text-muted">{i + 1}</span>
            <TokenNum n={t.number} className="text-lg" />
            <div>
              <div className="text-sm font-semibold">{svcName(t.serviceId)}</div>
              <div className="text-xs text-muted">with {barberName(t.barberId)}{t.source === 'online' ? ' · online' : ''}</div>
            </div>
          </div>
          <span className="text-xs text-muted">{fmtClock(t.createdAt)}</span>
        </div>
      ))}
      {!inSvc.length && !waiting.length && <Empty title="No one waiting" sub="The salon is free — walk in or join online." />}
    </div>
  );
}

// ── Digital token generation (§2.3 Option A) ─────────────────────────────────
export function JoinModal({ open, onClose, salon }) {
  const { state, dispatch } = useStore();
  const barbers = state.barbers.filter((b) => b.salonId === salon.id && b.active && !b.onBreak);
  const services = state.services.filter((s) => s.salonId === salon.id && s.active);
  const [serviceId, setServiceId] = useState(services[0]?.id || '');
  const [barberId, setBarberId] = useState('any');
  const [name, setName] = useState('');
  const [done, setDone] = useState(null);

  useEffect(() => { if (open) { setDone(null); setServiceId(services[0]?.id || ''); setBarberId('any'); } }, [open, salon.id]);

  const service = services.find((s) => s.id === serviceId);
  const suggestion = service ? suggestBarber({ salon, service, barbers: state.barbers, tokens: state.tokens, services: state.services }) : null;
  const est = service ? estimateWait({ salon, service, barberId: barberId === 'any' ? (suggestion?.barber.id || barbers[0]?.id) : barberId, tokens: state.tokens, services: state.services }) : null;

  const submit = () => {
    const chosen = barberId === 'any' ? (suggestion?.barber.id || barbers[0]?.id) : barberId;
    if (!chosen || !serviceId) return;
    dispatch({ type: 'JOIN_QUEUE', payload: { salonId: salon.id, barberId: chosen, serviceId, customerName: name.trim() || null, source: 'online' } });
    setDone({ barberId: chosen });
  };

  return (
    <Modal open={open} onClose={onClose} title={done ? 'Token confirmed 🎉' : `Join ${salon.name}`}>
      {done ? (
        <div className="space-y-4 text-center">
          <p className="text-sm text-muted">Your digital token is confirmed. Track it live from <b className="text-cream">My Queue</b> — we will notify you as your turn approaches.</p>
          <Btn className="w-full" onClick={onClose}>View my queue</Btn>
        </div>
      ) : (
        <div className="space-y-4">
          <Field label="Service">
            <select value={serviceId} onChange={(e) => setServiceId(e.target.value)} className={inputCls}>
              {services.map((s) => <option key={s.id} value={s.id}>{s.name} — ${s.price} · ~{s.defaultDuration} min</option>)}
            </select>
          </Field>
          <Field label="Preferred barber">
            <select value={barberId} onChange={(e) => setBarberId(e.target.value)} className={inputCls}>
              <option value="any">Any available barber (smart suggestion)</option>
              {barbers.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </Field>
          {suggestion && barberId === 'any' && (
            <p className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-sm text-emerald-300">
              💡 Smart suggestion: <b>{suggestion.barber.name}</b> — shortest queue (~{fmtWait(suggestion.est.minutes)}).
            </p>
          )}
          {est && (
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl border border-line bg-ink/50 p-3"><div className="font-display text-xl font-bold">{est.aheadCount}</div><div className="text-[11px] text-muted">people ahead</div></div>
              <div className="rounded-xl border border-line bg-ink/50 p-3"><div className="font-display text-xl font-bold">{fmtWait(est.minutes)}</div><div className="text-[11px] text-muted">est. wait</div></div>
              <div className="rounded-xl border border-line bg-ink/50 p-3"><div className="font-display text-xl font-bold">{fmtWait(est.low)}–{fmtWait(est.high)}</div><div className="text-[11px] text-muted">likely range</div></div>
            </div>
          )}
          <Field label="Your name (optional)">
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Alex — or leave blank for anonymous" className={inputCls} />
          </Field>
          <Btn className="w-full" onClick={submit} disabled={!serviceId || !barbers.length}>Join queue</Btn>
          <p className="text-center text-[11px] text-muted">No account needed. Your token works even without the app installed.</p>
        </div>
      )}
    </Modal>
  );
}

// ── Digital queue tracking (§2.4) + notifications (§2.5) ─────────────────────
export function MyQueue() {
  const { state, dispatch, now } = useStore();
  const mine = state.tokens.filter((t) => state.myTokenIds.includes(t.id)).sort((a, b) => b.createdAt - a.createdAt);
  const active = mine.filter((t) => ACTIVE.includes(t.status));
  const past = mine.filter((t) => !ACTIVE.includes(t.status));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-bold sm:text-4xl">My Queue</h1>
        <p className="mt-1 text-sm text-muted">Your tokens, live positions and turn reminders.</p>
      </div>

      {active.length === 0 && <Empty title="No active tokens" sub="Join a salon queue and your token will appear here with live tracking." />}

      {active.map((t) => {
        const salon = state.salons.find((s) => s.id === t.salonId);
        const barber = state.barbers.find((b) => b.id === t.barberId);
        const service = state.services.find((s) => s.id === t.serviceId);
        const est = salon ? estimateForToken({ salon, token: t, tokens: state.tokens, services: state.services, now }) : null;
        const queue = salon ? waitingTokens(state.tokens, salon.id, t.barberId) : [];
        const inSvc = salon ? inServiceTokens(state.tokens, salon.id, t.barberId) : [];
        const progress = queue.length + inSvc.length ? Math.round(((inSvc.length + (queue.length - est.aheadCount)) / (queue.length + inSvc.length)) * 100) : 100;
        return (
          <div key={t.id} className="overflow-hidden rounded-3xl border bg-card" style={{ borderColor: (salon?.primaryColor || '#d4a24e') + '66' }}>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-muted">{salon?.name}</div>
                <div className="font-display text-lg font-bold">{service?.name} · with {barber?.name || 'Any barber'}</div>
              </div>
              <span className={`rounded-full border px-3 py-1 text-xs font-bold ${t.status === 'in_service' ? 'border-sky-500/40 bg-sky-500/15 text-sky-300' : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'}`}>
                {t.status === 'in_service' ? '● IN SERVICE' : '● CONFIRMED'}
              </span>
            </div>

            <div className="grid gap-4 p-5 sm:grid-cols-4">
              <div className="rounded-2xl bg-ink/60 p-4 text-center">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">Your token</div>
                <TokenNum n={t.number} className="text-4xl" />
              </div>
              <div className="rounded-2xl bg-ink/60 p-4 text-center">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">People ahead</div>
                <div className="font-display text-4xl font-bold">{est?.aheadCount ?? '—'}</div>
              </div>
              <div className="rounded-2xl bg-ink/60 p-4 text-center">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">Estimated wait</div>
                <div className="font-display text-4xl font-bold">{t.status === 'in_service' ? 'Now' : fmtWait(est?.minutes ?? 0)}</div>
              </div>
              <div className="rounded-2xl bg-ink/60 p-4 text-center">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">Est. turn time</div>
                <div className="font-display text-4xl font-bold">{t.status === 'in_service' ? fmtClock(now) : fmtClock(est?.eta)}</div>
              </div>
            </div>

            <div className="px-5 pb-2">
              <div className="mb-1 flex justify-between text-xs text-muted"><span>Queue progress</span><span>{progress}%</span></div>
              <div className="h-2 overflow-hidden rounded-full bg-line"><div className="bar-anim h-full rounded-full" style={{ width: `${progress}%`, background: salon?.primaryColor || '#d4a24e' }} /></div>
            </div>

            <div className="space-y-2 p-5">
              {inSvc.map((x) => (
                <div key={x.id} className="flex items-center justify-between rounded-xl border border-sky-500/30 bg-sky-500/10 px-4 py-2.5 text-sm">
                  <span><TokenNum n={x.number} className="text-sky-300" /> — In Service</span>
                  <span className="font-mono text-xs text-muted">{x.startedAt ? fmtTimer(now - x.startedAt) : ''}</span>
                </div>
              ))}
              {queue.map((x) => (
                <div key={x.id} className={`flex items-center justify-between rounded-xl border px-4 py-2.5 text-sm ${x.id === t.id ? 'border-gold/60 bg-gold/10' : 'border-line bg-ink/40'}`}>
                  <span><TokenNum n={x.number} /> — {x.id === t.id ? 'You · Your Position' : 'Waiting'}</span>
                  <span className="text-xs text-muted">{state.services.find((s) => s.id === x.serviceId)?.name}</span>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap gap-2 border-t border-line px-5 py-4">
              {t.status === 'waiting' && !t.arrivedConfirmed && (
                <Btn variant="subtle" onClick={() => dispatch({ type: 'CONFIRM_ARRIVAL', payload: { tokenId: t.id } })}>📍 I've arrived</Btn>
              )}
              {t.arrivedConfirmed && <span className="inline-flex items-center rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-sm font-semibold text-emerald-300">✓ Arrival confirmed</span>}
              <Btn variant="danger" onClick={() => dispatch({ type: 'SET_STATUS', payload: { tokenId: t.id, status: 'cancelled' } })}>Cancel my token</Btn>
            </div>
          </div>
        );
      })}

      {past.length > 0 && (
        <section>
          <h2 className="mb-3 font-display text-xl font-bold">History</h2>
          <div className="space-y-2">
            {past.map((t) => (
              <div key={t.id} className="flex items-center justify-between rounded-2xl border border-line bg-card px-4 py-3 text-sm">
                <span><TokenNum n={t.number} /> · {state.salons.find((s) => s.id === t.salonId)?.name} · {state.services.find((s) => s.id === t.serviceId)?.name}</span>
                <span className="capitalize text-muted">{t.status}{t.actualDuration ? ` · ${t.actualDuration} min` : ''}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      <NotificationsPanel />
    </div>
  );
}

export function NotificationsPanel() {
  const { state, dispatch } = useStore();
  const list = state.notifications.slice(0, 12);
  const unread = state.notifications.filter((n) => !n.read).length;
  return (
    <section className="rounded-3xl border border-line bg-card p-5">
      <div className="flex items-center justify-between">
        <h2 className="font-display text-xl font-bold">Notifications {unread > 0 && <span className="ml-1 rounded-full bg-gold px-2 py-0.5 text-xs font-bold text-ink">{unread} new</span>}</h2>
        {unread > 0 && <button onClick={() => dispatch({ type: 'MARK_NOTIFS_READ' })} className="text-xs font-semibold text-goldlight hover:underline">Mark all read</button>}
      </div>
      <div className="mt-3 space-y-2">
        {list.map((n) => (
          <div key={n.id} className={`rounded-xl border px-4 py-3 text-sm ${n.read ? 'border-line bg-ink/30 text-muted' : 'border-gold/40 bg-gold/10'}`}>
            <div className="flex items-start justify-between gap-3">
              <span>{n.message}</span>
              <span className="shrink-0 text-xs text-muted">{fmtClock(n.at)}</span>
            </div>
            <div className="mt-0.5 text-[11px] uppercase tracking-wider text-muted">{n.type}</div>
          </div>
        ))}
        {!list.length && <p className="text-sm text-muted">No notifications yet. Token confirmations and turn reminders will appear here.</p>}
      </div>
      <p className="mt-3 text-[11px] text-muted">In production these are delivered via Web Push / Firebase (and WhatsApp where integrated) — see docs/ARCHITECTURE.md.</p>
    </section>
  );
}
