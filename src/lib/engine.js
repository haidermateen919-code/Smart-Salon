// ─────────────────────────────────────────────────────────────────────────────
// Smart Salon — Smart Time Calculation & Prediction Engine
// Spec §6: default durations, automatic service timer, adaptive (recency-
// weighted) learning per barber / service / salon, dynamic waiting estimates.
// In production this logic runs server-side (see supabase/schema.sql) and is
// pushed to clients via Supabase Realtime. Here it runs in the data layer so
// the demo is fully self-contained.
// ─────────────────────────────────────────────────────────────────────────────

export const ACTIVE = ['waiting', 'in_service'];
export const DONE = ['completed', 'cancelled', 'skipped', 'noshow'];

export const minutes = (ms) => Math.max(0, Math.round(ms / 60000));

/** Is the salon inside its opening hours right now (local time)? */
export function isWithinHours(salon, now = new Date()) {
  const day = now.getDay(); // 0 Sun … 6 Sat
  if ((salon.weeklyHolidays || []).includes(day)) return false;
  const mins = now.getHours() * 60 + now.getMinutes();
  return mins >= salon.openHour * 60 && mins < salon.closeHour * 60;
}

export function salonTokens(tokens, salonId) {
  return tokens.filter((t) => t.salonId === salonId);
}

export function activeTokens(tokens, salonId) {
  return salonTokens(tokens, salonId).filter((t) => ACTIVE.includes(t.status));
}

export function waitingTokens(tokens, salonId, barberId = null) {
  return salonTokens(tokens, salonId)
    .filter((t) => t.status === 'waiting' && (barberId === null || t.barberId === barberId))
    .sort((a, b) => a.order - b.order || a.createdAt - b.createdAt);
}

export function inServiceTokens(tokens, salonId, barberId = null) {
  return salonTokens(tokens, salonId)
    .filter((t) => t.status === 'in_service' && (barberId === null || t.barberId === barberId))
    .sort((a, b) => a.startedAt - b.startedAt);
}

/**
 * Live salon status — derived from real queue + barber state (spec §2.2),
 * not just opening hours.
 * → Available | Busy | In Service | Queue Full | Closed | Paused
 */
export function salonStatus(salon, barbers, tokens, now = new Date()) {
  if (!salon.active) return { key: 'closed', label: 'Closed', tone: 'zinc' };
  if (!isWithinHours(salon, now) && !salon.forceOpen) return { key: 'closed', label: 'Closed', tone: 'zinc' };
  const act = activeTokens(tokens, salon.id);
  const waiting = act.filter((t) => t.status === 'waiting');
  const inSvc = act.filter((t) => t.status === 'in_service');
  const capacity = salon.maxWaiting ?? 20;
  if (salon.queuePaused) return { key: 'paused', label: 'Queue Paused', tone: 'amber', waiting: waiting.length, inService: inSvc.length };
  if (waiting.length >= capacity) return { key: 'full', label: 'Queue Full', tone: 'red', waiting: waiting.length, inService: inSvc.length };
  if (inSvc.length > 0 && waiting.length > 0) return { key: 'busy', label: 'Busy', tone: 'amber', waiting: waiting.length, inService: inSvc.length };
  if (inSvc.length > 0) return { key: 'inservice', label: 'In Service', tone: 'sky', waiting: 0, inService: inSvc.length };
  if (waiting.length > 0) return { key: 'busy', label: 'Busy', tone: 'amber', waiting: waiting.length, inService: 0 };
  return { key: 'available', label: 'Available', tone: 'emerald', waiting: 0, inService: 0 };
}

/**
 * Adaptive predicted duration (minutes) for a service, optionally per barber.
 * Recency-weighted average of completed actual durations:
 *   weight = 0.85 ^ (age in days)  → recent performance dominates (spec §6.3)
 * Falls back: barber+service → service → barber → salon → configured default.
 * If automatic learning is disabled, the configured default is used (§6.5).
 */
export function predictDuration({ salon, service, barberId, tokens }) {
  const fallback = service?.defaultDuration ?? 15;
  if (!salon?.autoLearning) return fallback;

  const completed = tokens.filter(
    (t) => t.salonId === salon.id && t.status === 'completed' && t.actualDuration != null && t.actualDuration > 0
  );
  const now = Date.now();
  const weighted = (list) => {
    if (!list.length) return null;
    let wSum = 0, acc = 0;
    for (const t of list) {
      const ageDays = Math.max(0, (now - (t.completedAt || t.createdAt)) / 86400000);
      const w = Math.pow(0.85, ageDays);
      acc += t.actualDuration * w; wSum += w;
    }
    return wSum ? acc / wSum : null;
  };

  const byBarberService = weighted(completed.filter((t) => t.serviceId === service?.id && t.barberId === barberId));
  if (byBarberService != null) return Math.round(byBarberService);
  const byService = weighted(completed.filter((t) => t.serviceId === service?.id));
  if (byService != null) return Math.round(byService);
  const byBarber = weighted(completed.filter((t) => t.barberId === barberId));
  if (byBarber != null) return Math.round(byBarber);
  const bySalon = weighted(completed);
  if (bySalon != null) return Math.round(bySalon);
  return fallback;
}

