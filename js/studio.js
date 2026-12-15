// Studio – kart-editor i stil med Roblox Studio. Hela kartan är ett instansträd (Workspace + StarterGui) enligt schema.json.
// Studio – titta: vänsterklick + dra. Verktyg: Look / Select / Move / Scale. LocalScript (Luau) kan skrivas och körs i Play.
const THREE = window.THREE;
const Q = new URL(import.meta.url).search;
const MK = await import('./mapkit.js' + Q);
const FXM = await import('./fx.js' + Q);
const { V, camBasis, rayFromScreen, project, rayBox, lineClosest, rayPlaneY, distSeg2D, sanitizeMap, newMap, newInstance, decorateAll, walk, findNode, countNodes,
  makePartMesh, updatePartMesh, collectWorld, buildTerrain, renderGui, createWorldGuis, tickViewports, classProps, cleanProp, isPartCls, isGuiObjectCls, SCHEMA } = MK;
const { createFx } = FXM;
const LUA = await import('./luau.js' + Q);
const RF = await import('./rbxfile.js' + Q);

// ---------- Skript-editor (Roblox Studio-lik: tabs, syntaxfärger, autocomplete, felmarkering) ----------
const SE = await import('./scripteditor.js' + Q);
const CO = await import('./collab.js' + Q);
const { createCollab, ROLE_LABEL, ROLE_INFO, CAN_EDIT, ROLES, PALETTE } = CO;


const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const fmt = v => String(Math.round(v * 1000) / 1000);
const r3 = v => Math.round(v * 1000) / 1000;
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
};
const getTokens = () => { try { return JSON.parse(store.get('rbx_tokens', '{}')) || {}; } catch (e) { return {}; } };
const ROOTS = { workspace: 'Workspace', startergui: 'StarterGui', serverscriptservice: 'ServerScriptService', replicatedstorage: 'ReplicatedStorage', serverstorage: 'ServerStorage' };
const SERVER_ROOTS = new Set(['serverscriptservice', 'serverstorage']);          // finns bara på servern: syns inte i testläget (klientvy)
const NO_SERVER = "You can't access server-side from the client. In test mode you are the client: ServerScriptService, ServerStorage and the source of server Scripts are not available.";
const isScriptCls = c => c === 'LocalScript' || c === 'Script' || c === 'ModuleScript';
// pathOf: nod -> sökväg som t.ex. ['Workspace', 'Script'] (används av editorns breadcrumb/tabs)
const pathOf = n => { const out = []; const go = (list, trail) => { for (const x of list) { if (x === n) { out.push(...trail, x.name); return true; } if (x.c && go(x.c, [...trail, x.name])) return true; } return false; }; for (const [k, label] of Object.entries(ROOTS)) { if (go(map[k] || [], [label])) break; } return out; };
const scriptEditor = SE.createScriptEditor({ map: () => map, commit: () => commit(true), pathOf, runMode: () => !!run, barHost: () => $('#vp'),
  collabSave: (node, src) => coSend({ kind: 'source', id: node.id, source: String(src || '') }),
  collabLive: (node, src) => coSend({ kind: 'source', id: node.id, source: String(src || '') }) });
function openEditor(n) {
  if (run && n.cls === 'Script') { modal(`<h2>Server-side script</h2><div style="line-height:1.6">${esc(NO_SERVER)}<br><br><b>${esc(n.name)}</b> is a server <code>Script</code> – its source stays on the server. Stop the test to edit it.</div><div class="acts"><button class="b p" data-a="x">OK</button></div>`).el.addEventListener('click', e => { if (e.target.dataset.a === 'x') e.currentTarget.remove(); }); return; }
  scriptEditor.open(n);
}
const DEFAULT_ROOT = { Script: 'serverscriptservice', ModuleScript: 'replicatedstorage', RemoteEvent: 'replicatedstorage', RemoteFunction: 'replicatedstorage', BindableEvent: 'replicatedstorage', BindableFunction: 'replicatedstorage', LocalScript: 'workspace' };

// =====================================================================
//  Tillstånd
// =====================================================================
let map = newMap();
let sel = [];                  // markerade instanser (vilken klass som helst)
let tool = 'look';             // look | select | move | scale
let gameId = null;
const collapsed = new Set();
const cam = { pos: [0, 24, 38], yaw: Math.PI, pitch: -0.5, fov: 70 };
const AX = [[1, 0, 0], [0, 1, 0], [0, 0, 1]], KEY = ['x', 'y', 'z'], SKEY = ['sx', 'sy', 'sz'];
const snapMove = () => Math.max(0, parseFloat($('#snap-move').value) || 0);
const snapScale = () => Math.max(0, parseFloat($('#snap-scale').value) || 0);
const snapTo = (v, s) => s > 0 ? Math.round(v / s) * s : v;
let sceneDirty = false, guiDirty = false;
let run = null;                // pågående testkörning inuti Studio: { fr, editMap, editSel, timer }
let collab = null;             // Team Create-motor (js/collab.js): aktiv när ett publicerat spel är öppet
const coOverlays = new Map();  // sessionsnyckel -> 3D-markering (sfär + pil + namn + urvalsbox) per collaborator-SESSION (samma konto i två fönster = två markörer)

// ---- instansträdet ----
const listOf = spec => typeof spec === 'string' ? map[spec] : spec.c;
function newId() { let m = 0; for (const r of MK.ROOT_KEYS) walk(map[r], n => { m = Math.max(m, n.id); }); return m + 1; }
// ---- Testläge: Roblox-lik Explorer (Workspace inkl. karaktär, Players > Player > PlayerGui/Backpack/PlayerScripts, StarterGui) ----
function liveRoots() {
  let r = null, w = null; try { w = run.fr.contentWindow; r = w.__rbx; } catch (e) {}
  if (!r || !r.nodes || !r.services) return null;
  const V = run.virt && run.virt.char === r.nodes.char ? run.virt : (run.virt = { char: r.nodes.char, ids: new Map(), rem: new Map() });
  const mk = (id, cls, name, c, p) => { const known = !!SCHEMA.classes[cls], n = known ? newInstance(cls, id) : { id, cls, p: {}, c: [] }; n.name = name; n.c = c; n.virtual = true; if (!known) n.p = p || {}; else if (p) Object.assign(n.p, p); return n; };
  if (!V.player) {
    V.player = mk(-1, 'Player', r.nodes.player.name, [mk(-2, 'PlayerGui', 'PlayerGui', map.startergui), mk(-3, 'Backpack', 'Backpack', []), mk(-4, 'PlayerScripts', 'PlayerScripts', [])], { UserId: 0, AccountAge: 0, Team: 'nil' });
    V.player.c[0].c = map.startergui;                  // samma lista = PlayerGui speglar StarterGui live
    V.fixed = V.player.c.slice();
  }
  V.player.c = [...V.fixed, ...r.nodes.player.c];       // barn som skript lagt i spelaren (t.ex. leaderstats)
  // andra spelare (från nätverket): Player + Model(Humanoid) med levande hälsa
  const net = w.__dbg && w.__dbg.net, models = [], players = [], seen = new Set();
  if (net) { let i = 0; for (const [id, o] of net.remotes) {
    i++; seen.add(id); let v = V.rem.get(id);
    if (!v) { const b = -1000 - i * 10; const hu = mk(b - 3, 'Humanoid', 'Humanoid', []), model = mk(b - 2, 'Model', o.name || 'Player', [hu]); v = { hu, model, player: mk(b - 1, 'Player', o.name || 'Player', [mk(b - 4, 'PlayerGui', 'PlayerGui', []), mk(b - 5, 'Backpack', 'Backpack', [])], { UserId: 0, AccountAge: 0, Team: 'nil' }) }; V.rem.set(id, v); }
    v.hu.p.Health = o.hp === undefined ? 100 : o.hp; v.hu.p.MaxHealth = o.mh || 100; models.push(v.model); players.push(v.player);
  } }
  for (const id of [...V.rem.keys()]) if (!seen.has(id)) V.rem.delete(id);
  const S = r.services, svc = (key, label, node, list) => [key, label, list || node.c, node];
  return [svc('workspace', 'Workspace', S.Workspace, [...map.workspace, r.camNode, r.nodes.char, ...models]),
    svc('players', 'Players', S.Players, [V.player, ...players]),
    svc('lighting', 'Lighting', S.Lighting), svc('replicatedstorage', 'ReplicatedStorage', S.ReplicatedStorage), svc('serverscriptservice', 'ServerScriptService', S.ServerScriptService, []), svc('serverstorage', 'ServerStorage', S.ServerStorage, []),
    ['startergui', 'StarterGui', map.startergui, S.StarterGui], svc('starterpack', 'StarterPack', S.StarterPack), svc('starterplayer', 'StarterPlayer', S.StarterPlayer), svc('soundservice', 'SoundService', S.SoundService)];
}
function findAny(id) {
  const f = findNode(map, id); if (f) return f;
  const lr = run && liveRoots(); if (!lr) return null;
  let hit = null; const seek = list => { for (const n of list) { if (n.id === id) { hit = { n }; return; } seek(n.c); if (hit) return; } };
  for (const [, , list] of lr) { seek(list); if (hit) return hit; }
  return null;
}
function parentOf(n) { const f = findNode(map, n.id); return f ? f.p : null; }
function rootOf(n) { const f = findNode(map, n.id); return f ? f.root : null; }
function isDesc(anc, n) { let r = false; walk(anc.c, m => { if (m === n) r = true; }); return r; }
function partsOf(n, out = []) {              // delar som följer med när n flyttas (Model/Folder tar med alla underdelar)
  if (isPartCls(n.cls)) out.push(n);
  if (n.cls === 'Model' || n.cls === 'Folder' || isPartCls(n.cls)) for (const c of n.c) if (n.cls === 'Model' || n.cls === 'Folder') partsOf(c, out);
  return out;
}
function selParts() { const s = new Set(); for (const n of sel) for (const p of partsOf(n)) s.add(p); return [...s]; }
function allParts() { const o = []; walk(map.workspace, n => { if (isPartCls(n.cls)) o.push(n); }); return o; }
const sizeXZ = p => (p.rotq % 2 && (p.kind === 'wedge' || p.kind === 'corner')) ? [p.sz, p.sx] : [p.sx, p.sz];

// =====================================================================
//  Three.js-scen
// =====================================================================
const vp = $('#vp');
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
vp.prepend(renderer.domElement);
const canvas = renderer.domElement;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(cam.fov, 1, 0.1, 4000);
scene.add(new THREE.HemisphereLight(0xffffff, 0x667788, 0.85));
const sun = new THREE.DirectionalLight(0xffffff, 0.7); sun.position.set(60, 120, 40); scene.add(sun);
const baseGroup = new THREE.Group(), partsGroup = new THREE.Group(), overlay = new THREE.Group();
scene.add(baseGroup, partsGroup, overlay);
let meshOf = new Map(), world = { parts: [], terrains: [], fx: [], guis: [] }, fx = null, worldGuis = null, terrainObjs = [];
const guiLayer = $('#guiLayer'), worldLayer = $('#worldGuiLayer'), guiBox = $('#guiBox');
let guiInfo = null;

function rebuildBase() {
  while (baseGroup.children.length) baseGroup.remove(baseGroup.children[0]);
  scene.background = new THREE.Color(map.sky);
  const B = map.baseplate;
  if (B.enabled) {
    const g = new THREE.Mesh(new THREE.PlaneGeometry(B.size, B.size), new THREE.MeshLambertMaterial({ color: new THREE.Color(B.color) }));
    g.rotation.x = -Math.PI / 2; baseGroup.add(g);
    const grid = new THREE.GridHelper(B.size, Math.max(1, Math.round(B.size / 4)), 0x3d7c34, 0x3d7c34); grid.position.y = 0.02; baseGroup.add(grid);
  } else {
    const grid = new THREE.GridHelper(512, 64, 0x778899, 0x99aabb); baseGroup.add(grid);
  }
}
function rebuildScene() {
  sceneDirty = false;
  if (fx) { fx.dispose(); fx = null; }
  if (worldGuis) { worldGuis.dispose(); worldGuis = null; }
  for (const o of terrainObjs) { scene.remove(o); if (o.geometry && o.geometry.dispose) o.geometry.dispose(); }
  terrainObjs = [];
  while (partsGroup.children.length) partsGroup.remove(partsGroup.children[0]);
  meshOf = new Map(); world = collectWorld(map);
  for (const p of world.parts) { const m = makePartMesh(p); meshOf.set(p, m); partsGroup.add(m); }
  for (const t of world.terrains) { try { terrainObjs.push(...buildTerrain(t, scene).objs); } catch (e) {} }
  fx = createFx(scene, world.fx, meshOf, id => (findNode(map, id) || {}).n);
  worldGuis = createWorldGuis(worldLayer, world.guis, meshOf, { interactive: false });
}
function rebuildGuiLayer() { guiDirty = false; guiInfo = renderGui(guiLayer, map.startergui, {}); updateGuiBox(); }
const refreshPart = p => { const m = meshOf.get(p); if (m) updatePartMesh(m, p); };

// ---- markering (blå ram) ----
const boxGeo = new THREE.BoxGeometry(1, 1, 1), edgeGeo = new THREE.EdgesGeometry(boxGeo);
const outlineGroup = new THREE.Group(); overlay.add(outlineGroup);
const outlines = [];
function getOutline(i) {
  if (!outlines[i]) {
    const g = new THREE.Group();
    const line = new THREE.LineSegments(edgeGeo, new THREE.LineBasicMaterial({ color: 0x2e9bff, depthTest: false })); line.renderOrder = 900;
    const fill = new THREE.Mesh(boxGeo, new THREE.MeshBasicMaterial({ color: 0x2e9bff, transparent: true, opacity: 0.16, depthTest: false, depthWrite: false })); fill.renderOrder = 899;
    g.add(line, fill); outlineGroup.add(g); outlines[i] = g;
  }
  return outlines[i];
}
function updateOutlines(parts) {
  for (let i = 0; i < Math.max(outlines.length, parts.length); i++) {
    if (i >= parts.length) { if (outlines[i]) outlines[i].visible = false; continue; }
    const g = getOutline(i), p = parts[i], [a, b] = sizeXZ(p);
    g.visible = true; g.position.set(p.x, p.y, p.z); g.scale.set(a * 1.005, p.sy * 1.005, b * 1.005);
    const R = p.p.Rotation || [0, 0, 0]; g.rotation.order = 'YXZ'; g.rotation.set(R[0] * Math.PI / 180, R[1] * Math.PI / 180, R[2] * Math.PI / 180);
  }
}

// ---- handtag: pilar (Move) och skalhandtag (Scale) ----
const AXC = [0xff4040, 0x40d040, 0x4a86ff], AXL = [0xff9a9a, 0xa0f0a0, 0xa0c0ff];
const handleGroup = new THREE.Group(); overlay.add(handleGroup);
const arrows = [], boxHandles = [];
for (let i = 0; i < 3; i++) for (const sgn of [1, -1]) {
  const mk = () => new THREE.MeshBasicMaterial({ color: AXC[i], depthTest: false, transparent: true, opacity: 0.95 });
  const mat = mk(), g = new THREE.Group();
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.7, 8), mat); shaft.position.y = 0.35;
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.3, 14), mat); cone.position.y = 0.85;
  shaft.renderOrder = cone.renderOrder = 1000;
  g.add(shaft, cone);
  if (i === 0) g.rotation.z = -Math.PI / 2 * sgn; else if (i === 1) g.rotation.z = sgn > 0 ? 0 : Math.PI; else g.rotation.x = Math.PI / 2 * sgn;
  handleGroup.add(g); g.visible = false;
  arrows.push({ g, mat, axis: i, sign: sgn, p0: null, p1: null, on: false });
  const mat2 = mk(), b = new THREE.Mesh(boxGeo, mat2); b.renderOrder = 1000; b.visible = false; handleGroup.add(b);
  boxHandles.push({ g: b, mat: mat2, axis: i, sign: sgn, p0: null, p1: null, on: false });
}
let hoverH = null, dragging = null;
function boundsOf(parts) {
  const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
  for (const p of parts) { const [a, b] = sizeXZ(p), h = [a, p.sy, b]; for (let i = 0; i < 3; i++) { mn[i] = Math.min(mn[i], p[KEY[i]] - h[i] / 2); mx[i] = Math.max(mx[i], p[KEY[i]] + h[i] / 2); } }
  return { mn, mx, c: [0, 1, 2].map(i => (mn[i] + mx[i]) / 2), h: [0, 1, 2].map(i => (mx[i] - mn[i]) / 2) };
}
const scalable = () => sel.length === 1 && isPartCls(sel[0].cls);
function updateHandles(parts) {
  for (const h of arrows) { h.on = false; h.g.visible = false; }
  for (const h of boxHandles) { h.on = false; h.g.visible = false; }
  if (!parts.length) return;
  const B = boundsOf(parts), dist = Math.max(1, V.len(V.sub(B.c, cam.pos))), k = dist * 0.085;
  if (tool === 'move') for (const h of arrows) {
    const d = V.mul(AX[h.axis], h.sign), base = V.add(B.c, V.mul(d, B.h[h.axis] + 0.25 * k)), tip = V.add(base, V.mul(d, 1.5 * k));
    h.g.position.set(...base); h.g.scale.setScalar(1.5 * k); h.p0 = base; h.p1 = tip; h.on = true; h.g.visible = true;
  } else if (tool === 'scale' && scalable()) for (const h of boxHandles) {
    const d = V.mul(AX[h.axis], h.sign), pos = V.add(B.c, V.mul(d, B.h[h.axis] + 0.45 * k));
    h.g.position.set(...pos); h.g.scale.setScalar(0.3 * k); h.p0 = h.p1 = pos; h.on = true; h.g.visible = true;
  }
  for (const h of arrows.concat(boxHandles)) h.mat.color.setHex((h === hoverH || (dragging && dragging.h === h)) ? AXL[h.axis] : AXC[h.axis]);
}

