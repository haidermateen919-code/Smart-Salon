# Smart Salon — Complete System Workflow & Database Architecture

> The companion technical specification to the product blueprint. Defines exactly
> what happens from the moment a customer joins a queue until their service is
> completed — including multiple barbers, simultaneous joins, cancellations and
> unexpected delays.

---

## 1. System overview

```
┌─────────────────────┐   ┌─────────────────────┐   ┌─────────────────────┐
│   Customer PWA      │   │  Barber Dashboard   │   │  Owner Dashboard    │
│ Discover · Token ·  │   │ Queue · Timer ·     │   │ Settings · Barbers  │
│ Live Queue · 3D     │   │ Walk-ins · Controls │   │ Services · Analytics│
└──────────┬──────────┘   └──────────┬──────────┘   └──────────┬──────────┘
           │                         │                         │
           └─────────────┬───────────┴───────────┬─────────────┘
                         ▼                       ▼
              ┌────────────────────┐   ┌────────────────────┐
              │  Application layer │   │  Supabase          │
              │  Queue engine      │   │  PostgreSQL        │
              │  Prediction engine │   │  Auth · Realtime   │
              │  Notification svc  │   │  Storage           │
              └────────────────────┘   └────────────────────┘
```

**Stack:** React + Tailwind CSS (frontend/PWA) · Supabase (PostgreSQL, Auth,
Realtime) · Three.js (3D salon) · Web Push / Firebase (notifications) ·
Google Maps · Vercel hosting.

The repository ships a **fully working self-contained demo** (data layer in
`src/lib/store.jsx` + `src/lib/engine.js`, persisted to `localStorage`) so the
product can be evaluated without any backend credentials. The production
backend is defined in [`supabase/schema.sql`](../supabase/schema.sql) — the
demo's data layer mirrors its tables and functions 1:1, so swapping the store
for Supabase calls is a mechanical change.

---

## 2. Core workflow — customer joins → service completed

### 2.1 Online token (from home)

1. Customer opens a salon profile → sees **live status** computed from real
   queue/barber state (not just opening hours):
   `Available` (no queue, no service) · `Busy` (queue active) ·
   `In Service` (haircut ongoing) · `Queue Full` (at capacity) ·
   `Queue Paused` · `Closed`.
2. Customer picks a **service** and a **barber preference** (specific barber,
   or *Any* — the system suggests the barber with the shortest estimated queue).
3. The app shows a **predicted wait range** (e.g. 38–55 min) from the prediction
   engine (§4) before the customer commits.
4. Customer taps **Join Queue** → `join_queue()` runs server-side:
   - acquires a per-salon advisory lock,
   - opens/creates today's `queue_session`,
   - allocates the next token number (`MAX(number)+1`, unique per session),
   - inserts the token as `waiting`.
   Two customers joining in the same millisecond can never receive the same
   number — the `UNIQUE (session_id, number)` constraint is the backstop.
5. Customer receives a **confirmation notification** and lands on the tracking
   screen: token number, people ahead, estimated wait, estimated turn time,
   live queue progress, cancel option.
6. As the queue advances, the engine recalculates estimates on every event
   (service completed, new join, cancellation, barber break, transfer) and
   reminder notifications fire at the owner's configured thresholds
   (default 15 / 10 / 5 min, plus "approaching", "please reach the salon" and
   "your barber is ready").
7. Customer may **confirm arrival** ("I've arrived") — useful for no-show
   management — or **cancel** at any time before service starts.

### 2.2 QR token (at the salon)

The salon displays a QR code (owner dashboard → QR & display). Scanning opens
`/?salon=<id>&join=1`, which deep-links straight into the join flow. The
customer can install the PWA to their home screen. **QR is optional** — it is
never a prerequisite for joining.

### 2.3 Walk-in (no smartphone, no app)

