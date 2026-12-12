// Dödsanimation som i Roblox: lederna går av och huvud, bål, armar och ben faller ner och studsar på marken.
// breakApart() klonar avatarens delar (delar geometri/material), update() flyttar dem, clear() tar bort dem vid respawn.
// oof() syntetiserar ett kort "oof"-ljud (ingen ljudfil behövs).
export function createRagdoll(THREE, scene, groundAt, gravity) {
  // Stelkroppsfysik: varje kroppsdel är en box med massa och tröghetsmoment. Hörnen testas mot marken och mot de andra delarna,
  // impulser (med friktion) gör att delarna välter och landar PLANT i stället för att hänga med ena änden i luften.
  const V = THREE.Vector3, Q = THREE.Quaternion, pieces = [];
  const MU = 0.75, SUB = 8, ITER = 4;
  const rA = new V(), rB = new V(), vA = new V(), vB = new V(), rel = new V(), t1 = new V(), t2 = new V(), n = new V(), tdir = new V(), pt = new V(), loc = new V(), qi = new Q();
  const isPart = (c, u) => c === u.armL || c === u.armR || c === u.legL || c === u.legR;
  const corners = p => { const out = []; for (let i = 0; i < 8; i++) out.push(new V((i & 1 ? 1 : -1) * p.half.x, (i & 2 ? 1 : -1) * p.half.y, (i & 4 ? 1 : -1) * p.half.z).applyQuaternion(p.q).add(p.pos)); return out; };
  function invIW(p, v, out) { out.copy(v).applyQuaternion(qi.copy(p.q).invert()); out.set(out.x * p.ii.x, out.y * p.ii.y, out.z * p.ii.z); return out.applyQuaternion(p.q); }
  const velAt = (p, r, out) => out.copy(p.w).cross(r).add(p.v);
  function kOf(p, r, d) { t1.copy(r).cross(d); invIW(p, t1, t2); t1.copy(t2).cross(r); return p.invM + d.dot(t1); }
  function applyImp(p, imp, r) { p.v.addScaledVector(imp, p.invM); t1.copy(r).cross(imp); invIW(p, t1, t2); p.w.add(t2); }

  function contact(A, B, point, nrm, depth) {          // nrm pekar från B (eller marken) mot A
    rA.copy(point).sub(A.pos); velAt(A, rA, vA);
    if (B) { rB.copy(point).sub(B.pos); velAt(B, rB, vB); } else vB.set(0, 0, 0);
    rel.copy(vA).sub(vB); const vn = rel.dot(nrm);
    if (vn < 0) {
      let k = kOf(A, rA, nrm); if (B) k += kOf(B, rB, nrm);
      const e = vn < -4 ? 0.18 : 0, j = -(1 + e) * vn / k;
      n.copy(nrm).multiplyScalar(j); applyImp(A, n, rA); if (B) { n.negate(); applyImp(B, n, rB); }
      tdir.copy(rel).addScaledVector(nrm, -vn); const vt = tdir.length();          // friktion (Coulomb)
      if (vt > 1e-4) {
        tdir.divideScalar(vt); let kt = kOf(A, rA, tdir); if (B) kt += kOf(B, rB, tdir);
        const jt = Math.max(-MU * j, Math.min(MU * j, -vt / kt));
        n.copy(tdir).multiplyScalar(jt); applyImp(A, n, rA); if (B) { n.negate(); applyImp(B, n, rB); }
      }
    }
    const c = depth * 0.8;                              // skjut ut ur varandra
    if (B) { const s = A.invM + B.invM; A.pos.addScaledVector(nrm, c * A.invM / s); B.pos.addScaledVector(nrm, -c * B.invM / s); } else A.pos.addScaledVector(nrm, c);
  }
  const UP = new V(0, 1, 0);
  function solve() {
    for (const p of pieces) { const cs = corners(p); for (const c of cs) { const gy = groundAt(c.x, c.y, c.z); if (c.y < gy) contact(p, null, c, UP, gy - c.y); } }
    for (let a = 0; a < pieces.length; a++) for (let b = 0; b < pieces.length; b++) {          // A:s hörn som ligger inuti B
      if (a === b) continue; const A = pieces[a], B = pieces[b]; qi.copy(B.q).invert();
      if (A.pos.distanceToSquared(B.pos) > (A.rad + B.rad) * (A.rad + B.rad)) continue;
      for (const c of corners(A)) {
        loc.copy(c).sub(B.pos).applyQuaternion(qi);
        const dx = B.half.x - Math.abs(loc.x), dy = B.half.y - Math.abs(loc.y), dz = B.half.z - Math.abs(loc.z);
        if (dx <= 1e-4 || dy <= 1e-4 || dz <= 1e-4) continue;
        pt.copy(c); let depth, nl;
        if (dx <= dy && dx <= dz) { depth = dx; nl = new V(Math.sign(loc.x) || 1, 0, 0); } else if (dy <= dz) { depth = dy; nl = new V(0, Math.sign(loc.y) || 1, 0); } else { depth = dz; nl = new V(0, 0, Math.sign(loc.z) || 1); }
        nl.applyQuaternion(B.q); contact(A, B, pt, nl, depth);
      }
    }
  }
  function breakApart(av, vel) {
    clear(); av.updateMatrixWorld(true);
    const u = av.userData, kids = av.children.filter(c => !c.isSprite);
    const torso = kids[0], head = kids[1], extras = kids.filter(c => c.isMesh && c !== torso && c !== head && !isPart(c, u));      // ansiktet följer huvudet
    const sets = [[torso], [head, ...extras], [u.armL], [u.armR], [u.legL], [u.legR]].filter(s => s[0]);
    const avQ = new Q(); av.getWorldQuaternion(avQ);
    const m4 = new THREE.Matrix4(), inv = new THREE.Matrix4();
    for (const set of sets) {
      const wb = new THREE.Box3(); for (const o of set) wb.union(new THREE.Box3().setFromObject(o));
      const ctr = wb.getCenter(new V());
      const holder = new THREE.Group(); holder.position.copy(ctr); holder.quaternion.copy(avQ); scene.add(holder); holder.updateMatrixWorld(true);
      inv.copy(holder.matrixWorld).invert();
      for (const o of set) { const c = o.clone(true); m4.multiplyMatrices(inv, o.matrixWorld); m4.decompose(c.position, c.quaternion, c.scale); holder.add(c); }
      // boxens riktiga mått i delens egna axlar (inte världsaxlarna)
      holder.position.set(0, 0, 0); holder.quaternion.identity(); holder.updateMatrixWorld(true);
      const lb = new THREE.Box3().setFromObject(holder), lc = lb.getCenter(new V()), half = lb.getSize(new V()).multiplyScalar(0.5);
      holder.children.forEach(c => c.position.sub(lc));
      const pos = ctr.clone().add(lc.clone().applyQuaternion(avQ));
      const vol = Math.max(1e-3, half.x * half.y * half.z * 8), m = vol;           // jämn densitet
      const ii = new V(3 / (m * (half.y * half.y + half.z * half.z)), 3 / (m * (half.x * half.x + half.z * half.z)), 3 / (m * (half.x * half.x + half.y * half.y)));
      const jit = () => (Math.random() - 0.5);
      pieces.push({ holder, pos, q: avQ.clone(), half, invM: 1 / m, ii, rad: half.length(),
        v: new V(jit() * 0.4, vel.y, jit() * 0.4), w: new V(jit() * 0.8, jit() * 0.8, jit() * 0.8), still: 0, rest: false });   // faller rakt ner utan kroppens framåtriktade hastighet
      holder.position.copy(pos); holder.quaternion.copy(avQ);
    }
  }
  function update(dt) {
    if (!pieces.length) return; dt = Math.min(dt, 1 / 20); const h = dt / SUB;
    for (let s = 0; s < SUB; s++) {
      for (const p of pieces) {
        if (p.rest) continue;
        p.v.y -= gravity * h; p.v.multiplyScalar(1 - 0.03 * h); p.w.multiplyScalar(1 - 0.35 * h);
        p.pos.addScaledVector(p.v, h);
        const q = p.q, w = p.w, hw = 0.5 * h, qx = q.x, qy = q.y, qz = q.z, qw = q.w;
        q.x += hw * (w.x * qw + w.y * qz - w.z * qy); q.y += hw * (w.y * qw + w.z * qx - w.x * qz); q.z += hw * (w.z * qw + w.x * qy - w.y * qx); q.w += hw * (-w.x * qx - w.y * qy - w.z * qz); q.normalize();
      }
      for (let it = 0; it < ITER; it++) solve();
    }
    for (const p of pieces) {
      if (!p.rest) { if (p.v.lengthSq() < 0.05 && p.w.lengthSq() < 0.15) { p.still += dt; if (p.still > 0.6) { p.rest = true; p.v.set(0, 0, 0); p.w.set(0, 0, 0); } } else p.still = 0; }
      p.holder.position.copy(p.pos); p.holder.quaternion.copy(p.q);
    }
  }
  function clear() { for (const p of pieces) scene.remove(p.holder); pieces.length = 0; }
  return { breakApart, update, clear, active: () => pieces.length > 0 };
}