/**
 * Dynamic waiting-time estimate for a NEW customer joining a barber's queue
 * (spec §6.4):  remaining(current) + Σ expected(ahead).
 * Returns a realistic range, not a false-precision promise.
 */
export function estimateWait({ salon, service, barberId, tokens, services, now = Date.now() }) {
  const svcOf = (t) => services.find((s) => s.id === t.serviceId);
  const inSvc = inServiceTokens(tokens, salon.id, barberId);
  const ahead = waitingTokens(tokens, salon.id, barberId);

  let remaining = 0;
  for (const t of inSvc) {
    const expected = predictDuration({ salon, service: svcOf(t), barberId: t.barberId, tokens });
    const elapsed = t.startedAt ? minutes(now - t.startedAt) : 0;
    remaining += Math.max(2, expected - elapsed); // never negative, min 2 min to finish
  }
  let aheadTime = 0;
  for (const t of ahead) {
    aheadTime += predictDuration({ salon, service: svcOf(t), barberId: t.barberId, tokens });
  }
  const total = remaining + aheadTime;
  return {
    minutes: total,
    low: Math.max(0, Math.round(total * 0.85)),
    high: Math.round(total * 1.2),
    aheadCount: ahead.length,
    inServiceCount: inSvc.length,
  };
}

/** Estimate for an existing token: people ahead + time until its turn. */
export function estimateForToken({ salon, token, tokens, services, now = Date.now() }) {
  if (token.status === 'in_service') {
    const svc = services.find((s) => s.id === token.serviceId);
    const expected = predictDuration({ salon, service: svc, barberId: token.barberId, tokens });
    const elapsed = token.startedAt ? minutes(now - token.startedAt) : 0;
    return { minutes: 0, low: 0, high: 0, aheadCount: 0, elapsed, expected };
  }
  const queue = waitingTokens(tokens, salon.id, token.barberId);
  const idx = queue.findIndex((t) => t.id === token.id);
  const ahead = idx >= 0 ? queue.slice(0, idx) : queue;
  const inSvc = inServiceTokens(tokens, salon.id, token.barberId);
  let remaining = 0;
  for (const t of inSvc) {
    const svc = services.find((s) => s.id === t.serviceId);
    const expected = predictDuration({ salon, service: svc, barberId: t.barberId, tokens });
    const elapsed = t.startedAt ? minutes(now - t.startedAt) : 0;
    remaining += Math.max(2, expected - elapsed);
  }
  let aheadTime = 0;
  for (const t of ahead) {
    const svc = services.find((s) => s.id === t.serviceId);
    aheadTime += predictDuration({ salon, service: svc, barberId: t.barberId, tokens });
  }
  const total = remaining + aheadTime;
  return { minutes: total, low: Math.max(0, Math.round(total * 0.85)), high: Math.round(total * 1.2), aheadCount: ahead.length, eta: now + total * 60000 };
}

/** Smart barber assignment: the barber with the shortest estimated queue (§9). */
export function suggestBarber({ salon, service, barbers, tokens, services }) {
  const candidates = barbers.filter((b) => b.salonId === salon.id && b.active && !b.onBreak);
  if (!candidates.length) return null;
  let best = null;
  for (const b of candidates) {
    const est = estimateWait({ salon, service, barberId: b.id, tokens, services });
    if (!best || est.minutes < best.est.minutes) best = { barber: b, est };
  }
  return best;
}

/** Next token number for a salon today — max+1 (atomic in production via DB sequence, see schema.sql). */
export function nextTokenNumber(tokens, salonId) {
  const list = salonTokens(tokens, salonId);
  return list.length ? Math.max(...list.map((t) => t.number)) + 1 : 1;
}

/** Format a duration in minutes as "45 min" / "1 h 5 min". */
export function fmtWait(m) {
  if (m <= 0) return 'Now';
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h ${m % 60} min`;
}

/** "5:17 PM" style clock. */
export function fmtClock(ts) {
  if (!ts) return '—';
  return new Date(ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

/** Elapsed mm:ss for the service timer. */
export function fmtTimer(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}
