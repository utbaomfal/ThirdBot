// Startpunkt: scen, värld, input, kamera och huvudloop. Inställningar kommer från config.php.
const THREE = window.THREE;
const CFG = window.GAME_CONFIG;
const V = new URL(import.meta.url).search; // versionsnummer så att ändrade filer alltid laddas om
// Felruta: visar JavaScript-fel direkt på skärmen (annars blir allt bara blått)
function showError(msg) {
  let d = document.getElementById('err-box');
  if (!d) { d = document.createElement('pre'); d.id = 'err-box'; Object.assign(d.style, { position: 'fixed', left: '8px', bottom: '8px', right: '8px', maxHeight: '40vh', overflow: 'auto', margin: 0, background: 'rgba(120,0,0,.92)', color: '#fff', font: '12px monospace', padding: '10px', zIndex: 99, whiteSpace: 'pre-wrap' }); document.body.appendChild(d); }
  d.textContent += msg + '\n';
}
addEventListener('error', e => showError('Fel: ' + e.message + ' (' + (e.filename || '').split('/').pop() + ':' + e.lineno + ')'));
addEventListener('unhandledrejection', e => showError('Fel: ' + (e.reason && (e.reason.stack || e.reason.message) || e.reason)));
const [{ createCharacters, mat, angleLerp, createChat }, { createPhysics }, { createNetwork }, { RIG }, { applyEquipped }] = await Promise.all([
  import('./character.js' + V), import('./physics.js' + V), import('./network.js' + V), import('./rig.js' + V), import('./avataritems.js' + V)
]);

const MAP = window.GAME_MAP || null;   // karta byggd i Studio (annars den vanliga sandboxen)
const { buildWorld, sanitizeMap, renderGui, createWorldGuis, camFromThree, tickViewports, findNode, collectWorld, collectFxFromTree, decorateAll, makePartMesh, updatePartMesh, refreshDecor, colliderOf, walk, isPartCls, newInstance, ROOT_KEYS } = await import('./mapkit.js' + V);
const { createSounds } = await import('./sounds.js' + V);
const { createRagdoll, oof } = await import('./ragdoll.js' + V);
const { createGameMenu } = await import('./gamemenu.js' + V);
const { createFx } = await import('./fx.js' + V);
const { createHumanoid, createHealthUI } = await import('./humanoid.js' + V);
const { createStats } = await import('./stats.js' + V);
const MAPDATA = MAP ? sanitizeMap(MAP) : null;
const P = CFG.player, CAM = CFG.camera, W = CFG.world, G = CFG.graphics;
if (MAPDATA) {
  Object.assign(W, { size: MAPDATA.baseplate.size, groundColor: MAPDATA.baseplate.color, skyColor: MAPDATA.sky, floor: MAPDATA.baseplate.enabled ? 0 : null,
    fogNear: Math.max(W.fogNear, 300), fogFar: Math.max(W.fogFar, 900) });
  P.worldRadius = 2500;
}

// ---------- Scen ----------
const scene = new THREE.Scene();
scene.background = new THREE.Color(W.skyColor);
scene.fog = new THREE.Fog(W.skyColor, W.fogNear, W.fogFar);
const camera = new THREE.PerspectiveCamera(CAM.fov, innerWidth / innerHeight, 0.1, 1000);
const renderer = new THREE.WebGLRenderer({ antialias: G.antialias, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, G.pixelRatioMax));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = G.shadows;
document.body.appendChild(renderer.domElement);

scene.add(new THREE.HemisphereLight(0xffffff, 0x667788, 0.85));
const sun = new THREE.DirectionalLight(0xffffff, 0.75);
sun.castShadow = G.shadows;
Object.assign(sun.shadow.camera, { left: -G.shadowDistance, right: G.shadowDistance, top: G.shadowDistance, bottom: -G.shadowDistance, far: 400 });
sun.shadow.mapSize.set(G.shadowMapSize, G.shadowMapSize);
scene.add(sun, sun.target);

