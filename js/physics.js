// Fysik: rörelse, hopp, tyngdkraft, kollision mot byggnader, spelare och lemmar.
// Allt styrs av config.php. Fristående fil (får lem-hjälpare från main.js).
const THREE = window.THREE;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

const _d1 = new THREE.Vector3(), _d2 = new THREE.Vector3(), _r = new THREE.Vector3();
const _c1 = new THREE.Vector3(), _c2 = new THREE.Vector3();
function segDistSq(p1, q1, p2, q2) { // kortaste avstånd² mellan två linjesegment
  _d1.subVectors(q1, p1); _d2.subVectors(q2, p2); _r.subVectors(p1, p2);
  const a = _d1.dot(_d1), e = _d2.dot(_d2), f = _d2.dot(_r);
  let s = 0, t = 0;
  if (a <= 1e-8 && e <= 1e-8) return p1.distanceToSquared(p2);
  if (a <= 1e-8) t = clamp(f / e, 0, 1);
  else {
    const c = _d1.dot(_r);
    if (e <= 1e-8) s = clamp(-c / a, 0, 1);
    else {
      const b = _d1.dot(_d2), den = a * e - b * b;
      if (den !== 0) s = clamp((b * f - c * e) / den, 0, 1);
      t = (b * s + f) / e;
      if (t < 0) { t = 0; s = clamp(-c / a, 0, 1); }
      else if (t > 1) { t = 1; s = clamp((b - c) / a, 0, 1); }
    }
  }
  _c1.copy(p1).addScaledVector(_d1, s); _c2.copy(p2).addScaledVector(_d2, t);
  return _c1.distanceToSquared(_c2);
}

// ---- Kollisionsgrupper (som Roblox PhysicsService). Allt ligger i "Default" från början.
// RegisterCollisionGroup(name) skapar en grupp, CollisionGroupSetCollidable(a, b, on) styrar matrisen.
const CG = {
  names: new Set(['Default']),
  pair: new Map(),                       // 'a|b' (sorterat) -> bool. Saknas nyckel = kolliderar (som Roblox)
  playerGroup: 'Default',                // karaktärernas grupp
  version: 0,                            // ökas när matrisen ändras (ogiltigförklarar per-kollider-cachen)
  key: (a, b) => (a < b ? a + '|' + b : b + '|' + a),
  register(name) {
    name = String(name || '').slice(0, 100);
    if (!name) throw new Error('Collision group name cannot be empty');
    if (CG.names.has(name)) throw new Error(`Collision group "${name}" is already registered`);
    CG.names.add(name); CG.version++; return name;
  },
  collidable(a, b) {
    if (a === undefined || b === undefined) return true;
    if (!CG.names.has(a) || !CG.names.has(b)) return true;   // oregistrerade grupper: Default-beteende
    const v = CG.pair.get(CG.key(a, b)); return v === undefined ? true : v;
  },
  setCollidable(a, b, on) { CG.pair.set(CG.key(a, b), !!on); CG.version++; },
  isCollidable(a, b) { return CG.collidable(a, b); },
};

