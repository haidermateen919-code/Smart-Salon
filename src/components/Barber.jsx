import React, { useMemo, useState } from 'react';
import { useStore, uid } from '../lib/store.jsx';
import { estimateForToken, fmtTimer, fmtWait, inServiceTokens, predictDuration, waitingTokens } from '../lib/engine.js';
import { Avatar, Btn, Empty, Field, Modal, TokenNum, inputCls } from './ui.jsx';

/**
 * Barber Dashboard (spec §4) — manage assigned queue, service timer,
 * walk-ins, skip/remove/no-show, pause/resume, break, reorder, transfer.
 */
export default function BarberDashboard() {
  const { state, dispatch, now } = useStore();
  const [addOpen, setAddOpen] = useState(false);
  const [directOpen, setDirectOpen] = useState(false);

  const barber = state.barbers.find((b) => b.id === state.barberId);
  const salon = state.salons.find((s) => s.id === barber?.salonId);
  const mySalonBarbers = state.barbers.filter((b) => b.salonId === salon?.id && b.active);

  const current = useMemo(() => (barber ? inServiceTokens(state.tokens, salon.id, barber.id)[0] : null), [state.tokens, barber?.id]);
  const queue = useMemo(() => (barber ? waitingTokens(state.tokens, salon.id, barber.id) : []), [state.tokens, barber?.id]);
  const completedToday = useMemo(() => state.tokens.filter((t) => t.salonId === salon?.id && t.barberId === barber?.id && t.status === 'completed' && new Date(t.completedAt).toDateString() === new Date(now).toDateString()), [state.tokens, barber?.id, now]);
  const svcName = (id) => state.services.find((s) => s.id === id)?.name || 'Service';
  const elapsed = current?.startedAt ? now - current.startedAt : 0;
  const expected = current ? predictDuration({ salon, service: state.services.find((s) => s.id === current.serviceId), barberId: barber.id, tokens: state.tokens }) : 0;
  const elapsedMin = Math.floor(elapsed / 60000);
  const overtime = elapsedMin > expected;

  if (!barber || !salon) return <Empty title="No barber selected" sub="Pick a barber identity in the top bar." />;

  const setStatus = (tokenId, status) => dispatch({ type: 'SET_STATUS', payload: { tokenId, status } });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold sm:text-4xl">Barber Dashboard</h1>
          <p className="mt-1 flex items-center gap-2 text-sm text-muted">
            <Avatar name={barber.name} color={barber.color} size={24} /> {barber.name} · {salon.name}
            {barber.onBreak && <span className="rounded-full border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[11px] font-bold text-amber-300">ON BREAK</span>}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Btn variant="subtle" onClick={() => dispatch({ type: 'UPDATE_BARBER', payload: { id: barber.id, patch: { onBreak: !barber.onBreak } } })}>{barber.onBreak ? '▶ Back from break' : '☕ Take break'}</Btn>
          <Btn variant="subtle" onClick={() => dispatch({ type: 'UPDATE_SALON', payload: { id: salon.id, patch: { queuePaused: !salon.queuePaused } } })}>{salon.queuePaused ? '▶ Resume queue' : '⏸ Pause queue'}</Btn>
        </div>
      </div>

      {salon.queuePaused && (
        <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-300">
          ⏸ Queue is paused — new online tokens are not being accepted. Walk-ins can still be added manually.
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-5">
        {/* Current service */}
        <section className="rounded-3xl border border-line bg-card p-5 lg:col-span-2">
          <h2 className="font-display text-xl font-bold">Current service</h2>
          {current ? (
            <div className="mt-4 space-y-4">
              <div className="rounded-2xl border border-sky-500/30 bg-sky-500/10 p-4 text-center">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-sky-300">Now serving</div>
                <TokenNum n={current.number} className="text-5xl text-sky-300" />
                <div className="mt-1 text-sm">{svcName(current.serviceId)}{current.customerName ? ` · ${current.customerName}` : ' · Walk-in'}</div>
                <div className={`mt-3 font-mono text-4xl font-bold ${overtime ? 'text-red-300' : 'text-cream'}`}>{fmtTimer(elapsed)}</div>
                <div className="text-xs text-muted">expected ~{expected} min{overtime ? ' · running over' : ''}</div>
                <div className="mt-3 h-2 overflow-hidden rounded-full bg-line">
                  <div className="bar-anim h-full rounded-full" style={{ width: `${Math.min(100, (elapsedMin / Math.max(1, expected)) * 100)}%`, background: overtime ? '#f87171' : '#38bdf8' }} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Btn onClick={() => dispatch({ type: 'COMPLETE_SERVICE', payload: { tokenId: current.id } })}>✓ Complete & call next</Btn>
                <Btn variant="ghost" onClick={() => dispatch({ type: 'COMPLETE_SERVICE', payload: { tokenId: current.id, autoAdvance: false } })}>✓ Complete only</Btn>
                <Btn variant="subtle" onClick={() => setStatus(current.id, 'noshow')}>Mark no-show</Btn>
                <Btn variant="danger" onClick={() => setStatus(current.id, 'cancelled')}>Remove</Btn>
              </div>
              <p className="text-[11px] text-muted">Completing automatically starts the next eligible customer, starts their timer and recalculates all waiting estimates.</p>
            </div>
          ) : (
            <div className="mt-4 space-y-3">
              <Empty title="Chair is free" sub={queue.length ? 'Start the next customer when ready.' : 'No one waiting. Add a walk-in or wait for online tokens.'} />
              {queue.length > 0 && <Btn className="w-full" onClick={() => dispatch({ type: 'START_SERVICE', payload: { tokenId: queue[0].id } })}>▶ Start service — #{String(queue[0].number).padStart(3, '0')}</Btn>}
            </div>
          )}

          <div className="mt-5 grid grid-cols-2 gap-2">
            <Btn variant="subtle" onClick={() => setAddOpen(true)}>＋ Add waiting</Btn>
            <Btn variant="subtle" onClick={() => setDirectOpen(true)}>✂️ Add direct service</Btn>
          </div>

          <div className="mt-5 rounded-2xl border border-line bg-ink/40 p-4">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">Today</div>
            <div className="mt-1 font-display text-2xl font-bold">{completedToday.length} completed</div>
            <div className="text-xs text-muted">
              avg {completedToday.length ? Math.round(completedToday.reduce((a, t) => a + (t.actualDuration || 0), 0) / completedToday.length) : '—'} min/service
            </div>
          </div>
        </section>

        {/* Waiting queue */}
        <section className="rounded-3xl border border-line bg-card p-5 lg:col-span-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-xl font-bold">Waiting queue <span className="text-base text-muted">({queue.length})</span></h2>
            <span className="text-xs text-muted">Reorder, skip, transfer or remove</span>
          </div>
          <div className="mt-4 space-y-2">
            {queue.map((t, i) => {
              const est = estimateForToken({ salon, token: t, tokens: state.tokens, services: state.services, now });
              return (
                <div key={t.id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-ink/40 px-4 py-3">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-line text-sm font-bold text-muted">{i + 1}</span>
                  <TokenNum n={t.number} className="text-xl" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold">{svcName(t.serviceId)}{t.customerName ? ` · ${t.customerName}` : ' · Walk-in'}</div>
                    <div className="text-xs text-muted">~{fmtWait(est.minutes)} wait · joined {new Date(t.createdAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}{t.source === 'online' ? ' · online' : ''}</div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button title="Start service" onClick={() => dispatch({ type: 'START_SERVICE', payload: { tokenId: t.id } })} className="rounded-lg bg-gold px-2.5 py-1.5 text-xs font-bold text-ink">▶ Start</button>
                    <button title="Move up" onClick={() => dispatch({ type: 'MOVE_TOKEN', payload: { tokenId: t.id, dir: -1 } })} className="rounded-lg border border-line px-2.5 py-1.5 text-xs font-semibold text-muted hover:text-cream">↑</button>
                    <button title="Move down" onClick={() => dispatch({ type: 'MOVE_TOKEN', payload: { tokenId: t.id, dir: 1 } })} className="rounded-lg border border-line px-2.5 py-1.5 text-xs font-semibold text-muted hover:text-cream">↓</button>
                    <button title="Skip" onClick={() => setStatus(t.id, 'skipped')} className="rounded-lg border border-line px-2.5 py-1.5 text-xs font-semibold text-muted hover:text-cream">Skip</button>
                    <button title="No-show" onClick={() => setStatus(t.id, 'noshow')} className="rounded-lg border border-line px-2.5 py-1.5 text-xs font-semibold text-muted hover:text-cream">No-show</button>
                    <button title="Remove" onClick={() => setStatus(t.id, 'cancelled')} className="rounded-lg border border-red-500/30 px-2.5 py-1.5 text-xs font-semibold text-red-300">Remove</button>
                    <TransferMenu token={t} barbers={mySalonBarbers.filter((b) => b.id !== barber.id)} onTransfer={(bid) => dispatch({ type: 'TRANSFER', payload: { tokenId: t.id, barberId: bid } })} />
                  </div>
                </div>
              );
            })}
            {!queue.length && <Empty title="Queue is empty" sub="Use “Add waiting” for walk-ins — no app or registration needed." />}
          </div>

          {/* All-barber overview (§5) */}
          <h3 className="mt-6 font-display text-lg font-bold">All barbers — {salon.name}</h3>
          <div className="mt-3 overflow-x-auto scroll-slim">
            <table className="w-full min-w-[520px] text-sm">
              <thead><tr className="text-left text-xs uppercase tracking-wider text-muted"><th className="pb-2 pr-3">Barber</th><th className="pb-2 pr-3">Status</th><th className="pb-2 pr-3">Current</th><th className="pb-2">Waiting</th></tr></thead>
              <tbody>
                {mySalonBarbers.map((b) => {
                  const cur = inServiceTokens(state.tokens, salon.id, b.id)[0];
                  const w = waitingTokens(state.tokens, salon.id, b.id).length;
                  return (
                    <tr key={b.id} className="border-t border-line">
                      <td className="py-2.5 pr-3"><span className="flex items-center gap-2"><Avatar name={b.name} color={b.color} size={26} />{b.name}</span></td>
                      <td className="py-2.5 pr-3">{b.onBreak ? <span className="text-amber-300">☕ Break</span> : cur ? <span className="text-sky-300">✂️ In service</span> : <span className="text-emerald-300">🟢 Available</span>}</td>
                      <td className="py-2.5 pr-3">{cur ? `#${String(cur.number).padStart(3, '0')}` : '—'}</td>
                      <td className="py-2.5">{w}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <AddCustomerModal open={addOpen} onClose={() => setAddOpen(false)} salon={salon} barber={barber} direct={false} />
      <AddCustomerModal open={directOpen} onClose={() => setDirectOpen(false)} salon={salon} barber={barber} direct />
    </div>
  );
}

function TransferMenu({ token, barbers, onTransfer }) {
  const [open, setOpen] = useState(false);
  if (!barbers.length) return null;
  return (
    <span className="relative">
      <button onClick={() => setOpen(!open)} className="rounded-lg border border-line px-2.5 py-1.5 text-xs font-semibold text-muted hover:text-cream">⇄ Transfer</button>
      {open && (
        <span className="absolute right-0 z-20 mt-1 w-40 rounded-xl border border-line bg-coal p-1 shadow-xl">
          {barbers.map((b) => (
            <button key={b.id} onClick={() => { onTransfer(b.id); setOpen(false); }} className="block w-full rounded-lg px-3 py-2 text-left text-xs font-semibold hover:bg-card">→ {b.name}</button>
          ))}
        </span>
      )}
    </span>
  );
}

function AddCustomerModal({ open, onClose, salon, barber, direct }) {
  const { state, dispatch } = useStore();
  const services = state.services.filter((s) => s.salonId === salon.id && s.active);
  const [serviceId, setServiceId] = useState(services[0]?.id || '');
  const [name, setName] = useState('');
  const [count, setCount] = useState(1);

  React.useEffect(() => { if (open) { setServiceId(services[0]?.id || ''); setName(''); setCount(1); } }, [open, salon.id]);

  const submit = () => {
    if (!serviceId) return;
    if (direct) {
      dispatch({ type: 'ADD_DIRECT', payload: { salonId: salon.id, barberId: barber.id, serviceId, customerName: name.trim() || null } });
    } else {
      dispatch({ type: 'ADD_WAITING', payload: { salonId: salon.id, barberId: barber.id, serviceId, customerName: name.trim() || null, count } });
    }
    onClose();
  };

  return (
    <Modal open={open} onClose={onClose} title={direct ? '✂️ Add directly to service' : '＋ Add waiting customer'}>
      <div className="space-y-4">
        <Field label="Service">
          <select value={serviceId} onChange={(e) => setServiceId(e.target.value)} className={inputCls}>
            {services.map((s) => <option key={s.id} value={s.id}>{s.name} — ${s.price} · ~{s.defaultDuration} min</option>)}
          </select>
        </Field>
        <Field label="Customer name (optional — anonymous walk-ins supported)">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Leave blank for anonymous token" className={inputCls} />
        </Field>
        {!direct && (
          <Field label="Number of customers (add multiple)">
            <input type="number" min="1" max="10" value={count} onChange={(e) => setCount(Math.max(1, Math.min(10, Number(e.target.value) || 1)))} className={inputCls} />
          </Field>
        )}
        <Btn className="w-full" onClick={submit} disabled={!serviceId}>{direct ? 'Add & start service' : `Add ${count > 1 ? count + ' customers' : 'to queue'}`}</Btn>
        <p className="text-center text-[11px] text-muted">An anonymous token number is generated instantly — no registration required.</p>
      </div>
    </Modal>
  );
}