// ---------- Värld ----------
const colliders = [];
let mapRuntime = null;
if (!MAPDATA || MAPDATA.baseplate.enabled) {
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(W.size, W.size), mat(W.groundColor));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true;
  ground.matrixAutoUpdate = false; ground.updateMatrix();
  scene.add(ground);
  if (W.showGrid) {
    const grid = new THREE.GridHelper(W.size, W.size / 4, W.gridColor, W.gridColor);
    grid.position.y = 0.02; grid.matrixAutoUpdate = false; grid.updateMatrix();
    scene.add(grid);
  }
}
let fx = null, worldGuis = null, sounds = null;
const _sg = [0, 0, 0];
function occluded(a, b, part) {          // skymmer något solitt kameran från punkten b? (för AlwaysOnTop = av)
  const own = mapRuntime && mapRuntime.collOf.get(part);
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
  // Optimerat: segmentets AABBräknas en gång, kolliderare långt bort rejekteras med 4 jämförelser,
  // slab-testet är omskrivet utan array-allokering (gamla koden skapade 3 arrayer PER kolliderare
  // PER BillboardGui PER frame => GC-lag).
  const nx0 = Math.min(a[0], b[0]), nx1 = Math.max(a[0], b[0]);
  const ny0 = Math.min(a[1], b[1]) - 0.05, ny1 = Math.max(a[1], b[1]) + 0.05;
  const nz0 = Math.min(a[2], b[2]), nz1 = Math.max(a[2], b[2]);
  for (const c of colliders) {
    if (c === own) continue;
    if (c.maxX < nx0 || c.minX > nx1 || c.maxZ < nz0 || c.minZ > nz1) continue;      // xz-snabbtest
    if (c.bottom !== undefined && (c.top < ny0 || c.bottom > ny1)) continue;         // y-snabbtest (boxar)
    if (c.hf) {                                              // terräng / ramp: sampla längs strålen
      for (let i = 1; i < 16; i++) { const f = i / 16, x = a[0] + dx * f, z = a[2] + dz * f; if (x > c.minX && x < c.maxX && z > c.minZ && z < c.maxZ && a[1] + dy * f < c.hf(x, z) - 0.05) return true; }
      continue;
    }
    let t0 = 0, t1 = 0.97, u, w, s;                          // slab-test, stoppar strax före målet (alokningsfritt)
    u = (c.minX - a[0]) / dx; w = (c.maxX - a[0]) / dx;
    if (u > w) { s = u; u = w; w = s; } if (u > t0) t0 = u; if (w < t1) t1 = w; if (t0 > t1) continue;
    u = (c.bottom - a[1]) / dy; w = (c.top - a[1]) / dy;
    if (u > w) { s = u; u = w; w = s; } if (u > t0) t0 = u; if (w < t1) t1 = w; if (t0 > t1) continue;
    u = (c.minZ - a[2]) / dz; w = (c.maxZ - a[2]) / dz;
    if (u > w) { s = u; u = w; w = s; } if (u > t0) t0 = u; if (w < t1) t1 = w; if (t0 <= t1) return true;
  }
  return false;
}
// GUI som skriptet lagt på karaktären (t.ex. BillboardGui i Head): ritas över din egen avatar OCH över alla andra spelares avatarer
let charGuis = null, charKey = '';
const charPseudo = new Map();             // 'me' / remote-id -> pseudo-del som följer huvudet
function charGuiNodes() { const out = []; if (rbx && rbx.charNode) walk(rbx.charNode.c, n => { if (n.cls === 'BillboardGui') out.push(n); }); return out; }
let cgT = 0;                                     // optimering: nyckelskanningen (walk + strängar) throttlas till 150 ms
function syncCharGuis(force) {
  const nowMs = performance.now();
  if (force || nowMs - cgT >= 150) {
    cgT = nowMs;
    const list = charGuiNodes(), ids = ['me', ...(net ? [...net.remotes.keys()] : [])];
    const key = list.map(n => n.id).join(',') + '|' + ids.join(',');
    if (key !== charKey || force) {
      charKey = key; if (charGuis) charGuis.dispose(); charGuis = null; charPseudo.clear();
      const entries = [];
      for (const id of ids) { const part = { x: 0, y: 0, z: 0, sx: 2, sy: 1, sz: 1 }; charPseudo.set(id, part); for (const inst of list) entries.push({ inst, part }); }
      if (entries.length) charGuis = createWorldGuis(worldLayer, entries, null, { interactive: false, occluded });
    }
  }
  if (!charGuis) return;
  charPseudo.get('me').x = body.x; charPseudo.get('me').y = body.y + 4.5 * SC; charPseudo.get('me').z = body.z;
  for (const [id, o] of net.remotes) { const q = charPseudo.get(id); if (q) { q.x = o.avatar.position.x; q.y = o.avatar.position.y + 4.5 * SC; q.z = o.avatar.position.z; } }
  charGuis.update(camFromThree(camera, _camDir), innerWidth, innerHeight);
}
function rebuildWorldGuis() {
  if (worldGuis) worldGuis.dispose();
  worldGuis = null; if (!mapRuntime) return;
  const wg = collectWorld(MAPDATA).guis;
  if (wg.length) worldGuis = createWorldGuis(worldLayer, wg, mapRuntime.meshOf, { interactive: true, onEvent: onGuiEvent, occluded });
}
let charIdx = null;                                  // id -> { n, par } foer karaktaerstraedet (lat byggt, ogiltigfoeres vid fx-rebuild)
function charIndex() {
  if (charIdx) return charIdx;
  charIdx = new Map();
  if (rbx && rbx.charNode) { const go = (n, par) => { charIdx.set(n.id, { n, par }); for (const k of n.c) go(k, n); }; go(rbx.charNode, null); }
  return charIdx;
}
function rebuildFx() {
  if (fx) fx.dispose();
  charIdx = null;                                    // indexet byggs om latast vid naesta uppslag
  const entries = collectWorld(MAPDATA).fx;
  if (rbx && rbx.charNode) collectFxFromTree(rbx.charNode, entries);   // fx som scripts skapat pa karaktaeren (t.ex. Trail/Attachment under Torso)
  fx = createFx(scene, entries, mapRuntime.meshOf,
    id => (findNode(MAPDATA, id) || {}).n || (charIndex().get(id) || {}).n,          // findPart: kartan ELLER karaktaeren
    n => (charIndex().get(n.id) || {}).par || (findNode(MAPDATA, n.id) || {}).p);    // parentOf (foer Attachment-ankare)
}
let rbx = null, guiLayer = null, worldLayer = null;
const onGuiEvent = (n, t, e) => { if (rbx) rbx.onGuiEvent(n, t, e); };
let hasScripts = false;
if (MAPDATA) { for (const k of ROOT_KEYS) walk(MAPDATA[k] || [], n => { if ((n.cls === 'LocalScript' || n.cls === 'Script') && !n.p.Disabled) hasScripts = true; }); }
if (/[?&]embed=/.test(location.search)) hasScripts = true;   // Studio-testläge: skript-motorn behövs för Explorer (karaktär, Players …)
// Utvecklare i det här spelet: spelets ägare eller skaparkontot (uid 1000000001). Ger utvecklar-konsolens kommandorad.
const IS_DEV = !!(window.GAME_CONFIG && (window.GAME_CONFIG.isOwner || (+((window.GAME_CONFIG.account || {}).userId) === 1000000001)));
if (IS_DEV && MAPDATA) hasScripts = true;                    // skriptmotorn startas även utan skript så kommandoraden funkar
if (MAPDATA && (MAPDATA.startergui.length || hasScripts)) {   // StarterGui: UI som visas för alla spelare
  guiLayer = document.createElement('div');
  Object.assign(guiLayer.style, { position: 'fixed', inset: '0', zIndex: 10, pointerEvents: 'none', overflow: 'hidden' });
  document.body.appendChild(guiLayer);
  renderGui(guiLayer, MAPDATA.startergui, { interactive: true, onEvent: onGuiEvent });
}
if (MAPDATA) {
  mapRuntime = buildWorld(scene, MAPDATA);
  colliders.push(...mapRuntime.colliders);
  rebuildFx();
  worldLayer = document.createElement('div');
  Object.assign(worldLayer.style, { position: 'fixed', inset: '0', zIndex: 9, pointerEvents: 'none', overflow: 'hidden' });
  document.body.appendChild(worldLayer);
  rebuildWorldGuis();
  sounds = createSounds(MAPDATA, isPartCls, walk); window.__sound = sounds; sounds.startAll();
} else {
  let seed = W.seed;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < W.buildings; i++) {
    const w = W.minWidth + rnd() * (W.maxWidth - W.minWidth);
    const h = W.minHeight + rnd() * (W.maxHeight - W.minHeight);
    const d = W.minWidth + rnd() * (W.maxWidth - W.minWidth);
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(new THREE.Color().setHSL(rnd(), 0.5, 0.55).getHex()));
    m.position.set((rnd() - 0.5) * W.spread, h / 2, (rnd() - 0.5) * W.spread);
    if (m.position.length() < 25) m.position.x += 40;
    m.castShadow = m.receiveShadow = true;
    m.matrixAutoUpdate = false; m.updateMatrix();
    scene.add(m);
    colliders.push({ minX: m.position.x - w / 2, maxX: m.position.x + w / 2, minZ: m.position.z - d / 2, maxZ: m.position.z + d / 2, bottom: 0, top: h });
  }
}