The barber opens the dashboard → **Add Waiting** → selects service, optionally
enters a name, optionally adds multiple customers → an **anonymous token**
(e.g. `#025`) is generated instantly. No registration, no app install. The
walk-in appears in the same queue, the same 3D scene and the same public
display as online tokens. Barber controls per customer: Start, Skip, Remove,
No-show, Reorder (↑/↓), Transfer to another barber.

### 2.4 Service execution & automatic progression

1. Barber presses **Start Service** (or **Add Direct Service** for a customer
   already in the chair) → token becomes `in_service`, the **service timer**
   starts automatically.
2. Barber presses **Complete Service** →
   - current token becomes `completed`, actual duration is saved to
     `service_records` (this is what the adaptive engine learns from),
   - the **next eligible customer** for that barber automatically becomes
     `in_service` and their timer starts,
   - all waiting estimates recalculate,
   - affected customers receive updated notifications.
3. The barber can override the automatic next customer at any time (Start on
   any waiting token), mark a customer **no-show** (after the owner's
   `noshow_after_min`), or **skip** them.

### 2.5 Multiple barbers

Each barber has an independent queue, status (`Available` / `In Service` /
`On Break`), current customer and daily statistics. Customers can choose a
specific barber or let the system assign the shortest queue. The owner sees
and controls **all** barber queues from one screen. A barber on break stops
receiving new assignments; their waiting customers can be transferred.

### 2.6 Edge cases

| Situation | Behaviour |
|---|---|
| Two customers join simultaneously | Advisory lock + unique constraint → distinct numbers, no duplicates |
| Customer cancels | Token → `cancelled`; positions & estimates recalculate instantly |
| Barber goes on break mid-queue | No new assignments; estimates for that queue grow; customers can transfer |
| Service runs over expected time | Remaining-time estimate shrinks to a 2-min floor; overtime shown on barber timer |
| Queue reaches capacity | Status → `Queue Full`; new online joins blocked, walk-ins still possible |
| Owner pauses queue | Online joins blocked; existing queue continues normally |
| Salon closes | Status → `Closed`; joins blocked; in-progress services finish |
| Customer no-shows | Barber marks no-show → token leaves the queue; next customer advances |
| Barber changes mid-queue | Transfer moves the token to the end of the target barber's queue |

---

## 3. Smart timing & prediction engine (spec §6)

**Inputs:** configured default durations per service; actual durations of
completed services (from the automatic timer).

**Adaptive learning:** for a (barber, service) pair, the predicted duration is
a **recency-weighted average** of actual durations:

```
weight = 0.85 ^ (age in days)     → recent performance dominates
prediction = Σ(actual × weight) / Σ(weight)
```

Fallback chain: barber+service → service → barber → salon → configured
default. Learning is per barber, per service and per salon. The owner can
disable automatic learning (§6.5) to pin estimates to configured defaults.

**Dynamic waiting time** for a new joiner on a barber's queue:

```
wait = remaining(current service) + Σ expected durations of customers ahead
remaining = max(2, expected − elapsed)
```

The UI shows a **range** (×0.85 – ×1.2) rather than a false-precision promise.
Estimates recalculate on every queue event and every second (timer tick).

Implementation: `src/lib/engine.js` (`predictDuration`, `estimateWait`,
`estimateForToken`, `suggestBarber`); production equivalent:
`public.predict_duration()` in `supabase/schema.sql`.

---

## 4. 3D live salon visualization (spec §7)

A Three.js scene (`src/components/Salon3D.jsx`) renders a stylised salon —
reception, waiting bench, barber stations with chairs and mirrors — whose
characters mirror live database state:

| Database state | 3D representation |
|---|---|
| N waiting customers | N figures seated on the bench (max 6 shown) |
| Customer in service | Figure seated in the barber chair |
| Barber working | Barber figure standing beside the chair (brand-colour apron) |
| Barber on break | Barber seated aside |
| Empty chair | Empty station |

The scene rebuilds from live state every 2.5 s and supports orbit/zoom. It is
an **optional visual layer** — the queue list is always available as the
fallback for slower devices (§7.4). It is a visualisation, not CCTV.

