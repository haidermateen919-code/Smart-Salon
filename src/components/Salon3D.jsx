import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { inServiceTokens, waitingTokens } from '../lib/engine.js';

/**
 * 3D Live Salon Visualization (spec §7).
 * A stylised virtual salon whose characters mirror live queue data:
 *   waiting customers  → seated on the bench
 *   in-service         → seated in a barber chair, barber standing beside
 *   empty chair        → empty station
 * Optional visual layer — the list view remains the fallback (§7.4).
 */
export default function Salon3D({ salon, barbers, tokens, services }) {
  const mountRef = useRef(null);
  const stateRef = useRef({ salon, barbers, tokens, services });
  stateRef.current = { salon, barbers, tokens, services };

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    const W = mount.clientWidth || 800, H = mount.clientHeight || 420;

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(W, H);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x12100d);
    scene.fog = new THREE.Fog(0x12100d, 18, 34);

    const camera = new THREE.PerspectiveCamera(46, W / H, 0.1, 100);
    camera.position.set(7.5, 6.5, 9.5);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 0.8, 0);
    controls.enableDamping = true;
    controls.maxPolarAngle = Math.PI / 2.2;
    controls.minDistance = 4; controls.maxDistance = 20;

    // Lights
    scene.add(new THREE.AmbientLight(0xfff2dd, 0.55));
    const key = new THREE.DirectionalLight(0xffe6b0, 1.1);
    key.position.set(6, 10, 4); key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    scene.add(key);
    const fill = new THREE.PointLight(0xd4a24e, 0.6, 20);
    fill.position.set(-4, 3.5, -2); scene.add(fill);

    const accent = new THREE.Color(salon.primaryColor || '#d4a24e');

    // Room: floor + back wall + side wall
    const floor = new THREE.Mesh(new THREE.BoxGeometry(14, 0.2, 10), new THREE.MeshStandardMaterial({ color: 0x2a2118, roughness: 0.9 }));
    floor.position.y = -0.1; floor.receiveShadow = true; scene.add(floor);
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x1e1a14, roughness: 1 });
    const back = new THREE.Mesh(new THREE.BoxGeometry(14, 5, 0.2), wallMat);
    back.position.set(0, 2.5, -5); scene.add(back);
    const side = new THREE.Mesh(new THREE.BoxGeometry(0.2, 5, 10), wallMat);
    side.position.set(-7, 2.5, 0); scene.add(side);

    // Brand strip + salon name board on back wall
    const strip = new THREE.Mesh(new THREE.BoxGeometry(14, 0.18, 0.05), new THREE.MeshStandardMaterial({ color: accent, emissive: accent, emissiveIntensity: 0.5 }));
    strip.position.set(0, 4.2, -4.88); scene.add(strip);

    // ── helpers ──────────────────────────────────────────────────────────────
    const box = (w, h, d, color, x, y, z, rough = 0.8) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color, roughness: rough }));
      m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; scene.add(m); return m;
    };
    const cyl = (r, h, color, x, y, z) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 20), new THREE.MeshStandardMaterial({ color, roughness: 0.6 }));
      m.position.set(x, y, z); m.castShadow = true; scene.add(m); return m;
    };

    // Reception desk (left)
    box(3.2, 1.1, 1.2, 0x3a2d1d, -5.2, 0.55, -3.6);
    box(3.4, 0.12, 1.4, accent.getHex(), -5.2, 1.16, -3.6);

    // Waiting bench (front-left) — up to 6 seats
    box(4.6, 0.35, 1.1, 0x4a3823, -3.4, 0.55, 2.6);
    box(4.6, 0.9, 0.18, 0x4a3823, -3.4, 1.05, 3.1);
    for (let i = 0; i < 6; i++) box(0.1, 0.55, 0.1, 0x33261a, -5.4 + i * 0.9, 0.28, 2.9);

    // Barber stations (back-right): chair + mirror + pedestal
    const STATIONS = 3;
    const stationX = [0.6, 3.4, 6.2];
    for (let i = 0; i < STATIONS; i++) {
      const x = stationX[i];
      cyl(0.55, 0.12, 0x111111, x, 0.06, -1.2);                       // base
      cyl(0.09, 0.5, 0x999999, x, 0.35, -1.2);                       // pole
      box(0.95, 0.22, 0.95, 0x7a1f2b, x, 0.72, -1.2);                // seat
      box(0.95, 0.8, 0.18, 0x7a1f2b, x, 1.15, -0.78);                // backrest
      box(1.5, 1.7, 0.08, 0xbfe3f0, x, 1.9, -4.85, 0.15);            // mirror
      box(1.7, 0.1, 0.2, accent.getHex(), x, 2.82, -4.85);           // mirror light bar
      box(0.7, 0.9, 0.7, 0x2e2a24, x + 0.9, 0.45, -1.2);             // side cabinet
    }

    // Plants for decor
    cyl(0.28, 0.5, 0x5b3a1e, 6.4, 0.25, 3.4);
    const leaves = new THREE.Mesh(new THREE.SphereGeometry(0.55, 10, 8), new THREE.MeshStandardMaterial({ color: 0x2f6b3a, roughness: 1 }));
    leaves.position.set(6.4, 1.05, 3.4); leaves.castShadow = true; scene.add(leaves);

    // ── character factory ────────────────────────────────────────────────────
    const skinTones = [0xf1c27d, 0xe0ac69, 0xc68642, 0x8d5524, 0xffdbac];
    const shirtColors = [0x3b82f6, 0xef4444, 0x22c55e, 0xa855f7, 0xf59e0b, 0xec4899, 0x14b8a6];
    const pick = (arr, seed) => arr[Math.abs(seed) % arr.length];

    function person(seed, { seated = false, barber = false } = {}) {
      const g = new THREE.Group();
      const skin = pick(skinTones, seed), shirt = barber ? 0x1a1712 : pick(shirtColors, seed);
      const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.21, 0.5, 4, 12), new THREE.MeshStandardMaterial({ color: shirt, roughness: 0.9 }));
      body.position.y = seated ? 0.62 : 0.85; body.castShadow = true; g.add(body);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 12), new THREE.MeshStandardMaterial({ color: skin, roughness: 0.7 }));
      head.position.y = seated ? 1.18 : 1.42; head.castShadow = true; g.add(head);
      if (barber) { // apron stripe in brand colour
        const apron = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.45, 0.05), new THREE.MeshStandardMaterial({ color: accent }));
        apron.position.set(0, 0.82, 0.2); g.add(apron);
      }
      if (seated) { // legs
        const legL = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.45, 0.13), new THREE.MeshStandardMaterial({ color: 0x2b2b33 }));
        legL.position.set(-0.11, 0.28, 0.18); g.add(legL);
        const legR = legL.clone(); legR.position.x = 0.11; g.add(legR);
      } else {
        const legL = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.55, 0.13), new THREE.MeshStandardMaterial({ color: 0x2b2b33 }));
        legL.position.set(-0.11, 0.28, 0); g.add(legL);
        const legR = legL.clone(); legR.position.x = 0.11; g.add(legR);
      }
      return g;
    }

    // Live layer — rebuilt whenever queue data changes
    let liveGroup = new THREE.Group();
    scene.add(liveGroup);
    function rebuildLive() {
      scene.remove(liveGroup);
      liveGroup.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
      liveGroup = new THREE.Group();
      const { salon: s, barbers: bs, tokens: ts } = stateRef.current;
      const salonBarbers = bs.filter((b) => b.salonId === s.id && b.active);
      const stations = salonBarbers.slice(0, STATIONS);

      stations.forEach((barber, i) => {
        const x = stationX[i];
        const inSvc = inServiceTokens(ts, s.id, barber.id)[0];
        // barber stands beside chair (on break → seated on stool at side)
        const bp = person(barber.name.length * 7 + i, { barber: true });
        if (barber.onBreak) { bp.position.set(x + 1.6, 0, -0.4); bp.rotation.y = -0.6; }
        else { bp.position.set(x + 0.75, 0, -1.2); bp.rotation.y = -Math.PI / 2; }
        liveGroup.add(bp);
        if (inSvc) {
          const cust = person(inSvc.number * 13 + 3, { seated: true });
          cust.position.set(x, 0.35, -1.2); cust.rotation.y = Math.PI; // facing mirror
          liveGroup.add(cust);
        }
      });

      // Waiting bench: up to 6 seated figures (any-barber + per-barber queues)
      const waiting = waitingTokens(ts, s.id).slice(0, 6);
      waiting.forEach((t, i) => {
        const p = person(t.number * 17 + 5, { seated: true });
        p.position.set(-5.35 + i * 0.82, 0.55, 2.55);
        p.rotation.y = Math.PI; // facing the room
        liveGroup.add(p);
      });
      scene.add(liveGroup);
    }
    rebuildLive();
    const rebuildIv = setInterval(rebuildLive, 2500);

    // Gentle idle animation: barber bobbing while in service
    const clock = new THREE.Clock();
    let raf;
    const animate = () => {
      raf = requestAnimationFrame(animate);
      const t = clock.getElapsedTime();
      liveGroup.children.forEach((c, i) => { c.position.y = (c.userData.baseY ?? c.position.y) + Math.sin(t * 2 + i) * 0.015; });
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    const onResize = () => {
      const w = mount.clientWidth, h = mount.clientHeight;
      if (!w || !h) return;
      camera.aspect = w / h; camera.updateProjectionMatrix(); renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    return () => {
      cancelAnimationFrame(raf);
      clearInterval(rebuildIv);
      window.removeEventListener('resize', onResize);
      controls.dispose();
      renderer.dispose();
      mount.removeChild(renderer.domElement);
    };
  }, []);

  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-ink">
      <div ref={mountRef} className="h-[340px] sm:h-[420px] w-full" />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line bg-coal px-4 py-2.5 text-[11px] text-muted">
        <span>🪑 Barber chairs = live stations</span>
        <span>🧍 Bench = waiting customers</span>
        <span>✂️ Barber beside chair = in service</span>
        <span className="ml-auto">Drag to orbit · Scroll to zoom</span>
      </div>
    </div>
  );
}