// ---------- Karaktär, fysik, nätverk ----------
const characters = createCharacters(scene, CFG, RIG);
const physics = createPhysics(CFG, colliders, characters);
for (const g of (MAPDATA && MAPDATA.collisionGroups) || []) { try { physics.groups.register(g); } catch (e) { } }   // grupper som utvecklaren skapat i Studio registreras direkt
for (const [k, v] of Object.entries((MAPDATA && MAPDATA.collisionRules) || {})) { const i = k.indexOf('|'); if (i > 0) { try { physics.groups.setCollidable(k.slice(0, i), k.slice(i + 1), v); } catch (e) { } } }   // parvisa regler ur Studio-matrisen
const body = physics.body;
// Konto: inloggad = riktigt UserId + användarnamn. Gäst: negativt UserId (som Roblox) sparat i webbläsaren, namnet "Player 1234".
const ACC = (window.GAME_CONFIG && window.GAME_CONFIG.account) || null;
const _guest = (() => { try { let u = parseInt(localStorage.getItem('rbx_uid'), 10); if (!u) { u = -Math.floor(1 + Math.random() * 9e9); } if (u > 0) u = -u; localStorage.setItem('rbx_uid', String(u)); return u; } catch (e) { return -Math.floor(1 + Math.random() * 9e9); } })();
const identity = { num: Math.floor(Math.random() * 9000) + 1000, uid: ACC ? ACC.userId : _guest, seed: ACC ? ACC.userId : 0, name: ACC ? ACC.username : '', account: !!ACC };
const myName = () => identity.name || 'Player ' + identity.num;
let chat = { state: { typing: false }, addMessage() {}, update() {}, focus() {} };
const net = createNetwork(CFG, characters, identity, reason => {
  const n = document.createElement('div');
  n.textContent = reason === 'full' ? 'This experience is full. Try again later.' : 'Multiplayer kunde inte ansluta. Kontrollera Apinator-inställningarna.';
  Object.assign(n.style, { position: 'fixed', top: '12px', left: '50%', transform: 'translateX(-50%)', background: '#7f1d1d', color: '#fff', padding: '10px 14px', borderRadius: '8px', font: '14px sans-serif', zIndex: 10 });
  document.body.appendChild(n);
}, (name, text, av, uid) => { if (uid && blockedIds.has(uid)) return; chat.addMessage(name, text, av); }, { applyEquipped });
const blockedIds = new Set();      // användare jag blockat: deras chatt visas inte

const _camDir = new THREE.Vector3();
function pickSpawn() {
  if (mapRuntime) {
    const sp = mapRuntime.spawns;
    if (sp.length) { const q = sp[Math.floor(Math.random() * sp.length)]; return [q.x + (Math.random() * 2 - 1) * q.hx, q.z + (Math.random() * 2 - 1) * q.hz, q.y + 0.05]; }
    let top = MAPDATA.baseplate.enabled ? 0 : 20, found = false;      // ställ spelaren ovanpå det som finns i mitten
    for (const c of colliders) if (0 >= c.minX && 0 <= c.maxX && 0 >= c.minZ && 0 <= c.maxZ) { const h = c.hf ? c.hf(0, 0) : c.top; if (!found || h > top) { top = h; found = true; } }
    return [0, 0, top + 0.1];
  }
  const a = Math.random() * Math.PI * 2;
  return [Math.cos(a) * P.spawnRadius, Math.sin(a) * P.spawnRadius, 0];
}
let spawnAt = pickSpawn();
physics.spawn(spawnAt[0], spawnAt[1], spawnAt[2]);
const myItems = ACC && Array.isArray(ACC.equipped) ? ACC.equipped.slice(0, 12).map(x => +x || 0) : [];
identity.eq = myItems;                       // följer med i positionspaketen så andra klienter renderar samma avatar
const avatar = characters.makeAvatar(identity.seed || identity.num, myName());
if (myItems.length) applyEquipped(avatar, myItems, true);
let myRy = 0;

// ---------- Humanoid / hälsa ----------
const SC = CFG.character.scale;
const hum = createHumanoid({ P, emit: (n, ...a) => { if (rbx) rbx.humEvent(n, ...a); }, jump: () => { jumpPressed = true; } });
if (MAPDATA) { let cfgNode = null; walk(MAPDATA.workspace, n => { if (!cfgNode && n.cls === 'Humanoid') cfgNode = n; }); if (cfgNode) hum.configure(cfgNode.p); }   // en Humanoid i Workspace = startvärden för alla spelare
const ui = createHealthUI(THREE, camera, !!CFG.character.nameTag);
avatar.rotation.order = 'YXZ';
let lay = 0;                                   // 0 = står, 1 = ligger ner (död / FallingDown)
function respawnNow() {
  if (seat) unseat(false);
  spawnAt = pickSpawn(); physics.spawn(spawnAt[0], spawnAt[1], spawnAt[2]);
  hum.reset(); if (rbx) rbx.respawned();
  myRy = 0; lay = 0; camYaw = 0; camPitch = CAM.pitch; camDist = CAM.distance; dragging = false; jumpPressed = false;       // reset återställer allt: kameran, avatarens riktning, zoom
}

// ---------- Seat (sitta) ----------
let seat = null, seatCool = 0;
const seatTop = n => n.y + n.sy / 2;
const seatTaken = n => { for (const o of net.remotes.values()) if (o.seat === n.id) return o; return null; };
function sitOn(n) { seat = n; body.vx = body.vz = body.vy = 0; body.grounded = true; if (rbx) rbx.seated(n, true); }
function unseat(jump = true) {
  if (!seat) return; const n = seat; seat = null; seatCool = 0.9;
  body.y = seatTop(n) + 0.2; if (jump) { body.vy = P.jumpPower * 0.7; body.grounded = false; }
  if (rbx) rbx.seated(null, false);
}
function seatStep() {
  if (hum.dead) { if (seat) unseat(false); return; }
  if (seat) {
    if (!mapRuntime.meshOf.has(seat)) { unseat(false); return; }
    const rival = seatTaken(seat);                                    // två satte sig samtidigt: lägre spelnummer behåller sitsen
    if (rival && (rival.pnum ?? 0) < identity.num) { unseat(false); body.x += 2; return; }
    body.x = seat.x; body.z = seat.z; body.y = seatTop(seat) - 1.5 * CFG.character.scale; body.vx = body.vz = body.vy = 0; body.grounded = true;
    myRy = Math.PI; return;
  }
  if (seatCool > 0 || !mapRuntime) return;
  const R = P.radius * CFG.character.scale;
  for (const n of mapRuntime.meshOf.keys()) {
    if (n.cls !== 'Seat' || n.p.Disabled || seatTaken(n)) continue;       // max en spelare per Seat
    const top = seatTop(n);
    if (Math.abs(body.x - n.x) < n.sx / 2 + R * 0.5 && Math.abs(body.z - n.z) < n.sz / 2 + R * 0.5 && body.y < top + 0.35 && body.y > top - n.sy - 1.5) { sitOn(n); return; }
  }
}