// =====================================================================
//  Kamera
// =====================================================================
function applyCamera() {
  const { f } = camBasis(cam);
  camera.fov = cam.fov; camera.position.set(...cam.pos);
  camera.lookAt(cam.pos[0] + f[0], cam.pos[1] + f[1], cam.pos[2] + f[2]);
}
function resize() {
  const w = Math.max(10, vp.clientWidth), h = Math.max(10, vp.clientHeight);
  renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(vp); resize();
const vpSize = () => ({ w: vp.clientWidth || 1, h: vp.clientHeight || 1 });
function mouseXY(e) { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
function focusSel() {
  const { f } = camBasis(cam);
  let c = [0, 4, 0], size = 24;
  const ps = selParts().length ? selParts() : allParts();
  if (ps.length) { const B = boundsOf(ps); c = B.c; size = Math.max(4, ...B.h.map(v => v * 2)) * (selParts().length ? 2.2 : 1.4) + 8; }
  cam.pos = V.sub(c, V.mul(f, size));
}

// =====================================================================
//  Historik / spara / hjälpare
// =====================================================================
let history = [], hIdx = -1, saveTimer = 0;
const liveRbx = () => { try { return run.fr.contentWindow.__rbx; } catch (e) { return null; } };
function liveSync() { try { run.fr.contentWindow.__liveChanged(); } catch (e) { } }      // säg till spelet att trädet/egenskaper ändrats
function commit(keepProps) {
  if (run) { liveSync(); refreshUI(keepProps); return; }          // live-ändringar sparas aldrig (bara klientside tills du stoppar)
  history = history.slice(0, hIdx + 1); history.push(JSON.stringify(map));
  if (history.length > 100) history.shift();
  hIdx = history.length - 1;
  sceneDirty = guiDirty = true; scheduleSave(); refreshUI(keepProps);
}
function restore(json) {
  const ids = sel.map(n => n.id);
  map = decorateAll(JSON.parse(json)); rebuildBase();
  sel = ids.map(id => (findNode(map, id) || {}).n).filter(Boolean);
  rebuildScene(); rebuildGuiLayer(); scheduleSave(); refreshUI();
  if (collab && collab.id && !run && collab.canEdit()) coSend({ kind: 'full', map: sanitizeMap(map) });
}
function coSendDrag(D) {
  if (!collab || !collab.id) return;
  const send = (n, key) => coSend({ kind: 'set', id: n.id, key, value: [...n.p[key]] });
  if (D.type === 'axis' || D.type === 'plane') D.ps.forEach(p => send(p, 'Position'));
  else if (D.type === 'scale') send(D.p, 'Size');
  else if (D.type === 'guiMove') send(D.n, 'Position');
  else if (D.type === 'guiResize') send(D.n, 'Size');
}
function undo() { if (run) return toast('Undo is not available in test mode.'); if (hIdx > 0) { hIdx--; restore(history[hIdx]); } }
function redo() { if (run) return toast('Redo is not available in test mode.'); if (hIdx < history.length - 1) { hIdx++; restore(history[hIdx]); } }
function scheduleSave() { clearTimeout(saveTimer); $('#st-save').textContent = 'Unsaved changes…'; saveTimer = setTimeout(saveDraft, 400); }
function saveDraft() {
  const json = JSON.stringify(map); store.set('rbx_draft', json); store.set('rbx_draft_id', gameId || ''); store.set('rbx_draft_time', String(Date.now()));
  let ok = true; try { ok = localStorage.getItem('rbx_draft') === json; } catch (e) { ok = false; }
  $('#st-save').textContent = ok ? 'Draft saved in this browser' : '⚠ Map too large for browser storage – Play/refresh may use an older draft';
  if (!ok && !saveDraft.warned) { saveDraft.warned = true; toast('This map is larger than the browser allows for the draft (about 5 MB). Remove objects or scripts, or Publish it.', 7000); }
}
function toast(msg, ms = 2400) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), ms); }

// =====================================================================
//  Team Create – realtidssamarbete (js/collab.js + api.php?action=collab_sync)
// =====================================================================
let coNoteTimer = 0;
function coNote(msg) {
  let el = document.getElementById('collabnote');
  if (!el) { el = document.createElement('div'); el.id = 'collabnote'; document.body.appendChild(el); }
  el.textContent = msg; el.classList.add('on');
  clearTimeout(coNoteTimer); coNoteTimer = setTimeout(() => el.classList.remove('on'), 4200);
}
function coGate(what) {
  if (run || !collab || !collab.id || collab.canEdit()) return true;
  coNote('Team Create: your role (' + (ROLE_LABEL[collab.role] || collab.role || 'guest') + ') may not ' + what + '.');
  return false;
}
function coSend(op) { if (collab && collab.id && !run) collab.send(op); }
const coParentSpec = spec => (typeof spec === 'string' || !spec) ? spec : spec.id;   // op.parent: rotnyckel eller nod-id
function coApplyCreate(ev) {
  if (!ev.node || !SCHEMA.classes[ev.node.cls]) return refetchMap();
  const n = decorateAll({ workspace: [JSON.parse(JSON.stringify(ev.node))] }).workspace[0];
  const spec = typeof ev.parent === 'string' ? ev.parent : (findNode(map, ev.parent) || {}).n;
  const list = listOf(spec); if (!list) return refetchMap();
  list.push(n); collapsed.delete(typeof spec === 'string' ? spec : String(spec.id));
  rebuildScene(); rebuildGuiLayer(); refreshUI(); coNote(ev.n + ' added ' + n.name);
}
async function refetchMap() {
  if (!gameId) return;
  try {
    const j = await (await fetch('api.php?action=get&id=' + gameId, { cache: 'no-store' })).json();
    if (!j.map) return;
    const ids = sel.map(n => n.id);
    map = sanitizeMap(j.map); sel = ids.map(id => (findNode(map, id) || {}).n).filter(Boolean);
    rebuildBase(); rebuildScene(); rebuildGuiLayer(); refreshUI();
    coNote('Team Create: the map was updated by a collaborator.');
  } catch (e) { }
}
function onCollabEvent(ev) {
  if (run) { coNote('Team Create: ' + ev.n + ' is editing the game – stop the test to get the changes.'); return; }
  const f = ev.id ? findNode(map, ev.id) : null;
  if (ev.kind === 'set' && f) {
    const def = classProps(f.n.cls)[ev.key];
    if (def) { f.n.p[ev.key] = cleanProp(def, ev.value); if (isPartCls(f.n.cls)) refreshPart(f.n); sceneDirty = guiDirty = true; refreshUI(); coNote(ev.n + ' changed ' + ev.key + ' on ' + f.n.name); }
  }
  else if (ev.kind === 'rename' && f) { f.n.name = String(ev.name || f.n.cls).slice(0, 40); refreshUI(); }
  else if (ev.kind === 'source' && f) { try { scriptEditor.refreshSource(f.n, ev.source); } catch (e) { } }
  else if (ev.kind === 'create') { if (ev.refetch) refetchMap(); else coApplyCreate(ev); }
  else if (ev.kind === 'delete' && f) { const nm = f.n.name; f.l.splice(f.l.indexOf(f.n), 1); sel = sel.filter(q => q !== f.n); rebuildScene(); rebuildGuiLayer(); refreshUI(); coNote(ev.n + ' deleted ' + nm); }
  else if (ev.kind === 'reparent' && f) {
    if (ev.refetch) refetchMap();
    else {
      const spec = ev.parent ? (findNode(map, ev.parent) || {}).n : (ev.root || 'workspace');
      const dest = spec ? listOf(spec) : null;
      if (dest) {
        const old = f.l.indexOf(f.n); if (old >= 0) f.l.splice(old, 1);
        dest.push(f.n); collapsed.delete(typeof spec === 'string' ? spec : String(spec.id));
        rebuildScene(); rebuildGuiLayer(); refreshUI(); coNote(ev.n + ' moved ' + f.n.name);
      }
    }
  }
  else if (ev.kind === 'full') { coNote('Team Create: ' + (ev.n || 'a collaborator') + ' saved the game – refreshing.'); refetchMap(); }
  else if (ev.kind === 'join') { coNote(ev.n + ' joined Team Create (' + (ROLE_LABEL[ev.role] || ev.role) + ').'); if (teamDlgOpen) updateTeamDlg(); }
  else if (ev.kind === 'role') { coNote(ev.n + ' is now ' + (ROLE_LABEL[ev.role] || ev.role) + '.'); if (teamDlgOpen) updateTeamDlg(); }
  else if (ev.kind === 'leave') { coNote(ev.n + ' left Team Create.'); if (teamDlgOpen) updateTeamDlg(); }
  else if (ev.kind === 'operror') coNote('Team Create: a change could not be applied (' + (ev.error || '?') + ').');
  else if (ev.kind === 'denied') coNote('Team Create: ' + ev.n + ' tried to edit without permission.');
}
function renderPropsIfMine(n) { if (sel.includes(n)) renderProps(); }
function focusPoint() {
  const ps = selParts();
  if (ps.length) { let x = 0, y = 0, z = 0; for (const p of ps) { x += p.x; y += p.y; z += p.z; } return [r3(x / ps.length), r3(y / ps.length), r3(z / ps.length)]; }
  const { f } = camBasis(cam); return [r3(cam.pos[0] + f[0] * 20), r3(cam.pos[1] + f[1] * 20), r3(cam.pos[2] + f[2] * 20)];
}
function collabStatus() {
  let el = document.getElementById('collabbar');
  if (!collab || !collab.id) { if (el) el.remove(); return; }
  if (!el) { el = document.createElement('div'); el.id = 'collabbar'; el.onclick = teamDialog; document.body.appendChild(el); }
  const n = collab.peers().length + 1;
  const err = collab.online ? '' : String(collab.err || 'offline');
  el.classList.toggle('off', !collab.online);
  el.textContent = '👥 Team Create: ' + n + ' online' + (collab.online ? '' : ' (offline – ' + err.slice(0, 60) + ')');
  el.title = 'Open Team Create' + (collab.online ? '' : '\nSenaste felet: ' + err);
}
let coSig = '';
function coPresenceSig() {
  try { return collab.peers().map(p => [p.uid, p.c, (p.sel || []).join(','), (p.open || []).join(','), p.cur ? p.cur.id : 0, p.s || ''].join('|')).sort().join(';'); } catch (e) { return ''; }
}
function collabStart(id, role) {
  const btn = document.getElementById('b-team'); if (btn) btn.hidden = !id || !USER;
  if (!id || !USER) { if (collab) { collab.stop(); collab = null; } collabStatus(); return; }
  if (collab) collab.stop();
  collab = createCollab({ gameId: id, me: USER });
  collab.role = role || collab.role;
  collab.onEvent(onCollabEvent);
  collab.onState(() => { collabStatus(); try { scriptEditor.setPeers(collab.peers()); } catch (e) { } const sig = coPresenceSig(); if (sig !== coSig) { coSig = sig; if (!run) renderExplorer(); if (teamDlgOpen) updateTeamDlg(); } });
  collab.start();
  collabStatus();
}
setInterval(() => {
  if (!collab || !collab.id) return;
  const act = scriptEditor.docs && scriptEditor.active >= 0 ? scriptEditor.docs[scriptEditor.active] : null;
  const cf = camBasis(cam).f;
  collab.setPresence({
    s: run ? 'Testing Game' : (act ? 'Editing Script' : (sel.length ? 'Selecting Part' : 'Working in Workspace')),
    sel: sel.map(n => n.id).slice(0, 60),
    cur: act ? scriptEditor.cursorState() : null,
    pos: coMousePt || focusPoint(),
    dir: [r3(cf[0]), r3(cf[1]), r3(cf[2])],
    open: scriptEditor.openIds ? scriptEditor.openIds() : [],
  });
  try { scriptEditor.setPeers(collab.peers()); } catch (e) { }
  const sig = coPresenceSig(); if (sig !== coSig) { coSig = sig; if (!run) renderExplorer(); if (teamDlgOpen) updateTeamDlg(); }
}, 600);
const CO_UP = new THREE.Vector3(0, 1, 0);
function coMakeOverlay(color, name) {
  const grp = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.72, depthWrite: false });
  const solid = new THREE.MeshBasicMaterial({ color });
  const sphere = new THREE.Mesh(new THREE.SphereGeometry(0.55, 18, 14), mat);           // genomskinlig sfaer = rotationscentrum (gruppens origo)
  const arrow = new THREE.Group();                                                      // pilen byggs uppåt laengs +Y och roteras runt ORIGO (sfaerens mittpunkt)
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.34, 1.25, 14), solid); cone.position.y = 1.05;   // bas vid sfaerens yta, spets utaat
  const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.9, 10), solid); tail.position.y = 0;  // genom sfaerens centrum
  arrow.add(cone); arrow.add(tail);
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 48;
  const cx = cv.getContext('2d');
  cx.fillStyle = color; cx.font = 'bold 30px system-ui, sans-serif'; cx.textBaseline = 'middle';
  cx.fillText(String(name || '?'), 4, 24);
  const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), depthTest: false, transparent: true }));
  spr.scale.set(7, 1.31, 1); spr.position.y = 1.9;
  grp.add(sphere); grp.add(arrow); grp.add(spr);
  grp.renderOrder = 5;
  const box = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), new THREE.LineBasicMaterial({ color, depthTest: false, transparent: true, opacity: 0.9 }));
  box.visible = false;
  return { grp, arrow, box, tq: new THREE.Quaternion(), sc: 2.5 };
}
let coMouse = null, coMousePt = null;                   // 3D-punkten beraknas om BARA nar musen roer sig – kamerarotation faar aldrig flytta markoeren
addEventListener('mousemove', e => {
  coMouse = [e.clientX, e.clientY];
  const w = vp.clientWidth || 1, h = vp.clientHeight || 1, rc = canvas.getBoundingClientRect();
  const r = rayFromScreen(cam, coMouse[0] - rc.left, coMouse[1] - rc.top, w, h); if (!r) return;
  const g = rayPlaneY(r.o, r.d, 0);
  const hit = g || [r.o[0] + r.d[0] * 30, r.o[1] + r.d[1] * 30, r.o[2] + r.d[2] * 30];
  coMousePt = [r3(clamp(hit[0], -2000, 2000)), r3(clamp(hit[1], -100, 2000)), r3(clamp(hit[2], -2000, 2000))];
});
function collab3D(dt) {
  if (!collab || !collab.id) { for (const o of coOverlays.values()) o.grp.visible = false; return; }
  const peers = collab.peers();
  const k = Math.min(1, (dt || 0.016) * 8);           // mjuk interpolation: position + rotation följer utan hack
  for (const p of peers) {
    const okey = p.key || ('u' + p.uid);               // keya per SESSION – uid kolliderar när samma konto har två fönster
    let o = coOverlays.get(okey);
    if (!o) { o = coMakeOverlay(p.c, p.n); scene.add(o.grp); scene.add(o.box); coOverlays.set(okey, o); }
    o.grp.visible = !!p.pos;
    if (p.pos) {                                        // position aendras ENDAST nar collaboratorns musposition i vaerlden aendras
      o.grp.position.x += (p.pos[0] - o.grp.position.x) * k;
      o.grp.position.y += (p.pos[1] - o.grp.position.y) * k;
      o.grp.position.z += (p.pos[2] - o.grp.position.z) * k;
    }
    const dist = Math.max(3, V.len(V.sub(o.grp.position, cam.pos)));   // konstant skaermstorlek (som i Roblox): skala med avstaandet, mjukt
    const tsc = clamp(dist * 0.11, 1.6, 14);
    o.sc += (tsc - o.sc) * k;
    o.grp.scale.setScalar(o.sc);
    if (p.dir && (p.dir[0] || p.dir[1] || p.dir[2])) {  // pilen roterar runt sfaerens mittpunkt (gruppens origo) mot kamerariktningen; slerp goer rotationen mjuk
      o.tq.setFromUnitVectors(CO_UP, new THREE.Vector3(p.dir[0], p.dir[1], p.dir[2]).normalize());
      o.arrow.quaternion.slerp(o.tq, k);
    }
    const f = p.sel && p.sel[0] ? findNode(map, p.sel[0]) : null, part = f && isPartCls(f.n.cls) ? f.n : null;
    o.box.visible = !!part;
    if (part) { o.box.scale.set(Math.max(0.1, part.sx + 0.15), Math.max(0.1, part.sy + 0.15), Math.max(0.1, part.sz + 0.15)); o.box.position.set(part.x, part.y, part.z); }
  }
  const keys = new Set(peers.map(p => p.key || ('u' + p.uid)));
  for (const [okey, o] of coOverlays) if (!keys.has(okey)) { scene.remove(o.grp); scene.remove(o.box); coOverlays.delete(okey); }
}
function coMarkers(id) {
  if (!collab || !collab.id) return '';
  let out = '';
  for (const p of collab.peers()) {
    if ((p.sel || []).includes(id)) out += '<span class="com" style="background:' + p.c + '" title="' + esc(p.n) + ' has selected this"></span>';
    if ((p.open || []).includes(id)) out += '<span class="com edit" style="background:' + p.c + '" title="' + esc(p.n) + ' is editing this script">✎</span>';
  }
  return out;
}
let teamDlg = null, teamDlgOpen = false;
const coColor = m => PALETTE[((+m.o) || 0) % PALETTE.length];
function teamDialog() {
  if (!collab || !collab.id) { toast('Open a published game to use Team Create.'); return; }
  teamDlg = modal('<h2>👥 Team Create</h2><div id="tc-body"></div><div style="padding:0 14px 8px;color:#888;font-size:12px">Build ' + ((window.STUDIO_CFG && window.STUDIO_CFG.build) || 'okänd – gammal kod?') + ' · Roll: ' + (ROLE_LABEL[collab.role] || collab.role || '?') + ' · seq ' + (collab.seq | 0) + (collab.online ? '' : ' · <b style="color:#c0392b">OFFLINE: ' + String(collab.err || '?').slice(0, 120) + '</b>') + '</div><div class="acts"><button class="b" data-a="x">Close</button></div>');
  teamDlg.el.addEventListener('click', e => { if (e.target.dataset.a === 'x') teamDlg.close(); });
  teamDlgOpen = true; updateTeamDlg();
}
function updateTeamDlg() {
  if (!teamDlgOpen || !teamDlg || !document.body.contains(teamDlg.el)) { teamDlgOpen = false; return; }
  const body = teamDlg.el.querySelector('#tc-body');
  const members = collab.members || {}, pres = collab.presence || {};
  const ownerUid = +(Object.entries(members).find(([, m]) => m.r === 'owner') || [0])[0];
  const keepInv = body.querySelector('#tc-user') ? body.querySelector('#tc-user').value : '';
  const rows = Object.entries(members).sort((a, b) => (+a[1].o || 0) - (+b[1].o || 0)).map(([uid, m]) => {
    const presOf = u2 => { for (const q of Object.values(pres)) if ((+q.u || 0) === +u2) return q; return pres[String(u2)] || null; };   // presence keyas per session
    const p = presOf(uid), online = p && (Date.now() / 1000 - (+p.t || 0)) <= 12;
    const st = online ? (p.s || 'Online') : 'Offline';
    const roleSel = collab.role === 'owner' && +uid !== ownerUid
      ? '<select class="tc-role" data-uid="' + uid + '">' + ROLES.filter(r => r !== 'owner').map(r => '<option value="' + r + '"' + (m.r === r ? ' selected' : '') + '>' + ROLE_LABEL[r] + '</option>').join('') + '</select>'
      : '<span class="tc-role">' + (ROLE_LABEL[m.r] || m.r) + '</span>';
    const rm = (collab.role === 'owner' || collab.role === 'admin') && +uid !== ownerUid && !(collab.role === 'admin' && m.r === 'admin')
      ? '<button class="tc-rm" data-uid="' + uid + '" title="Remove from Team Create">✕</button>' : '';
    return '<div class="tcr"><span class="tc-dot" style="background:' + coColor(m) + '"></span><span class="tc-nm">' + esc(m.n || ('User ' + uid)) + '</span>' + roleSel + '<span class="tc-st' + (online ? ' on' : '') + '">' + esc(st) + '</span>' + rm + '</div>';
  }).join('');
  const inv = (collab.role === 'owner' || collab.role === 'admin')
    ? '<div class="tcr inv"><input id="tc-user" placeholder="Username" maxlength="40" autocomplete="off"><select id="tc-role2">' + ROLES.filter(r => r !== 'owner').map(r => '<option value="' + r + '"' + (r === 'developer' ? ' selected' : '') + '>' + ROLE_LABEL[r] + '</option>').join('') + '</select><button class="b" id="tc-invite">Invite</button></div>'
    : '';
  const note = '<div class="tc-note">Max 5 collaborators (' + Math.max(0, Object.keys(members).length - 1) + '/5 used). Owner has full control · Admin manages members · Developer edits everything · Tester tests · Viewer watches. ' + (ROLE_INFO[collab.role] || '') + '</div>';
  body.innerHTML = rows + inv + note;
  const invIn = body.querySelector('#tc-user'); if (invIn) { invIn.value = keepInv; invIn.focus(); try { invIn.setSelectionRange(keepInv.length, keepInv.length); } catch (e) { } }
  body.querySelectorAll('.tc-role[data-uid]').forEach(sel2 => sel2.onchange = () => collab.setRole(+sel2.dataset.uid, sel2.value).then(updateTeamDlg).catch(e => coNote(e.message)));
  body.querySelectorAll('.tc-rm').forEach(b2 => b2.onclick = () => collab.remove(+b2.dataset.uid).then(updateTeamDlg).catch(e => coNote(e.message)));
  const invBtn = body.querySelector('#tc-invite');
  if (invBtn) invBtn.onclick = () => { const u = body.querySelector('#tc-user').value.trim(); if (!u) return; collab.invite(u, body.querySelector('#tc-role2').value).then(() => { coNote('Invited ' + u + '.'); updateTeamDlg(); }).catch(e => coNote(e.message)); };
}
const hasModal = () => !!document.querySelector('.ov');
function modal(html) {
  const o = document.createElement('div'); o.className = 'ov'; o.innerHTML = '<div class="dlg">' + html + '</div>';
  document.body.appendChild(o);
  const close = () => o.remove();
  o.addEventListener('mousedown', e => { if (e.target === o) close(); });
  return { el: o, close };
}
function setSel(list) { sel = list; refreshUI(); }
function defaultMap() {
  const m = newMap(), s = newInstance('SpawnLocation', 1);
  s.name = 'SpawnLocation'; s.p.Position = [0, 0.5, 0]; s.p.Size = [6, 1, 6]; s.p.Color = '#6d6e68';
  m.workspace.push(s); return m;
}
function loadMap(m, id) {
  map = sanitizeMap(m); gameId = id || null; sel = []; collapsed.clear();
  rebuildBase(); rebuildScene(); rebuildGuiLayer(); history = []; hIdx = -1; commit(); focusSel();
  syncItemRig();
}

