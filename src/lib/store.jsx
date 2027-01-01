import React, { createContext, useContext, useEffect, useMemo, useReducer, useRef } from 'react';
import { seedState } from './seed.js';
import { ACTIVE, estimateForToken, minutes, nextTokenNumber, predictDuration, waitingTokens } from './engine.js';

const StoreCtx = createContext(null);
const KEY = 'smart-salon-v1';
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) { const s = JSON.parse(raw); if (s && s.salons) return s; }
  } catch {}
  return seedState();
}

function reducer(state, action) {
  switch (action.type) {
    case 'TICK': {
      // Realtime tick: fire turn reminders for the customer's own tokens (§2.5)
      const now = Date.now();
      const myTokens = state.tokens.filter((t) => state.myTokenIds.includes(t.id) && ACTIVE.includes(t.status));
      const fresh = [];
      for (const t of myTokens) {
        const salon = state.salons.find((s) => s.id === t.salonId);
        if (!salon) continue;
        const est = estimateForToken({ salon, token: t, tokens: state.tokens, services: state.services, now });
        const ahead = est.aheadCount;
        const push = (type, message) => {
          if (!t.notified?.[type]) fresh.push({ id: uid(), tokenId: t.id, type, message, at: now, read: false });
        };
        if (t.status === 'in_service') push('called', `Your barber is ready — token #${String(t.number).padStart(3, '0')} is now in service.`);
        else if (ahead <= 1) push('near', 'Please reach the salon — your turn is next.');
        else if (ahead <= 3) push('approaching', 'Your turn is approaching. Please start heading to the salon.');
        for (const m of salon.reminderMins || []) {
          if (est.minutes > 0 && est.minutes <= m) push(`remind-${m}`, `About ${m} minutes until your turn (token #${String(t.number).padStart(3, '0')}).`);
        }
      }
      if (!fresh.length && state.simulate === action.payload?.simulate && state.lastSimAt === action.payload?.lastSimAt) return state;
      return { ...state, notifications: [...fresh, ...state.notifications].slice(0, 60) };
    }

    case 'SIMULATE': {
      // Gentle demo simulation: occasional walk-in joins a random open salon.
      if (!state.simulate) return state;
      const open = state.salons.filter((s) => s.active && !s.queuePaused);
      if (!open.length) return { ...state, lastSimAt: Date.now() };
      const salon = open[Math.floor(Math.random() * open.length)];
      const barbers = state.barbers.filter((b) => b.salonId === salon.id && b.active && !b.onBreak);
      const services = state.services.filter((s) => s.salonId === salon.id && s.active);
      if (!barbers.length || !services.length) return { ...state, lastSimAt: Date.now() };
      const barber = barbers[Math.floor(Math.random() * barbers.length)];
      const service = services[Math.floor(Math.random() * services.length)];
      const number = nextTokenNumber(state.tokens, salon.id);
      const order = Math.max(0, ...state.tokens.filter((t) => t.salonId === salon.id).map((t) => t.order || 0)) + 1;
      const token = {
        id: uid(), salonId: salon.id, barberId: barber.id, serviceId: service.id, number,
        source: 'walkin', customerName: null, status: 'waiting', order,
        createdAt: Date.now(), startedAt: null, completedAt: null, actualDuration: null,
        arrivedConfirmed: false, notified: {},
      };
      return { ...state, tokens: [...state.tokens, token], lastSimAt: Date.now() };
    }

    case 'JOIN_QUEUE': {
      const { salonId, barberId, serviceId, customerName, source } = action.payload;
      const number = nextTokenNumber(state.tokens, salonId);
      const order = Math.max(0, ...state.tokens.filter((t) => t.salonId === salonId).map((t) => t.order || 0)) + 1;
      const token = {
        id: uid(), salonId, barberId, serviceId, number, source: source || 'online',
        customerName: customerName || null, status: 'waiting', order,
        createdAt: Date.now(), startedAt: null, completedAt: null, actualDuration: null,
        arrivedConfirmed: false, notified: { confirmed: true },
      };
      return {
        ...state,
        tokens: [...state.tokens, token],
        myTokenIds: [...state.myTokenIds, token.id],
        notifications: [{ id: uid(), tokenId: token.id, type: 'confirmed', message: `Your token #${String(number).padStart(3, '0')} is confirmed.`, at: Date.now(), read: false }, ...state.notifications],
      };
    }

    case 'ADD_WAITING': {
      // Walk-in management (§3): barber adds customer(s) manually, anonymous allowed.
      const { salonId, barberId, serviceId, customerName, count = 1, source = 'walkin' } = action.payload;
      const base = Math.max(0, ...state.tokens.filter((t) => t.salonId === salonId).map((t) => t.order || 0));
      const added = [];
      for (let i = 0; i < count; i++) {
        const number = nextTokenNumber([...state.tokens, ...added], salonId);
        added.push({
          id: uid(), salonId, barberId, serviceId, number, source,
          customerName: customerName || null, status: 'waiting', order: base + i + 1,
          createdAt: Date.now(), startedAt: null, completedAt: null, actualDuration: null,
          arrivedConfirmed: true, notified: {},
        });
      }
      return { ...state, tokens: [...state.tokens, ...added] };
    }

    case 'ADD_DIRECT': {
      // Add customer directly to service (§3): token created already in_service.
      const { salonId, barberId, serviceId, customerName } = action.payload;
      const number = nextTokenNumber(state.tokens, salonId);
      const order = Math.max(0, ...state.tokens.filter((t) => t.salonId === salonId).map((t) => t.order || 0)) + 1;
      const token = {
        id: uid(), salonId, barberId, serviceId, number, source: 'walkin',
        customerName: customerName || null, status: 'in_service', order,
        createdAt: Date.now(), startedAt: Date.now(), completedAt: null, actualDuration: null,
        arrivedConfirmed: true, notified: {},
      };
      return { ...state, tokens: [...state.tokens, token] };
    }

    case 'START_SERVICE': {
      const { tokenId } = action.payload;
      return {
        ...state,
        tokens: state.tokens.map((t) => (t.id === tokenId ? { ...t, status: 'in_service', startedAt: Date.now() } : t)),
      };
    }

    case 'COMPLETE_SERVICE': {
      // Automatic queue progression (§4.2): complete current → auto-start next eligible.
      const { tokenId, autoAdvance = true } = action.payload;
      const now = Date.now();
      const done = state.tokens.find((t) => t.id === tokenId);
      if (!done) return state;
      const actual = done.startedAt ? Math.max(1, minutes(now - done.startedAt)) : null;
      let tokens = state.tokens.map((t) =>
        t.id === tokenId ? { ...t, status: 'completed', completedAt: now, actualDuration: actual } : t
      );
      if (autoAdvance) {
        const next = waitingTokens(tokens, done.salonId, done.barberId)[0];
        if (next) tokens = tokens.map((t) => (t.id === next.id ? { ...t, status: 'in_service', startedAt: now } : t));
      }
      return { ...state, tokens };
    }

    case 'SET_STATUS': {
      const { tokenId, status } = action.payload;
      const now = Date.now();
      return {
        ...state,
        tokens: state.tokens.map((t) => {
          if (t.id !== tokenId) return t;
          const patch = { status };
          if (status === 'in_service') patch.startedAt = now;
          if (['completed', 'cancelled', 'skipped', 'noshow'].includes(status)) patch.completedAt = now;
          return { ...t, ...patch };
        }),
        notifications: ['cancelled', 'noshow', 'skipped'].includes(status)
          ? [{ id: uid(), tokenId, type: status, message: `Token #${String(state.tokens.find((t) => t.id === tokenId)?.number || '').padStart(3, '0')} has been ${status === 'noshow' ? 'marked as no-show' : status}.`, at: now, read: false }, ...state.notifications]
          : state.notifications,
      };
    }

    case 'MOVE_TOKEN': {
      const { tokenId, dir } = action.payload;
      const t = state.tokens.find((x) => x.id === tokenId);
      if (!t) return state;
      const queue = waitingTokens(state.tokens, t.salonId, t.barberId);
      const idx = queue.findIndex((x) => x.id === tokenId);
      const swapIdx = idx + dir;
      if (idx < 0 || swapIdx < 0 || swapIdx >= queue.length) return state;
      const other = queue[swapIdx];
      return {
        ...state,
        tokens: state.tokens.map((x) => {
          if (x.id === tokenId) return { ...x, order: other.order };
          if (x.id === other.id) return { ...x, order: t.order };
          return x;
        }),
      };
    }

    case 'TRANSFER': {
      const { tokenId, barberId } = action.payload;
      const t = state.tokens.find((x) => x.id === tokenId);
      if (!t) return state;
      const order = Math.max(0, ...state.tokens.filter((x) => x.salonId === t.salonId && x.barberId === barberId).map((x) => x.order || 0)) + 1;
      return { ...state, tokens: state.tokens.map((x) => (x.id === tokenId ? { ...x, barberId, order } : x)) };
    }

    case 'CONFIRM_ARRIVAL': {
      return { ...state, tokens: state.tokens.map((t) => (t.id === action.payload.tokenId ? { ...t, arrivedConfirmed: true } : t)) };
    }

    case 'UPDATE_SALON': {
      return { ...state, salons: state.salons.map((s) => (s.id === action.payload.id ? { ...s, ...action.payload.patch } : s)) };
    }
    case 'ADD_SALON': return { ...state, salons: [...state.salons, action.payload.salon] };
    case 'UPDATE_BARBER': return { ...state, barbers: state.barbers.map((b) => (b.id === action.payload.id ? { ...b, ...action.payload.patch } : b)) };
    case 'ADD_BARBER': return { ...state, barbers: [...state.barbers, action.payload.barber] };
    case 'REMOVE_BARBER': return { ...state, barbers: state.barbers.filter((b) => b.id !== action.payload.id) };
    case 'UPDATE_SERVICE': return { ...state, services: state.services.map((s) => (s.id === action.payload.id ? { ...s, ...action.payload.patch } : s)) };
    case 'ADD_SERVICE': return { ...state, services: [...state.services, action.payload.service] };
    case 'REMOVE_SERVICE': return { ...state, services: state.services.filter((s) => s.id !== action.payload.id) };
    case 'ADD_REVIEW': return { ...state, reviews: [action.payload.review, ...state.reviews] };

    case 'TOGGLE_FAVOURITE': {
      const id = action.payload.salonId;
      return { ...state, favourites: state.favourites.includes(id) ? state.favourites.filter((f) => f !== id) : [...state.favourites, id] };
    }
    case 'SET_ROLE': return { ...state, role: action.payload.role };
    case 'SET_BARBER': return { ...state, barberId: action.payload.barberId };
    case 'SET_OWNER_SALON': return { ...state, ownerSalonId: action.payload.salonId };
    case 'SET_ADMIN_SALON': return { ...state, adminSalonId: action.payload.salonId };
    case 'SET_SHOW3D': return { ...state, show3D: action.payload.value };
    case 'SET_SIMULATE': return { ...state, simulate: action.payload.value };
    case 'MARK_NOTIFS_READ': return { ...state, notifications: state.notifications.map((n) => ({ ...n, read: true })) };
    case 'RESET': return seedState();
    default: return state;
  }
}