// ---------- Ändringar från skript (LocalScript) ----------
function partChanged(n) {
  if (!mapRuntime) return;
  const m = mapRuntime.meshOf.get(n); if (m) updatePartMesh(m, n);
  const old = mapRuntime.collOf.get(n);
  if (n.canCollide) {
    const c = colliderOf(n);
    if (old) { delete old.hf; Object.assign(old, c); physics.invalidate(); } else { mapRuntime.collOf.set(n, c); colliders.push(c); }
  } else if (old) { const i = colliders.indexOf(old); if (i >= 0) colliders.splice(i, 1); mapRuntime.collOf.delete(n); }
}
function syncWorld() {
  decorateAll(MAPDATA);
  const cur = new Set(collectWorld(MAPDATA).parts);
  for (const [n, m] of [...mapRuntime.meshOf]) if (!cur.has(n)) {
    scene.remove(m); mapRuntime.meshOf.delete(n);
    const c = mapRuntime.collOf.get(n); if (c) { const i = colliders.indexOf(c); if (i >= 0) colliders.splice(i, 1); mapRuntime.collOf.delete(n); }
  }
  for (const [n, m] of mapRuntime.meshOf) if (refreshDecor(m, n)) updatePartMesh(m, n);
  for (const n of cur) if (!mapRuntime.meshOf.has(n)) { const m = makePartMesh(n); mapRuntime.meshOf.set(n, m); scene.add(m); partChanged(n); }
}
const hemi = scene.children.find(c => c.isHemisphereLight);
function applyLighting(p) {
  if (hemi) hemi.intensity = 0.85 * (p.Brightness / 2);
  sun.intensity = 0.75 * (p.Brightness / 2);
  if (scene.fog) { scene.fog.far = Math.max(50, p.FogEnd); scene.fog.near = Math.min(p.FogStart || 0, scene.fog.far - 1); if (p.FogEnd < 90000) scene.fog.color.set(p.FogColor); }
}
let camOverride = null;
function startScripts() {
  if (!MAPDATA || !hasScripts) return;
  import('./rbx.js' + V).then(({ createRbx }) => {
    rbx = createRbx({
      map: MAPDATA, canvas, hum, body, P, R: P.radius * CFG.character.scale, H: P.height * CFG.character.scale, identity,
      cameraInfo: () => ({ pos: [camera.position.x, camera.position.y, camera.position.z], yaw: camYaw, pitch: camPitch, fov: camera.fov }),
      hooks: {
        partChanged,
        teleport: (x, y, z) => { if (seat) unseat(false); body.x = x; body.y = y; body.z = z; body.vx = body.vz = body.vy = 0; },
        seatNode: () => seat, unseat: () => unseat(true),
        jump: () => { jumpPressed = true; },
        respawnNow,
        fov: v => { camera.fov = v; camera.updateProjectionMatrix(); },
        lighting: applyLighting,
        cameraCF: cf => { camOverride = cf ? { p: cf.p, look: [cf.p[0] - cf.m[2], cf.p[1] - cf.m[5], cf.p[2] - cf.m[8]] } : null; },
        // Kollisionsgrupper (PhysicsService)
        registerCollisionGroup: name => physics.groups.register(name),
        setCollisionGroupsCollidable: (a, b, on) => physics.groups.setCollidable(a, b, on),
        areCollisionGroupsCollidable: (a, b) => physics.groups.isCollidable(a, b),
        collisionGroupNames: () => [...physics.groups.names],
        playersCount: () => net.remotes.size,
        devShiftLock: () => devShiftLock && !!SL.enabled,
        setDevShiftLock: v => { devShiftLock = !!v; updateSlUi(); if (!devShiftLock) toast('Shift Lock is disabled by the developer'); },
        thumbnail: async (uid, ttype, tsize) => {   // Players:GetUserThumbnailAsync -> renderad avatar-portraett
          const v = await avView;
          const me = uid === identity.uid || uid === identity.num || !uid;
          const seed = me ? (identity.seed || identity.num) : (uid > 0 ? uid : (identity.seed || identity.num));
          let eq = me ? identity.eq : [];
          try { if (!me && uid > 0) eq = (await v.equipOf([uid]))[uid] || []; } catch (e) { }
          return v.avatarImage(seed, CFG, eq || [], ttype);   // HeadShot/Bust/AvatarThumbnail styr inramningen
        },
      },
    });
    rbx.onLog = (text, kind) => consoleLog(text, kind);
    for (const l of rbx.logs) consoleLog(l.text, l.kind);
    rbx.start();
    window.__rbx = rbx;
  }).catch(e => showError('Skript-motorn kunde inte starta: ' + (e.stack || e.message)));
}

// ---------- Konsol (F9 eller /console i chatten) ----------
let conEl = null, conList = null;
function ensureConsole() {
  if (conEl) return;
  conEl = document.createElement('div');
  Object.assign(conEl.style, { position: 'fixed', left: '8px', right: '8px', bottom: '8px', height: '30vh', background: 'rgba(15,17,20,.88)', color: '#ddd', font: '12px/1.4 Consolas,monospace', zIndex: 60, borderRadius: '6px', display: 'none', flexDirection: 'column' });
  const bar = document.createElement('div');
  Object.assign(bar.style, { padding: '4px 8px', background: 'rgba(255,255,255,.08)', fontWeight: 'bold', display: 'flex', alignItems: 'center', justifyContent: 'space-between' });
  const bt = document.createElement('span'); bt.textContent = 'Logs (F9 eller /console = visa/dölj)';
  const btns = document.createElement('span');
  const mkBtn = t => { const b = document.createElement('button'); b.textContent = t; Object.assign(b.style, { background: 'rgba(255,255,255,.12)', color: '#ddd', border: 'none', borderRadius: '4px', padding: '2px 8px', marginLeft: '6px', font: '700 11px Consolas,monospace', cursor: 'pointer' }); return b; };
  const clr = mkBtn('Clear'); clr.onclick = () => { conList.innerHTML = ''; };
  const hide = mkBtn('✕ Hide'); hide.title = 'Hide (F9 or /console toggles too)'; hide.onclick = () => { conEl.style.display = 'none'; };
  btns.append(clr, hide);
  conList = document.createElement('div'); Object.assign(conList.style, { overflowY: 'auto', padding: '4px 8px', flex: '1', whiteSpace: 'pre-wrap', userSelect: 'text' });
  bar.append(bt, btns); conEl.append(bar, conList);
  if (IS_DEV) {                                              // kommandorad: bara utvecklare (spelets ägare/skaparkontot) kan köra skript
    const row = document.createElement('div');
    Object.assign(row.style, { display: 'flex', gap: '6px', padding: '4px 8px', borderTop: '1px solid rgba(255,255,255,.12)' });
    const inp = document.createElement('input');
    Object.assign(inp.style, { flex: '1', background: 'rgba(255,255,255,.08)', color: '#eee', border: '1px solid rgba(255,255,255,.2)', borderRadius: '4px', padding: '4px 8px', font: '12px Consolas,monospace', outline: 'none', userSelect: 'text' });
    inp.placeholder = 'Developer command bar – run Lua, e.g. game.Players.LocalPlayer.Character.Humanoid.WalkSpeed = 100';
    inp.spellcheck = false;
    const run = mkBtn('Run'); run.onclick = runCmd;
    function runCmd() {
      const src = inp.value.trim(); if (!src) return;
      consoleLog('[Dev] > ' + src, 'info');
      inp.value = '';
      const err = rbx && rbx.eval ? rbx.eval(src) : 'Script engine is not running.';
      if (err) consoleLog(String(err), 'error');
    }
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') runCmd(); if (e.key === 'Escape') inp.blur(); e.stopPropagation(); });
    row.append(inp, run); conEl.append(row);
  }
  document.body.appendChild(conEl);
}
function toggleConsole() { ensureConsole(); conEl.style.display = conEl.style.display === 'flex' ? 'none' : 'flex'; }
function consoleLog(text, kind) {
  ensureConsole();
  const d = document.createElement('div'); d.textContent = text;
  d.style.color = kind === 'error' ? '#ff6b6b' : kind === 'warn' ? '#ffd24a' : kind === 'info' ? '#7fb8ff' : '#e6e6e6';
  conList.appendChild(d); while (conList.childNodes.length > 300) conList.firstChild.remove(); conList.scrollTop = 1e9;
  if (kind === 'error' || kind === 'warn') conEl.style.display = 'flex';
}
addEventListener('keydown', e => { if (e.code === 'F9' || e.code === 'Backquote' && e.ctrlKey) { e.preventDefault(); toggleConsole(); } });

