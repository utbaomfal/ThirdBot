// Effekter: ParticleEmitter, Fire, Smoke, Sparkles, Explosion, Beam, Trail, Highlight, PointLight, SpotLight, SurfaceLight.
// Används av både spelet och editorn: createFx(scene, entries, meshOf, findPart) -> { update(dt), dispose() }
const THREE = window.THREE;
const FACE_DIR = { Top: [0, 1, 0], Bottom: [0, -1, 0], Front: [0, 0, -1], Back: [0, 0, 1], Left: [-1, 0, 0], Right: [1, 0, 0] };
const MAX_PARTICLES = 2500, MAX_LIGHTS = 12;
const rnd = (a, b) => a + Math.random() * (b - a);
let particleCount = 0;
const TEXES = {};                 // proceduella texturer (Roblox-look): soft | star | fire | smoke
function makeTex(key, draw) {
  if (TEXES[key]) return TEXES[key];
  const c = document.createElement('canvas'); c.width = c.height = 64; draw(c.getContext('2d'), 64);
  TEXES[key] = new THREE.CanvasTexture(c); return TEXES[key];
}
function softTexture() {          // generell mjuk rund blob (explosion m.m.)
  return makeTex('soft', (g, S) => {
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, S, S);
  });
}
function starTexture() {          // Roblox-default: 4-uddig glittrar-stjaerna med vitt hot-core + glow (particles/sparkles_main)
  return makeTex('star', (g, S) => {
    const m = S / 2;
    const gr = g.createRadialGradient(m, m, 0, m, m, m); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.22, 'rgba(255,255,255,0.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, S, S);
    g.globalCompositeOperation = 'lighter';                 // tva korsformade flares (horisontell + vertikal)
    for (const [sx, sy] of [[1, 0.09], [0.09, 1]]) {
      g.save(); g.translate(m, m); g.scale(sx, sy);
      const fr = g.createRadialGradient(0, 0, 0, 0, 0, m * 0.98); fr.addColorStop(0, 'rgba(255,255,255,0.95)'); fr.addColorStop(0.45, 'rgba(255,255,255,0.28)'); fr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = fr; g.beginPath(); g.arc(0, 0, m * 0.98, 0, 7); g.fill(); g.restore();
    }
  });
}
function fireTexture() {          // Roblox flamma: uttraekt blob, ljusast nedtill (base), smalnar upp at (fire_main-look)
  return makeTex('fire', (g, S) => {
    const m = S / 2;
    g.save(); g.translate(m, S * 0.6); g.scale(1, 1.32);    // uttraekt uppat
    let gr = g.createRadialGradient(0, 0, 0, 0, 0, m * 0.92); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.4, 'rgba(255,255,255,0.62)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(0, 0, m * 0.92, 0, 7); g.fill(); g.restore();
    g.globalCompositeOperation = 'lighter';                 // het karna i basen
    const cr = g.createRadialGradient(m, S * 0.72, 0, m, S * 0.72, S * 0.3); cr.addColorStop(0, 'rgba(255,255,255,0.95)'); cr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = cr; g.beginPath(); g.arc(m, S * 0.72, S * 0.3, 0, 7); g.fill();
    g.globalCompositeOperation = 'destination-in';          // smalna av mot toppen (latform)
    const fade = g.createLinearGradient(0, S, 0, 0); fade.addColorStop(0, 'rgba(0,0,0,1)'); fade.addColorStop(0.55, 'rgba(0,0,0,0.85)'); fade.addColorStop(1, 'rgba(0,0,0,0.15)');
    g.fillStyle = fade; g.fillRect(0, 0, S, S);
  });
}
function smokeTexture() {         // Roblox rok: oregelbunden puff (flera overlappande blobbar) med mjuk kant
  return makeTex('smoke', (g, S) => {
    const blob = (x, y, r, a) => { const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, `rgba(255,255,255,${a})`); gr.addColorStop(0.6, `rgba(255,255,255,${a * 0.55})`); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
    blob(32, 32, 26, 0.85); blob(20, 26, 15, 0.6); blob(44, 28, 14, 0.6); blob(26, 44, 13, 0.5); blob(41, 42, 12, 0.5);
  });
}
function cone(d, spread) {            // slumpad riktning inom en kon runt d (enhetsvektor)
  const a = Math.random() * Math.PI * 2, ang = Math.acos(1 - Math.random() * (1 - Math.cos(spread)));
  const cr = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
  let u = cr(d, Math.abs(d[1]) < 0.99 ? [0, 1, 0] : [1, 0, 0]); const l = Math.hypot(...u); u = u.map(x => x / l);
  const v = cr(d, u), s = Math.sin(ang), c = Math.cos(ang), ca = Math.cos(a), sa = Math.sin(a);
  return [0, 1, 2].map(i => d[i] * c + (u[i] * ca + v[i] * sa) * s);
}