// =====================================================================
//  Redigera instanser
// =====================================================================
function topAt(x, z) { let t = 0; for (const p of allParts()) { const [a, b] = sizeXZ(p); if (Math.abs(x - p.x) <= a / 2 && Math.abs(z - p.z) <= b / 2) t = Math.max(t, p.y + p.sy / 2); } return t; }
function hiddenReason(n) {            // varför syns inte ett UI-objekt i spelet?
  if ((SCHEMA.classes[n.cls] || {}).cat !== 'Interface (GUI)') return '';
  const f = findNode(map, n.id); if (!f) return '';
  if (n.cls === 'ScreenGui') return (f.root === 'startergui' && !f.p) ? '' : 'A ScreenGui only works directly inside StarterGui.';
  if (n.cls === 'SurfaceGui' || n.cls === 'BillboardGui') return ((f.p && isPartCls(f.p.cls)) || n.p.Adornee) ? '' : 'Put it inside a Part (or set Adornee) so it is shown on that part.';
  let a = f.p;
  while (a) { if (a.cls === 'ScreenGui') { const ff = findNode(map, a.id); return ff.root === 'startergui' && !ff.p ? '' : 'Its ScreenGui must be directly inside StarterGui.'; } if (a.cls === 'SurfaceGui' || a.cls === 'BillboardGui') return ''; a = parentOf(a); }
  return 'Not visible in game: it must be inside a ScreenGui (in StarterGui).';
}
function insertInstance(cls, parentSpec, opts = {}) {
  if (!SCHEMA.classes[cls]) return null;
  if (!run && !coGate('insert objects')) return null;
  if (parentSpec === '') parentSpec = DEFAULT_ROOT[cls] || 'workspace';     // ingen markering: skript/remotes hamnar i rätt tjänst
  if (run && cls === 'Script' && parentSpec === 'serverscriptservice') parentSpec = 'workspace';
  if (run && (typeof parentSpec === 'string' ? SERVER_ROOTS.has(parentSpec) : SERVER_ROOTS.has(rootOf(parentSpec)))) { toast(NO_SERVER, 5500); return null; }
  const n = newInstance(cls, newId());
  if (opts.name) n.name = opts.name;
  if (/^Text(Label|Button|Box)$/.test(cls) && typeof parentSpec === 'object' && parentSpec.cls === 'BillboardGui') Object.assign(n.p, { Size: [1, 0, 1, 0], TextSize: 28, TextScaled: false });   // håller samma pixelstorlek oavsett avstånd
  if (opts.p) Object.assign(n.p, opts.p);
  if (isPartCls(cls)) {                           // placera framför kameran
    const { f } = camBasis(cam), hit = rayPlaneY(cam.pos, f, 0), sz = n.p.Size;
    let x, z; const d = hit ? V.len(V.sub(hit, cam.pos)) : 0;
    if (hit && d < 120 && d > 3) { x = hit[0]; z = hit[2]; } else { x = cam.pos[0] + f[0] * 20; z = cam.pos[2] + f[2] * 20; }
    const s = snapMove(); x = r3(snapTo(x, s)); z = r3(snapTo(z, s));
    if (!opts.keepPos) n.p.Position = [x, r3(topAt(x, z) + sz[1] / 2), z];
  }
  if (run) { n.clientOnly = true; if (cls === 'Script') toast('Scripts created on the client are not seen by the server, so this Script will not run (use a LocalScript).', 5500); else if (cls === 'LocalScript' && !liveRbx()) toast('This game had no scripts when the test started – restart the test to run new scripts.', 4500); }
  const list = listOf(parentSpec);
  list.push(n);
  collapsed.delete(typeof parentSpec === 'string' ? parentSpec : String(parentSpec.id));
  sel = [n]; commit();
  coSend({ kind: 'create', node: JSON.parse(JSON.stringify(n)), parent: coParentSpec(parentSpec) });
  const why = hiddenReason(n); if (why) toast(cls + ' inserted. ' + why, 4500);
  return n;
}
function quickPart(kind) {
  const t = sel.length === 1 && (sel[0].cls === 'Model' || sel[0].cls === 'Folder') ? sel[0] : 'workspace';
  const m = { block: ['Part', 'Part', { Shape: 'Block' }], ball: ['Part', 'Ball', { Shape: 'Ball', Size: [4, 4, 4] }], cylinder: ['Part', 'Cylinder', { Shape: 'Cylinder', Size: [2, 4, 2] }], wedge: ['WedgePart', 'WedgePart', {}], spawn: ['SpawnLocation', 'SpawnLocation', {}] }[kind];
  insertInstance(m[0], t, { name: m[1], p: m[2] });
}
function quickGui(cls) {
  if (cls === 'ScreenGui') return insertInstance(cls, 'startergui');
  const mod = cls.startsWith('UI');
  let t = sel.length === 1 ? sel[0] : null;
  if (t && (SCHEMA.classes[t.cls] || {}).cat !== 'Interface (GUI)') t = null;
  if (t && !mod && /^UI(Corner|ListLayout|GridLayout|Stroke|Gradient)$/.test(t.cls)) t = parentOf(t);
  if (mod && !t) return toast('Select a Frame, TextLabel, TextButton … first (or use + in the Explorer).', 3500);
  if (!t) { t = map.startergui.find(x => x.cls === 'ScreenGui') || insertInstance('ScreenGui', 'startergui'); }
  insertInstance(cls, t);
}
function deleteSel() {
  if (!sel.length) return;
  if (!run && !coGate('delete objects')) return;
  const ids = sel.map(n => n.id);
  for (const n of sel) { const f = findNode(map, n.id); if (f) f.l.splice(f.l.indexOf(n), 1); }
  sel = []; commit();
  for (const id of ids) coSend({ kind: 'delete', id });
}
function cloneTree(n) { const c = JSON.parse(JSON.stringify(n)); let id = newId(); (function re(x) { x.id = id++; x.c.forEach(re); })(c); return decorateAll({ workspace: [c] }).workspace[0]; }
function duplicateSel() {
  if (!sel.length) return;
  if (!run && !coGate('duplicate objects')) return;
  const out = [];
  for (const n of sel) {
    const f = findNode(map, n.id); if (!f) continue;
    const c = cloneTree(n); if (run) walk([c], x => { x.clientOnly = true; }); f.l.splice(f.l.indexOf(n) + 1, 0, c); out.push(c);
    coSend({ kind: 'create', node: JSON.parse(JSON.stringify(c)), parent: coParentSpec(f.p || f.root) });
  }
  sel = out; commit(); toast('Duplicated');
}
function moveTo(n, spec, index) {         // flytta (ändra Parent). spec = nod | 'workspace' | 'startergui'
  const f = findNode(map, n.id); if (!f) return false;
  if (!run && !coGate('move objects')) return false;
  if (typeof spec !== 'string' && (spec === n || isDesc(n, spec))) { toast("An object can't be placed inside itself."); return false; }
  const dest = listOf(spec), old = f.l.indexOf(n);
  f.l.splice(old, 1);
  let i = index === undefined || index > dest.length ? dest.length : index;
  if (dest === f.l && old < i) i--;
  dest.splice(Math.max(0, i), 0, n);
  collapsed.delete(typeof spec === 'string' ? spec : String(spec.id));
  sel = [n]; commit();
  coSend({ kind: 'reparent', id: n.id, parent: typeof spec === 'string' ? 0 : spec.id, root: typeof spec === 'string' ? spec : ((findNode(map, spec.id) || {}).root || 'workspace') });
  const why = hiddenReason(n); if (why) toast(why, 4000);
  return true;
}
function rotateSel() {
  const ps = selParts(); if (!ps.length) return;
  const B = boundsOf(ps);
  for (const p of ps) {
    const dx = p.x - B.c[0], dz = p.z - B.c[2];
    if (ps.length > 1) { p.x = r3(B.c[0] + dz); p.z = r3(B.c[2] - dx); }
    if (p.cls === 'WedgePart' || p.cls === 'CornerWedgePart') p.rotq = p.rotq + 1; else [p.sx, p.sz] = [p.sz, p.sx];
    refreshPart(p);
  }
  commit();
}
function toggleProp(k) {
  const ps = selParts(); if (!ps.length) return;
  const v = !ps[0].p[k]; for (const p of ps) p.p[k] = v; commit();
}
function pickPart(x, y) {
  const { w, h } = vpSize(), r = rayFromScreen(cam, x, y, w, h);
  let best = null, bt = Infinity;
  for (const p of allParts()) {
    const [a, b] = sizeXZ(p);
    const t = rayBox(r.o, r.d, [p.x - a / 2, p.y - p.sy / 2, p.z - b / 2], [p.x + a / 2, p.y + p.sy / 2, p.z + b / 2]);
    if (t !== null && t < bt) { bt = t; best = p; }
  }
  return best ? { part: best, t: bt, ray: r } : null;
}
function pickHandle(x, y) {
  const { w, h } = vpSize(); let best = null, bd = Infinity;
  for (const hd of (tool === 'move' ? arrows : tool === 'scale' ? boxHandles : [])) {
    if (!hd.on) continue;
    const a = project(cam, hd.p0, w, h), b = project(cam, hd.p1, w, h); if (!a || !b) continue;
    const d = distSeg2D(x, y, a.x, a.y, b.x, b.y) - (tool === 'scale' ? 4 : 0);
    if (d < 10 && d < bd) { bd = d; best = hd; }
  }
  return best;
}

// =====================================================================
//  UI-objekt ovanpå 3D-vyn
// =====================================================================
const HANDLES = { n: [50, 0, 'ns'], s: [50, 100, 'ns'], e: [100, 50, 'ew'], w: [0, 50, 'ew'], ne: [100, 0, 'nesw'], nw: [0, 0, 'nwse'], se: [100, 100, 'nwse'], sw: [0, 100, 'nesw'] };
guiBox.innerHTML = Object.entries(HANDLES).map(([k, [x, y, c]]) => `<div class="gh" data-h="${k}" style="left:${x}%;top:${y}%;cursor:${c}-resize"></div>`).join('');
const guiSelNode = () => sel.length === 1 && isGuiObjectCls(sel[0].cls) && guiInfo && guiInfo.els.has(sel[0].id) ? sel[0] : null;
function updateGuiBox() {
  const n = guiSelNode(), el = n ? guiInfo.els.get(n.id) : null;
  if (!el || !el.offsetParent) { guiBox.style.display = 'none'; return; }
  const r = el.getBoundingClientRect(), v = vp.getBoundingClientRect();
  Object.assign(guiBox.style, { display: 'block', left: (r.left - v.left) + 'px', top: (r.top - v.top) + 'px', width: r.width + 'px', height: r.height + 'px' });
  guiBox.classList.toggle('h', tool === 'scale');
}
function guiHit(cx, cy) {
  if (!guiInfo) return null;
  let best = null, bi = -1;
  guiInfo.order.forEach((n, i) => {
    if (n.cls === 'ScreenGui') return;
    const el = guiInfo.els.get(n.id); if (!el || !el.offsetParent) return;
    const r = el.getBoundingClientRect();
    if (cx < r.left || cx > r.right || cy < r.top || cy > r.bottom) return;
    if (!best || n.p.ZIndex > best.p.ZIndex || (n.p.ZIndex === best.p.ZIndex && i > bi)) { best = n; bi = i; }
  });
  return best;
}
guiBox.addEventListener('mousedown', e => {
  const h = e.target.dataset.h, n = guiSelNode(); if (!h || !n || e.button !== 0 || tool !== 'scale') return;
  e.preventDefault(); e.stopPropagation();
  dragging = { type: 'guiResize', h, n, cx: e.clientX, cy: e.clientY, pos: [...n.p.Position], size: [...n.p.Size], moved: false };
});