export function createPhysics(cfg, colliders, characters) {
  const P = cfg.player, K = cfg.collision, S = cfg.character.scale;
  const R = P.radius * S, H = P.height * S, STEP = P.stepHeight * S, GRIP = R * P.edgeGrip;
  const body = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, speed: 0, grounded: true, jumps: 0, coyote: 0, buffer: 0 };
  body.py = 0;                             // y i början av steget (används för "kommer uppifrån"-kollen)

  // Spatial grid: möjliggör stora kartor (tusentals delar) utan att loopen blir långsam.
  // Optimerat: ingen array-allokering per anrop (en återanvänd scratch-lista + stämpel för dedupe),
  // vattenkolliderrna precachas och collision group-kollen cachas per kollider (ogiltigförklaras när
  // matrisen ändras – se CG.version).
  const CELL = 16, grid = new Map();
  let gridLen = -1, gridDirty = true, nearStamp = 0, nearOut = [];
  let waterCols = [];
  // numerisk cellnyckel: ingen strängallokering per cell per near()-anrop (strängar i Map = GC-lag)
  const cKey = (cx, cz) => (cx + 1024) * 4096 + (cz + 1024);
  function rebuildGrid() {
    grid.clear(); gridLen = colliders.length; gridDirty = false;
    waterCols = [];
    for (const c of colliders) {
      if (c.water !== undefined) waterCols.push(c);
      const x0 = Math.floor(c.minX / CELL), x1 = Math.floor(c.maxX / CELL), z0 = Math.floor(c.minZ / CELL), z1 = Math.floor(c.maxZ / CELL);
      for (let cx = x0; cx <= x1; cx++) for (let cz = z0; cz <= z1; cz++) {
        const k = cKey(cx, cz); let a = grid.get(k); if (!a) grid.set(k, a = []); a.push(c);
      }
    }
  }
  const sqrt2 = (a, b) => Math.sqrt(a * a + b * b);   // Math.hypot utan vararg-dukning (heta vaegar)

  function near(x, z, rad) {              // kolliderare nära (x, z) inom rad (återanvänder samma lista –
    // Bygg om BARA när kolliderlistan ändrats (längd eller invalidate()) – ALDRIG periodiskt:
    // den gamla koden byggde om hela gridet var 64:e anrop (= var några frames) = 35 % av all CPU.
    if (gridDirty || gridLen !== colliders.length) rebuildGrid();   //  anropa inte near igen förrän loopen är klar)
    nearOut.length = 0;
    const st = ++nearStamp;
    const x0 = Math.floor((x - rad) / CELL), x1 = Math.floor((x + rad) / CELL), z0 = Math.floor((z - rad) / CELL), z1 = Math.floor((z + rad) / CELL);
    for (let cx = x0; cx <= x1; cx++) for (let cz = z0; cz <= z1; cz++) {
      const a = grid.get(cKey(cx, cz)); if (!a) continue;
      for (let i = 0; i < a.length; i++) { const c = a[i]; if (c._ns !== st) { c._ns = st; nearOut.push(c); } }
    }
    return nearOut;
  }
  const cgOk = c => {                                    // cachad koll: bara strängjämförelser när matrisen ändrats
    if (c._cgV !== CG.version) { c._cgV = CG.version; c._cgOk = CG.collidable(CG.playerGroup, c.group || 'Default'); }
    return c._cgOk;
  };

  const FLOOR = cfg.world && cfg.world.floor === null ? -1e9 : 0; // null = inget golv (fall ner i tomrummet)
  function spawn(x, z, y = 0) { Object.assign(body, { x, y, z, vx: 0, vy: 0, vz: 0, grounded: true, jumps: 0 }); }

  // Runda former (bollar/cylindrar). Allt är lokalt – ingen teleportering åt sidan:
  //  boll: ytan är en jämn kurva, så man lyfts upp på den som på terräng (man kan gå på kullar i vilken lutning som helst)
  //  cylinder: platt topp; är kanten högre än ett trappsteg skjuts man ut några decimeter radiellt
  function resolveRound(b, dt) {
    const e = b.ell, ox = body.x - e.cx, oz = body.z - e.cz;
    if (b.bottom !== undefined && body.y + H <= b.bottom + 0.01) return;      // går under en svävande form
    const top = e.flat ? e.top : b.hf(body.x, body.z);                        // ytans höjd där spelaren står
    // "Kommer uppifrån" = vi var på/över ytan redan i FÖREGÅende läge (samma position => man går på kullen,
    // oavsett lutning eller frame-tid) eller ytan inte stigit mer än ett trappsteg + förflyttningen denna frame.
    // Då får man lyftas upp på ytan. Hoppar man UNDER en form (t.ex. ett träd) lyfts man aldrig upp –
    // då skjuts man ut åt sidan, exakt som Roblox.
    const rise = sqrt2(body.vx, body.vz) * dt;                           // horisontell förflyttning denna frame
    const topOld = e.flat ? top : b.hf(body.px, body.pz);                     // ytans höjd där man VAR
    const fromAbove = body.vy <= 0 &&
      ((topOld > -1e8 && body.py >= topOld - 0.05) ||
       body.py >= top - ((body.grounded ? STEP + 0.02 : 0.15) + rise));
    if (e.flat) {
      const A = e.a + R, C = e.c + R, k = sqrt2(ox / A, oz / C);
      if (k >= 1 || body.y >= top - 0.01) return;
      if (fromAbove) { body.y = top; if (body.vy < 0) body.vy = 0; return; }    // föll ovanifrån: landa på toppen
      if (body.grounded && top - body.y <= STEP + 0.01 + rise) return;      // låg kant = trappsteg (lyfts i vertikala steget)
      pushOut(e, ox, oz, k, rise); return;                                    // in i sidan: glid + gradvis utskjutning (aldrig teleport)
    }
    if (!(top > -1e8) || body.y >= top - 0.01) return;
    if (!e.flat) {                                    // boll: hoppa/gå UNDER den utan att bli påverkad
      const dxn = (body.x - e.cx) / e.a, dzn = (body.z - e.cz) / e.c, r2 = dxn * dxn + dzn * dzn;
      if (r2 < 1) {
        const und = (b.top + b.bottom) / 2 - (b.top - b.bottom) / 2 * Math.sqrt(1 - r2);
        if (body.y + H <= und + 0.01) return;         // hela kroppen under den kruvade undersidan
      }
    }
    if (fromAbove && top - body.y <= H) { body.y = top; if (body.vy < 0) body.vy = 0; return; }   // landar på ytan uppifrån
    // GÅ/HOPPA längs kullens yta: var man på/över ytan i förra läget (eller står på marken och ytan
    // bara stigit ett trappsteg) => lyfts upp på ytan. Hopp uppför/längs kullen fortsätter obehindrat.
    const along = (topOld > -1e8 && body.py >= topOld - 0.05) || (body.grounded && top - body.y <= STEP + rise);
    if (along && top - body.y <= H) { body.y = top; if (body.vy < 0) body.vy = 0; return; }
    const nxn = ox / (e.a * e.a), nzn = oz / (e.c * e.c), nl = sqrt2(nxn, nzn) || 1, ux = nxn / nl, uz = nzn / nl;   // för brant/högt: glid längs ytan
    const into = body.vx * ux + body.vz * uz;
    if (into < 0) { body.vx -= into * ux; body.vz -= into * uz; }
    // hoppat in från sidan i en rund form: glid + gradvis utskjutning åt kanten (max ~0.4 studs/frame) – ALDRIG teleport
    const k2 = sqrt2(ox / e.a, oz / e.c);
    if (k2 > 1e-6 && k2 < 1) { pushOut(e, ox, oz, k2, rise); return; }
    const rem = Math.min(R, 0.5); body.x += ux * rem * 0.25; body.z += uz * rem * 0.25;
  }

  // Skjut ut spelaren mot kanten av en rund form GRADVIS (max ~0.4 studs/frame + förflyttningen) –
  // aldrig ett stort hopp: det kändes som en teleport bakåt när man hoppade in i kullar.
  function pushOut(e, ox, oz, k, rise) {
    const tx = e.cx + ox / k * 1.002, tz = e.cz + oz / k * 1.002;
    const d = sqrt2(tx - body.x, tz - body.z);
    const st = Math.min(d, 0.4 + rise);
    if (d > 1e-6) { body.x += (tx - body.x) / d * st; body.z += (tz - body.z) / d * st; }
  }

  // Skjut ut spelaren ur byggnader (ingen "fastna", man glider längs väggen)
  function resolveWorld(dt = 1 / 60) {
    for (const b of near(body.x, body.z, R + 2)) {
      if (!cgOk(b)) continue;
      if (b.ell) { resolveRound(b, dt); continue; }
      const nx = clamp(body.x, b.minX, b.maxX), nz = clamp(body.z, b.minZ, b.maxZ);
      const top = b.hf ? b.hf(nx, nz) : b.top;                    // ramper/terräng: ytans höjd där vi är
      if (body.y >= top - 0.01) continue;                         // står på/över ytan
      if (b.bottom !== undefined && body.y + H <= b.bottom + 0.01) continue; // huvudet under undersidan
      if (body.grounded && top - body.y <= STEP) continue;        // låg kant = trappsteg
      const dx = body.x - nx, dz = body.z - nz, d2 = dx * dx + dz * dz;
      if (d2 >= R * R) continue;
      if (d2 > 1e-8) { const k = (R - Math.sqrt(d2)) / Math.sqrt(d2); body.x += dx * k; body.z += dz * k; }
      else { // mitten ligger inuti: skjut ut åt närmaste sida
        const l = body.x - b.minX, r = b.maxX - body.x, f = body.z - b.minZ, bk = b.maxZ - body.z;
        const m = Math.min(l, r, f, bk);
        if (m === l) body.x = b.minX - R; else if (m === r) body.x = b.maxX + R;
        else if (m === f) body.z = b.minZ - R; else body.z = b.maxZ + R;
      }
    }
  }

  // Spelare mot spelare som Roblox: kapslar som kolliderar sidledes, och man kan stå/hoppa på huvudet.
  function playerTop(o) { return o.position.y + H * 0.95; }   // andra spelarens huvudtopp
  function resolvePlayers(others) {
    if (!CG.collidable(CG.playerGroup, CG.playerGroup)) return;
    const min = R * 2;
    for (const o of others) {
      const dx = body.x - o.position.x, dz = body.z - o.position.z, d2 = dx * dx + dz * dz;
      if (d2 > 1e-4 && d2 < min * min) {
        const overlap = Math.min(body.y + H, o.position.y + H) - Math.max(body.y, o.position.y);
        if (overlap > 0.5 && body.y < playerTop(o) - 0.35) {     // verklig vertikal överlapp (landar/står på huvudet = ingen knuff)
          const d = Math.sqrt(d2), push = (min - d) * K.playerPush;
          body.x += dx / d * push; body.z += dz / d * push;
        }
      }
    }
  }

  // Vatten: Terrain med WaterLevel > 0 – vattnet finns där marken ligger under vattennivån.
  // (söker bara i de precachade vattenkolliderarna – brukar vara 0–1 st, inte hela kartan)
  // Returnerar ett DELAT resultatobjekt (ingen allokering per anrop) – läs fälten direkt.
  const waterBest = { y: 0, color: null, tr: 0 };
  function waterAt(x, z) {
    let best = null;
    for (const c of waterCols) {
      if (x < c.minX || x > c.maxX || z < c.minZ || z > c.maxZ) continue;
      if (c.hf(x, z) < c.water && (!best || c.water > best.y)) {
        waterBest.y = c.water; waterBest.color = c.waterColor; waterBest.tr = c.waterTr; best = waterBest;
      }
    }
    return best;
  }

  // inp = { dx, dz, sprint, jumpPressed, jumpHeld }  (dx/dz = önskad riktning, normaliserad)
  function step(dt, inp, others) {
    const b = body;
    b.py = b.y;                                                            // y i början av steget ("kommer uppifrån"-koll)
    b.px = b.x; b.pz = b.z;                                                // x/z i början av steget (ytan där man VAR)
    const wat = waterAt(b.x, b.z);
    b.water = wat; b.swim = !!wat && b.y + H * 0.45 < wat.y;

    // --- hoppstyrning (buffer + coyote + flerhopp) ---
    b.coyote = b.grounded ? P.coyoteTime : Math.max(0, b.coyote - dt);
    b.buffer = inp.jumpPressed ? P.jumpBuffer : Math.max(0, b.buffer - dt);
    const groundJump = !b.swim && (b.buffer > 0 || (P.holdToJump && inp.jumpHeld)) && (b.grounded || b.coyote > 0);
    const airJump = !b.swim && !groundJump && b.buffer > 0 && !b.grounded && b.coyote <= 0 && b.jumps < P.maxJumps;
    if (groundJump || airJump) {
      b.vy = P.jumpPower; b.buffer = 0; b.coyote = 0; b.grounded = false;
      b.jumps = groundJump ? 1 : b.jumps + 1;
    }

    // --- horisontell hastighet ---
    const speed = P.walkSpeed * (b.swim ? 0.6 : 1) * (inp.sprint && P.sprintEnabled ? P.sprintMultiplier : 1);
    const tvx = inp.dx * speed, tvz = inp.dz * speed;
    if (P.acceleration <= 0 && (b.grounded || P.airControl >= 1)) { b.vx = tvx; b.vz = tvz; }
    else {
      const maxStep = (P.acceleration > 0 ? P.acceleration : 1e9) * (b.grounded ? 1 : P.airControl) * dt;
      const ex = tvx - b.vx, ez = tvz - b.vz, len = sqrt2(ex, ez);
      if (len <= maxStep) { b.vx = tvx; b.vz = tvz; } else { b.vx += ex / len * maxStep; b.vz += ez / len * maxStep; }
    }
    b.x += b.vx * dt; b.z += b.vz * dt;

    const dist = sqrt2(b.x, b.z);
    if (dist > P.worldRadius) { const k = P.worldRadius / dist; b.x *= k; b.z *= k; }
    if (K.world) resolveWorld(dt);
    if (K.players && others.length) resolvePlayers(others);

    // --- vertikalt: tyngdkraft + landa på marken/tak ---
    const oldY = b.py, rise = sqrt2(b.vx, b.vz) * dt;
    const up = b.grounded ? STEP + rise : 0.01;                            // ytan får stiga med förflyttningen (branta kullar, lag)
    if (b.swim) {          // simma: flyta vid ytan, Space = upp
      const eq = b.water.y - H * 0.65;
      const tvy = inp.jumpHeld ? 12 : clamp((eq - b.y) * 3, -6, 6);
      b.vy += clamp(tvy - b.vy, -40 * dt, 40 * dt);
      if (inp.jumpPressed && b.y > eq - 0.4) b.vy = P.jumpPower * 0.9;   // hoppa upp ur vattnet från ytan
    } else b.vy = Math.max(-P.maxFallSpeed, b.vy - P.gravity * dt);
    b.y += b.vy * dt;
    let support = FLOOR;
    const wasGrounded = b.grounded;
    if (K.world) for (const c of near(b.x, b.z, GRIP + 2)) {
      if (!cgOk(c)) continue;
      if (!(b.x > c.minX - GRIP && b.x < c.maxX + GRIP && b.z > c.minZ - GRIP && b.z < c.maxZ + GRIP)) continue;
      const h = c.hf ? c.hf(clamp(b.x, c.minX, c.maxX), clamp(b.z, c.minZ, c.maxZ)) : c.top;
      if (h > support && h <= oldY + up) support = h;
    }
    // stå/hoppa på andra spelares huvuden (som Roblox)
    if (K.standOnPlayers !== false && others && others.length && CG.collidable(CG.playerGroup, CG.playerGroup)) {
      const pr = R + 0.45;
      for (const o of others) {
        const dx = b.x - o.position.x, dz = b.z - o.position.z;
        if (dx * dx + dz * dz > pr * pr) continue;
        const ot = playerTop(o);
        if (ot > support && ot <= oldY + up && b.y >= ot - STEP - 0.05) support = ot;
      }
    }
    // tak: slå huvudet i undersidan av en svävande part (sfärer: den riktiga undersidan, inte lådans)
    if (K.world && b.vy > 0) for (const c of near(b.x, b.z, R + 2)) {
      if (!cgOk(c) || c.bottom === undefined) continue;
      let cb = c.bottom;
      if (c.ell && !c.ell.flat) {                 // boll: undersidan är kruvad
        const dx = (b.x - c.ell.cx) / c.ell.a, dz = (b.z - c.ell.cz) / c.ell.c, r2 = dx * dx + dz * dz;
        if (r2 >= 1) continue;
        cb = (c.top + c.bottom) / 2 - (c.top - c.bottom) / 2 * Math.sqrt(1 - r2);
      }
      if (oldY + H <= cb + 1e-3 && b.y + H > cb &&
          b.x > c.minX - R * 0.5 && b.x < c.maxX + R * 0.5 && b.z > c.minZ - R * 0.5 && b.z < c.maxZ + R * 0.5) { b.y = cb - H; b.vy = 0; }
    }
    if (b.y <= support + 1e-4 && b.vy <= 0) { b.y = support; b.vy = 0; b.grounded = true; b.jumps = 0; }
    else if (wasGrounded && b.vy <= 0 && support > -1e8 && b.y - support <= STEP * 0.6) { b.y = support; b.vy = 0; b.grounded = true; b.jumps = 0; } // följ ramper nedåt
    else b.grounded = false;

    b.speed = sqrt2(b.vx, b.vz);
  }

  // Armar/ben mot andra spelares armar/ben. Kör efter att avataren placerats.
  const REACH2 = Math.pow(8 * S, 2);
  function resolveLimbs(meAvatar, others) {
    if (!K.limbs || !others.length) return;
    if (!CG.collidable(CG.playerGroup, CG.playerGroup)) return;
    let mine = null;
    const lr2 = K.limbRadius * K.limbRadius * S * S;
    for (const o of others) {
      let dx = body.x - o.position.x, dz = body.z - o.position.z;
      if (dx * dx + dz * dz > REACH2) continue;                   // för långt bort: hoppa över
      mine = mine || characters.limbSegments(meAvatar);
      const theirs = characters.limbSegments(o);
      let hit = false;
      for (let i = 0; i < 4 && !hit; i++) for (let j = 0; j < 4; j++) {
        if (segDistSq(mine[i][0], mine[i][1], theirs[j][0], theirs[j][1]) < lr2) { hit = true; break; }
      }
      if (hit) {
        let d = sqrt2(dx, dz);
        if (d < 0.001) { dx = 1; dz = 0; d = 1; }
        const push = Math.min(K.limbPush, K.limbPush / d);
        body.x += dx / d * push; body.z += dz / d * push;
      }
    }
  }

  // invalidate(): kalla när en kolliderare flyttats/ändrats på plats (Object.assign) så gridet
  // inte härdar gamla celler. push/splice i listan upptäcks automatiskt via längd-kollen.
  return { body, spawn, step, resolveLimbs, waterAt, invalidate: () => { gridDirty = true; }, groups: CG };
}
