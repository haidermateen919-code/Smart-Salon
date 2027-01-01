# Smart Salon — Management & Live Queue System

**Your Turn. Your Time. No Unnecessary Waiting.**

A customer should know *when* to visit the salon instead of sitting there for
30–60 minutes. Smart Salon gives customers live availability, digital tokens
and turn reminders — and gives barbers and owners a complete queue-management
dashboard. Deployed as a **PWA**: no Play Store needed, installable from the
browser on Android, iPhone and desktop.

## What it does

**🧑 Customer app**
- Discover salons with live status (Available / Busy / In Service / Queue Full / Closed), prices, barbers, reviews, favourites
- Join the queue from home (online token) or by scanning the salon's QR code
- Track your token live: position, people ahead, estimated wait range, turn time, queue progress
- Turn reminders (approaching → reach the salon → your barber is ready), arrival confirmation, cancel anytime
- Optional **3D live salon view** — virtual chairs and bench mirror the real queue

**✂️ Barber dashboard**
- Current customer + automatic service timer, waiting queue with estimates
- Add waiting customers (walk-ins, anonymous tokens, multiple at once), add directly to service
- Start / Complete (auto-calls next) / Skip / Remove / No-show / Reorder / Transfer to another barber
- Pause/resume queue, take a break, see all barbers at a glance

**🏪 Owner dashboard**
- Salon profile, opening hours, weekly holidays, branding colours
- Services (price + default duration), barber roster, queue configuration
- Smart timing: automatic adaptive learning from real service durations (recency-weighted, per barber + service)
- Analytics: daily customers, completed services, busiest hours, service popularity, barber performance, daily report
- QR code + public queue display (anonymous token numbers only)

**🛡️ Platform admin** — salons, accounts, queue operations.

## Run it

```bash
npm install
npm run dev      # http://localhost:5173
```

The demo is fully self-contained: data persists in your browser
(`localStorage`), a live simulation adds walk-ins periodically (toggle in the
footer), and the top bar switches between Customer / Barber / Owner / Admin
roles (demo login). **Reset demo data** in the footer restores the seed state.

## Production backend

The production database (PostgreSQL via Supabase) is defined in
[`supabase/schema.sql`](supabase/schema.sql) — 13 tables, atomic token
generation (`join_queue()` with advisory locks so simultaneous joins never
duplicate numbers), adaptive duration prediction (`predict_duration()`),
role-based Row Level Security, and Realtime publication for live updates.

Full system workflow & architecture:
[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## Tech stack

React · Vite · Tailwind CSS · Three.js · QRCode · PWA (manifest + service
worker) · Supabase (production backend) · Vercel (hosting).

## Project structure

```
src/
  lib/
    engine.js    — prediction engine: live status, adaptive durations, wait estimates
    seed.js      — demo salons, barbers, services, live queues, history
    store.jsx    — data layer (mirrors the Supabase schema), realtime tick, notifications
    qr.js        — salon QR generation
  components/
    Customer.jsx — discovery, salon profile, join flow, queue tracking
    Barber.jsx   — barber dashboard + walk-in management
    Owner.jsx    — owner dashboard, analytics, admin
    Salon3D.jsx  — Three.js live salon visualization
    ui.jsx       — shared UI primitives
supabase/schema.sql — production PostgreSQL schema + RLS + functions
docs/ARCHITECTURE.md — complete workflow & database architecture
public/          — PWA manifest + service worker
```