---

## 5. Database architecture

Full DDL: [`supabase/schema.sql`](../supabase/schema.sql). Entities:

| Table | Purpose |
|---|---|
| `users` | App users extending `auth.users`, with role |
| `salons` | Salon profile, branding, hours, holidays |
| `salon_branches` | Multiple locations per owner |
| `barbers` | Barber roster, status, break state |
| `services` | Service catalogue with price + default duration |
| `barber_services` | Which barbers offer which services |
| `queue_sessions` | One per salon per day (scopes token numbering) |
| `queue_tokens` | The queue itself — number, status, source, order, timing |
| `service_records` | Completed service history (feeds adaptive learning) |
| `notifications` | Push/WhatsApp/in-app notification log |
| `salon_settings` | Queue config: capacity, pause, reminders, auto-learning |
| `customer_profiles` | Favourite salons, preferences |
| `reviews` | Ratings & feedback |

**Key guarantees**

- `UNIQUE (session_id, number)` + advisory-locked `join_queue()` → no duplicate
  token numbers under concurrency.
- **RLS by role (§10):** customers see only their own tokens; the public queue
  display selects anonymous token numbers only (never names/phones); barbers
  manage their assigned queue; owners manage their salon; admins manage the
  platform.
- **Realtime:** `queue_tokens`, `salon_settings` and `barbers` are published
  to `supabase_realtime` — every device updates live without polling.

---

## 6. Roles & permissions (spec §10)

| Role | Permissions |
|---|---|
| Customer | Browse salons, join queue, track own token, cancel, review |
| Barber | Manage assigned queue + service status, add walk-ins |
| Salon Owner | Full salon control: barbers, services, settings, analytics, branding |
| Platform Admin | Salons, accounts, platform operations |

The demo implements these as a role switcher in the top bar (demo login).
Production uses Supabase Auth + the RLS policies in `schema.sql`.

---

## 7. Notifications (spec §2.5)

| Event | Notification |
|---|---|
| Token generated | Your token is confirmed |
| Turn approaching (≤3 ahead / reminder thresholds) | Your turn is approaching |
| Near your turn (≤1 ahead) | Please reach the salon |
| Turn called | Your barber is ready |
| Token cancelled / no-show / skipped | Your token has been cancelled |
| Delay detected | Estimated waiting time has changed |

Delivered in-app in the demo (notification centre + toasts); production uses
Web Push / Firebase, with WhatsApp where integrated. Reminder timings are
owner-configurable (15/10/5 min defaults).

---

## 8. PWA deployment (spec §12)

No Play Store required: the app is installable from the browser
(`manifest.webmanifest` + service worker `public/sw.js`), works on Android,
iPhone and desktop, and is distributed via link, WhatsApp and QR codes.
Hosting: Vercel (frontend) + Supabase (backend/database).

---

## 9. Development roadmap status (spec §13)

| Phase | Status |
|---|---|
| 1. Foundation (auth, profiles, roles, DB) | ✅ Demo role system + full production schema |
| 2. Owner dashboard | ✅ Settings, services, barbers, branding |
| 3. Queue engine | ✅ Walk-ins, digital tokens, all controls |
| 4. Customer app | ✅ Discovery, tokens, tracking, QR, favourites |
| 5. Smart timing | ✅ Timers + adaptive recency-weighted predictions |
| 6. Realtime | ✅ 1s tick + live simulation (demo); Supabase Realtime in production |
| 7. Notifications | ✅ In-app centre + toasts; push/WhatsApp hooks documented |
| 8. 3D visualization | ✅ Three.js live salon scene + list fallback |
| 9. Analytics | ✅ Daily stats, busiest hours, barber performance, daily report |
| 10. Testing & deployment | ✅ Production build verified; deploy to Vercel + Supabase per §8 |

**Business model / subscription plans / pricing** remain separate decisions
(spec §14) and are intentionally not baked into this build.