// Undervattensfilter
const uw = document.createElement('div');
Object.assign(uw.style, { position: 'fixed', inset: '0', pointerEvents: 'none', display: 'none', zIndex: 8 });
document.body.appendChild(uw);
const noopChat = { state: { typing: false }, addMessage() {}, system() {}, update() {}, focus() {}, blur() {} };
try {
  chat = createChat(CFG, {
    getName: myName,
    onSend: text => {
      if (/^\/console$/i.test(text.trim())) { toggleConsole(); return; }   // kommando: öppna/stäng Output-konsolen (skickas inte i chatten)
      chat.addMessage(myName(), text, avatar); net.sendChat(text);
    }
  });
} catch (e) { showError('Chatten kunde inte startas: ' + e.message); chat = noopChat; }
if (CFG.network.enabled !== false) net.start(); // avataren finns direkt, nätverket kopplas in i bakgrunden
addEventListener('beforeunload', () => net.stop());

// ---------- Input ----------
const CODE = { KeyW: 'W', ArrowUp: 'W', KeyA: 'A', ArrowLeft: 'A', KeyS: 'S', ArrowDown: 'S', KeyD: 'D', ArrowRight: 'D', Space: '_' };
const keys = {};
let jumpPressed = false, camYaw = 0, camPitch = CAM.pitch, camDist = CAM.distance, dragging = false;
const SL = Object.assign({ enabled: true, offset: 1.75, turnSpeed: 30 }, CAM.shiftLock || {});
const canvas = renderer.domElement;
let shiftLock = false, slBlend = 0, devShiftLock = true;   // devShiftLock = StarterPlayer.EnableMouseLockOption (utvecklaren kan stänga av)

// Toast: meddelande nere i mitten (t.ex. "Shift Lock is disabled by the developer")
let toastEl = null, toastT = null;
function toast(msg, ms = 2600) {
  if (!toastEl) {
    toastEl = document.createElement('div');
    Object.assign(toastEl.style, { position: 'fixed', left: '50%', bottom: '72px', transform: 'translateX(-50%)', background: 'rgba(25,27,29,.85)', color: '#fff', padding: '9px 16px', borderRadius: '8px', font: '600 13px Montserrat,Arial,sans-serif', zIndex: 30, pointerEvents: 'none', transition: 'opacity .25s ease', opacity: '0' });
    document.body.appendChild(toastEl);
  }
  toastEl.textContent = msg; toastEl.style.opacity = '1';
  clearTimeout(toastT); toastT = setTimeout(() => { toastEl.style.opacity = '0'; }, ms);
}

// Shiftlock-UI: sikte i mitten + knapp nere till höger (som i Roblox)
const slStyle = document.createElement('style');
slStyle.textContent = `.rbx-sl-cursor{position:fixed;left:50%;top:50%;width:32px;height:32px;margin:-16px 0 0 -16px;pointer-events:none;z-index:15;display:none}
.rbx-sl-btn{position:fixed;right:14px;bottom:14px;width:48px;height:48px;border-radius:8px;border:0;padding:0;background:rgba(25,27,29,.6);cursor:pointer;z-index:20;display:flex;align-items:center;justify-content:center;-webkit-tap-highlight-color:transparent}
.rbx-sl-btn:hover{background:rgba(60,64,68,.75)}.rbx-sl-btn svg{width:26px;height:26px}.rbx-sl-btn .lk{display:none}.rbx-sl-btn.on .lk{display:block}.rbx-sl-btn.on .ul{display:none}`;
document.head.appendChild(slStyle);
const slCursor = document.createElement('div'); slCursor.className = 'rbx-sl-cursor';
slCursor.innerHTML = '<svg viewBox="0 0 32 32" width="32" height="32"><circle cx="16" cy="16" r="9" fill="none" stroke="#000" stroke-opacity=".55" stroke-width="4"/><circle cx="16" cy="16" r="9" fill="none" stroke="#fff" stroke-width="2"/><circle cx="16" cy="16" r="2" fill="#fff" stroke="#000" stroke-opacity=".55"/></svg>';
const slBtn = document.createElement('button'); slBtn.className = 'rbx-sl-btn'; slBtn.title = 'Shift Lock (Shift)';
slBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="#fff"><path class="ul" d="M17 9h-1V7a4 4 0 0 0-7.8-1.3l1.9.6A2 2 0 0 1 14 7v2H7a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2zm-5 7.5a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3z"/><path class="lk" d="M17 9h-1V7a4 4 0 0 0-8 0v2H7a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2zm-7-2a2 2 0 0 1 4 0v2h-4V7zm2 9.5a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3z"/></svg>';
if (SL.enabled) document.body.append(slCursor, slBtn);
function shiftLockAllowed() { return !!SL.enabled && devShiftLock; }
function updateSlUi() { const ok = shiftLockAllowed(); if (SL.enabled) slBtn.style.display = ok ? 'flex' : 'none'; if (!ok && shiftLock) setShiftLock(false); }
slBtn.addEventListener('mousedown', e => e.stopPropagation());
slBtn.addEventListener('click', () => { if (!shiftLockAllowed()) toast('Shift Lock is disabled by the developer'); else setShiftLock(!shiftLock); slBtn.blur(); });