class Emitter {
  constructor(scene, cfg) {
    this.scene = scene; this.cfg = cfg; this.parts = []; this.acc = 0;
    this.c0 = new THREE.Color(cfg.c0); this.c1 = new THREE.Color(cfg.c1); this.tmp = new THREE.Color();
  }
  spawn(center, ext) {
    if (particleCount >= MAX_PARTICLES) return;
    const k = this.cfg, mat = new THREE.SpriteMaterial({ map: (k.tex === 'star' ? starTexture : k.tex === 'fire' ? fireTexture : k.tex === 'smoke' ? smokeTexture : softTexture)(), transparent: true, depthWrite: false, blending: k.additive ? THREE.AdditiveBlending : THREE.NormalBlending, rotation: k.rot ? rnd(k.rot[0], k.rot[1]) : 0 });
    const sp = new THREE.Sprite(mat); sp.renderOrder = 5;
    const o = k.origin === 'top' ? [center[0] + rnd(-ext[0], ext[0]) * 0.6, center[1] + ext[1], center[2] + rnd(-ext[2], ext[2]) * 0.6]
      : k.origin === 'point' ? [...center] : [center[0] + rnd(-ext[0], ext[0]) * 0.9, center[1] + rnd(-ext[1], ext[1]) * 0.9, center[2] + rnd(-ext[2], ext[2]) * 0.9];
    sp.position.set(...o);
    const d = cone(k.dir, k.spread), sv = rnd(k.speed[0], k.speed[1]);
    this.scene.add(sp); particleCount++;
    this.parts.push({ sp, v: d.map(x => x * sv), age: 0, life: rnd(k.life[0], k.life[1]), ph: Math.random() * 6.283,
      rotV: k.rotSpd ? rnd(k.rotSpd[0], k.rotSpd[1]) : 0, oB: rnd(0.8, 1), wf: rnd(0.75, 1.35) });
  }
  step(dt, center, ext, emit) {
    const k = this.cfg;
    if (emit) { this.acc += k.rate * dt; while (this.acc >= 1) { this.acc -= 1; this.spawn(center, ext); } }
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const q = this.parts[i]; q.age += dt;
      if (q.age >= q.life) { this.scene.remove(q.sp); q.sp.material.dispose(); particleCount--; this.parts.splice(i, 1); continue; }
      const t = q.age / q.life;
      for (let j = 0; j < 3; j++) q.v[j] += k.accel[j] * dt;
      q.sp.position.x += q.v[0] * dt; q.sp.position.y += q.v[1] * dt; q.sp.position.z += q.v[2] * dt;
      if (k.wobble) q.sp.position.x += Math.sin(q.age * k.wobble[1] * q.wf + q.ph) * k.wobble[0] * dt;   // roken virvlar siode
      const s = Math.max(0.001, k.size[0] + (k.size[1] - k.size[0]) * t); q.sp.scale.set(s, s, 1);
      if (k.rotSpd) q.sp.material.rotation += q.rotV * dt;
      let op = Math.max(0, k.alpha[0] + (k.alpha[1] - k.alpha[0]) * t);
      if (k.twinkle) op *= 0.12 + 0.88 * Math.pow(Math.abs(Math.sin(q.age * k.twinkle + q.ph)), 3);      // Roblox-sparkles: blinkar till och fran
      else if (k.flicker) op *= q.oB * (0.78 + 0.22 * Math.sin(q.age * 21 + q.ph));                       // elden fladdrar
      q.sp.material.color.copy(this.tmp.copy(this.c0).lerp(this.c1, t)); q.sp.material.opacity = op;
    }
  }
  dispose() { for (const q of this.parts) { this.scene.remove(q.sp); q.sp.material.dispose(); particleCount--; } this.parts = []; }
}