// =====================================================================
//  Mus – vänsterklick + dra = titta (ingen högerknapp behövs)
// =====================================================================
let rmb = false, freeLook = false, press = null;
function setFreeLook(on) {
  if (on && document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
  freeLook = on; $('#b-free').classList.toggle('on', on);
  if (on) { try { const pr = canvas.requestPointerLock(); if (pr && pr.catch) pr.catch(() => { freeLook = false; $('#b-free').classList.remove('on'); toast('Could not lock the mouse – click the viewport and try Tab again.', 3500); }); } catch (err) {} toast('Free look: move the mouse to look · W A S D Q E fly · Tab or Esc to exit', 3500); }
  else if (document.pointerLockElement) document.exitPointerLock();
}
document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && freeLook) { freeLook = false; $('#b-free').classList.remove('on'); } });
$('#b-free').onclick = () => setFreeLook(!freeLook);
const look = (dx, dy, k) => { cam.yaw -= dx * k; cam.pitch = clamp(cam.pitch - dy * k, -1.55, 1.55); };
canvas.addEventListener('contextmenu', e => e.preventDefault());
canvas.addEventListener('mousedown', e => {
  if (freeLook) return;
  if (e.button === 2) { rmb = true; try { const pr = canvas.requestPointerLock(); if (pr && pr.catch) pr.catch(() => {}); } catch (err) {} return; }
  if (e.button !== 0) return;
  if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
  const { x, y } = mouseXY(e), { w, h } = vpSize(), multi = e.ctrlKey || e.shiftKey || e.metaKey;
  press = { x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, moved: false, multi, mx: x, my: y, click: null };  // standard: titta
  const gh = guiHit(e.clientX, e.clientY);
  if (tool === 'select') { press.click = { gh }; return; }
  if (tool === 'move' && gh && sel.includes(gh) && isGuiObjectCls(gh.cls)) {
    press = null; dragging = { type: 'guiMove', n: gh, cx: e.clientX, cy: e.clientY, pos: [...gh.p.Position], moved: false }; return;
  }
  const hd = pickHandle(x, y);
  const ps = selParts();
  if (hd && ps.length) {
    const r = rayFromScreen(cam, x, y, w, h), B = boundsOf(ps), a = AX[hd.axis];
    if (tool === 'move') {
      const t0 = lineClosest(B.c, a, r.o, r.d); if (t0 === null) return;
      press = null; dragging = { type: 'axis', h: hd, a, t0, c0: B.c, starts: ps.map(p => [p.x, p.y, p.z]), ps, moved: false };
    } else if (tool === 'scale' && scalable()) {
      const p = sel[0], i = hd.axis, s = hd.sign, c0 = [p.x, p.y, p.z];
      const t0 = lineClosest(c0, a, r.o, r.d); if (t0 === null) return;
      press = null; dragging = { type: 'scale', h: hd, a, i, s, t0, p, fixed: c0[i] - s * p[SKEY[i]] / 2, moveFace0: c0[i] + s * p[SKEY[i]] / 2, c0, moved: false };
    }
    return;
  }
  if (tool === 'move' && !gh) {          // dra själva delen i sidled
    const hit = pickPart(x, y);
    if (hit && ps.includes(hit.part)) {
      const pt = V.add(hit.ray.o, V.mul(hit.ray.d, hit.t));
      press = null; dragging = { type: 'plane', y: pt[1], p0: pt, starts: ps.map(p => [p.x, p.z]), ps, moved: false, sx: x, sy: y };
    }
  }
});
addEventListener('mousemove', e => {
  if (rmb || freeLook) { look(e.movementX, e.movementY, freeLook ? 0.0035 : 0.005); return; }
  if (press) {
    const dx = e.clientX - press.lx, dy = e.clientY - press.ly; press.lx = e.clientX; press.ly = e.clientY;
    if (!press.moved && Math.hypot(e.clientX - press.x, e.clientY - press.y) < 4) return;
    press.moved = true; look(dx, dy, 0.005); canvas.style.cursor = 'grabbing'; return;
  }
  const { x, y } = mouseXY(e), { w, h } = vpSize();
  if (!dragging) {
    if (e.target === canvas) { const hd = pickHandle(x, y); if (hd !== hoverH) { hoverH = hd; canvas.style.cursor = hd ? 'pointer' : 'default'; } }
    return;
  }
  const D = dragging;
  if (D.type === 'guiMove' || D.type === 'guiResize') {
    const dx = Math.round(e.clientX - D.cx), dy = Math.round(e.clientY - D.cy), n = D.n, P = n.p.Position, S = n.p.Size, a = n.p.AnchorPoint;
    if (D.type === 'guiMove') {
      if (!D.moved && Math.hypot(dx, dy) < 3) return;
      P[1] = D.pos[1] + dx; P[3] = D.pos[3] + dy;
    } else {
      const H = D.h;
      if (H.includes('e')) { S[1] = D.size[1] + dx; P[1] = D.pos[1] + a[0] * dx; }
      if (H.includes('w')) { S[1] = D.size[1] - dx; P[1] = D.pos[1] + (1 - a[0]) * dx; }
      if (H.includes('s')) { S[3] = D.size[3] + dy; P[3] = D.pos[3] + a[1] * dy; }
      if (H.includes('n')) { S[3] = D.size[3] - dy; P[3] = D.pos[3] + (1 - a[1]) * dy; }
    }
    for (const i of [1, 3]) { P[i] = r3(P[i]); S[i] = r3(S[i]); }
    D.moved = true; rebuildGuiLayer(); syncProps(); return;
  }
  const r = rayFromScreen(cam, x, y, w, h);
  if (D.type === 'plane') {
    if (!D.moved && Math.hypot(x - D.sx, y - D.sy) < 4) return;
    const pt = rayPlaneY(r.o, r.d, D.y); if (!pt) return;
    const s = snapMove(), dx = snapTo(pt[0] - D.p0[0], s), dz = snapTo(pt[2] - D.p0[2], s);
    D.ps.forEach((p, i) => { p.x = r3(D.starts[i][0] + dx); p.z = r3(D.starts[i][1] + dz); refreshPart(p); });
    D.moved = true; syncProps();
  } else if (D.type === 'axis') {
    const t = lineClosest(D.c0, D.a, r.o, r.d); if (t === null) return;
    const delta = snapTo(t - D.t0, snapMove()), i = D.h.axis;
    D.ps.forEach((p, n) => { p[KEY[i]] = r3(D.starts[n][i] + delta); refreshPart(p); });
    D.moved = true; syncProps();
  } else if (D.type === 'scale') {
    const t = lineClosest(D.c0, D.a, r.o, r.d); if (t === null) return;
    const i = D.i, s = D.s, p = D.p, face = D.moveFace0 + (t - D.t0);
    const size = Math.max(0.1, snapTo((face - D.fixed) * s, snapScale()) || 0.1);
    p[SKEY[i]] = r3(size); p[KEY[i]] = r3(D.fixed + s * size / 2);
    refreshPart(p); D.moved = true; syncProps();
  }
});
addEventListener('mouseup', e => {
  if (e.button === 2) { rmb = false; if (!freeLook && document.pointerLockElement) document.exitPointerLock(); }
  if (e.button !== 0) return;
  canvas.style.cursor = 'default';
  if (press) {                                   // klick utan rörelse i Select = markera
    const P = press; press = null;
    if (!P.moved && P.click) {
      const gh = P.click.gh, hit = gh ? null : pickPart(P.mx, P.my), n = gh || (hit && hit.part) || null;
      if (n) setSel(P.multi ? (sel.includes(n) ? sel.filter(q => q !== n) : [...sel, n]) : [n]); else if (!P.multi) setSel([]);
    }
  }
  if (dragging) { const m = dragging.moved, D = dragging; dragging = null; if (m) { commit(true); coSendDrag(D); } }
});
canvas.addEventListener('wheel', e => {
  e.preventDefault();
  const { f } = camBasis(cam), g = rayPlaneY(cam.pos, f, 0), dist = g ? V.len(V.sub(g, cam.pos)) : 25;
  cam.pos = V.add(cam.pos, V.mul(f, clamp(dist * 0.15, 1, 80) * (e.deltaY < 0 ? 1 : -1)));
}, { passive: false });
addEventListener('blur', () => { rmb = false; press = null; keys.clear(); });

// =====================================================================
//  Tangentbord
// =====================================================================
const keys = new Set();
addEventListener('keydown', e => {
  if (run) return;
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);
  if (typing || hasModal()) { if ((e.key === 'Escape' || e.key === 'Enter') && typing && e.target.type !== 'textarea') e.target.blur(); return; }
  const ctrl = e.ctrlKey || e.metaKey;
  if (ctrl) {
    const k = e.key.toLowerCase();
    if (k === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
    else if (k === 'y') { e.preventDefault(); redo(); }
    else if (k === 'd') { e.preventDefault(); duplicateSel(); }
    else if (k === 's') { e.preventDefault(); saveDraft(); toast('Saved in this browser'); }
    return;
  }
  if (e.code === 'Delete' || e.code === 'Backspace') { e.preventDefault(); deleteSel(); return; }
  if (e.code === 'Escape') { document.querySelectorAll('.ctx').forEach(x => x.remove()); setSel([]); return; }
  if (e.code === 'Tab') { e.preventDefault(); setFreeLook(!freeLook); return; }
  if (!rmb) {
    if (e.code === 'Digit1') return setTool('look');
    if (e.code === 'Digit2') return setTool('select');
    if (e.code === 'Digit3') return setTool('move');
    if (e.code === 'Digit4') return setTool('scale');
    if (e.code === 'KeyR') return rotateSel();
    if (e.code === 'KeyF') return focusSel();
  }
  if (/^(Arrow|Space)/.test(e.code)) e.preventDefault();
  keys.add(e.code);
});
addEventListener('focusin', () => keys.clear());
addEventListener('keyup', e => keys.delete(e.code));

// =====================================================================
//  Insert-meny (vilken klass som helst i vilken instans som helst)
// =====================================================================
const CATC = { 'Values & Events': '#8a5cc7', 'Scripting': '#2f9e6b', 'Character': '#c9822b', '3D Parts & Building': '#6b6f73', 'Effects & Lighting': '#c7742a', 'Interface (GUI)': '#3a6fb5' };
function showInsertMenu(x, y, spec, preset) {
  document.querySelectorAll('.ctx').forEach(e => e.remove());
  const parent = /^\d+$/.test(spec) ? (findNode(map, +spec) || {}).n : spec;
  if (!parent) return;
  const m = document.createElement('div'); m.className = 'ctx ins';
  m.style.left = Math.max(4, Math.min(x, innerWidth - 250)) + 'px'; { const top = Math.max(4, Math.min(y, innerHeight - 260)); m.style.top = top + 'px'; m.style.maxHeight = (innerHeight - top - 10) + 'px'; }
  let h = `<div class="ititle">Insert into ${esc(typeof parent === 'string' ? ROOTS[parent] : parent.name)}</div><input type="text" class="isearch" placeholder="Search class…" autocomplete="off"><div class="ilist">`;
  for (const cat of SCHEMA.cats) {
    h += `<div class="ihead">${esc(cat)}</div>`;
    for (const [cls, c] of Object.entries(SCHEMA.classes)) if (c.cat === cat) h += `<div class="iitem" data-o="${cls}"><i style="background:${CATC[cat]}">${esc(c.icon || cls[0])}</i>${cls}</div>`;
  }
  m.innerHTML = h + '</div>';
  document.body.appendChild(m);
  const input = m.querySelector('.isearch'), close = () => { m.remove(); removeEventListener('mousedown', outside, true); };
  function outside(e) { if (!m.contains(e.target)) close(); }
  const pick = cls => { close(); insertInstance(cls, parent); };
  m.addEventListener('mousedown', e => { e.stopPropagation(); const it = e.target.closest('.iitem'); if (it) pick(it.dataset.o); });
  input.addEventListener('input', () => {
    const q = input.value.trim().toLowerCase();
    m.querySelectorAll('.iitem').forEach(i => { i.style.display = !q || i.dataset.o.toLowerCase().includes(q) ? '' : 'none'; });
    m.querySelectorAll('.ihead').forEach(hd => { let s = hd.nextElementSibling, any = false; while (s && s.classList.contains('iitem')) { if (s.style.display !== 'none') any = true; s = s.nextElementSibling; } hd.style.display = any ? '' : 'none'; });
  });
  input.addEventListener('keydown', e => {
    if (e.key === 'Escape') close();
    if (e.key === 'Enter') { const f = [...m.querySelectorAll('.iitem')].find(i => i.style.display !== 'none'); if (f) pick(f.dataset.o); }
  });
  setTimeout(() => { addEventListener('mousedown', outside, true); input.focus(); if (preset) { input.value = preset; input.dispatchEvent(new Event('input')); } }, 0);
}