function tryLock() { try { const p = canvas.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch (e) {} }
function setShiftLock(on) {
  if (!shiftLockAllowed()) on = false;
  shiftLock = on;
  slBtn.classList.toggle('on', on); slCursor.style.display = on ? 'block' : 'none';
  if (on && !chat.state.typing) tryLock();
  else if (!on && document.pointerLockElement) document.exitPointerLock();
}
document.addEventListener('pointerlockchange', () => {
  // Esc släpper musen -> stäng av shiftlock (om vi inte själva släppte den för att skriva i chatten)
  if (!document.pointerLockElement && shiftLock && !chat.state.typing) setShiftLock(false);
});
// Skriver man i chatten släpps musen; när man är klar låses den igen om shiftlock är på
document.addEventListener('focusin', e => {
  if (e.target.tagName !== 'INPUT') return;
  for (const k in keys) keys[k] = false;
  if (document.pointerLockElement) document.exitPointerLock();
});
document.addEventListener('focusout', e => {
  if (e.target.tagName === 'INPUT' && shiftLock) setTimeout(() => { if (!chat.state.typing && shiftLock) tryLock(); }, 0);
});

let sensMul = 1;
addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT') return;                       // skriver i chatten
  if (menu && menu.isOpen()) return;                              // Esc-menyn är öppen
  if (e.code === 'Slash' || e.code === 'Enter' || e.code === 'NumpadEnter') { e.preventDefault(); if (!e.repeat) chat.focus(); return; }
  if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
    if (!e.repeat) {
      if (!shiftLockAllowed()) toast('Shift Lock is disabled by the developer');
      else if (SET.shiftLock) setShiftLock(!shiftLock);   // inställningen "Shift Lock Switch" styr om Shift gör något
    }
    e.preventDefault(); return;
  }
  if (e.code === 'F5' && e.shiftKey) { e.preventDefault(); setStats((SET.stats + 1) % 3); return; }   // Shift+F5 = prestandastatistik
  const k = CODE[e.code]; if (!k) return;
  e.preventDefault();
  if (k === '_' && !e.repeat) jumpPressed = true;
  keys[k] = true;
});
addEventListener('keyup', e => { const k = CODE[e.code]; if (k) keys[k] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
addEventListener('mousedown', e => { if (e.target === canvas && !(menu && menu.isOpen())) dragging = true; });
addEventListener('mouseup', () => dragging = false);
addEventListener('mousemove', e => {
  if (!dragging && !shiftLock) return;
  if (chat.state.typing || (menu && menu.isOpen())) return;
  camYaw -= e.movementX * CAM.sensitivity * sensMul;
  camPitch = Math.max(CAM.minPitch, Math.min(CAM.maxPitch, camPitch + e.movementY * CAM.sensitivity * sensMul * (CAM.invertY ? -1 : 1)));
});
addEventListener('wheel', e => { if (menu && menu.isOpen()) return; camDist = Math.max(CAM.minDistance, Math.min(CAM.maxDistance, camDist + e.deltaY * CAM.zoomSpeed)); });
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

const inp = { dx: 0, dz: 0, sprint: false, jumpPressed: false, jumpHeld: false };
function readInput() {
  if (menu && menu.isOpen()) { inp.dx = inp.dz = 0; inp.sprint = false; inp.jumpHeld = false; inp.jumpPressed = false; jumpPressed = false; return inp; }
  let fx = 0, fz = 0;
  if (keys.W) fz++; if (keys.S) fz--; if (keys.D) fx++; if (keys.A) fx--;
  inp.dx = inp.dz = 0;
  if (fx || fz) {
    const l = Math.hypot(fx, fz), s = Math.sin(camYaw), c = Math.cos(camYaw);
    fx /= l; fz /= l;
    inp.dx = -s * fz + c * fx; inp.dz = -c * fz - s * fx;
  }
  inp.sprint = false; inp.jumpHeld = !!keys._;
  inp.jumpPressed = jumpPressed; jumpPressed = false;
  return inp;
}

// ---------- FPS (config: graphics.showFps) ----------
let fpsEl = null, fpsT = 0, fpsN = 0;
function showFps(on) {
  if (on && !fpsEl) { fpsEl = document.createElement('div'); Object.assign(fpsEl.style, { position: 'fixed', top: '60px', left: '10px', color: '#fff', font: '12px monospace', textShadow: '0 0 3px #000', zIndex: 20 }); document.body.appendChild(fpsEl); }
  else if (!on && fpsEl) { fpsEl.remove(); fpsEl = null; }
}
if (G.showFps) showFps(true);

// ---------- Ping (HTTP-roundtrip till servern, mäts var 2:a sekund) ----------
let pingMs = null;
function pingLoop() {
  const t0 = performance.now();
  fetch('play.php?rt_ping=1&t=' + t0, { cache: 'no-store' })
    .then(() => { const d = performance.now() - t0; pingMs = pingMs == null ? d : pingMs * 0.7 + d * 0.3; })
    .catch(() => { })
    .finally(() => setTimeout(pingLoop, 2000));
}
if (CFG.network && CFG.network.enabled !== false && CFG.network.appKey) pingLoop();


// ---------- Roblox-meny (Esc), inställningar, död, vänner/närvaro ----------
const FLOORY = CFG.world && CFG.world.floor === null ? -1e9 : 0;
function groundAt(x, y, z) { let g = -1e9; for (const c of colliders) if (x >= c.minX && x <= c.maxX && z >= c.minZ && z <= c.maxZ) { const t = c.hf ? c.hf(x, z) : c.top; if (t <= y + 0.7 && t > g) g = t; } return Math.max(g, FLOORY); }
const ragdoll = createRagdoll(THREE, scene, groundAt, CFG.player.gravity); let wasDead = false;
const SET_KEY = 'rbx_settings', SET_DEF = { quality: 0, volume: 10, sens: 5, fps: !!G.showFps, stats: (G.showFps ? 1 : 0), shadows: true, invertY: !!CAM.invertY, fov: CAM.fov, cameraMode: 'default', shiftLock: true };
let SET = { ...SET_DEF }; try { SET = { ...SET_DEF, ...(JSON.parse(localStorage.getItem(SET_KEY)) || {}) }; } catch (e) { }
if (SET.fps && !SET.stats) SET.stats = 1;                       // äldre inställning: bara FPS
const MAXPR = Math.min(devicePixelRatio, G.pixelRatioMax); let lastShadows = renderer.shadowMap.enabled;
const stats = createStats({ renderer, getPing: () => pingMs, getPlayerCount: () => 1 + net.remotes.size });
function setStats(n) { SET.stats = n | 0; stats.setMode(SET.stats); showFps(false); try { localStorage.setItem(SET_KEY, JSON.stringify(SET)); } catch (e) { } if (typeof menu !== 'undefined' && menu.isOpen()) menu.refresh(); }
stats.setMode(SET.stats);
function applySettings() {
  const q = SET.quality, pr = q === 0 ? MAXPR : Math.max(0.5, 0.5 + (q / 10) * (MAXPR - 0.5)), sh = q === 0 ? (G.shadows && SET.shadows) : (q >= 3 && G.shadows && SET.shadows);
  renderer.setPixelRatio(pr); renderer.setSize(innerWidth, innerHeight);
  if (sh !== lastShadows) { renderer.shadowMap.enabled = sh; lastShadows = sh; scene.traverse(o => { if (o.material) [].concat(o.material).forEach(mm => { mm.needsUpdate = true; }); }); }
  window.__masterVol = SET.volume / 10; sensMul = SET.sens / 5; showFps(SET.fps && !(SET.stats >= 1));
  CAM.invertY = !!SET.invertY;
  if (SET.fov && SET.fov !== camera.fov) { camera.fov = SET.fov; camera.updateProjectionMatrix(); }
  stats.setMode(SET.stats | 0);
  if (SET.cameraMode === 'shift' && shiftLockAllowed() && !shiftLock) setShiftLock(true);
  updateSlUi();
}
applySettings();
const settingsApi = {
  get: () => ({ ...SET, shiftLock }),
  set: (k, v) => {
    if (k === 'shiftLock') { SET.shiftLock = !!v; try { localStorage.setItem(SET_KEY, JSON.stringify(SET)); } catch (e) { } if (v) { if (shiftLockAllowed()) setShiftLock(true); } else setShiftLock(false); return; }
    SET[k] = v; try { localStorage.setItem(SET_KEY, JSON.stringify(SET)); } catch (e) { } applySettings();
  },
  reset: () => { SET = { ...SET_DEF }; try { localStorage.removeItem(SET_KEY); } catch (e) { } applySettings(); if (shiftLock) setShiftLock(false); },
};
// skärmdump + video
let recorder = null, recChunks = [];
function download(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }
const recApi = {
  shot() { renderer.render(scene, camera); canvas.toBlob(b => b && download(b, 'screenshot-' + Date.now() + '.png'), 'image/png'); },
  active: () => !!recorder,
  toggle() {
    if (recorder) { recorder.stop(); return; }
    if (!canvas.captureStream || !window.MediaRecorder) { alert('Your browser cannot record video.'); return; }
    recChunks = []; recorder = new MediaRecorder(canvas.captureStream(30)); recorder.ondataavailable = e => { if (e.data.size) recChunks.push(e.data); };
    recorder.onstop = () => { download(new Blob(recChunks, { type: 'video/webm' }), 'recording-' + Date.now() + '.webm'); recorder = null; }; recorder.start();
  },
};
const statsOf = () => { if (!rbx) return []; const ls = rbx.nodes.player.c.find(c => c.name === 'leaderstats'); return ls ? ls.c.filter(c => /^(String|Number|Int|Bool)Value$/.test(c.cls)).slice(0, 4).map(c => ({ name: c.name, value: typeof c.p.Value === 'number' && Number.isInteger(c.p.Value) ? c.p.Value.toLocaleString('en-US') : String(c.p.Value) })) : []; };
const avView = import('./avatarview.js' + V);
const menu = createGameMenu({
  thumb: (seed, eq) => avView.then(v => v.avatarImage(seed, CFG, eq || [])),   // eq = kläderna (porträtt i Esc-menyn)
  user: ACC, gameId: CFG.gameId || '', blocked: blockedIds, settings: settingsApi, rec: recApi, getStats: statsOf,
  getPlayers: () => [{ uid: ACC ? ACC.userId : 0, name: myName(), display: ACC ? (ACC.display || ACC.username) : myName(), seed: identity.seed || identity.num, me: true },
    ...[...net.remotes.values()].map(o => ({ uid: o.uid || 0, name: o.name, display: o.name, seed: o.uid || o.num || o.name.length, me: false }))],
  onOpen: () => { for (const k in keys) keys[k] = false; dragging = false; },
  onClose: () => { if (shiftLock) setShiftLock(true); },
  onRespawn: () => { if (hum.dead) respawnNow(); else hum.kill(); },        // som Robloxs Reset: figuren dör (faller isär) och återuppstår efter RespawnTime; är man redan död går det direkt
  onLeave: () => { if (new URLSearchParams(location.search).has('embed')) parent.postMessage({ rbx: 'leave' }, '*'); else if (CFG.gameId === 'draft') { window.close(); location.href = './'; } else location.href = './'; },
});
if (ACC) fetch('social.php?action=blocked', { cache: 'no-store' }).then(r => r.json()).then(j => { if (j.ok) j.ids.forEach(i => blockedIds.add(i)); }).catch(() => { });
// närvaro: vänner ser att jag spelar (grön + Join). Hjärtslag var 45:e sekund; inte i Studios testkörning
if (ACC && CFG.gameId && CFG.gameId !== 'draft') {
  const beat = (game) => fetch('social.php?action=presence', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'fetch' }, body: JSON.stringify({ game }) }).catch(() => { });
  beat(CFG.gameId); setInterval(() => { if (!document.hidden) beat(CFG.gameId); }, 45000);
  addEventListener('pagehide', () => beat(null));
}