// "Oof": kort fallande röstliknande ton + lite brus, genom AudioContext. volume 0..1
export function oof(volume = 1) {
  try {
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC || volume <= 0) return;
    const ctx = window.__audioCtx || (window.__audioCtx = new AC()); if (ctx.state === 'suspended') ctx.resume();
    const t = ctx.currentTime, out = ctx.createGain(); out.gain.value = 0.55 * volume; out.connect(ctx.destination);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(1500, t); lp.frequency.exponentialRampToValueAtTime(380, t + 0.3); lp.connect(out);
    const f2 = ctx.createBiquadFilter(); f2.type = 'bandpass'; f2.frequency.value = 700; f2.Q.value = 4; f2.connect(lp);
    const env = ctx.createGain(); env.gain.setValueAtTime(0.0001, t); env.gain.exponentialRampToValueAtTime(1, t + 0.02); env.gain.exponentialRampToValueAtTime(0.0001, t + 0.34); env.connect(f2);
    for (const [type, f0, f1] of [['sawtooth', 235, 105], ['square', 118, 52]]) {
      const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + 0.3); o.connect(env); o.start(t); o.stop(t + 0.36);
    }
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.06), ctx.sampleRate), d = buf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
    const n = ctx.createBufferSource(); n.buffer = buf; const ng = ctx.createGain(); ng.gain.value = 0.35; n.connect(ng); ng.connect(f2); n.start(t);
  } catch (e) { }
}