export function createFx(scene, entries, meshOf, findPart, parentOf) {
  const runners = [], disposers = [];
  let lights = 0;
  // Optimerat: två scratch-objekt som alterneras (Beam behöver två samtidigt) – inga arrayer per frame.
  // OBS: resultatet gäller bara tills nästa live()-anrop – spara undan värden (t.ex. Explosionens center) med slice().
  const _lv = [{ c: [0, 0, 0], e: [0, 0, 0] }, { c: [0, 0, 0], e: [0, 0, 0] }];
  let _lvi = 0;
  const live = part => {          // delens mittpunkt + halva storlek (följer delen om den faller)
    const m = meshOf && meshOf.get(part), s = _lv[_lvi]; _lvi ^= 1;
    const c = s.c;
    if (m) { c[0] = m.position.x; c[1] = m.position.y; c[2] = m.position.z; } else { c[0] = part.x; c[1] = part.y; c[2] = part.z; }
    s.e[0] = part.sx / 2; s.e[1] = part.sy / 2; s.e[2] = part.sz / 2;
    return s;
  };
  const anchorOf = (e) => e.part ? () => live(e.part) : () => { const s = _lv[_lvi]; _lvi ^= 1; const P = e.inst.p.Position || [0, 5, 0]; s.c[0] = P[0]; s.c[1] = P[1]; s.c[2] = P[2]; s.e[0] = 0.2; s.e[1] = 0.2; s.e[2] = 0.2; return s; };
  const _E0 = [0, 0, 0];          // återanvänds av Explosion (ext behöver aldrig ändras)
  // Roblox-ankare: ref kan peka på en Attachment (offset från förälderdelen) eller en Part (mittpunkt)
  const anchorPoint = (id, fallback) => {
    const n = findPart && id ? findPart(id) : null;
    if (!n) return fallback;
    if (n.cls === 'Attachment') {
      const par = parentOf && parentOf(n);
      const b = par ? live(par).c : [0, 0, 0], o = n.p.Position || [0, 0, 0];
      return [b[0] + o[0], b[1] + o[1], b[2] + o[2]];
    }
    return live(n).c.slice();
  };

  for (const e of entries) {
    const n = e.inst, p = n.p, get = anchorOf(e);
    if (!e.part && n.cls !== 'Explosion') continue;        // effekter kräver en del som förälder
    switch (n.cls) {
      case 'ParticleEmitter': {
        // Roblox-default-textur (4-uddig glittrar-stjaerna), additiv nar LightEmission
        const em = new Emitter(scene, { rate: p.Rate, life: p.Lifetime, speed: p.Speed, spread: p.SpreadAngle * Math.PI / 180, dir: FACE_DIR[p.EmitDirection], accel: p.Acceleration, size: p.Size, c0: p.Color, c1: p.ColorEnd, alpha: [1 - p.Transparency[0], 1 - p.Transparency[1]], additive: p.LightEmission, origin: 'volume', tex: 'star' });
        runners.push(dt => { const a = get(); em.step(dt, a.c, a.e, p.Enabled); }); disposers.push(() => em.dispose()); break;
      }
      case 'Fire': {
        // Roblox Fire: lamga-textur, fladdrar, karna (Color) -> tips (SecondaryColor), krymper till 0
        const em = new Emitter(scene, { rate: 14 + p.Size * 4, life: [0.45, 1.0], speed: [p.Heat * 0.22, p.Heat * 0.48], spread: 0.32, dir: [0, 1, 0], accel: [0, 2.4, 0], size: [p.Size * 0.3, 0.04], c0: p.Color, c1: p.SecondaryColor, alpha: [0.95, 0], additive: true, origin: 'top', tex: 'fire', flicker: true });
        runners.push(dt => { const a = get(); em.step(dt, a.c, a.e, p.Enabled); }); disposers.push(() => em.dispose()); break;
      }
      case 'Smoke': {
        // Roblox Smoke: oregelbundna puffar som vaxer, roterar langsamt, virvlar siode och tonar ut
        const em = new Emitter(scene, { rate: 6, life: [2, 3.5], speed: [p.RiseVelocity * 0.45, p.RiseVelocity], spread: 0.3, dir: [0, 1, 0], accel: [0, 0.35, 0], size: [p.Size * 0.4, p.Size * 2.2], c0: p.Color, c1: p.Color, alpha: [p.Opacity, 0], additive: false, origin: 'top', tex: 'smoke', rot: [-3.14, 3.14], rotSpd: [-0.7, 0.7], wobble: [0.45, 1.3] });
        runners.push(dt => { const a = get(); em.step(dt, a.c, a.e, p.Enabled); }); disposers.push(() => em.dispose()); break;
      }
      case 'Sparkles': {
        // Roblox Sparkles: sma stjarn-glittrar i hela volymen som blinkar till och fran med vitt hot-core
        const em = new Emitter(scene, { rate: 14, life: [0.6, 1.3], speed: [0, 1.2], spread: Math.PI, dir: [0, 1, 0], accel: [0, 0.5, 0], size: [0.42, 0], c0: p.SparkleColor, c1: p.SparkleColor, alpha: [1, 0], additive: true, origin: 'volume', tex: 'star', twinkle: 9 });
        runners.push(dt => { const a = get(); em.step(dt, a.c, [a.e[0] + 0.6, a.e[1] + 0.6, a.e[2] + 0.6], p.Enabled); }); disposers.push(() => em.dispose()); break;
      }
      case 'Explosion': {
        const R = p.BlastRadius, em = new Emitter(scene, { rate: 0, life: [0.45, 1.0], speed: [R * 1.2, R * 3.2], spread: Math.PI, dir: [0, 1, 0], accel: [0, -2, 0], size: [Math.max(0.5, R * 0.45), 0.1], c0: p.ExplosionColor, c1: '#3a1500', alpha: [1, 0], additive: true, origin: 'point' });
        const ball = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), new THREE.MeshBasicMaterial({ color: new THREE.Color(p.ExplosionColor), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
        ball.visible = false; scene.add(ball);
        let t = -1, timer = 0.3, center = [0, 0, 0];
        runners.push(dt => {
          timer -= dt;
          if (timer <= 0 && t < 0 && p.Visible) {
            const a = get(); center = a.c.slice(); t = 0;        // kopia: scratchen återanvänds av andra effekter
            for (let i = 0; i < 40 + R * 12; i++) em.spawn(center, [0, 0, 0]);
            timer = p.Repeat > 0 ? p.Repeat : 1e9;
          }
          if (t >= 0) { t += dt; const k = Math.min(1, t / 0.4); ball.visible = k < 1; ball.position.set(...center); ball.scale.setScalar(Math.max(0.01, R * (0.2 + 0.8 * Math.sqrt(k)))); ball.material.opacity = 0.55 * (1 - k); if (k >= 1) t = -1; }
          em.step(dt, center, _E0, false);
        });
        disposers.push(() => { em.dispose(); scene.remove(ball); ball.material.dispose(); ball.geometry.dispose(); }); break;
      }
      case 'Beam': {
        const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color(p.Color), transparent: true, opacity: 1 - p.Transparency, depthWrite: false, blending: p.LightEmission ? THREE.AdditiveBlending : THREE.NormalBlending }));
        scene.add(m);
        runners.push(() => {
          if (!p.Enabled) { m.visible = false; return; }
          const a = anchorPoint(p.Attachment0, get().c.slice());
          const b = anchorPoint(p.Attachment1, null);
          if (!b) { m.visible = false; return; }
          const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = Math.hypot(...d);
          if (L < 0.01) { m.visible = false; return; }
          m.visible = true; m.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2); m.lookAt(b[0], b[1], b[2]); m.scale.set(p.Width, p.Width, L);
        });
        disposers.push(() => { scene.remove(m); m.material.dispose(); m.geometry.dispose(); }); break;
      }
      case 'Trail': {
        // Roblox Trail: band mellan två attachments som foljer dem (fallback: smalt band runt delens centrum)
        const N = 100, geo = new THREE.BufferGeometry(), pos = new Float32Array(N * 18), colr = new Float32Array(N * 18);
        geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(colr, 3)); geo.setDrawRange(0, 0);
        const rib = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); rib.frustumCulled = false; scene.add(rib);
        const pts = [], c0 = new THREE.Color(p.Color), c1 = new THREE.Color(p.ColorEnd), tmp = new THREE.Color(); let acc = 0;
        const W = 0.5 * (p.WidthScale || 1);
        runners.push(dt => {
          acc += dt;
          if (acc > 0.03) { acc = 0; if (p.Enabled) {
            const a0 = anchorPoint(p.Attachment0, null), a1 = anchorPoint(p.Attachment1, null), c = get().c;
            let A, B;
            if (a0 && a1) { A = a0; B = a1; }
            else if (a0) { A = a0; B = [a0[0], a0[1] - W, a0[2]]; }
            else if (a1) { A = a1; B = [a1[0], a1[1] - W, a1[2]]; }
            else { A = [c[0], c[1] + W / 2, c[2]]; B = [c[0], c[1] - W / 2, c[2]]; }
            pts.push({ A, B, age: 0 });
          } }
          for (const q of pts) q.age += dt;
          while (pts.length && (pts[0].age > p.Lifetime || pts.length > N)) pts.shift();
          for (let i = 0; i < pts.length; i++) {
            const q = pts[i], r = pts[i + 1] || q;
            const fq = Math.max(0, 1 - q.age / p.Lifetime), fr = Math.max(0, 1 - r.age / p.Lifetime);
            const tq = tmp.copy(c1).lerp(c0, fq).multiplyScalar(fq), cr = [tq.r, tq.g, tq.b];
            const t2 = tmp.copy(c1).lerp(c0, fr).multiplyScalar(fr), rr = [t2.r, t2.g, t2.b];
            // quad: qA, qB, rA / qB, rB, rA  (två trianglar = 6 hörn)
            const V = [q.A, q.B, r.A, q.B, r.B, r.A], C = [cr, cr, rr, cr, rr, rr];
            for (let k = 0; k < 6; k++) { const o = (i * 6 + k) * 3; pos[o] = V[k][0]; pos[o + 1] = V[k][1]; pos[o + 2] = V[k][2]; colr[o] = C[k][0]; colr[o + 1] = C[k][1]; colr[o + 2] = C[k][2]; }
          }
          geo.setDrawRange(0, pts.length * 6); geo.attributes.position.needsUpdate = true; geo.attributes.color.needsUpdate = true;
        });
        disposers.push(() => { scene.remove(rib); rib.material.dispose(); geo.dispose(); }); break;
      }
      case 'Highlight': {
        const src = meshOf && meshOf.get(e.part); if (!src) break;
        const fill = new THREE.Mesh(src.geometry, new THREE.MeshBasicMaterial({ color: new THREE.Color(p.FillColor), transparent: true, opacity: 1 - p.FillTransparency, depthWrite: false }));
        const edge = new THREE.Mesh(src.geometry, new THREE.MeshBasicMaterial({ color: new THREE.Color(p.OutlineColor), transparent: true, opacity: 1 - p.OutlineTransparency, side: THREE.BackSide, depthWrite: false }));
        scene.add(fill, edge);
        runners.push(() => {
          fill.visible = edge.visible = p.Enabled;
          for (const m of [fill, edge]) { m.position.copy(src.position); m.rotation.copy(src.rotation); }
          fill.scale.set(src.scale.x * 1.004, src.scale.y * 1.004, src.scale.z * 1.004); edge.scale.set(src.scale.x + 0.22, src.scale.y + 0.22, src.scale.z + 0.22);
        });
        disposers.push(() => { scene.remove(fill, edge); fill.material.dispose(); edge.material.dispose(); }); break;
      }
      case 'PointLight': case 'SpotLight': case 'SurfaceLight': {
        if (lights >= MAX_LIGHTS) break; lights++;
        const spot = n.cls !== 'PointLight', dir = FACE_DIR[p.Face || 'Front'] || FACE_DIR.Front;
        const L = spot ? new THREE.SpotLight(new THREE.Color(p.Color), p.Brightness, p.Range, p.Angle * Math.PI / 360, 0.35, 1) : new THREE.PointLight(new THREE.Color(p.Color), p.Brightness, p.Range, 1);
        scene.add(L); if (spot) scene.add(L.target);
        runners.push(() => {
          const a = get(), off = n.cls === 'SurfaceLight' ? [dir[0] * a.e[0], dir[1] * a.e[1], dir[2] * a.e[2]] : [0, 0, 0];
          L.visible = p.Enabled; L.position.set(a.c[0] + off[0], a.c[1] + off[1], a.c[2] + off[2]);
          if (spot) L.target.position.set(a.c[0] + off[0] + dir[0] * 5, a.c[1] + off[1] + dir[1] * 5, a.c[2] + off[2] + dir[2] * 5);
        });
        disposers.push(() => { scene.remove(L); if (spot) scene.remove(L.target); L.dispose && L.dispose(); }); break;
      }
    }
  }
  return {
    update(dt) { dt = Math.min(dt, 0.1); for (const r of runners) r(dt); },
    dispose() { for (const d of disposers) d(); runners.length = 0; disposers.length = 0; },
    lightCount: lights,
  };
}