// ---------- Huvudloop ----------
const net_state = { hp: 100, mh: 100, x: 0, y: 0, z: 0, ry: 0, phase: 0, moving: false, air: false, rising: false };
const clock = new THREE.Clock();
function loop() {
  requestAnimationFrame(loop);
  const dt = Math.min(clock.getDelta(), 0.1);

  if (mapRuntime) mapRuntime.update(dt);
  const input = readInput();
  if (seat) { if (input.jumpPressed) unseat(true); }
  else if (hum.p.Sit && input.jumpPressed) { hum.setProp('Sit', false); input.jumpPressed = false; }
  if (mapRuntime) seatStep();
  if (rbx) hum.autoRespawn = !rbx.noRespawn;
  if (body.y < -120 && !hum.dead) hum.kill();                       // föll ut i tomrummet
  const hs = hum.update(dt, { seated: !!seat, swim: !!body.swim, grounded: body.grounded, vy: body.vy, speed: body.speed });
  if (hs.respawn) respawnNow();
  if (hum.dead && !wasDead) { wasDead = true; ragdoll.breakApart(avatar, { x: body.vx, y: body.vy, z: body.vz }); avatar.visible = false; oof(window.__masterVol ?? 1); }
  else if (!hum.dead && wasDead) { wasDead = false; ragdoll.clear(); avatar.visible = true; }
  ragdoll.update(dt);
  if (hs.lock) { input.dx = input.dz = 0; input.jumpHeld = false; input.jumpPressed = false; }
  if (seat) { body.speed = 0; } else { physics.step(dt, input, net.list); if (body.y < -300) { body.y = -300; body.vy = 0; } }
  seatCool = Math.max(0, seatCool - dt);
  if (rbx) {
    rbx.tick(dt);
    if (rbx.dirty.tree) { rbx.dirty.tree = false; syncWorld(); }
    if (rbx.dirty.fx) { rbx.dirty.fx = false; rebuildFx(); }
    if (rbx.dirty.gui) { rbx.dirty.gui = false; if (guiLayer) renderGui(guiLayer, MAPDATA.startergui, { interactive: true, onEvent: onGuiEvent }); rebuildWorldGuis(); syncCharGuis(true); }
  }
  if (shiftLock) myRy = angleLerp(myRy, camYaw + Math.PI, Math.min(1, dt * SL.turnSpeed)); // vänd mot kamerans riktning
  else if (!seat && hum.p.AutoRotate && !hs.lock && body.speed > 0.5) myRy = angleLerp(myRy, Math.atan2(body.vx, body.vz), Math.min(1, dt * P.turnSpeed));

  const hip = seat ? 0 : hum.p.HipHeight * SC;
  lay += ((hs.pose === 'dead' || hs.pose === 'down' ? 1 : 0) - lay) * Math.min(1, dt * 9);
  avatar.rotation.y = myRy; avatar.rotation.x = -lay * Math.PI / 2;
  const moving = body.speed > 0.65 && !seat;
  characters.animateChar(avatar, dt, hs.pose === 'dead' || hs.pose === 'down' ? 'idle' : hs.pose === 'sit' && !seat ? 'sit' : seat ? 'sit' : body.swim ? 'swim' : !body.grounded ? (body.vy > 0 ? 'jump' : 'fall') : moving ? 'walk' : 'idle', body.speed);
  physics.resolveLimbs(avatar, net.list);
  avatar.position.set(body.x, body.y + hip + lay * 0.5 * SC, body.z);

  net_state.x = body.x; net_state.y = body.y; net_state.z = body.z; net_state.ry = myRy;
  net_state.phase = avatar.userData.phase; net_state.moving = moving; net_state.air = !body.grounded; net_state.rising = body.vy > 0;
  net_state.seat = seat ? seat.id : 0; net_state.hp = hum.p.Health; net_state.mh = hum.p.MaxHealth;
  net.update(dt, net_state, camera.position);

  // Kamera
  const cp = Math.cos(camPitch), th = body.y + CAM.targetHeight * CFG.character.scale;
  slBlend += ((shiftLock ? 1 : 0) - slBlend) * Math.min(1, dt * 12);
  const off = slBlend * SL.offset * CFG.character.scale, ox = Math.cos(camYaw) * off, oz = -Math.sin(camYaw) * off; // axeln åt höger i kameran
  camera.position.set(body.x + ox + Math.sin(camYaw) * cp * camDist, th + Math.sin(camPitch) * camDist, body.z + oz + Math.cos(camYaw) * cp * camDist);
  camera.lookAt(body.x + ox, th, body.z + oz);
  if (camOverride && camOverride.p) { camera.position.set(camOverride.p[0], camOverride.p[1], camOverride.p[2]); if (camOverride.look) camera.lookAt(...camOverride.look); }
  // Hälsobarer + HUD
  ui.begin(); ui.updateHud(hum.p.Health, hum.p.MaxHealth, dt, hum.dead);
  const pt = loop._pt || (loop._pt = { key: '', x: 0, y: 0, z: 0, hp: 0, max: 0, name: '', self: false });   // scratch: inga objekt per frame
  pt.key = 'me'; pt.x = body.x; pt.y = body.y + hip + 5.6 * SC; pt.z = body.z; pt.hp = hum.p.Health; pt.max = hum.p.MaxHealth; pt.name = hum.p.DisplayName || myName(); pt.self = true;
  ui.place(pt, 0);
  for (const [id, o] of net.remotes) { const a = o.avatar.position; pt.key = id; pt.x = a.x; pt.y = a.y + 5.6 * SC; pt.z = a.z; pt.hp = o.hp === undefined ? 100 : o.hp; pt.max = o.mh || 100; pt.name = o.name; pt.self = false; ui.place(pt, camera.position.distanceTo(a)); }
  ui.end();
  const wat = physics.waterAt(camera.position.x, camera.position.z);
  if (wat && camera.position.y < wat.y) { uw.style.display = 'block'; uw.style.background = wat.color; uw.style.opacity = String(0.25 + 0.4 * (1 - wat.tr)); } else uw.style.display = 'none';
  if (fx) fx.update(dt);
  if (sounds) sounds.tick(camera.position);
  updateLeaderboard(performance.now());
  tickViewports(performance.now() / 1000);
  if (worldGuis) worldGuis.update(camFromThree(camera, _camDir), innerWidth, innerHeight);
  if (rbx) syncCharGuis(false);
  try { chat.update(dt, camera); } catch (e) { showError('Chatt-fel: ' + e.message); chat = noopChat; }

  // Skuggorna följer spelaren (snäpp till 4-studs rutnät så de inte skimrar)
  const sx = Math.round(body.x / 4) * 4, sz = Math.round(body.z / 4) * 4;
  sun.target.position.set(sx, 0, sz); sun.position.set(sx + 60, 120, sz + 40);

  renderer.render(scene, camera);
  stats.tick(dt);
  if (fpsEl) { fpsN++; fpsT += dt; if (fpsT >= 0.5) { fpsEl.textContent = Math.round(fpsN / fpsT) + ' FPS'; fpsN = 0; fpsT = 0; } }
}
// Studios testläge: kartan (med skriptens ändringar) visas i Explorer/Properties; egenskapsändringar där appliceras direkt
window.__mapdata = MAPDATA;
window.__applyLive = (n, k, old) => {
  if (!mapRuntime) return;
  if (rbx && rbx.nodes.hum && n.p === rbx.nodes.hum.p) {            // karaktärens Humanoid (live)
    if (k === 'Health') { const v = n.p.Health; n.p.Health = old; hum.setHealth(v); } else if (k) hum.setProp(k, n.p[k]);
    return;
  }
  if (n.cls === 'Sound') { if (sounds) sounds.refresh(n); return; }
  if (n.cls === 'Decal' || n.cls === 'Texture' || n.cls === 'SpecialMesh' || n.cls === 'SurfaceAppearance') { const f = findNode(MAPDATA, n.id); if (f && f.p && mapRuntime.meshOf.has(f.p)) partChanged(f.p); return; }
  if (n.cls === 'Lighting') { applyLighting(n.p); return; }
  if (n.cls === 'Camera') { if (n.p.FieldOfView) { camera.fov = n.p.FieldOfView; camera.updateProjectionMatrix(); } return; }
  if (mapRuntime.meshOf.has(n)) partChanged(n);
  else if (n.cls === 'Humanoid') hum.configure(n.p);
  else { if (guiLayer) renderGui(guiLayer, MAPDATA.startergui, { interactive: true, onEvent: onGuiEvent }); rebuildWorldGuis(); rebuildFx(); syncCharGuis(true); }
};
window.__dbg = { body, physics, hum, ui, net, occluded, get seat() { return seat; }, get rbx() { return rbx; } };
// Studio-testläge: Explorer/Properties ändrar den körande världen (bara klientside). Studio ropar på detta efter varje ändring av trädet.
window.__liveChanged = () => {
  if (rbx && rbx.rescan) { rbx.rescan(); rbx.dirty.gui = true; rbx.dirty.fx = true; }
  else { if (guiLayer) renderGui(guiLayer, MAPDATA.startergui, { interactive: true, onEvent: onGuiEvent }); rebuildFx(); }
  for (const [n] of [...mapRuntime.meshOf]) partChanged(n);
  syncWorld(); rebuildWorldGuis();
};

