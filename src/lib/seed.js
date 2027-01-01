// Seed data — three demo salons with live queues, barbers, services and
// completed-service history (so the adaptive timing engine has real data).
const now = Date.now();
const min = 60000;

let seq = 0;
const id = (p) => `${p}-${++seq}`;

function tok(salonId, barberId, serviceId, number, status, opts = {}) {
  const createdAt = opts.createdAt ?? now - 40 * min;
  return {
    id: id('tok'),
    salonId, barberId, serviceId, number,
    source: opts.source || 'walkin',
    customerName: opts.customerName ?? null,
    status,
    order: opts.order ?? number,
    createdAt,
    startedAt: opts.startedAt ?? null,
    completedAt: opts.completedAt ?? null,
    actualDuration: opts.actualDuration ?? null,
    arrivedConfirmed: opts.arrivedConfirmed ?? false,
    notified: opts.notified || {},
  };
}

export function seedState() {
  seq = 0;
  const salons = [
    {
      id: 'salon-gents', name: "The Gents' Lounge", tagline: 'Premium barbershop experience',
      description: 'Classic cuts, hot-towel shaves and beard sculpting in a relaxed lounge setting. Walk in or join the queue from home — we will call you when your chair is ready.',
      address: 'Shop 5, 11–17 Pearcedale Parade, Broadmeadows VIC 3047',
      phone: '+61 400 123 456', mapsUrl: 'https://maps.google.com/?q=Broadmeadows+VIC+3047',
      cover: 'https://images.unsplash.com/photo-1503951914875-452162b0f3f1?auto=format&fit=crop&w=1400&q=70',
      primaryColor: '#d4a24e', secondaryColor: '#8a6a2f', theme: 'classic',
      openHour: 9, closeHour: 20, weeklyHolidays: [0], active: true, forceOpen: true,
      queuePaused: false, maxWaiting: 20, onlineTokensEnabled: true, walkinEnabled: true,
      reminderMins: [15, 10, 5], autoLearning: true, noShowAfterMin: 10,
      rating: 4.9, reviewsCount: 312,
    },
    {
      id: 'salon-fade', name: 'Fade & Co. Barbershop', tagline: 'Sharp fades, zero waiting',
      description: 'Specialists in skin fades, line-ups and modern styles. Check the live queue before you leave home.',
      address: '42 High Street, Preston VIC 3072',
      phone: '+61 400 987 654', mapsUrl: 'https://maps.google.com/?q=Preston+VIC+3072',
      cover: 'https://images.unsplash.com/photo-1585747860715-2ba37e788b70?auto=format&fit=crop&w=1400&q=70',
      primaryColor: '#7dd3fc', secondaryColor: '#0369a1', theme: 'modern',
      openHour: 10, closeHour: 19, weeklyHolidays: [], active: true, forceOpen: true,
      queuePaused: false, maxWaiting: 12, onlineTokensEnabled: true, walkinEnabled: true,
      reminderMins: [10, 5], autoLearning: true, noShowAfterMin: 8,
      rating: 4.7, reviewsCount: 188,
    },
    {
      id: 'salon-royal', name: 'Royal Cuts', tagline: 'Family salon — walk-ins welcome',
      description: 'Friendly neighbourhood salon for the whole family. Currently quiet — a great time to visit.',
      address: '7 Station Road, Coburg VIC 3058',
      phone: '+61 400 555 210', mapsUrl: 'https://maps.google.com/?q=Coburg+VIC+3058',
      cover: 'https://images.unsplash.com/photo-1521590832167-7bcbfaa6381f?auto=format&fit=crop&w=1400&q=70',
      primaryColor: '#f472b6', secondaryColor: '#9d174d', theme: 'boutique',
      openHour: 9, closeHour: 18, weeklyHolidays: [1], active: true, forceOpen: true,
      queuePaused: false, maxWaiting: 15, onlineTokensEnabled: true, walkinEnabled: true,
      reminderMins: [15, 5], autoLearning: false, noShowAfterMin: 10,
      rating: 4.5, reviewsCount: 96,
    },
  ];

  const barbers = [
    { id: 'barber-ahmed', salonId: 'salon-gents', name: 'Ahmed', role: 'Master Barber', active: true, onBreak: false, color: '#d4a24e' },
    { id: 'barber-bilal', salonId: 'salon-gents', name: 'Bilal', role: 'Barber', active: true, onBreak: false, color: '#60a5fa' },
    { id: 'barber-usman', salonId: 'salon-gents', name: 'Usman', role: 'Barber', active: true, onBreak: false, color: '#34d399' },
    { id: 'barber-fade-1', salonId: 'salon-fade', name: 'Marco', role: 'Fade Specialist', active: true, onBreak: false, color: '#7dd3fc' },
    { id: 'barber-fade-2', salonId: 'salon-fade', name: 'Diego', role: 'Barber', active: true, onBreak: true, color: '#a78bfa' },
    { id: 'barber-royal-1', salonId: 'salon-royal', name: 'Sara', role: 'Stylist', active: true, onBreak: false, color: '#f472b6' },
    { id: 'barber-royal-2', salonId: 'salon-royal', name: 'Hassan', role: 'Barber', active: true, onBreak: false, color: '#fb923c' },
  ];

  const services = [
    { id: 'svc-haircut', salonId: 'salon-gents', name: 'Haircut', description: 'Consultation, cut, wash & style', price: 25, defaultDuration: 15, active: true },
    { id: 'svc-beard', salonId: 'salon-gents', name: 'Beard Trim', description: 'Shape, line-up & hot towel finish', price: 15, defaultDuration: 10, active: true },
    { id: 'svc-combo', salonId: 'salon-gents', name: 'Haircut + Beard', description: 'The full works', price: 35, defaultDuration: 25, active: true },
    { id: 'svc-facial', salonId: 'salon-gents', name: 'Facial', description: 'Deep cleanse & mask', price: 40, defaultDuration: 30, active: true },
    { id: 'svc-wash', salonId: 'salon-gents', name: 'Hair Wash', description: 'Shampoo & conditioning', price: 10, defaultDuration: 10, active: true },
    { id: 'svc-fade', salonId: 'salon-fade', name: 'Skin Fade', description: 'Zero to skin, razor finish', price: 28, defaultDuration: 20, active: true },
    { id: 'svc-lineup', salonId: 'salon-fade', name: 'Line-up', description: 'Edges & shape-up', price: 12, defaultDuration: 10, active: true },
    { id: 'svc-fade-combo', salonId: 'salon-fade', name: 'Fade + Line-up', description: 'Complete package', price: 35, defaultDuration: 30, active: true },
    { id: 'svc-royal-cut', salonId: 'salon-royal', name: 'Haircut', description: 'Men, women & kids', price: 20, defaultDuration: 15, active: true },
    { id: 'svc-royal-beard', salonId: 'salon-royal', name: 'Beard Trim', description: 'Tidy & shape', price: 12, defaultDuration: 10, active: true },
    { id: 'svc-royal-wash', salonId: 'salon-royal', name: 'Wash & Blow-dry', description: 'Salon finish', price: 18, defaultDuration: 15, active: true },
  ];

  const tokens = [];
  // ── The Gents' Lounge — live queue (mirrors spec §2.4 / §5 examples) ──
  // Completed history today (feeds adaptive learning)
  const history = [
    ['barber-ahmed', 'svc-haircut', 12], ['barber-ahmed', 'svc-haircut', 15], ['barber-ahmed', 'svc-combo', 24],
    ['barber-ahmed', 'svc-beard', 9], ['barber-ahmed', 'svc-haircut', 14], ['barber-ahmed', 'svc-haircut', 18],
    ['barber-bilal', 'svc-haircut', 16], ['barber-bilal', 'svc-beard', 11], ['barber-bilal', 'svc-haircut', 13],
    ['barber-bilal', 'svc-combo', 27], ['barber-usman', 'svc-haircut', 15], ['barber-usman', 'svc-haircut', 20],
    ['barber-usman', 'svc-wash', 9], ['barber-usman', 'svc-haircut', 14], ['barber-usman', 'svc-facial', 31],
  ];
  let n = 1;
  for (const [b, s, d] of history) {
    const started = now - (180 - n * 12) * min;
    tokens.push(tok('salon-gents', b, s, n++, 'completed', {
      startedAt: started, completedAt: started + d * min, actualDuration: d,
      source: n % 3 === 0 ? 'online' : 'walkin', customerName: n % 2 ? null : 'Walk-in',
    }));
  }
  // In service: #021 with Ahmed (10 min elapsed of ~15 expected)
  tokens.push(tok('salon-gents', 'barber-ahmed', 'svc-haircut', 21, 'in_service', { startedAt: now - 10 * min, createdAt: now - 55 * min, source: 'online', customerName: 'You (demo)' }));
  // In service: #018 with Usman
  tokens.push(tok('salon-gents', 'barber-usman', 'svc-combo', 18, 'in_service', { startedAt: now - 6 * min, createdAt: now - 40 * min }));
  // Waiting for Ahmed: #022, #023, #024 (the spec's example customer)
  tokens.push(tok('salon-gents', 'barber-ahmed', 'svc-haircut', 22, 'waiting', { createdAt: now - 30 * min }));
  tokens.push(tok('salon-gents', 'barber-ahmed', 'svc-beard', 23, 'waiting', { createdAt: now - 22 * min, source: 'online' }));
  tokens.push(tok('salon-gents', 'barber-ahmed', 'svc-combo', 24, 'waiting', { createdAt: now - 12 * min, source: 'online', customerName: 'You (demo)' }));
  // Waiting for Usman
  tokens.push(tok('salon-gents', 'barber-usman', 'svc-haircut', 25, 'waiting', { createdAt: now - 8 * min }));
  tokens.push(tok('salon-gents', 'barber-usman', 'svc-haircut', 26, 'waiting', { createdAt: now - 4 * min }));

  // ── Fade & Co. — busy ──
  tokens.push(tok('salon-fade', 'barber-fade-1', 'svc-fade', 7, 'in_service', { startedAt: now - 12 * min, createdAt: now - 35 * min }));
  tokens.push(tok('salon-fade', 'barber-fade-1', 'svc-fade-combo', 8, 'waiting', { createdAt: now - 20 * min }));
  tokens.push(tok('salon-fade', 'barber-fade-1', 'svc-lineup', 9, 'waiting', { createdAt: now - 15 * min, source: 'online' }));
  tokens.push(tok('salon-fade', 'barber-fade-1', 'svc-fade', 10, 'waiting', { createdAt: now - 9 * min }));
  tokens.push(tok('salon-fade', 'barber-fade-1', 'svc-fade', 11, 'waiting', { createdAt: now - 5 * min, source: 'online' }));
  tokens.push(tok('salon-fade', 'barber-fade-1', 'svc-lineup', 12, 'waiting', { createdAt: now - 2 * min }));

  // ── Royal Cuts — quiet ──
  tokens.push(tok('salon-royal', 'barber-royal-1', 'svc-royal-cut', 3, 'completed', { startedAt: now - 90 * min, completedAt: now - 74 * min, actualDuration: 16 }));

  const reviews = [
    { id: 'rev-1', salonId: 'salon-gents', author: 'Marcus T.', rating: 5, text: 'Joined the queue from home and walked in right on time. Zero waiting.', at: now - 2 * 86400000 },
    { id: 'rev-2', salonId: 'salon-gents', author: 'Daniel K.', rating: 5, text: 'Ahmed is a master with the clippers. The live queue is genius.', at: now - 5 * 86400000 },
    { id: 'rev-3', salonId: 'salon-fade', author: 'Jayden R.', rating: 4, text: 'Best fade in the area. Queue estimate was spot on.', at: now - 1 * 86400000 },
    { id: 'rev-4', salonId: 'salon-royal', author: 'Priya S.', rating: 5, text: 'Great with kids and the booking is effortless.', at: now - 3 * 86400000 },
  ];

  return {
    salons, barbers, services, tokens, reviews,
    favourites: ['salon-gents'],
    myTokenIds: tokens.filter((t) => t.customerName === 'You (demo)').map((t) => t.id),
    notifications: [
      { id: 'ntf-seed-1', tokenId: tokens.find((t) => t.number === 24)?.id, type: 'confirmed', message: 'Your token #024 is confirmed.', at: now - 12 * min, read: false },
    ],
    role: 'customer',
    barberId: 'barber-ahmed',
    ownerSalonId: 'salon-gents',
    adminSalonId: 'salon-gents',
    show3D: false,
    simulate: true,
    lastSimAt: now,
  };
}