export function StoreProvider({ children }) {
  const [state, dispatch] = useReducer(reducer, undefined, load);
  const [now, setNow] = React.useState(Date.now());
  const stateRef = useRef(state);
  stateRef.current = state;

  useEffect(() => {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch {}
  }, [state]);

  // 1s realtime tick — timers, estimates and reminder notifications.
  useEffect(() => {
    const iv = setInterval(() => {
      setNow(Date.now());
      dispatch({ type: 'TICK', payload: { simulate: stateRef.current.simulate, lastSimAt: stateRef.current.lastSimAt } });
    }, 1000);
    return () => clearInterval(iv);
  }, []);

  // Demo simulation: a walk-in joins every ~25s when enabled.
  useEffect(() => {
    const iv = setInterval(() => {
      if (stateRef.current.simulate && Date.now() - stateRef.current.lastSimAt > 25000) dispatch({ type: 'SIMULATE' });
    }, 5000);
    return () => clearInterval(iv);
  }, []);

  const value = useMemo(() => ({ state, dispatch, now }), [state, now]);
  return <StoreCtx.Provider value={value}>{children}</StoreCtx.Provider>;
}

export function useStore() {
  const ctx = useContext(StoreCtx);
  if (!ctx) throw new Error('useStore outside provider');
  return ctx;
}

export { uid };