// Leaderboard (som Robloxs spelarlista): visar spelarens leaderstats (Folder "leaderstats" med IntValue/NumberValue/StringValue/BoolValue)
const lb = document.createElement('div');
lb.style.cssText = 'position:fixed;top:56px;right:10px;z-index:20;min-width:140px;max-width:320px;background:rgba(25,27,29,.62);color:#fff;border-radius:8px;font:600 12px Montserrat,Arial,sans-serif;padding:6px 10px;display:none;pointer-events:none;box-shadow:0 2px 10px #0005';
document.body.appendChild(lb);
let lbSig = '', lbT = 0;
function updateLeaderboard(now) {
  if (!rbx || now - lbT < 250) return; lbT = now;
  const pl = rbx.nodes.player, ls = pl.c.find(c => c.name === 'leaderstats' && c.cls === 'Folder');
  const cols = ls ? ls.c.filter(c => c.cls === 'StringValue' || c.cls === 'NumberValue' || c.cls === 'IntValue' || c.cls === 'BoolValue').slice(0, 4) : [];
  const sig = cols.length ? pl.name + '|' + cols.map(c => c.name + '=' + c.p.Value).join('|') : '';
  if (sig === lbSig) return; lbSig = sig;
  if (!cols.length) { lb.style.display = 'none'; return; }
  const esc = s => String(s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
  const fmt = v => typeof v === 'number' ? (Number.isInteger(v) ? v.toLocaleString('en-US') : String(Math.round(v * 100) / 100)) : String(v);
  lb.innerHTML = '<table style="border-collapse:collapse;width:100%"><tr style="color:#bbb"><td style="padding:2px 14px 4px 0">Player</td>' + cols.map(c => `<td style="text-align:right;padding:2px 0 4px 12px">${esc(c.name)}</td>`).join('') + '</tr><tr><td style="padding:2px 14px 2px 0;white-space:nowrap">' + esc(pl.name) + '</td>' + cols.map(c => `<td style="text-align:right;padding:2px 0 2px 12px">${esc(fmt(c.p.Value))}</td>`).join('') + '</tr></table>';
  lb.style.display = 'block';
}
startScripts();
loop();