// =====================================================================
//  Ribbon
// =====================================================================
function setTool(t) { tool = t; if (t !== 'select' && t !== 'look') {} refreshUI(true); }
// Ribbon-flikar (Home / Model / UI / Scripts / View)
const rtabs = document.querySelectorAll('#rtabs button');
const rpages = [...document.querySelectorAll('#ribbon .grp[data-page]')];
function setRtab(t) {
  rtabs.forEach(b => b.classList.toggle('on', b.dataset.rtab === t));
  rpages.forEach(g => { g.style.display = (g.dataset.page || '').split(' ')[0] === t ? 'flex' : 'none'; });   // explicit flex: annars vinner CSS-regeln [data-page]{display:none} over inline ''
}
rtabs.forEach(b => b.onclick = () => setRtab(b.dataset.rtab));
setRtab('home');
// Drag för att ändra storlek: ribbonens höjd, sidopanelernas bredd och Explorer/Properties-höjd (sparas i webbläsaren)
(function initResizers() {
  const root = document.documentElement;
  const px = v => v + 'px';
  const startDrag = (onMove, onEnd) => {
    const mv = e => onMove(e);
    const up = () => { removeEventListener('mousemove', mv); removeEventListener('mouseup', up); if (onEnd) onEnd(); };
    addEventListener('mousemove', mv); addEventListener('mouseup', up);
  };
  const RIBBON_MIN = 30, RIBBON_MAX = 260, SIDE_MIN = 180, SIDE_MAX = 560, EX_MIN = 80;
  const rawH = parseInt(store.get('st_ribbon_h', '74'), 10);
  let ribH = clampInt(isNaN(rawH) ? 74 : rawH, 0, RIBBON_MAX);   // 0 = hopfälld (dubbelklick)
  let sideW = clampInt(parseInt(store.get('st_side_w', '290'), 10) || 290, SIDE_MIN, SIDE_MAX);
  let exH = clampInt(parseInt(store.get('st_ex_h', '0'), 10) || 0, 0, 100000);
  function clampInt(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function apply() {
    root.style.setProperty('--ribbon-h', px(ribH));
    root.style.setProperty('--side-w', px(sideW));
    if (exH) root.style.setProperty('--ex-h', px(exH)); else root.style.removeProperty('--ex-h');
  }
  apply();
  const grip = $('#rgrip');
  grip.addEventListener('mousedown', e => {
    e.preventDefault(); const y0 = e.clientY, h0 = ribH;
    startDrag(e2 => { ribH = clampInt(h0 + (e2.clientY - y0), RIBBON_MIN, RIBBON_MAX); apply(); }, () => store.set('st_ribbon_h', String(ribH)));
  });
  grip.addEventListener('dblclick', () => { ribH = ribH === 0 ? 74 : 0; apply(); store.set('st_ribbon_h', String(ribH)); });
  $('#sgrip').addEventListener('mousedown', e => {
    e.preventDefault(); const x0 = e.clientX, w0 = sideW;
    startDrag(e2 => { sideW = clampInt(w0 - (e2.clientX - x0), SIDE_MIN, SIDE_MAX); apply(); }, () => store.set('st_side_w', String(sideW)));
  });
  $('#pgrip').addEventListener('mousedown', e => {
    e.preventDefault(); const y0 = e.clientY, side = $('#side'), h0 = exH || Math.round(side.getBoundingClientRect().height * 0.38);
    startDrag(e2 => { exH = clampInt(h0 + (e2.clientY - y0), EX_MIN, side.getBoundingClientRect().height - 60); apply(); }, () => store.set('st_ex_h', String(exH)));
  });
})();
document.querySelectorAll('[data-tool]').forEach(b => b.addEventListener('click', () => setTool(b.dataset.tool)));
document.querySelectorAll('[data-add]').forEach(b => b.addEventListener('click', () => quickPart(b.dataset.add)));
document.querySelectorAll('[data-gadd]').forEach(b => b.addEventListener('click', () => quickGui(b.dataset.gadd)));
$('#b-obj').onclick = e => { const r = e.currentTarget.getBoundingClientRect(); showInsertMenu(r.left, r.bottom + 4, sel.length === 1 ? String(sel[0].id) : 'workspace'); };
for (const [id, cls] of [['b-scr', 'Script'], ['b-lscr', 'LocalScript'], ['b-mod', 'ModuleScript'], ['b-rev', 'RemoteEvent'], ['b-rfn', 'RemoteFunction']]) {
  $('#' + id).onclick = () => { const n = insertInstance(cls, DEFAULT_ROOT[cls] || 'workspace'); if (n && isScriptCls(cls)) { n.name = cls; refreshUI(); openEditor(n); } };
}
$('#b-val').onclick = e => { const r = e.currentTarget.getBoundingClientRect(); showInsertMenu(r.left, r.bottom + 4, sel.length === 1 ? String(sel[0].id) : 'workspace', 'Value'); };
$('#b-dup').onclick = duplicateSel; $('#b-del').onclick = deleteSel; $('#b-rot').onclick = rotateSel;
// Collision Groups (som PhysicsService i Roblox Studio)
function collisionGroupsDialog() {
  const m = modal(`<h2>Collision Groups</h2>
    <p style="color:#9a9c9e;font-size:11px;line-height:1.5;margin:0 0 10px">Create collision groups for this game (like PhysicsService). Everything starts in <b>Default</b>. Assign a group to a part with its <b>CollisionGroup</b> property. The matrix below decides which groups collide with each other (checked = collide). Scripts can also toggle pairs with <b>PhysicsService:CollisionGroupSetCollidable(a, b, false)</b>.</p>
    <div style="display:flex;gap:8px"><input type="text" id="cg-name" maxlength="100" placeholder="New group name" style="flex:1"><button class="b p" id="cg-add">Add</button></div>
    <div id="cg-list" style="margin-top:10px;display:flex;flex-direction:column;gap:4px"></div>
    <div style="margin-top:12px;font-size:11px;color:#9a9c9e;font-weight:700">COLLISION MATRIX (WHICH GROUPS COLLIDE)</div>
    <div id="cg-matrix" style="margin-top:6px;overflow:auto;max-height:240px"></div>
    <div class="acts"><button class="b" id="cg-x">Close</button></div>`);
  const q = s => m.el.querySelector(s);
  const ckey = (a, b) => (a < b ? a + '|' + b : b + '|' + a);
  const collides = (a, b) => { const v = (map.collisionRules || {})[ckey(a, b)]; return v === undefined ? true : !!v; };
  const setCollides = (a, b, on) => {
    map.collisionRules = map.collisionRules || {};
    const k = ckey(a, b);
    if (on) delete map.collisionRules[k]; else map.collisionRules[k] = false;
    saveDraft();
  };
  const render = () => {
    const names = ['Default', ...(map.collisionGroups || [])];
    q('#cg-list').innerHTML = names.map(n => `<div style="display:flex;align-items:center;gap:8px;padding:5px 8px;background:#2a2d30;border-radius:6px"><b style="flex:1">${esc(n)}</b>${n === 'Default' ? '<span style="color:#9a9c9e;font-size:11px">built in</span>' : `<button class="b" data-cgrm="${esc(n)}">Remove</button>`}</div>`).join('');
    q('#cg-list').querySelectorAll('[data-cgrm]').forEach(b => b.onclick = () => {
      const nm = b.dataset.cgrm;
      map.collisionGroups = (map.collisionGroups || []).filter(x => x !== nm);
      if (map.collisionRules) for (const k of Object.keys(map.collisionRules)) if (k.split('|').includes(nm)) delete map.collisionRules[k];
      saveDraft(); render();
    });
    const head = `<tr><th style="text-align:left;padding:4px 8px;color:#9a9c9e;font-size:10px">Group</th>${names.map(n => `<th style="padding:4px 8px;color:#9a9c9e;font-size:10px;max-width:70px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${esc(n)}">${esc(n)}</th>`).join('')}</tr>`;
    const rows = names.map(r => `<tr><td style="padding:4px 8px;font-weight:700;font-size:11px;white-space:nowrap">${esc(r)}</td>${names.map(c => {
      if (r === c) return '<td style="padding:4px 8px;text-align:center;color:#5a5d60">—</td>';
      return `<td style="padding:4px 8px;text-align:center"><input type="checkbox" data-cga="${esc(r)}" data-cgb="${esc(c)}" ${collides(r, c) ? 'checked' : ''}></td>`;
    }).join('')}</tr>`).join('');
    q('#cg-matrix').innerHTML = `<table style="border-collapse:collapse;width:100%;font-size:11px">${head}${rows}</table>`;
    q('#cg-matrix').querySelectorAll('input[data-cga]').forEach(cb => cb.onchange = () => setCollides(cb.dataset.cga, cb.dataset.cgb, cb.checked));
  };
  render();
  q('#cg-add').onclick = () => {
    const name = q('#cg-name').value.trim().slice(0, 100);
    if (!name || name === 'Default' || name.includes('|') || (map.collisionGroups || []).includes(name)) { q('#cg-name').value = ''; return; }
    (map.collisionGroups = map.collisionGroups || []).push(name);
    q('#cg-name').value = ''; saveDraft(); render();
  };
  q('#cg-name').addEventListener('keydown', e => { if (e.key === 'Enter') q('#cg-add').click(); });
  q('#cg-x').onclick = m.close;
  q('#cg-name').focus();
}
$('#b-cg').onclick = collisionGroupsDialog;
$('#b-anc').onclick = () => toggleProp('Anchored'); $('#b-col').onclick = () => toggleProp('CanCollide');
$('#b-undo').onclick = undo; $('#b-redo').onclick = redo;
$('#b-new').onclick = () => {
  if (countNodes(map) > 1 && !confirm('Start a new map? Unpublished changes will be lost.')) return;
  loadMap(defaultMap(), null); saveDraft();
  if (location.search) window.history.replaceState(null, '', location.pathname);
};

function refreshUI(keepProps) {
  if (typeof updateGname === 'function') updateGname();
  document.querySelectorAll('[data-tool]').forEach(b => b.classList.toggle('on', b.dataset.tool === tool));
  const ps = selParts();
  $('#b-anc').classList.toggle('on', !!ps.length && ps[0].p.Anchored); $('#b-col').classList.toggle('on', !!ps.length && ps[0].p.CanCollide);
  for (const id of ['b-rot', 'b-anc', 'b-col']) $('#' + id).disabled = !ps.length;
  for (const id of ['b-dup', 'b-del']) $('#' + id).disabled = !sel.length;
  $('#b-undo').disabled = hIdx <= 0; $('#b-redo').disabled = hIdx >= history.length - 1;
  const TH = { look: 'Look (left-click + drag to look; nothing is selected)', select: 'Select (click to select)', move: 'Move (arrows / drag selected)', scale: 'Scale (drag the handles)' };
  $('#st-tool').textContent = 'Tool: ' + TH[tool];
  $('#st-sel').textContent = sel.length ? (sel.length === 1 ? sel[0].name + ' (' + sel[0].cls + ')' : sel.length + ' objects selected') : 'Nothing selected';
  $('#st-parts').textContent = countNodes(map) + ' objects';
  if (run) $('#st-tool').textContent = '▶ Test mode – you are the client. Explorer/Properties edit the running game (client only, lost when you stop)';
  renderExplorer(); if (!keepProps) renderProps();
}

// =====================================================================
//  Explorer (träd, "+", dra-och-släpp för Parent)
// =====================================================================
let dragNode = null;
function iconHTML(n) {
  const c = SCHEMA.classes[n.cls] || { icon: '•', cat: '' }, bg = isPartCls(n.cls) ? n.p.Color : CATC[c.cat];
  return `<i class="ic" style="background:${esc(bg)}">${esc(c.icon || n.cls[0])}</i>`;
}
function renderExplorer() {
  const ids = new Set(sel.map(n => n.id));
  const car = (key, has) => has ? `<span class="car" data-caret="${key}">${collapsed.has(String(key)) ? '▸' : '▾'}</span>` : '<span class="car"></span>';
  let h = '';
  const rows = (list, depth) => {
    for (const n of list) {
      h += `<div class="ex${ids.has(n.id) ? ' on' : ''}" draggable="true" data-id="${n.id}" style="padding-left:${6 + depth * 14}px">${car(n.id, n.c.length > 0)}${iconHTML(n)}<span class="nm">${esc(n.name)}</span><span class="cl">${n.cls === n.name ? '' : esc(n.cls)}</span>${coMarkers(n.id)}<span class="plus" data-plus="${n.id}" title="Insert object into ${esc(n.name)}">+</span></div>`;
      if (n.c.length && !collapsed.has(String(n.id))) rows(n.c, depth + 1);
    }
  };
  const lr = run ? liveRoots() : null;
  for (const [root, label, list0, rnode] of lr || Object.entries(ROOTS).map(([r, l]) => [r, l, map[r]])) {
    h += `<div class="ex root${rnode && ids.has(rnode.id) ? ' on' : ''}" data-root="${root}">${car(root, list0.length > 0)}<i class="ic" style="background:${ROOT_COLOR[root] || '#3a6fb5'}">${label[0]}</i><span class="nm">${label}</span>${run ? '' : `<span class="plus" data-plus="${root}" title="Insert object into ${label}">+</span>`}</div>`;
    if (!collapsed.has(root)) rows(list0, 1);
  }
  const body = $('#explorer'), top = body.scrollTop; body.innerHTML = h; body.scrollTop = top;
  const on = body.querySelector('.ex.on'); if (on && sel.length === 1) on.scrollIntoView({ block: 'nearest' });
}
const ROOT_COLOR = { workspace: '#6b6f73', players: '#2f9e6b', serverscriptservice: '#2f9e6b', serverstorage: '#8a5cc7', replicatedstorage: '#8a5cc7', startergui: '#3a6fb5' };
const exp = $('#explorer');
exp.addEventListener('click', e => {
  const t = e.target;
  if (t.dataset.caret) { const k = String(t.dataset.caret); collapsed.has(k) ? collapsed.delete(k) : collapsed.add(k); return renderExplorer(); }
  if (t.dataset.plus) { e.stopPropagation(); return showInsertMenu(e.clientX, e.clientY, t.dataset.plus); }
  const row = t.closest('.ex'); if (!row) return;
  if (row.dataset.root) { const lr = run && liveRoots(), rt = lr && lr.find(x => x[0] === row.dataset.root); return setSel(rt && rt[3] ? [rt[3]] : []); }
  const n = (findAny( +row.dataset.id) || {}).n; if (!n) return;
  const now = performance.now();
  if (isScriptCls(n.cls) && lastClick.id === n.id && now - lastClick.t < 450) { lastClick.t = 0; setSel([n]); openEditor(n); return; }
  lastClick = { id: n.id, t: now };
  if (e.ctrlKey || e.shiftKey || e.metaKey) setSel(sel.includes(n) ? sel.filter(q => q !== n) : [...sel, n]); else setSel([n]);
});
let lastClick = { id: 0, t: 0 };
exp.addEventListener('dblclick', e => { const row = e.target.closest('.ex[data-id]'); if (!row || e.target.dataset.plus || e.target.dataset.caret) return; const n = (findAny( +row.dataset.id) || {}).n; if (n && isScriptCls(n.cls)) openEditor(n); else focusSel(); });
$('#props').addEventListener('click', e => { if (e.target.dataset.edit && sel[0] && isScriptCls(sel[0].cls)) openEditor(sel[0]); });
exp.addEventListener('contextmenu', e => {
  const row = e.target.closest('.ex'); if (!row) return;
  e.preventDefault(); showInsertMenu(e.clientX, e.clientY, row.dataset.root || row.dataset.id);
});
function dropInfo(e) {
  const row = e.target.closest('.ex'); if (!row) return null;
  const r = row.getBoundingClientRect(), f = (e.clientY - r.top) / Math.max(1, r.height);
  if (row.dataset.root) return { row, zone: 'in', spec: row.dataset.root };
  const t = (findAny( +row.dataset.id) || {}).n; if (!t) return null;
  return { row, t, zone: f < 0.25 ? 'before' : f > 0.75 ? 'after' : 'in' };
}
exp.addEventListener('dragstart', e => {
  const row = e.target.closest('.ex[data-id]'); if (!row) return e.preventDefault();
  dragNode = (findAny( +row.dataset.id) || {}).n || null;
  if (!dragNode) return e.preventDefault();
  e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', String(dragNode.id)); } catch (err) {}
  row.classList.add('dragging');
});
exp.addEventListener('dragover', e => {
  if (!dragNode) return;
  const d = dropInfo(e); exp.querySelectorAll('.dz-before,.dz-after,.dz-in').forEach(x => x.classList.remove('dz-before', 'dz-after', 'dz-in'));
  if (!d) return;
  const bad = d.t && (d.t === dragNode || isDesc(dragNode, d.t));
  if (bad) return;
  e.preventDefault(); e.dataTransfer.dropEffect = 'move'; d.row.classList.add('dz-' + d.zone);
});
exp.addEventListener('dragleave', e => { if (!exp.contains(e.relatedTarget)) exp.querySelectorAll('.dz-before,.dz-after,.dz-in').forEach(x => x.classList.remove('dz-before', 'dz-after', 'dz-in')); });
exp.addEventListener('dragend', () => { dragNode = null; exp.querySelectorAll('.dragging,.dz-before,.dz-after,.dz-in').forEach(x => x.classList.remove('dragging', 'dz-before', 'dz-after', 'dz-in')); });
exp.addEventListener('drop', e => {
  e.preventDefault();
  const n = dragNode, d = dropInfo(e); dragNode = null;
  exp.querySelectorAll('.dragging,.dz-before,.dz-after,.dz-in').forEach(x => x.classList.remove('dragging', 'dz-before', 'dz-after', 'dz-in'));
  if (!n || !d) return;
  if (d.spec) return void moveTo(n, d.spec);
  if (d.t === n || isDesc(n, d.t)) return toast("An object can't be placed inside itself.");
  if (d.zone === 'in') return void moveTo(n, d.t);
  const f = findNode(map, d.t.id), idx = f.l.indexOf(d.t) + (d.zone === 'after' ? 1 : 0);
  moveTo(n, f.p || f.root, idx);
});

// =====================================================================
//  Properties (genererade från schema.json)
// =====================================================================
const GROUP_ORDER = SCHEMA.groups || [];
function parentOptions(n) {
  const o = Object.entries(ROOTS).filter(([k]) => !(run && SERVER_ROOTS.has(k)));
  const go = (list, d) => { for (const m of list) { if (m === n || isDesc(n, m) && false) continue; if (m !== n && !isDesc(n, m)) o.push([String(m.id), '  '.repeat(d) + m.name + ' (' + m.cls + ')']); if (m !== n) go(m.c, d + 1); } };
  for (const r of MK.ROOT_KEYS) if (!(run && SERVER_ROOTS.has(r))) go(map[r], 1);
  return o;
}
function selectHTML(attrs, val, opts) { return `<select ${attrs}>${opts.map(([v, l]) => `<option value="${esc(v)}"${String(val) === String(v) ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`; }
const cgOptions = v => { const g = ['Default', ...(map.collisionGroups || [])]; return (g.includes(v) ? g : [...g, v]).map(x => [x, x]); };
function numIn(attrs, v, def, extra = '') {
  const lim = (def.min !== undefined ? ` min="${def.min}"` : '') + (def.max !== undefined ? ` max="${def.max}"` : '');
  return `<input type="number" ${attrs} value="${fmt(v)}"${lim} step="${def.step ?? (def.t === 'int' ? 1 : 0.1)}" ${extra}>`;
}
function propRow(n, k, def, mixed) {
  const v = n.p[k], lab = esc(def.label || k), a = `data-k="${k}"`;
  const row = (l, c) => `<div class="pr"><label title="${esc(k)}">${l}</label>${c}</div>`;
  switch (def.t) {
    case 'bool': return row(lab, `<input type="checkbox" ${a} ${mixed ? 'data-mixed="1"' : (v ? 'checked' : '')}>`);
    case 'color': return row(lab, `<input type="color" ${a} value="${esc(v)}">`);
    case 'num': case 'int': return row(lab, numIn(a, mixed ? '' : v, def));
    case 'code': return row(lab, run && n.cls === 'Script' ? `<span style="color:var(--sub);font-size:11px">🔒 Server-side – not accessible from the client</span>` : `<button data-edit="1" class="btn">Edit script…</button>`);
    case 'str': return row(lab, k === 'CollisionGroup' ? selectHTML(a, v, cgOptions(v)) : `<input type="text" ${a} value="${mixed ? '' : esc(v)}" ${mixed ? 'placeholder="(mixed)"' : `maxlength="${def.max || 200}"`}>`);
    case 'asset': return row(lab, `<input type="text" ${a} value="${mixed ? '' : esc(v)}" placeholder="${mixed ? '(mixed)' : 'rbxassetid://123456 or 123456'}" maxlength="300">`);
    case 'url': return row(lab, `<input type="text" ${a} value="${esc(v)}" placeholder="https://…" maxlength="300">`);
    case 'enum': return row(lab, selectHTML(a, v, def.o.map(x => [x, x])));
    case 'ref': {
      const o = [[0, '(none)']]; for (const r of MK.ROOT_KEYS) walk(map[r], m => { if (m !== n) o.push([m.id, `${m.name} (${m.cls})`]); });
      return row(lab, selectHTML(a, v, o));
    }
    case 'vec2': case 'vec3': return row(lab, `<div class="xyz">${v.map((x, i) => numIn(`${a} data-i="${i}"`, mixed ? '' : x, def)).join('')}</div>`);
    case 'udim': return row(lab + ' <small>(S, px)</small>', `<div class="two">${numIn(`${a} data-i="0"`, mixed ? '' : v[0], { ...def, min: -10, max: 10, step: 0.05 })}${numIn(`${a} data-i="1"`, mixed ? '' : v[1], { ...def, min: -5000, max: 5000, step: 1 })}</div>`);
    case 'udim2': return row(lab + ' X', `<div class="two">${numIn(`${a} data-i="0"`, mixed ? '' : v[0], { min: -10, max: 10, step: 0.05 })}${numIn(`${a} data-i="1"`, mixed ? '' : v[1], { min: -5000, max: 5000, step: 1 })}</div>`)
      + row(lab + ' Y', `<div class="two">${numIn(`${a} data-i="2"`, mixed ? '' : v[2], { min: -10, max: 10, step: 0.05 })}${numIn(`${a} data-i="3"`, mixed ? '' : v[3], { min: -5000, max: 5000, step: 1 })}</div>`);
  }
  return '';
}
// Klasser utan schema (Player, Camera, Lighting …, bara i testläge): härled egenskapslistan ur värdena
function propsOf(n) {
  const c = classProps(n.cls); if (c) return c;
  const o = {};
  for (const [k, v] of Object.entries(n.p || {})) {
    if (typeof v === 'boolean') o[k] = { t: 'bool', d: v, g: 'Data' };
    else if (typeof v === 'number') o[k] = { t: 'num', d: v, g: 'Data', min: -1e9, max: 1e9, step: 0.1 };
    else if (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)) o[k] = { t: 'color', d: v, g: 'Data' };
    else if (typeof v === 'string') o[k] = { t: 'str', d: v, g: 'Data', max: 200 };
    else if (Array.isArray(v) && v.length === 3 && v.every(x => typeof x === 'number')) o[k] = { t: 'vec3', d: v, g: 'Data', min: -1e6, max: 1e6 };
  }
  return o;
}
function renderProps() {
  const el = $('#props'); let h = '';
  if (!sel.length) {
    const B = map.baseplate;
    el.innerHTML = `<div class="sec">World</div>
      <div class="pr"><label>Baseplate</label><input type="checkbox" data-w="enabled" ${B.enabled ? 'checked' : ''}></div>
      <div class="pr"><label>Size</label><input type="number" data-w="size" value="${B.size}" min="16" max="2048" step="16"></div>
      <div class="pr"><label>Ground color</label><input type="color" data-w="color" value="${esc(B.color)}"></div>
      <div class="pr"><label>Sky color</label><input type="color" data-w="sky" value="${esc(map.sky)}"></div>
      <div class="none">Tip: use <b>+</b> next to Workspace or StarterGui in the Explorer to insert objects. Drag objects in the Explorer to change their Parent.</div>`;
    return;
  }
  const n = sel[0];
  let props;
  if (sel.length > 1) {
    // Multi-val: visa bara properties som ALLA markerade har (samma namn + datatyp), som i Roblox Studio
    const defs = sel.map(q => propsOf(q));
    props = {};
    for (const [k, d] of Object.entries(defs[0])) if (defs.every(dd => dd[k] && dd[k].t === d.t)) props[k] = d;
  } else props = propsOf(n);
  h += `<div class="sec">${sel.length > 1 ? sel.length + ' objects selected' : esc(n.cls)}</div>
    <div class="pr"><label>Name</label><input type="text" data-name="1" value="${sel.some(q => q.name !== n.name) ? '' : esc(n.name)}" maxlength="40"${sel.some(q => q.name !== n.name) ? ' placeholder="(mixed)"' : ''}></div>
    ${sel.length === 1 ? `<div class="pr"><label>ClassName</label><input type="text" value="${esc(n.cls)}" disabled></div>
    ${run && !findNode(map, n.id) ? '' : `<div class="pr"><label>Parent</label>${selectHTML('data-parent="1"', (() => { const p = parentOf(n); return p ? String(p.id) : rootOf(n); })(), parentOptions(n))}</div>`}` : ''}`;
  const why = hiddenReason(n); if (why) h += `<div class="none warn">${esc(why)}</div>`;
  const groups = {}; for (const [k, d] of Object.entries(props)) (groups[d.g || 'Data'] = groups[d.g || 'Data'] || []).push([k, d]);
  const order = [...GROUP_ORDER.filter(g => groups[g]), ...Object.keys(groups).filter(g => !GROUP_ORDER.includes(g))];
  const multi = sel.length > 1;
  for (const g of order) h += `<div class="sec">${esc(g)}</div>` + groups[g].map(([k, d]) => propRow(n, k, d, multi && sel.some(q => JSON.stringify(q.p[k]) !== JSON.stringify(n.p[k])))).join('');
  el.innerHTML = h;
  el.querySelectorAll('input[data-mixed]').forEach(c => { c.indeterminate = true; });
}
function syncProps() {        // live-uppdatering nar vaerdet aendrats annat hall (t.ex. gizmo-drag eller script i testlaage)
  const n = sel[0]; if (!n) return;
  document.querySelectorAll('#props [data-k]').forEach(i => {
    if (document.activeElement === i) return;
    const v = n.p[i.dataset.k]; if (v === undefined) return;
    if (i.type === 'checkbox') i.checked = !!v;
    else if (i.type === 'color') { try { i.value = v; } catch (e) { } }
    else if (i.type === 'number') i.value = fmt(i.dataset.i !== undefined ? v[+i.dataset.i] : v);
    else if (i.tagName === 'SELECT' && [...i.options].some(o => o.value === String(v))) i.value = String(v);
    else if (i.tagName === 'INPUT' && i.type === 'text') i.value = v;
  });
}
function applyProp(el, finalize) {
  const k = el.dataset.k, i = el.dataset.i, first = sel[0]; if (!first) return;
  if (!run && !coGate('change properties')) return;
  const firstDef = propsOf(first)[k]; if (!firstDef) return;
  let raw;
  if (el.type === 'checkbox') raw = el.checked;
  else if (el.type === 'number') { raw = parseFloat(el.value); if (!Number.isFinite(raw)) return; }
  else raw = el.value;
  for (const n of sel) {                      // som i Roblox: gemensam property aendras i ALLA markerade
    const def = propsOf(n)[k]; if (!def || def.t !== firstDef.t) continue;
    let nv;
    if (i !== undefined) { if (!Array.isArray(n.p[k])) continue; const arr = [...n.p[k]]; arr[+i] = raw; nv = cleanProp(def, arr); }
    else nv = cleanProp(def, def.t === 'ref' || def.t === 'int' ? Number(raw) : raw);
    const old = n.p[k];
    n.p[k] = nv;
    coSend({ kind: 'set', id: n.id, key: k, value: JSON.parse(JSON.stringify(nv)) });
    if (finalize && k === 'MeshId' && n.cls === 'MeshPart' && nv) autoSize.add(n);
    if (run) { try { run.fr.contentWindow.__applyLive(n, k, old); } catch (e) {} } else if (isPartCls(n.cls)) refreshPart(n);
  }
  if (!run) sceneDirty = guiDirty = true;
  if (finalize) commit(true);
}
$('#props').addEventListener('input', e => {
  const el = e.target;
  if (el.dataset.name) { for (const q of sel) q.name = el.value.slice(0, 40) || q.cls; renderExplorer(); return; }
  if (el.dataset.k && el.tagName !== 'SELECT' && el.type !== 'checkbox') applyProp(el, false);
  if (el.dataset.w === 'color' || el.dataset.w === 'sky') { if (el.dataset.w === 'color') map.baseplate.color = el.value; else map.sky = el.value; rebuildBase(); }
});
$('#props').addEventListener('change', e => {
  const el = e.target;
  if (el.dataset.name) { for (const q of sel) q.name = el.value.slice(0, 40) || q.cls; commit(true); for (const q of sel) coSend({ kind: 'rename', id: q.id, name: q.name }); return; }
  if (el.dataset.parent && run) { renderProps(); return; }
  if (el.dataset.parent) { const v = el.value, n = sel[0]; if (!moveTo(n, /^\d+$/.test(v) ? (findNode(map, +v) || {}).n : v)) renderProps(); return; }
  if (el.dataset.k) {
    applyProp(el, true);
    if (el.tagName === 'SELECT' || el.type === 'checkbox' || (propsOf(sel[0])[el.dataset.k] || {}).t === 'asset') renderProps();      // t.ex. Shape/Face kan ändra vad som visas
    return;
  }
  if (el.dataset.w) {
    const w = el.dataset.w;
    if (w === 'enabled') map.baseplate.enabled = el.checked; else if (w === 'size') map.baseplate.size = clamp(parseFloat(el.value) || 512, 16, 2048);
    else if (w === 'color') map.baseplate.color = el.value; else if (w === 'sky') map.sky = el.value;
    rebuildBase(); commit(true);
  }
});

// =====================================================================
//  Roblox-filer, Mesh/Sound från asset-id, Billboard-förval
// =====================================================================
const autoSize = new Set();           // MeshPart där Size ska bli meshens egen storlek när MeshId har laddats (som i Roblox Studio)
MK.setMeshHook((part, r, err) => {
  if (err) { toast('MeshId could not be loaded: ' + err.slice(0, 140), 7000); autoSize.delete(part); return; }
  if (!autoSize.delete(part) || !r) return;
  const nat = r.native.map(v => clamp(r3(v), 0.1, 2048)), oldH = part.sy;
  part.p.MeshSize = nat; part.p.Size = nat; part.p.Position[1] = r3(part.p.Position[1] - oldH / 2 + nat[1] / 2);
  sceneDirty = true; commit(); toast('MeshPart sized to the mesh (' + nat.join(' × ') + ' studs)');
});
function quickBillboard() {
  const part = sel.find(n => isPartCls(n.cls));
  if (!part) return toast('Select a Part first – the BillboardGui is placed inside it.', 3500);
  const bb = insertInstance('BillboardGui', part, { name: 'BillboardGui', p: { Size: [0, 200, 0, 50], StudsOffset: [0, 3, 0] } });
  const tl = newInstance('TextLabel', newId()); tl.name = 'TextLabel';
  Object.assign(tl.p, { Size: [1, 0, 1, 0], Text: 'Label', TextSize: 28, TextScaled: false });
  bb.c.push(tl); sel = [tl]; commit();
  toast('Billboard: 200×50 px at 40 studs, StudsOffset 0,3,0, TextLabel 1,0,1,0, TextSize 28. It shrinks when you walk away (turn off ScaleWithDistance for constant screen size).', 6500);
}
$('#b-bb').onclick = quickBillboard;
function assetDialog(kind) {
  const mesh = kind === 'mesh';
  const m = modal(`<h2>${mesh ? 'Insert MeshPart' : 'Insert Sound'}</h2>
    <div class="f"><label>${mesh ? 'MeshId' : 'SoundId'}</label><input type="text" id="ad-id" placeholder="rbxassetid://123456 or just the number" autocomplete="off"></div>
    ${mesh ? '<div class="f"><label>TextureID (optional)</label><input type="text" id="ad-tex" placeholder="rbxassetid://123456"></div>' : '<div class="f"><label><input type="checkbox" id="ad-loop"> Looped</label><label><input type="checkbox" id="ad-play" checked> Play when the game starts</label></div>'}
    <div class="f" style="color:var(--sub);font-size:11px">${mesh ? 'Same format as in Roblox Studio. The part is sized to the mesh automatically. Only public assets (or assets your API key in config.php can read) can be downloaded.' : 'If you select a Part first, the sound comes from that part and fades with distance; otherwise it plays everywhere.'}</div>
    <div class="acts"><button class="b" data-a="x">Cancel</button><button class="b p" data-a="ok">Insert</button></div>`);
  const id = m.el.querySelector('#ad-id'); id.focus();
  const go = () => {
    const v = MK.cleanAsset(id.value); if (!v) { id.style.borderColor = '#e5484d'; return; }
    m.close();
    if (mesh) {
      const tex = MK.cleanAsset(m.el.querySelector('#ad-tex').value), parent = sel.length === 1 && (sel[0].cls === 'Model' || sel[0].cls === 'Folder') ? sel[0] : 'workspace';
      const n = insertInstance('MeshPart', parent, { name: 'MeshPart', p: { MeshId: v, TextureID: tex } }); if (n) { autoSize.add(n); sceneDirty = true; }
    } else {
      const part = sel.find(n => isPartCls(n.cls)), parent = part || 'workspace';
      insertInstance('Sound', parent, { name: 'Sound', p: { SoundId: v, Looped: m.el.querySelector('#ad-loop').checked, Playing: m.el.querySelector('#ad-play').checked }, keepPos: true });
    }
  };
  m.el.addEventListener('click', e => { const a = e.target.dataset.a; if (a === 'x') m.close(); else if (a === 'ok') go(); });
  id.addEventListener('keydown', e => { if (e.key === 'Enter') go(); if (e.key === 'Escape') m.close(); });
}
$('#b-mesh').onclick = () => assetDialog('mesh');
$('#b-snd').onclick = () => assetDialog('sound');

$('#b-imp').onclick = () => { if (run) return toast('Stop the test first.'); $('#f-imp').value = ''; $('#f-imp').click(); };
$('#f-imp').addEventListener('change', e => { const f = e.target.files[0]; if (f) importFile(f); });
function listHTML(o) { const e = Object.entries(o); return e.length ? '<ul style="margin:4px 0 0 16px;padding:0">' + e.map(([k, v]) => `<li>${esc(k)}${v > 1 ? ' × ' + v : ''}</li>`).join('') + '</ul>' : ''; }
async function importFile(file) {
  if (file.size > 60e6) return toast('The file is too big (max 60 MB).', 5000);
  let parsed; try { parsed = RF.parseRbx(await file.arrayBuffer()); } catch (e) { return toast('Import failed: ' + e.message, 7000); }
  const have = countNodes(map);
  const m = modal(`<h2>Import ${esc(file.name)}</h2><div class="f" style="color:var(--sub)">The map already has ${have} objects. Add the file to it, or replace everything?</div>
    <div class="acts"><button class="b" data-a="x">Cancel</button><button class="b g" data-a="add">Add to map</button><button class="b p" data-a="rep">Replace map</button></div>`);
  m.el.addEventListener('click', ev => {
    const a = ev.target.dataset.a; if (!a) return; m.close(); if (a === 'x') return;
    const replace = a === 'rep', start = replace ? 1 : newId();
    let res; try { res = RF.convertRbx(parsed, SCHEMA, classProps, MK.cleanAsset, { startId: start, maxNodes: MK.LIMITS.maxNodes - (replace ? 0 : have) }); } catch (e) { return toast('Import failed: ' + e.message, 7000); }
    const base = replace ? { ...map, ...Object.fromEntries(MK.ROOT_KEYS.map(k => [k, []])) } : map, merged = { ...base };
    for (const k of MK.ROOT_KEYS) merged[k] = [...(base[k] || []), ...(res[k] || [])];
    map = sanitizeMap(merged);
    const first = res.workspace.map(n => (findNode(map, n.id) || {}).n).filter(Boolean);
    sel = first.slice(0, 1); rebuildBase(); sceneDirty = guiDirty = true; commit(); if (sel.length) focusSel();
    const R = res.report;
    modal(`<h2>Imported</h2><div style="line-height:1.6">${R.imported} objects (${R.parts} parts · ${R.meshes} MeshParts · ${R.decals} decals/textures · ${R.sounds} sounds · ${R.guis} GUI objects · ${R.scripts} scripts)
      ${R.truncated ? `<div class="warn">The file has more than ${MK.LIMITS.maxNodes} objects – the rest was left out.</div>` : ''}
      ${Object.keys(R.skipped).length ? '<div style="margin-top:8px"><b>Not supported (skipped)</b>' + listHTML(R.skipped) + '</div>' : ''}
      ${Object.keys(R.approximated).length ? '<div style="margin-top:8px"><b>Approximated</b>' + listHTML(R.approximated) + '</div>' : ''}
      <div style="margin-top:8px;color:var(--sub);font-size:11px">Meshes, textures and sounds are downloaded when the scene loads (public assets only). Assets that cannot be downloaded show as plain blocks / stay silent.</div></div>
      <div class="acts"><button class="b p" data-a="x">OK</button></div>`).el.addEventListener('click', e2 => { if (e2.target.dataset.a === 'x') e2.currentTarget.remove(); });
  });
  m.el.addEventListener('click', ev => { if (ev.target.dataset.a === 'x') m.close(); });
}

// =====================================================================
//  Play-test + Publish
// =====================================================================
$('#b-play').onclick = e => { if (run) stopRun(); else if (e.shiftKey) { saveDraft(); window.open('play.php?g=draft', '_blank'); } else startRun(); };
$('#b-play').title = 'Play inside Studio (Shift+click = play in a new tab)';
addEventListener('message', e => { if (e.data && e.data.rbx === 'leave' && run) stopRun(); });     // Leave Game i Esc-menyn i testläget
function startRun() {
  saveDraft();
  const fr = document.createElement('iframe');
  fr.src = 'play.php?g=draft&embed=1'; fr.allow = 'fullscreen; autoplay';
  Object.assign(fr.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', border: '0', zIndex: 30, background: '#000' });
  $('#vp').appendChild(fr);
  run = { fr, editMap: map, editSel: sel.map(n => n.id), timer: 0, sig: '', psig: '' };
  document.body.classList.add('running'); $('#b-play').textContent = '■ Stop'; $('#b-play').classList.add('stop');
  sel = []; toast('Test mode: Explorer and Properties show the running game. Changes are lost when you stop.', 4200);
  run.timer = setInterval(runPoll, 250);
}
function runPoll() {
  if (!run) return;
  let live = null; try { live = run.fr.contentWindow.__mapdata; } catch (e) {}
  if (!live) return;
  if (live !== map) { map = live; sel = []; run.sig = ''; }
  let sg = ''; const lr = liveRoots(); for (const [, , list] of lr || [['', '', map.workspace], ['', '', map.startergui]]) walk(list, n => { sg += n.id + n.name + n.cls + n.c.length + ','; });
  if (sg !== run.sig) { run.sig = sg; const ids = new Set(); for (const [, , list] of lr || [['', '', map.workspace], ['', '', map.startergui]]) { walk(list, n => ids.add(n.id)); } for (const x of lr || []) if (x[3]) ids.add(x[3].id); sel = sel.filter(n => ids.has(n.id)); void 0; sel = sel.filter(n => ids.has(n.id)); refreshUI(); return; }
  const n = sel[0], ps = n ? JSON.stringify(n.p) : '';
  if (ps !== run.psig) { run.psig = ps; if (!/^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || '')) renderProps(); else syncProps(); }
}
function stopRun() {
  if (!run) return;
  clearInterval(run.timer); run.fr.remove();
  map = run.editMap; sel = run.editSel.map(id => (findNode(map, id) || {}).n).filter(Boolean); run = null;
  document.body.classList.remove('running'); $('#b-play').textContent = '▶ Play'; $('#b-play').classList.remove('stop');
  rebuildBase(); sceneDirty = guiDirty = true; refreshUI(); toast('Test stopped – back to editing');
}

function captureThumb() {
  try {
    const saved = { pos: [...cam.pos], yaw: cam.yaw, pitch: cam.pitch }, hs = handleGroup.visible, os = outlineGroup.visible;
    handleGroup.visible = outlineGroup.visible = false;
    cam.yaw = 2.5; cam.pitch = -0.45;
    const { f } = camBasis(cam); let c = [0, 2, 0], size = 30; const ps = allParts();
    if (ps.length) { const B = boundsOf(ps); c = B.c; size = Math.max(...B.h.map(v => v * 2)) * 1.5 + 14; }
    cam.pos = V.sub(c, V.mul(f, size)); applyCamera();
    renderer.render(scene, camera);
    const src = renderer.domElement, out = document.createElement('canvas'); out.width = 480; out.height = 270;
    const g = out.getContext('2d'), sw = src.width, sh = src.height, ar = 480 / 270;
    let cw = sw, ch = sw / ar; if (ch > sh) { ch = sh; cw = sh * ar; }
    g.drawImage(src, (sw - cw) / 2, (sh - ch) / 2, cw, ch, 0, 0, 480, 270);
    const url = out.toDataURL('image/jpeg', 0.8);
    Object.assign(cam, saved); handleGroup.visible = hs; outlineGroup.visible = os; applyCamera();
    return url;
  } catch (e) { return ''; }
}
// =====================================================================
//  Publicera (kräver konto) + Game Settings + startskärm med mallar
// =====================================================================
const USER = (window.STUDIO_CFG && window.STUDIO_CFG.user) || null;
function loginPrompt(why) {
  const next = 'studio.php' + (gameId ? '?edit=' + gameId : '');
  const m = modal(`<h2>Log in to publish</h2><p style="line-height:1.6;color:#ccc">${esc(why || 'You need an account to publish a game. Your work is kept in this browser while you log in.')}</p>
    <div class="acts"><button class="b" id="lp-x">Not now</button><a class="b" style="display:inline-flex;align-items:center;text-decoration:none;color:#fff" href="signup.php?next=${encodeURIComponent(next)}">Sign Up</a><a class="b p" style="display:inline-flex;align-items:center;text-decoration:none;color:#fff" href="login.php?next=${encodeURIComponent(next)}">Log In</a></div>`);
  m.el.querySelector('#lp-x').onclick = m.close;
}
var gnameCache = '';
function updateGname() {
  const html = esc(map.name || 'Untitled game') + (gameId ? '<i class="pub">Published</i>' : '<i>Not published</i>');
  if (html !== gnameCache) { gnameCache = html; $('#gname').innerHTML = html; }
}
async function publishNow() {
  const tokens = getTokens();
  const r = await fetch('api.php?action=publish', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'fetch' }, body: JSON.stringify({ id: gameId, token: gameId ? (tokens[gameId] || '') : '', map: sanitizeMap(map), thumb: captureThumb() }) });
  const j = await r.json().catch(() => ({ error: 'The server did not answer correctly (is api.php uploaded?).' }));
  if (j.error) { const e = new Error(j.error); e.status = r.status; throw e; }
  gameId = j.id; saveDraft(); try { window.history.replaceState(null, '', 'studio.php?edit=' + j.id); } catch (e) { } updateGname();
  coNotifySaved();                                 // alla collaborators ser sparandet live (refetch av det sparade laeget)
  return j;
}
function coNotifySaved() {                        // sparning/publicering => 'full'-op => servern loggar refetch-event => alla collaborators hamtar sparad karta
  if (collab && collab.id && !run && collab.canEdit()) coSend({ kind: 'full', map: sanitizeMap(map) });
}
function publishDialog(isNew) {
  if (!USER) return loginPrompt();
  const upd = !!gameId;
  const m = modal(`<h2>${upd ? 'Update your game' : isNew ? 'Publish your new game' : 'Publish game'}</h2>
    ${upd ? '' : '<p style="color:#9a9c9e;line-height:1.5;margin:0 0 10px">A new game has to be published once. After that it is saved online and you can keep updating it.</p>'}
    <div class="f"><label>Name</label><input type="text" id="pb-name" maxlength="40" value="${esc(map.name)}" placeholder="My awesome game"></div>
    <div class="f"><label>Description</label><textarea id="pb-desc" rows="3" maxlength="300" placeholder="What is this game about?">${esc(map.desc)}</textarea></div>
    <div class="f"><label>Genre</label><select id="pb-genre">${MK.GENRES.map(g => `<option ${g === map.settings.genre ? 'selected' : ''}>${esc(g)}</option>`).join('')}</select></div>
    <div class="hint">Creator: @${esc(USER.username)} · More options in ⚙ Game Settings (privacy, age rating, API, HTTP).</div>
    <div id="pb-msg" style="min-height:16px;color:#ff8a8a;margin-top:6px"></div>
    <div class="acts"><button class="b" id="pb-cancel">${upd ? 'Cancel' : 'Later'}</button><button class="b p" id="pb-go">${upd ? 'Update' : 'Publish'}</button></div>`);
  const q = s => m.el.querySelector(s);
  q('#pb-name').focus(); q('#pb-cancel').onclick = m.close;
  q('#pb-go').onclick = async () => {
    const name = q('#pb-name').value.trim(); if (!name) { q('#pb-msg').textContent = 'Please enter a name.'; return; }
    map.name = name; map.desc = q('#pb-desc').value.trim(); map.settings.genre = q('#pb-genre').value;
    q('#pb-go').disabled = true; q('#pb-msg').style.color = '#aaa'; q('#pb-msg').textContent = 'Publishing…';
    try {
      const j = await publishNow();
      const page = new URL('game.php?g=' + j.id, location.href).href, play = new URL('play.php?g=' + j.id, location.href).href;
      q('.dlg').innerHTML = `<h2>🎉 ${upd ? 'Updated!' : 'Published!'}</h2><p>${map.settings.public ? 'Your game is live on the home page.' : 'Your game is private – only you can see it.'}</p><p><a href="${esc(page)}" target="_blank" style="color:#7da4ff">${esc(page)}</a></p>
        <div class="acts"><button class="b" id="pb-close">Keep editing</button><a class="b" style="display:inline-flex;align-items:center;text-decoration:none;color:#fff" href="${esc(page)}" target="_blank">Game page</a><a class="b g" style="display:inline-flex;align-items:center;text-decoration:none;color:#fff" href="${esc(play)}" target="_blank">Play</a></div>`;
      q('#pb-close').onclick = m.close;
    } catch (e) {
      q('#pb-go').disabled = false; q('#pb-msg').style.color = '#ff8a8a'; q('#pb-msg').textContent = e.message;
      if (e.status === 401) { m.close(); loginPrompt('Your login has expired. Please log in again – your work is kept in this browser.'); }
      else if (e.status === 403 && gameId) { q('#pb-msg').innerHTML = esc(e.message) + ' <a href="#" id="pb-copy" style="color:#7da4ff">Publish as a new game instead</a>'; q('#pb-copy').onclick = ev => { ev.preventDefault(); gameId = null; saveDraft(); m.close(); publishDialog(true); }; }
    }
  };
}
// ---------- Item Studio (mallen Clothing / Items) ----------
const AVI_PIV = { head: [0, 0, 0], torso: [0, 0, 0], armL: [1.5, 4, 0], armR: [-1.5, 4, 0], legL: [0.5, 2, 0], legR: [-0.5, 2, 0] };
const AVI_CATS = ['tshirt', 'shirt', 'pants', 'hat', 'hair', 'glasses', 'accessory'];
const AVI_JOINT_NAMES = { head: 'Head', torso: 'Torso', armL: 'Left Arm', armR: 'Right Arm', legL: 'Left Leg', legR: 'Right Leg' };
let itemRig = null, itemRigImport = null;
function syncItemRig() {
  if (!map || !map.itemStudio) { if (itemRig) { scene.remove(itemRig); itemRig = null; } return; }
  if (itemRig) return;
  const C = window.STUDIO_CFG || {};
  if (!itemRigImport) itemRigImport = Promise.all([import('./character.js' + Q), import('./rig.js' + Q)]);
  itemRigImport.then(([CH, RG]) => {
    if (!map.itemStudio || itemRig) return;
    const chars = CH.createCharacters(scene, { character: Object.assign({ nameTag: false }, C.character || {}), animation: C.animation || {} }, RG.RIG);
    itemRig = chars.makeAvatar(1, '');
    scene.add(itemRig);
    toast('Item Studio: add parts (Block, Ball, Cylinder, Wedge, Object), place them on the rig, then press Publish to save the item.', 8000);
  }).catch(() => { });
}
function itemPublishDialog() {
  if (!USER) return loginPrompt();
  if (+USER.id !== 1000000001) return toast('Only the item creator can publish avatar items.', 4000);
  const m = modal(`<h2>Publish avatar item</h2>
    <p style="color:#9a9c9e;line-height:1.5;margin:0 0 10px">Every Part / WedgePart in the Workspace becomes a part of the item (max 24), positioned relative to the attachment below.</p>
    <div class="f"><label>Name</label><input type="text" id="iv-name" maxlength="40" value="${esc(map.name)}" placeholder="Cool Top Hat"></div>
    <div class="f"><label>Category</label><select id="iv-cat">${AVI_CATS.map(c => `<option value="${c}">${c}</option>`).join('')}</select></div>
    <div class="f"><label>Attachment</label><select id="iv-joint">${Object.keys(AVI_JOINT_NAMES).map(j => `<option value="${j}">${AVI_JOINT_NAMES[j]}</option>`).join('')}</select></div>
    <div class="hint">Items are free and appear in the Marketplace; players equip them from there or their profile wardrobe.</div>
    <div id="iv-msg" style="min-height:16px;color:#ff8a8a;margin-top:6px"></div>
    <div class="acts"><button class="b" id="iv-cancel">Cancel</button><button class="b p" id="iv-go">Publish item</button></div>`);
  const q = s => m.el.querySelector(s);
  q('#iv-name').focus(); q('#iv-cancel').onclick = m.close;
  q('#iv-go').onclick = async () => {
    const name = q('#iv-name').value.trim(); if (!name) { q('#iv-msg').textContent = 'Please enter a name.'; return; }
    const cat = q('#iv-cat').value, joint = q('#iv-joint').value, piv = AVI_PIV[joint];
    const shapeOf = n => n.cls === 'WedgePart' ? 'wedge' : ({ Block: 'box', Ball: 'ball', Cylinder: 'cylinder' }[n.p.Shape] || 'box');
    const parts = [];
    walk(map.workspace, n => {
      if ((n.cls !== 'Part' && n.cls !== 'WedgePart') || !n.p || !Array.isArray(n.p.Position)) return;
      const P = n.p.Position, R = Array.isArray(n.p.Rotation) ? n.p.Rotation : [0, 0, 0], S = Array.isArray(n.p.Size) ? n.p.Size : [1, 1, 1];
      parts.push({ shape: shapeOf(n), color: /^#[0-9a-fA-F]{6}$/.test(n.p.Color || '') ? n.p.Color : '#ffffff',
        pos: [Math.round((P[0] - piv[0]) * 100) / 100, Math.round((P[1] - piv[1]) * 100) / 100, Math.round((P[2] - piv[2]) * 100) / 100],
        rot: [Math.round(R[0]), Math.round(R[1]), Math.round(R[2])],
        size: S.map(v => Math.min(6, Math.max(0.05, Math.round(v * 100) / 100))) });
    });
    if (!parts.length) { q('#iv-msg').textContent = 'Add at least one part (Block / Ball / Cylinder / Wedge) first.'; return; }
    q('#iv-go').disabled = true; q('#iv-msg').style.color = '#aaa'; q('#iv-msg').textContent = 'Publishing\u2026';
    try {
      const res = await fetch('api.php?action=avatar_item_save', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ item: { name, cat, joint, parts } }) });
      const j = await res.json(); if (j.error) throw new Error(j.error);
      map.name = name; updateGname();
      const url = new URL('marketplace.php', location.href).href;
      q('.dlg').innerHTML = `<h2>🎉 Item published!</h2><p>"${esc(j.item.name)}" (${esc(j.item.cat)}, ${AVI_JOINT_NAMES[j.item.joint] || j.item.joint}, ${j.item.parts.length} part${j.item.parts.length === 1 ? '' : 's'}) is now free in the Marketplace.</p><div class="acts"><button class="b" id="iv-keep">Keep editing</button><a class="b g" style="display:inline-flex;align-items:center;text-decoration:none;color:#fff" href="${esc(url)}" target="_blank">Open Marketplace</a></div>`;
      q('#iv-keep').onclick = m.close;
    } catch (e) {
      q('#iv-go').disabled = false; q('#iv-msg').style.color = '#ff8a8a'; q('#iv-msg').textContent = e.message;
    }
  };
}
$('#b-pub').onclick = () => map.itemStudio ? itemPublishDialog() : publishDialog(false);

function openSettings(tab) {
  const S = map.settings, ages = [['all', 'All ages', 'Suitable for everyone.'], ['9', '9+', 'May contain mild fantasy violence or crude humor.'], ['13', '13+', 'May contain moderate violence, light realistic blood and strong language.'], ['17', '17+', 'May contain frequent realistic violence, intense blood and mature themes.']];
  const m = modal(`<h2>Game Settings</h2>
    <div class="tabs"><button data-t="info">Basic Info</button><button data-t="perm">Permissions</button><button data-t="sec">Security</button><button data-t="age">Age Guidelines</button></div>
    <div data-p="info"><div class="f"><label>Name</label><input type="text" id="gs-name" maxlength="40" value="${esc(map.name)}"></div>
      <div class="f"><label>Description</label><textarea id="gs-desc" rows="4" maxlength="300">${esc(map.desc)}</textarea></div>
      <div class="f"><label>Genre</label><select id="gs-genre">${MK.GENRES.map(g => `<option ${g === S.genre ? 'selected' : ''}>${esc(g)}</option>`).join('')}</select></div>
      <div class="f"><label>Playable devices</label>${['computer', 'phone', 'tablet'].map(d => `<label class="chk"><input type="checkbox" data-dev="${d}" ${S.devices[d] ? 'checked' : ''}> ${d[0].toUpperCase() + d.slice(1)}</label>`).join('')}</div></div>
    <div data-p="perm" hidden><div class="f"><label>Who can play</label>
      <label class="chk"><input type="radio" name="gs-pub" value="1" ${S.public ? 'checked' : ''}><span><b>Public</b>Everyone can find and play it (age rating applies).</span></label>
      <label class="chk"><input type="radio" name="gs-pub" value="0" ${S.public ? '' : 'checked'}><span><b>Private</b>Only you can see and play it.</span></label></div>
      <div class="f"><label>Max players</label><input type="number" id="gs-max" min="1" max="100" value="${S.maxPlayers}"></div></div>
    <div data-p="sec" hidden>
      <label class="chk"><input type="checkbox" id="gs-api" ${S.enableApi ? 'checked' : ''}><span><b>Enable Studio Access to API Services</b>Lets server scripts use DataStoreService (saves data in <code>datastores/</code> on your server). Also applies to test runs.</span></label>
      <label class="chk"><input type="checkbox" id="gs-http" ${S.allowHttp ? 'checked' : ''}><span><b>Allow HTTP Requests</b>Lets server scripts call HttpService:GetAsync / PostAsync / RequestAsync through the server. Private network addresses are always blocked.</span></label>
      <div class="warn">Only turn these on if your game needs them. HTTP requests go to other websites – never put secret keys in scripts, because anyone who opens the game can read them.</div></div>
    <div data-p="age" hidden><div class="f"><label>Recommended age</label>${ages.map(([v, l, d]) => `<label class="chk"><input type="radio" name="gs-age" value="${v}" ${String(S.age) === v ? 'checked' : ''}><span><b>${l}</b>${d}</span></label>`).join('')}
      <div class="hint">Players younger than the recommended age cannot join. Guests (not logged in) can only play All-ages games.</div></div></div>
    <div id="gs-msg" style="min-height:16px;color:#ff8a8a"></div>
    <div class="acts"><button class="b" id="gs-x">Cancel</button><button class="b" id="gs-save">Save</button>${gameId && USER ? '<button class="b p" id="gs-pub">Save &amp; Publish</button>' : ''}</div>`);
  const q = s => m.el.querySelector(s), qa = s => [...m.el.querySelectorAll(s)];
  m.el.querySelector('.dlg').style.width = '520px';
  const show = t => { qa('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.t === t)); qa('[data-p]').forEach(p => { p.hidden = p.dataset.p !== t; }); };
  qa('.tabs button').forEach(b => { b.onclick = () => show(b.dataset.t); }); show(tab || 'info');
  q('#gs-x').onclick = m.close;
  const apply = () => {
    const name = q('#gs-name').value.trim(); if (!name) { q('#gs-msg').textContent = 'The game needs a name.'; show('info'); return false; }
    map.name = name; map.desc = q('#gs-desc').value.trim();
    map.settings = MK.cleanSettings({ genre: q('#gs-genre').value, age: (q('input[name=gs-age]:checked') || {}).value, maxPlayers: parseInt(q('#gs-max').value, 10), public: q('input[name=gs-pub]:checked').value === '1',
      devices: Object.fromEntries(qa('[data-dev]').map(c => [c.dataset.dev, c.checked])), enableApi: q('#gs-api').checked, allowHttp: q('#gs-http').checked });
    commit(); updateGname(); return true;
  };
  q('#gs-save').onclick = () => { if (apply()) { m.close(); toast(gameId ? 'Settings saved – press Update/Publish to apply them for players.' : 'Settings saved.', 4000); } };
  const pb = q('#gs-pub'); if (pb) pb.onclick = async () => { if (!apply()) return; pb.disabled = true; q('#gs-msg').style.color = '#aaa'; q('#gs-msg').textContent = 'Publishing…'; try { await publishNow(); m.close(); toast('Settings saved and published.', 3500); } catch (e) { pb.disabled = false; q('#gs-msg').style.color = '#ff8a8a'; q('#gs-msg').textContent = e.message; } };
}
$('#b-set').onclick = () => openSettings('info');

// ---------- mallar ----------
function spawnAt(m, id, pos = [0, 0.5, 0]) { const n = newInstance('SpawnLocation', id); n.name = 'SpawnLocation'; n.p.Position = pos; n.p.Size = [6, 1, 6]; n.p.Color = '#6d6e68'; m.workspace.push(n); return n; }
function mkAdder(m) { let id = 100; return (cls, name, pos, size, color, extra = {}) => { const n = newInstance(cls, id++); n.name = name; Object.assign(n.p, { Position: pos, Size: size, Anchored: true }, color ? { Color: color } : {}, extra); m.workspace.push(n); return n; }; }
function tree(add, x, z, y = 0, k = 1) { add('Part', 'Trunk', [x, y + 2 * k, z], [1.4 * k, 4 * k, 1.4 * k], '#6b4a2b', { Shape: 'Cylinder', Material: 'Wood' }); add('Part', 'Leaves', [x, y + 6 * k, z], [6 * k, 6 * k, 6 * k], '#3f8f3a', { Shape: 'Ball', Material: 'Grass' }); }
const TEMPLATES = [
  { id: 'baseplate', name: 'Baseplate', icon: '🟩', bg: 'linear-gradient(180deg,#87ceeb 45%,#4f9a43 45%)', desc: 'A big green grass baseplate with a spawn. The classic starting point.', build(m) { m.sky = '#87ceeb'; m.baseplate = { enabled: true, size: 512, color: '#4f9a43' }; spawnAt(m, 1); } },
  { id: 'gray', name: 'Classic Baseplate', icon: '⬜', bg: 'linear-gradient(180deg,#b9c4d0 45%,#8e8f91 45%)', desc: 'A clean gray plate on a plain sky – perfect for building from scratch.', build(m) { m.sky = '#b9c4d0'; m.baseplate = { enabled: true, size: 512, color: '#8e8f91' }; spawnAt(m, 1); } },
  { id: 'grassland', name: 'Grassland', icon: '🌳', bg: 'linear-gradient(180deg,#9fd8f2 40%,#58a64b 40%,#3f7f36)', desc: 'Rolling hills, trees and a small pond to explore.', build(m) {
      m.sky = '#9fd8f2'; m.baseplate = { enabled: true, size: 512, color: '#58a64b' }; const add = mkAdder(m); spawnAt(m, 1, [0, 0.5, 0]);
      [[40, -30, 38], [-55, 20, 46], [30, 60, 30], [-30, -70, 40]].forEach(([x, z, s]) => add('Part', 'Hill', [x, -s * 0.28, z], [s, s, s], '#58a64b', { Shape: 'Ball', Material: 'Grass' }));
      [[-14, -12], [16, -18], [-24, 14], [22, 20], [8, 34], [-10, -40], [34, -6], [-38, -22]].forEach(([x, z], i) => tree(add, x, z, 0, 0.9 + (i % 3) * 0.15));
      add('Part', 'Pond', [-8, 0.12, -26], [26, 0.3, 18], '#4aa3df', { Shape: 'Cylinder', Material: 'Glass', Transparency: 0.35, CanCollide: false }); } },
  { id: 'obby', name: 'Obby', icon: '🏃', bg: 'linear-gradient(135deg,#ff6b6b,#ffd93d,#6bcB77,#4d96ff)', desc: 'A starter obstacle course floating above the void. Add your own jumps!', build(m) {
      m.sky = '#bfe3ff'; m.baseplate = { enabled: false, size: 512, color: '#4f9a43' }; const add = mkAdder(m), cols = ['#ff6b6b', '#ff9f43', '#ffd93d', '#6bcB77', '#4d96ff', '#9b6bff'];
      spawnAt(m, 1, [0, 0.5, 0]); let x = 0, y = 0.5;
      for (let i = 0; i < 14; i++) { x += 9 + (i % 3); y += i % 2 ? 1.5 : 0.5; add('Part', 'Stage ' + (i + 1), [x, y, (i % 4 - 1.5) * 3], [i % 3 === 2 ? 4 : 7, 1, i % 3 === 2 ? 4 : 7], cols[i % cols.length]); }
      add('Part', 'Finish', [x + 10, y + 1, 0], [10, 1, 10], '#ffd700', { Material: 'Neon' }); } },
  { id: 'sky', name: 'Sky Island', icon: '☁️', bg: 'linear-gradient(180deg,#5aa9ff,#cfe9ff)', desc: 'A floating island with trees, high above the clouds.', build(m) {
      m.sky = '#a9d8ff'; m.baseplate = { enabled: false, size: 512, color: '#4f9a43' }; const add = mkAdder(m);
      spawnAt(m, 1, [0, 1.5, 0]);
      add('Part', 'Island Grass', [0, 0.5, 0], [44, 1, 44], '#58a64b', { Material: 'Grass' }); add('Part', 'Island Rock', [0, -4, 0], [34, 8, 34], '#7b6a5a', { Material: 'Slate' }); add('Part', 'Island Tip', [0, -12, 0], [14, 8, 14], '#6a5a4b', { Material: 'Slate' });
      [[-12, -10], [14, -12], [-14, 12], [12, 14]].forEach(([x, z]) => tree(add, x, z, 1, 1)); [[60, 6, 4], [-58, 14, -8], [20, 28, 60]].forEach(([x, y, z], i) => add('Part', 'Small Island ' + (i + 1), [x, y, z], [14, 2, 14], '#58a64b', { Material: 'Grass' })); } },
  { id: 'empty', name: 'Empty', icon: '🌌', bg: 'linear-gradient(180deg,#0f1220,#1d2140)', desc: 'Nothing but a spawn in the dark. Build everything yourself.', build(m) { m.sky = '#161a2e'; m.baseplate = { enabled: false, size: 512, color: '#4f9a43' }; spawnAt(m, 1, [0, 0.5, 0]); } },
  { id: 'clothing', name: 'Clothing / Items', icon: '👕', bg: 'linear-gradient(135deg,#335fff,#9b6bff)', desc: 'Item Studio: a rig is placed in the workspace. Build with the normal tools (Block, Ball, Cylinder, Wedge, Object), move parts onto the rig, then Publish to save the item for all players.', build(m) { m.itemStudio = true; m.sky = '#87ceeb'; m.baseplate = { enabled: true, size: 512, color: '#4f9a43' }; } },
];
const homeEl = $('#home');
function showHome(tab) {
  homeEl.hidden = false; $('#h-user').textContent = USER ? '👤 ' + USER.username : 'Not logged in';
  homeEl.querySelectorAll('aside button[data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
  $('#h-mine').hidden = tab !== 'mine'; $('#h-new').hidden = tab !== 'new'; $('#h-all').hidden = tab !== 'all';
  $('#h-close').hidden = !(countNodes(map) > 1 || gameId);
  if (tab === 'mine') renderMine(); else if (tab === 'all') renderAllGames(); else renderTemplates();
}
const hideHome = () => { homeEl.hidden = true; };
homeEl.querySelectorAll('aside button[data-tab]').forEach(b => { b.onclick = () => showHome(b.dataset.tab); });
$('#h-close').onclick = hideHome;
function renderTemplates() {
  const list = TEMPLATES.filter(t => t.id !== 'clothing' || (USER && +USER.id === 1000000001));
  $('#tgrid').innerHTML = list.map(t => `<button class="tc" data-t="${t.id}"><div class="tp" style="background:${t.bg}">${t.icon}</div><div class="tn">${esc(t.name)}</div><div class="td">${esc(t.desc)}</div></button>`).join('');
  $('#tgrid').querySelectorAll('.tc').forEach(c => { c.onclick = () => newFromTemplate(c.dataset.t); });
}
function newFromTemplate(id) {
  const t = TEMPLATES.find(x => x.id === id); if (!t) return;
  if (!gameId && countNodes(map) > 1 && !confirm('Your current game is not published yet. Replace it with a new one?')) return;
  const m = newMap(); t.build(m); m.name = ''; m.settings.genre = id === 'obby' ? 'Obby' : 'All';
  loadMap(m, null); saveDraft(); try { window.history.replaceState(null, '', 'studio.php'); } catch (e) { }
  hideHome(); cam.pos = id === 'clothing' ? [7, 8, 15] : [0, 22, 34]; cam.yaw = Math.PI; cam.pitch = -0.5; focusSel(); updateGname();
  if (id === 'clothing') toast('Item Studio: add parts (Block, Ball, Cylinder, Wedge, Object), place them on the rig, then press Publish to save the item.', 8000);
  else publishDialog(true);               // ett nytt spel måste publiceras en gång
}
async function renderMine() {
  const g = $('#mgrid'); g.innerHTML = '<div class="msg" style="grid-column:1/-1">Loading…</div>';
  if (!USER) { g.innerHTML = '<div class="msg" style="grid-column:1/-1">Log in to see the games you have created.<br><br><a href="login.php?next=studio.php">Log In</a> · <a href="signup.php?next=studio.php">Sign Up</a> · or pick a template under <b>New</b> – you can build and test without an account, but you need one to publish.</div>'; return; }
  let games = [];
  try { const j = await (await fetch('api.php?action=mine', { cache: 'no-store' })).json(); if (j.error) throw new Error(j.error); games = j.games || []; } catch (e) { g.innerHTML = '<div class="msg" style="grid-column:1/-1">Could not load your games (' + esc(e.message) + ').</div>'; return; }
  const draft = !gameId && countNodes(map) > 1 ? `<button class="tc" id="c-draft"><div class="tp" style="background:linear-gradient(135deg,#3a3d40,#2a2d30)">📝</div><div class="tn">${esc(map.name || 'Untitled game')}</div><div class="td">Unpublished draft – continue where you left off</div></button>` : '';
  g.innerHTML = draft + games.map(x => `<button class="tc" data-id="${esc(x.id)}"><div class="tp" style="background:${x.thumb ? `url('${esc(x.thumb)}')` : 'linear-gradient(135deg,#3a5a8a,#2a3a5a)'};background-size:cover">${x.thumb ? '' : '🎮'}</div><div class="tn">${esc(x.name)}${x.public ? '' : ' 🔒'}</div><div class="td">Updated ${esc(new Date(x.updated * 1000).toLocaleDateString())}</div></button>`).join('')
    || '<div class="msg" style="grid-column:1/-1">You have not published any games yet. Pick a template under <b>New</b> to start!</div>';
  const cd = $('#c-draft'); if (cd) cd.onclick = hideHome;
  g.querySelectorAll('[data-id]').forEach(c => { c.onclick = () => { location.href = 'studio.php?edit=' + c.dataset.id; }; });
}
$('#b-new').onclick = () => showHome('new');
async function renderAllGames() {
  const g = $('#agrid'); g.innerHTML = '<div class="msg" style="grid-column:1/-1">Loading…</div>';
  let games = [];
  try { const j = await (await fetch('api.php?action=list', { cache: 'no-store' })).json(); if (j.error) throw new Error(j.error); games = j.games || []; } catch (e) { g.innerHTML = '<div class="msg" style="grid-column:1/-1">Could not load games (' + esc(e.message) + ').</div>'; return; }
  g.innerHTML = games.map(x => `<button class="tc" data-id="${esc(x.id)}"><div class="tp" style="background:${x.thumb ? `url('${esc(x.thumb)}')` : 'linear-gradient(135deg,#3a5a8a,#2a3a5a)'};background-size:cover">${x.thumb ? '' : '🎮'}</div><div class="tn">${esc(x.name)}</div><div class="td">by ${esc(x.author)} · Updated ${esc(new Date(x.updated * 1000).toLocaleDateString())}</div></button>`).join('')
    || '<div class="msg" style="grid-column:1/-1">No published games yet.</div>';
  g.querySelectorAll('[data-id]').forEach(c => { c.onclick = () => { location.href = 'studio.php?edit=' + c.dataset.id; }; });
}

// =====================================================================
//  Start
// =====================================================================
async function start() {
  const edit = new URLSearchParams(location.search).get('edit');
  let loaded = false;
  if (edit && /^(?:[a-f0-9]{8}|[0-9]{10})$/.test(edit)) {
    try {
      const j = await (await fetch('api.php?action=get&id=' + edit, { cache: 'no-store' })).json();
      const canEdit = j.isOwner || (j.legacy && USER && +USER.id === 1000000001) || (j.role && CAN_EDIT.has(j.role));   // ägaren eller en Team Create-roll med redigeringsrätt
      if (j.map && canEdit) {
        // Lokalt utkast kan vara nyare än serverkopian (ändringar sparade sedan senaste Publish,
        // t.ex. ett nytt Script – editorns Spara går till utkastet). Föredra utkastet när det
        // tillhör samma spel och inte är äldre än den publicerade versionen.
        let d = null; try { d = JSON.parse(store.get('rbx_draft', 'null')); } catch (e) { }
        const did = store.get('rbx_draft_id', ''), dtime = +store.get('rbx_draft_time', '0') || 0;
        const upd = (+j.updated || 0) * 1000;
        if (did === edit && dtime >= upd && d && (Array.isArray(d.workspace) || Array.isArray(d.parts))) {
          loadMap(d, edit); loaded = true; collabStart(edit, j.role);
          if (dtime > upd + 1000) toast('Draft restored from this browser – you have unpublished changes. Press Publish to save them online.', 6500);
        } else { loadMap(j.map, USER ? edit : null); loaded = true; collabStart(edit, j.role); }
      }
      else if (j.map && j.role && USER) {       // Team Create: Viewer/Tester får öppna spelet (read-only)
        loadMap(j.map, edit); loaded = true; collabStart(edit, j.role);
        toast('Team Create: you are ' + (ROLE_LABEL[j.role] || j.role) + ' on this game – viewing only.', 5000);
      }
      else if (j.map) toast('Only the game owner can edit this game.', 5000);
      else toast(j.error || 'Could not open that game.', 4000);
    } catch (e) { toast('Could not open that game.', 4000); }
  }
  if (!loaded) {
    let d = null; try { d = JSON.parse(store.get('rbx_draft', 'null')); } catch (e) {}
    const did = store.get('rbx_draft_id', '');
    loadMap(d && (Array.isArray(d.workspace) || Array.isArray(d.parts)) ? d : defaultMap(), did || null);
  }
  cam.pos = [0, 22, 34]; cam.yaw = Math.PI; cam.pitch = -0.5; focusSel(); updateGname();
  if (!loaded) showHome('mine');                  // öppnar man Studio utan ett specifikt spel visas My Creations / mallar
}
// ---------- Team Create UI ----------
const coCss = document.createElement('style');
coCss.textContent = `
  .ex .com { display:inline-block; width:8px; height:8px; border-radius:50%; margin-left:4px; vertical-align:middle; box-shadow:0 0 0 1px rgba(0,0,0,.35); }
  .ex .com.edit { width:auto; height:auto; border-radius:3px; padding:0 3px; font-size:9px; line-height:12px; color:#111; }
  #collabbar { position:fixed; left:10px; bottom:10px; z-index:40; background:#1d2129; color:#e8eaed; border:1px solid rgba(255,255,255,.12); border-radius:8px; padding:6px 10px; font-size:12px; cursor:pointer; user-select:none; }
  #collabbar:hover { border-color:#3ca4e0; }
  #collabbar.off { background:#4a1d1d; border-color:#e05656; color:#ffd9d9; }
  #collabnote { position:fixed; left:50%; transform:translateX(-50%); bottom:56px; z-index:60; background:rgba(20,24,32,.95); color:#e8eaed; border:1px solid rgba(255,255,255,.15); border-radius:8px; padding:7px 12px; font-size:12px; opacity:0; pointer-events:none; transition:opacity .25s; }
  #collabnote.on { opacity:1; }
  #tc-body .tcr { display:flex; align-items:center; gap:8px; padding:6px 4px; border-bottom:1px solid rgba(255,255,255,.07); }
  #tc-body .tc-dot { width:12px; height:12px; border-radius:50%; flex:none; }
  #tc-body .tc-nm { flex:1; font-weight:600; }
  #tc-body .tc-st { font-size:11px; color:#9aa0a6; min-width:130px; text-align:right; }
  #tc-body .tc-st.on { color:#42c76b; }
  #tc-body .tc-role { font-size:12px; }
  #tc-body .tc-rm { background:none; border:1px solid rgba(255,255,255,.2); color:#ff8a8a; border-radius:5px; cursor:pointer; padding:1px 6px; }
  #tc-body .tc-rm:hover { border-color:#ff8a8a; }
  #tc-body .tcr.inv input { flex:1; background:rgba(255,255,255,.06); border:1px solid rgba(255,255,255,.15); color:inherit; border-radius:6px; padding:5px 8px; }
  #tc-body .tcr.inv select { background:rgba(255,255,255,.06); border:1px solid rgba(255,255,255,.15); color:inherit; border-radius:6px; padding:5px; }
  #tc-body .tc-note { color:#9aa0a6; font-size:11px; padding:8px 4px; line-height:1.5; }
`;
document.head.appendChild(coCss);
$('#b-team').onclick = () => teamDialog();

await start();

let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  if (run) { last = now; return; }
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  const ae = document.activeElement, free = !hasModal() && !(ae && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName));
  if (free) {        // fly och titta i fred – ingen musknapp behöver hållas nere
    const { f, r } = camBasis(cam), slow = keys.has('ShiftLeft') || keys.has('ShiftRight'), sp = 28 * (slow ? 0.25 : 1) * dt;
    let m = [0, 0, 0];
    if (keys.has('KeyW')) m = V.add(m, f); if (keys.has('KeyS')) m = V.sub(m, f);
    if (keys.has('KeyD')) m = V.add(m, r); if (keys.has('KeyA')) m = V.sub(m, r);
    if (keys.has('KeyE') || keys.has('Space')) m = V.add(m, [0, 1, 0]); if (keys.has('KeyQ')) m = V.sub(m, [0, 1, 0]);
    cam.pos = V.add(cam.pos, V.mul(m, sp));
    const turn = 1.8 * (slow ? 0.4 : 1) * dt;
    if (keys.has('ArrowLeft')) cam.yaw += turn; if (keys.has('ArrowRight')) cam.yaw -= turn;
    if (keys.has('ArrowUp')) cam.pitch = clamp(cam.pitch + turn, -1.55, 1.55); if (keys.has('ArrowDown')) cam.pitch = clamp(cam.pitch - turn, -1.55, 1.55);
  }
  if (sceneDirty) rebuildScene();
  if (guiDirty) rebuildGuiLayer();
  const ps = selParts();
  applyCamera(); updateOutlines(ps); updateHandles(ps); updateGuiBox(); collab3D(dt);
  if (fx) fx.update(dt);
  if (worldGuis) worldGuis.update(cam, vp.clientWidth || 1, vp.clientHeight || 1);
  tickViewports(now / 1000);
  renderer.render(scene, camera);
}
requestAnimationFrame(frame);
window.__studio = { get map() { return map; }, get sel() { return sel; }, get tool() { return tool; }, get cam() { return cam; }, keys, insertInstance, moveTo, setTool, setSel, undo, redo, findNode, quickPart, quickGui, deleteSel, hiddenReason };

// knappar som även fungerar i testläge (ändrar bara den körande klientvärlden)
for (const el of document.querySelectorAll('#ribbon .rb')) if (el.dataset.add || ['b-obj', 'b-scr', 'b-lscr', 'b-mod', 'b-rev', 'b-rfn', 'b-val', 'b-mesh', 'b-snd', 'b-bb', 'b-dup', 'b-del', 'b-rot', 'b-anc', 'b-col'].includes(el.id)) el.dataset.runok = '1';
