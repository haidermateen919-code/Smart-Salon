import React, { useEffect, useMemo, useState } from 'react';
import { StoreProvider, useStore } from './lib/store.jsx';
import { Discover, MyQueue, SalonProfile } from './components/Customer.jsx';
import BarberDashboard from './components/Barber.jsx';
import OwnerDashboard, { AdminPanel } from './components/Owner.jsx';
import { Empty } from './components/ui.jsx';

const ROLES = [
  ['customer', '🧑 Customer'],
  ['barber', '✂️ Barber'],
  ['owner', '🏪 Salon Owner'],
  ['admin', '🛡️ Platform Admin'],
];

function Shell() {
  const { state, dispatch } = useStore();
  const [view, setView] = useState('discover');
  const [salonId, setSalonId] = useState(null);
  const [autoJoin, setAutoJoin] = useState(false);
  const [installPrompt, setInstallPrompt] = useState(null);
  const [toasts, setToasts] = useState([]);

  // QR deep link: /?salon=<id>&join=1 → open salon with join flow (§2.3)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const sid = params.get('salon');
    if (sid && state.salons.some((s) => s.id === sid)) {
      setSalonId(sid);
      setAutoJoin(params.get('join') === '1');
      setView('salon');
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, []);

  // PWA install prompt (§12)
  useEffect(() => {
    const handler = (e) => { e.preventDefault(); setInstallPrompt(e); };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  // Toasts for new notifications
  const notifCount = state.notifications.length;
  useEffect(() => {
    const latest = state.notifications[0];
    if (latest && !latest.read && Date.now() - latest.at < 5000) {
      const id = latest.id;
      setToasts((t) => [...t.slice(-2), { id, message: latest.message }]);
      const timer = setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 6000);
      return () => clearTimeout(timer);
    }
  }, [notifCount]);

  const unread = state.notifications.filter((n) => !n.read).length;
  const myActive = state.tokens.filter((t) => state.myTokenIds.includes(t.id) && ['waiting', 'in_service'].includes(t.status)).length;

  const openSalon = (id) => { setSalonId(id); setAutoJoin(false); setView('salon'); window.scrollTo({ top: 0 }); };

  const nav = useMemo(() => {
    const base = [
      ['discover', 'Discover'],
      ['myqueue', `My Queue${myActive ? ` (${myActive})` : ''}`],
    ];
    if (state.role === 'barber') base.push(['barber', 'Barber Dashboard']);
    if (state.role === 'owner') base.push(['owner', 'Owner Dashboard']);
    if (state.role === 'admin') base.push(['admin', 'Admin']);
    return base;
  }, [state.role, myActive]);

  const go = (v) => { setView(v); window.scrollTo({ top: 0 }); };

  return (
    <div className="min-h-screen">
      {/* ── Top bar ── */}
      <header className="sticky top-0 z-40 border-b border-line bg-ink/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-3 px-4 py-3 sm:px-6">
          <button onClick={() => go('discover')} className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gold font-display text-xl font-bold text-ink">S</span>
            <span className="text-left leading-tight">
              <span className="block font-display text-lg font-bold">Smart Salon</span>
              <span className="block text-[10px] uppercase tracking-widest text-muted">Your Turn · Your Time</span>
            </span>
          </button>

          <nav className="order-3 flex w-full gap-1.5 overflow-x-auto scroll-slim sm:order-none sm:w-auto sm:flex-1 sm:justify-center">
            {nav.map(([k, label]) => (
              <button key={k} onClick={() => go(k)} className={`whitespace-nowrap rounded-full border px-3.5 py-1.5 text-sm font-semibold ${view === k || (view === 'salon' && k === 'discover') ? 'border-gold bg-gold text-ink' : 'border-line text-muted hover:text-cream'}`}>{label}</button>
            ))}
          </nav>

          <div className="ml-auto flex items-center gap-2 sm:ml-0">
            {installPrompt && <button onClick={() => installPrompt.prompt()} className="rounded-full border border-gold/50 px-3 py-1.5 text-xs font-semibold text-goldlight">⬇ Install app</button>}
            <button onClick={() => go('myqueue')} className="relative rounded-full border border-line px-3 py-1.5 text-sm" aria-label="Notifications">
              🔔{unread > 0 && <span className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-gold text-[10px] font-bold text-ink">{unread}</span>}
            </button>
            <select value={state.role} onChange={(e) => { dispatch({ type: 'SET_ROLE', payload: { role: e.target.value } }); go(e.target.value === 'customer' ? 'discover' : e.target.value); }} className="rounded-full border border-line bg-coal px-3 py-1.5 text-sm font-semibold" aria-label="Switch role (demo login)">
              {ROLES.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
            </select>
          </div>
        </div>

        {/* Identity pickers for barber / owner roles */}
        {(state.role === 'barber' || state.role === 'owner') && (
          <div className="border-t border-line/60 bg-coal/60">
            <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-2 px-4 py-2 text-xs sm:px-6">
              <span className="text-muted">Acting as:</span>
              {state.role === 'barber' && state.barbers.map((b) => (
                <button key={b.id} onClick={() => dispatch({ type: 'SET_BARBER', payload: { barberId: b.id } })} className={`rounded-full border px-3 py-1 font-semibold ${state.barberId === b.id ? 'border-gold bg-gold text-ink' : 'border-line text-muted'}`}>{b.name} · {state.salons.find((s) => s.id === b.salonId)?.name}</button>
              ))}
              {state.role === 'owner' && state.salons.map((s) => (
                <button key={s.id} onClick={() => dispatch({ type: 'SET_OWNER_SALON', payload: { salonId: s.id } })} className={`rounded-full border px-3 py-1 font-semibold ${state.ownerSalonId === s.id ? 'border-gold bg-gold text-ink' : 'border-line text-muted'}`}>{s.name}</button>
              ))}
              <span className="ml-auto hidden text-muted sm:block">Demo login — in production this is Supabase Auth with role-based access.</span>
            </div>
          </div>
        )}
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8">
        {view === 'discover' && <Discover onOpen={openSalon} />}
        {view === 'salon' && salonId && <SalonProfile salonId={salonId} onBack={() => go('discover')} autoJoin={autoJoin} />}
        {view === 'myqueue' && <MyQueue />}
        {view === 'barber' && <BarberDashboard />}
        {view === 'owner' && <OwnerDashboard />}
        {view === 'admin' && <AdminPanel />}
        {view === 'salon' && !salonId && <Empty title="Salon not found" sub="Go back to Discover." />}
      </main>

      <footer className="border-t border-line py-8">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-muted">
            <span><span className="font-display text-sm font-bold text-cream">Smart Salon</span> — Your Turn. Your Time. No Unnecessary Waiting.</span>
            <span className="flex items-center gap-3">
              <label className="flex cursor-pointer items-center gap-1.5">
                <input type="checkbox" checked={state.simulate} onChange={(e) => dispatch({ type: 'SET_SIMULATE', payload: { value: e.target.checked } })} className="accent-[#d4a24e]" />
                Live simulation
              </label>
              <button onClick={() => { if (confirm('Reset all demo data?')) dispatch({ type: 'RESET' }); }} className="hover:text-cream">Reset demo data</button>
            </span>
          </div>
          <p className="mt-2 text-[11px] text-muted/70">PWA — install from your browser (no Play Store needed). Data persists locally in this demo; production uses Supabase + Realtime (see supabase/schema.sql).</p>
        </div>
      </footer>

      {/* Toasts */}
      <div className="pointer-events-none fixed bottom-4 left-1/2 z-50 flex w-full max-w-md -translate-x-1/2 flex-col gap-2 px-4">
        {toasts.map((t) => (
          <div key={t.id} className="toast-in pointer-events-auto rounded-2xl border border-gold/50 bg-coal px-4 py-3 text-sm shadow-2xl">
            <span className="mr-2">🔔</span>{t.message}
          </div>
        ))}
      </div>
    </div>
  );
}

export default function App() {
  return (
    <StoreProvider>
      <Shell />
    </StoreProvider>
  );
}
