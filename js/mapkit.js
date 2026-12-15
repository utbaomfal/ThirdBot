// Delad kod för kartor: används av spelet (play.php) och editorn (studio.php).
// Kartan är ett träd av instanser (som Roblox): map.workspace och map.startergui.
//   instans = { id, cls, name, p:{ egenskaper }, c:[ barn ] }
// Vilka klasser och egenskaper som finns står i schema.json (samma fil används av api.php).
const THREE = typeof window !== 'undefined' ? window.THREE : null;

const _Q = new URL(import.meta.url).search;
const AS = await import('./assets.js' + _Q);
const { loadMesh, loadTexture, assetSrc, cleanAsset } = AS;

export let SCHEMA = (typeof window !== 'undefined' && window.RBX_SCHEMA) || null;
export function setSchema(s) { SCHEMA = s; propCache.clear(); }
export const LIMITS = { maxNodes: 3000, maxDepth: 14, maxCoord: 2000 };
export const DEFAULT_COLOR = '#a3a2a5';

const num = (v, lo, hi, d) => { if (typeof v !== 'number' && typeof v !== 'string') return d; if (typeof v === 'string' && v.trim() === '') return d; v = Number(v); return Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d; };
const r3 = v => Math.round(v * 1000) / 1000;
const col = (v, d) => (typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v)) ? v.toLowerCase() : d;
const str = (v, n, d = '') => (typeof v === 'string' ? v.replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, n) : d);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ---------- Schema ----------
const propCache = new Map();
export function classProps(cls) {                 // { Namn: {t,d,...} } inklusive basklassernas egenskaper
  if (propCache.has(cls)) return propCache.get(cls);
  const c = SCHEMA.classes[cls]; if (!c) return null;
  const out = {};
  for (const b of c.bases) Object.assign(out, JSON.parse(JSON.stringify(SCHEMA.bases[b])));
  Object.assign(out, JSON.parse(JSON.stringify(c.props)));
  for (const [k, v] of Object.entries(c.defaults || {})) if (out[k]) out[k].d = v;
  propCache.set(cls, out); return out;
}
export const classNames = () => Object.keys(SCHEMA.classes);
export const isPartCls = cls => !!(SCHEMA.classes[cls] && SCHEMA.classes[cls].bases.includes('BasePart'));
export const isGuiObjectCls = cls => !!(SCHEMA.classes[cls] && SCHEMA.classes[cls].bases.includes('GuiObject'));
export const GUI_FONTS = { Gotham: "Montserrat,Gotham,Arial,sans-serif", GothamBold: "Montserrat,Gotham,Arial,sans-serif", SourceSans: "'Source Sans 3','Source Sans Pro',Arial,sans-serif", SourceSansBold: "'Source Sans 3','Source Sans Pro',Arial,sans-serif", Arial: 'Arial,Helvetica,sans-serif', ArialBold: 'Arial,Helvetica,sans-serif', Code: "'Courier New',monospace", Cartoon: "'Comic Sans MS','Chalkboard SE',cursive", Fantasy: "Impact,'Arial Black',fantasy" };
const BOLD_FONTS = new Set(['GothamBold', 'SourceSansBold', 'ArialBold']);

const RANGES = { udim: [[-10, 10], [-5000, 5000]], udim2: [[-10, 10], [-5000, 5000], [-10, 10], [-5000, 5000]] };
const vlen = t => ({ vec2: 2, vec3: 3, udim: 2, udim2: 4 })[t];
export function cleanProp(def, v) {
  const t = def.t;
  switch (t) {
    case 'num': return r3(num(v, def.min ?? -1e9, def.max ?? 1e9, def.d));
    case 'int': return Math.round(num(v, def.min ?? -1e9, def.max ?? 1e9, def.d));
    case 'bool': return typeof v === 'boolean' ? v : def.d;
    case 'color': return col(v, def.d);
    case 'str': return str(v, def.max || 200, def.d);
    case 'code': return typeof v === 'string' ? v.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').slice(0, def.max || 40000) : def.d;
    case 'enum': return def.o.includes(v) ? v : def.d;
    case 'ref': return Math.floor(num(v, 0, 1e9, 0));
    case 'asset': return cleanAsset(v);
    case 'url': return (typeof v === 'string' && /^https:\/\/[^\s<>"']{1,290}$/.test(v)) ? v : '';
    default: {
      const n = vlen(t); if (!n) return def.d;
      return def.d.map((x, i) => {
        const r = RANGES[t] ? RANGES[t][i] : [def.min ?? -1e9, def.max ?? 1e9];
        return r3(num(Array.isArray(v) ? v[i] : undefined, r[0], r[1], x));
      });
    }
  }
}
export function defaultProps(cls) { const o = {}; for (const [k, d] of Object.entries(classProps(cls))) o[k] = JSON.parse(JSON.stringify(d.d)); return o; }
export function newInstance(cls, id) { return decorate({ id, cls, name: cls, p: defaultProps(cls), c: [] }); }

// ---------- Platta ut egenskaper för 3D-delar (x,y,z,sx,sy,sz ...) ----------
const ACC = { x: ['Position', 0], y: ['Position', 1], z: ['Position', 2], sx: ['Size', 0], sy: ['Size', 1], sz: ['Size', 2] };
const SIMPLE = { color: 'Color', transparency: 'Transparency', anchored: 'Anchored', canCollide: 'CanCollide', material: 'Material' };
export function decorate(n) {
  if (!n || !isPartCls(n.cls) || Object.getOwnPropertyDescriptor(n, 'x')) return n;
  const def = (k, get, set) => Object.defineProperty(n, k, { get, set, configurable: true, enumerable: false });
  for (const [k, [pr, i]] of Object.entries(ACC)) def(k, function () { return this.p[pr][i]; }, function (v) { this.p[pr][i] = v; });
  for (const [k, pr] of Object.entries(SIMPLE)) def(k, function () { return this.p[pr]; }, function (v) { this.p[pr] = v; });
  def('rotq', function () { return ((Math.round((this.p.Orientation || 0) / 90) % 4) + 4) % 4; }, function (v) { this.p.Orientation = ((v % 4) + 4) % 4 * 90; });
  def('kind', function () { return this.cls === 'WedgePart' ? 'wedge' : this.cls === 'CornerWedgePart' ? 'corner' : this.cls === 'Part' ? this.p.Shape.toLowerCase() : 'block'; }, () => {});
  return n;
}
export function walk(list, fn, parent = null) { for (const n of list) { fn(n, parent, list); walk(n.c, fn, n); } }
export const ROOT_KEYS = ['workspace', 'startergui', 'serverscriptservice', 'replicatedstorage', 'serverstorage'];   // trädets rötter (tjänster)
export function decorateAll(map) { for (const r of ROOT_KEYS) walk(map[r] || (map[r] = []), n => decorate(n)); return map; }
export function findNode(map, id) { let r = null; for (const root of ROOT_KEYS) walk(map[root] || [], (n, p, l) => { if (n.id === id) r = { n, p, l, root }; }); return r; }

// ---------- Karta ----------
// Spelinställningar (som Game Settings i Roblox Studio). Samma regler som gm_clean_settings i games_lib.php.
export const GENRES = ['All', 'Adventure', 'Building', 'Comedy', 'Fighting', 'FPS', 'Horror', 'Medieval', 'Military', 'Naval', 'Obby', 'RPG', 'Sci-Fi', 'Sports', 'Town and City', 'Western'];
export const AGES = { all: 'All ages', 9: '9+', 13: '13+', 17: '17+' };
export const defaultSettings = () => ({ genre: 'All', age: 'all', maxPlayers: 20, public: true, devices: { computer: true, phone: true, tablet: true }, enableApi: false, allowHttp: false });
export function cleanSettings(s) {
  const d = defaultSettings(); if (!s || typeof s !== 'object') return d;
  const dv = s.devices && typeof s.devices === 'object' ? s.devices : {};
  const out = { genre: GENRES.includes(s.genre) ? s.genre : d.genre, age: String(s.age) in AGES ? String(s.age) : d.age, maxPlayers: Math.max(1, Math.min(100, Math.floor(Number(s.maxPlayers)) || d.maxPlayers)), public: s.public !== false,
    devices: { computer: dv.computer !== false, phone: dv.phone !== false, tablet: dv.tablet !== false }, enableApi: s.enableApi === true, allowHttp: s.allowHttp === true };
  if (!out.devices.computer && !out.devices.phone && !out.devices.tablet) out.devices = d.devices;
  return out;
}
export function newMap() {
  return { v: 2, name: '', desc: '', author: '', settings: defaultSettings(), sky: '#87ceeb', baseplate: { enabled: true, size: 512, color: '#4f9a43' }, itemStudio: false, collisionGroups: [], collisionRules: {}, workspace: [], startergui: [], serverscriptservice: [], replicatedstorage: [], serverstorage: [] };
}
function migrate(m) {      // gamla kartor (v1) hade en platt lista "parts"
  if (Array.isArray(m.workspace) || !Array.isArray(m.parts)) return m;
  const ws = m.parts.map((p, i) => ({
    id: p.id || i + 1, cls: p.shape === 'spawn' ? 'SpawnLocation' : 'Part', name: p.name || 'Part',
    p: { Shape: p.shape === 'ball' ? 'Ball' : p.shape === 'cylinder' ? 'Cylinder' : 'Block', Position: [p.x, p.y, p.z], Size: [p.sx, p.sy, p.sz], Color: p.color, Transparency: p.transparency, Anchored: p.anchored, CanCollide: p.canCollide }, c: [],
  }));
  return { ...m, workspace: ws, startergui: [] };
}
function cleanTree(list, st, depth) {
  const out = [];
  if (!Array.isArray(list) || depth > LIMITS.maxDepth) return out;
  for (const n of list) {
    if (!n || typeof n !== 'object' || st.n >= LIMITS.maxNodes || !SCHEMA.classes[n.cls]) continue;
    st.n++;
    const props = classProps(n.cls), src = (n.p && typeof n.p === 'object') ? n.p : {}, p = {};
    for (const [k, def] of Object.entries(props)) p[k] = cleanProp(def, src[k]);
    out.push({ id: Math.floor(num(n.id, 0, 1e9, 0)), cls: n.cls, name: str(n.name, 40, n.cls) || n.cls, p, c: cleanTree(n.c, st, depth + 1) });
  }
  return out;
}
export function sanitizeMap(m) {
  const out = newMap();
  if (!m || typeof m !== 'object') return decorateAll(out);
  m = migrate(m);
  out.name = str(m.name, 40); out.desc = str(m.desc, 300); out.author = str(m.author, 24);
  out.sky = col(m.sky, out.sky); out.settings = cleanSettings(m.settings); out.itemStudio = !!m.itemStudio;
  out.collisionGroups = Array.isArray(m.collisionGroups) ? [...new Set(m.collisionGroups.map(x => str(x, 100)).filter(Boolean))].slice(0, 32) : [];
  out.collisionRules = {};
  if (m.collisionRules && typeof m.collisionRules === 'object') {
    for (const [k, v] of Object.entries(m.collisionRules).slice(0, 1024)) {
      if (typeof k !== 'string' || k.length > 201 || k.length < 3) continue;
      const i = k.indexOf('|'); if (i <= 0 || i > 100 || k.length - i - 1 > 100 || i !== k.lastIndexOf('|')) continue;
      out.collisionRules[k.slice(0, i) + '|' + k.slice(i + 1)] = !!v;
    }
  }
  const b = m.baseplate || {};
  out.baseplate = { enabled: b.enabled !== false, size: r3(num(b.size, 16, 2048, 512)), color: col(b.color, '#4f9a43') };
  const st = { n: 0 };
  for (const r of ROOT_KEYS) out[r] = cleanTree(m[r], st, 0);
  const used = new Set(); let nid = 1;
  for (const root of ROOT_KEYS.map(r => out[r])) walk(root, n => { if (!n.id || used.has(n.id)) { while (used.has(nid)) nid++; n.id = nid; } used.add(n.id); });
  return decorateAll(out);
}
export function countNodes(map) { let c = 0; for (const r of ROOT_KEYS) walk(map[r] || [], () => c++); return c; }

// ---------- Fysik-data ----------
const D2R = Math.PI / 180;
export const hasRot = n => !!(n.p && n.p.Rotation && (n.p.Rotation[0] || n.p.Rotation[1] || n.p.Rotation[2]));
export function effSize(n) {               // storlek på den axelparallella lådan som omger en (roterad) del – används av fysiken
  if (!hasRot(n)) return [n.sx, n.sy, n.sz];
  const [a, b, c] = n.p.Rotation.map(v => v * D2R), ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), cc = Math.cos(c), sc = Math.sin(c);
  // R = Ry(b) * Rx(a) * Rz(c)
  const R = [[cb * cc + sb * sa * sc, -cb * sc + sb * sa * cc, sb * ca], [ca * sc, ca * cc, -sa], [-sb * cc + cb * sa * sc, sb * sc + cb * sa * cc, cb * ca]];
  const s = [n.sx, n.sy, n.sz];
  return [0, 1, 2].map(i => Math.abs(R[i][0]) * s[0] + Math.abs(R[i][1]) * s[1] + Math.abs(R[i][2]) * s[2]);
}
export const boxOf = (p, y = p.y) => { const [ex, ey, ez] = effSize(p); return { minX: p.x - ex / 2, maxX: p.x + ex / 2, minZ: p.z - ez / 2, maxZ: p.z + ez / 2, bottom: y - ey / 2, top: y + ey / 2 }; };
function heightFn(n, y) {   // ytans höjd för ramper (lutar mot +z innan rotation)
  const th = n.rotq * Math.PI / 2, cs = Math.cos(th), sn = Math.sin(th), odd = n.rotq % 2;
  const lsx = odd ? n.sz : n.sx, lsz = odd ? n.sx : n.sz, base = y - n.sy / 2, k = n.kind, cx = n.x, cz = n.z, sy = n.sy;
  return (px, pz) => {
    const dx = px - cx, dz = pz - cz, lx = dx * cs - dz * sn, lz = dx * sn + dz * cs;
    const u = clamp(lx / lsx + 0.5, 0, 1), v = clamp(lz / lsz + 0.5, 0, 1);
    return base + sy * (k === 'wedge' ? v : Math.min(u, v));
  };
}
export function colliderOf(n, y = n.y) {
  const c = boxOf(n, y);
  c.group = (n.p && n.p.CollisionGroup) || 'Default';   // kollisionsgrupp (som Roblox PhysicsService)
  if ((n.kind === 'wedge' || n.kind === 'corner') && !hasRot(n)) c.hf = heightFn(n, y);
  else if ((n.kind === 'ball' || n.kind === 'cylinder') && !hasRot(n)) {       // runda former: ytan följer formen (man kan gå upp på kullar) i stället för en osynlig låda
    const a = n.sx / 2, cz = n.sz / 2, h = n.sy / 2, cx0 = n.x, cz0 = n.z;
    c.ell = { cx: cx0, cz: cz0, a, c: cz, flat: n.kind === 'cylinder', top: y + h };
    c.hf = n.kind === 'ball'
      ? (x, z) => { const dx = (x - cx0) / a, dz = (z - cz0) / cz, r2 = dx * dx + dz * dz; return r2 >= 1 ? -Infinity : y + h * Math.sqrt(1 - r2); }
      : (x, z) => { const dx = (x - cx0) / a, dz = (z - cz0) / cz; return dx * dx + dz * dz > 1 ? -Infinity : y + h; };
  }
  return c;
}
// Oförankrade delar faller rakt ner och landar (samma resultat hos alla spelare).
export function settle(parts, floorOn) {
  const solids = parts.filter(p => p.anchored && p.canCollide).map(p => boxOf(p));
  const loose = parts.filter(p => !p.anchored).sort((a, b) => (a.y - effSize(a)[1] / 2) - (b.y - effSize(b)[1] / 2));
  const res = [];
  for (const p of loose) {
    const bx = boxOf(p); let best = floorOn ? 0 : -Infinity;
    for (const s of solids) if (s.maxX > bx.minX + 1e-4 && s.minX < bx.maxX - 1e-4 && s.maxZ > bx.minZ + 1e-4 && s.minZ < bx.maxZ - 1e-4 && s.top <= bx.bottom + 1e-3 && s.top > best) best = s.top;
    const y1 = best === -Infinity ? null : best + effSize(p)[1] / 2;
    res.push({ part: p, y0: p.y, y1 });
    if (y1 !== null && p.canCollide) solids.push(boxOf(p, y1));
  }
  return res;
}

// ---------- Terräng ----------
function hash2(ix, iz, seed) { let h = (ix * 374761393 + iz * 668265263 + seed * 2147483647) | 0; h = (h ^ (h >>> 13)) * 1274126177 | 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967295; }
function vnoise(x, z, seed) {
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz, sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz, seed), b = hash2(ix + 1, iz, seed), c = hash2(ix, iz + 1, seed), d = hash2(ix + 1, iz + 1, seed);
  return (a + (b - a) * sx) + ((c + (d - c) * sx) - (a + (b - a) * sx)) * sz;
}
export function terrainHeightFn(t) {
  const { Size, Height, Scale, Seed } = t.p, half = Size / 2;
  return (x, z) => {
    const n = (vnoise(x / Scale, z / Scale, Seed) * 0.57 + vnoise(x / Scale * 2.1, z / Scale * 2.1, Seed + 7) * 0.29 + vnoise(x / Scale * 4.3, z / Scale * 4.3, Seed + 13) * 0.14);
    const e = Math.min(1, Math.max(0, (half - Math.max(Math.abs(x), Math.abs(z))) / (Size * 0.12)));   // plattas ut mot kanten
    const s = Math.max(0, (n - 0.3) / 0.7);
    return 0.03 + s * s * (3 - 2 * s) * Height * e;
  };
}
export function buildTerrain(t, scene) {
  const hf = terrainHeightFn(t), S = t.p.Size, seg = Math.min(160, Math.round(S / 2));
  const g = new THREE.PlaneGeometry(S, S, seg, seg); g.rotateX(-Math.PI / 2);
  const pos = g.attributes.position, cols = new Float32Array(pos.count * 3), base = new THREE.Color(t.p.Color), tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const h = hf(pos.getX(i), pos.getZ(i)); pos.setY(i, h);
    const k = 0.75 + Math.min(1, h / Math.max(1, t.p.Height)) * 0.5;
    tmp.copy(base).multiplyScalar(k); cols[i * 3] = tmp.r; cols[i * 3 + 1] = tmp.g; cols[i * 3 + 2] = tmp.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(cols, 3)); g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true })); mesh.receiveShadow = true; mesh.userData.inst = t;
  scene.add(mesh);
  const objs = [mesh];
  if (t.p.WaterLevel > 0) {
    const w = new THREE.Mesh(new THREE.PlaneGeometry(S, S), new THREE.MeshLambertMaterial({ color: new THREE.Color(t.p.WaterColor), transparent: true, opacity: 1 - t.p.WaterTransparency, depthWrite: false }));
    w.rotation.x = -Math.PI / 2; w.position.y = t.p.WaterLevel; scene.add(w); objs.push(w);
  }
  return { objs, collider: { minX: -S / 2, maxX: S / 2, minZ: -S / 2, maxZ: S / 2, top: t.p.Height + 0.1, hf, water: t.p.WaterLevel > 0 ? t.p.WaterLevel : undefined, waterColor: t.p.WaterColor, waterTr: t.p.WaterTransparency } };
}

// ---------- 3D-utseende ----------
const matCache = new Map(), geoCache = {};
export function partMaterial(color, transparency, material = 'Plastic') {
  const k = color + '|' + transparency + '|' + material; let m = matCache.get(k);
  if (!m) {
    const c = new THREE.Color(color);
    if (material === 'Neon') m = new THREE.MeshBasicMaterial({ color: c });
    else if (material === 'Glass') m = new THREE.MeshPhongMaterial({ color: c, shininess: 100, specular: 0x777777 });
    else if (material === 'Metal') m = new THREE.MeshPhongMaterial({ color: c, shininess: 90, specular: 0x999999 });
    else if (material === 'SmoothPlastic' || material === 'Marble' || material === 'Ice') m = new THREE.MeshPhongMaterial({ color: c, shininess: material === 'SmoothPlastic' ? 35 : 70, specular: 0x444444 });
    else if (material === 'ForceField') m = new THREE.MeshBasicMaterial({ color: c });
    else m = new THREE.MeshLambertMaterial({ color: c });
    let op = 1 - transparency; if (material === 'Glass') op = Math.min(op, 0.45); if (material === 'Ice') op = Math.min(op, 0.75); if (material === 'ForceField') op = Math.min(op, 0.55);
    if (op < 1) { m.transparent = true; m.opacity = op; m.depthWrite = op > 0.5; }
    matCache.set(k, m);
  }
  return m;
}
function polyGeometry(verts, tris, inside) {
  const pos = [];
  for (let [a, b, c] of tris) {
    let A = verts[a], B = verts[b], C = verts[c];
    const n = [(B[1] - A[1]) * (C[2] - A[2]) - (B[2] - A[2]) * (C[1] - A[1]), (B[2] - A[2]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[2] - A[2]), (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0])];
    const cen = [(A[0] + B[0] + C[0]) / 3 - inside[0], (A[1] + B[1] + C[1]) / 3 - inside[1], (A[2] + B[2] + C[2]) / 3 - inside[2]];
    if (n[0] * cen[0] + n[1] * cen[1] + n[2] * cen[2] < 0) [B, C] = [C, B];     // se till att ytan vänds utåt
    pos.push(...A, ...B, ...C);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3)); g.computeVertexNormals(); return g;
}
function partGeometry(kind) {
  if (geoCache[kind]) return geoCache[kind];
  let g;
  if (kind === 'ball') g = new THREE.SphereGeometry(0.5, 28, 18);
  else if (kind === 'cylinder') g = new THREE.CylinderGeometry(0.5, 0.5, 1, 32);
  else if (kind === 'wedge') {
    const v = [[-.5, -.5, -.5], [.5, -.5, -.5], [.5, -.5, .5], [-.5, -.5, .5], [-.5, .5, .5], [.5, .5, .5]];
    g = polyGeometry(v, [[0, 1, 2], [0, 2, 3], [3, 2, 5], [3, 5, 4], [0, 1, 5], [0, 5, 4], [0, 3, 4], [1, 2, 5]], [0, -0.3, 0.2]);
  } else if (kind === 'corner') {
    const v = [[-.5, -.5, -.5], [.5, -.5, -.5], [.5, -.5, .5], [-.5, -.5, .5], [.5, .5, .5]];
    g = polyGeometry(v, [[0, 1, 2], [0, 2, 3], [1, 2, 4], [2, 3, 4], [0, 1, 4], [0, 4, 3]], [0.2, -0.3, 0.2]);
  } else g = new THREE.BoxGeometry(1, 1, 1);
  return (geoCache[kind] = g);
}
const FACE_DEF = {   // normal, rotation av plan (unit-kub)
  Front: [[0, 0, -1], g => g.rotateY(Math.PI)], Back: [[0, 0, 1], g => g], Right: [[1, 0, 0], g => g.rotateY(Math.PI / 2)],
  Left: [[-1, 0, 0], g => g.rotateY(-Math.PI / 2)], Top: [[0, 1, 0], g => g.rotateX(-Math.PI / 2)], Bottom: [[0, -1, 0], g => g.rotateX(Math.PI / 2)],
};
function specialOf(p) { for (const c of p.c) if (c.cls === 'SpecialMesh') return c; return null; }
function meshSrcOf(p) {            // vilken fil-mesh och textur som gäller för delen
  let mesh = '', tex = '';
  if (p.cls === 'MeshPart') { mesh = p.p.MeshId; tex = p.p.TextureID; }
  const sp = specialOf(p); if (sp && sp.p.MeshType === 'FileMesh') { mesh = sp.p.MeshId || mesh; tex = sp.p.TextureId || tex; }
  if (!tex) for (const c of p.c) if (c.cls === 'SurfaceAppearance' && c.p.ColorMap) { tex = c.p.ColorMap; break; }
  return { mesh, tex, sp };
}
function applyTransform(m, p) {
  const wedge = p.kind === 'wedge' || p.kind === 'corner', odd = p.rotq % 2 && wedge, R = p.p.Rotation || [0, 0, 0];
  const { sp } = meshSrcOf(p), nat = m.userData.fileNative;
  m.position.set(p.x, p.y, p.z);
  let sx = odd ? p.sz : p.sx, sy = p.sy, sz = odd ? p.sx : p.sz;
  if (sp && sp.p.MeshType === 'FileMesh' && nat && m.userData.fileGeo) {       // SpecialMesh: meshens egen storlek × Scale
    sx = nat[0] * sp.p.Scale[0]; sy = nat[1] * sp.p.Scale[1]; sz = nat[2] * sp.p.Scale[2];
    m.position.x += sp.p.Offset[0]; m.position.y += sp.p.Offset[1]; m.position.z += sp.p.Offset[2];
  }
  m.scale.set(sx, sy, sz);
  m.rotation.order = 'YXZ';
  m.rotation.set(R[0] * D2R, R[1] * D2R + (wedge ? p.rotq * Math.PI / 2 : 0), R[2] * D2R);
}
export { assetSrc, cleanAsset };
export let meshHook = null;
export const setMeshHook = f => { meshHook = f; };
const texMatCache = new Map();
function texturedMaterial(src, transparency, material) {
  const tex = loadTexture(src); if (!tex) return null;
  const k = src + '|' + transparency + '|' + material; let m = texMatCache.get(k);
  if (!m) {
    m = material === 'Neon' ? new THREE.MeshBasicMaterial({ map: tex }) : new THREE.MeshLambertMaterial({ map: tex });
    if (transparency > 0) { m.transparent = true; m.opacity = 1 - transparency; m.depthWrite = transparency < 0.5; }
    else { m.alphaTest = 0.02; }
    texMatCache.set(k, m);
  }
  return m;
}
function decalMesh(c, p, size) {
  const def = FACE_DEF[c.p.Face]; if (!def) return null;
  const tex0 = loadTexture(c.p.Texture); if (!tex0) return null;
  let tex = tex0;
  if (c.cls === 'Texture') {                                    // tilad: egen klon så att repeat kan skilja sig mellan delar
    tex = tex0.clone(); tex.needsUpdate = true; tex0.onReady = tex0.onReady || []; tex0.onReady.push(() => { tex.image = tex0.image; tex.needsUpdate = true; });
    if (tex0.image) tex.image = tex0.image;
    const fw = Math.abs(def[0][0]) ? size[2] : size[0], fh = Math.abs(def[0][1]) ? size[2] : size[1];
    tex.repeat.set(fw / c.p.StudsPerTileU, fh / c.p.StudsPerTileV);
  }
  const mat = new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(c.p.Color), transparent: true, opacity: 1 - c.p.Transparency, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const g = def[1](new THREE.PlaneGeometry(1, 1)), d = new THREE.Mesh(g, mat);
  d.position.set(def[0][0] * 0.5001, def[0][1] * 0.5001, def[0][2] * 0.5001); d.userData.isDecor = true;
  return d;
}
function buildDecor(m, p) {       // Decal/Texture-barn som plan på sidorna (bara Block/Wedge/MeshPart)
  for (const k of m.userData.dkids || []) { m.remove(k); k.material.dispose(); k.geometry.dispose(); }
  m.userData.dkids = [];
  if (p.kind === 'ball' || p.kind === 'cylinder') return;
  for (const c of p.c) if (c.cls === 'Decal' || c.cls === 'Texture') { const d = decalMesh(c, p, [p.sx, p.sy, p.sz]); if (d) { m.add(d); m.userData.dkids.push(d); } }
}
const decorSig = p => { const { mesh, tex, sp } = meshSrcOf(p); let s = mesh + '|' + tex + '|' + p.kind + '|' + p.sx + ',' + p.sy + ',' + p.sz; if (sp) s += JSON.stringify(sp.p); for (const c of p.c) if (c.cls === 'Decal' || c.cls === 'Texture' || c.cls === 'SurfaceAppearance') s += JSON.stringify(c.p); return s; };
export function refreshDecor(m, p) {      // läser MeshId/TextureID/Decals och bygger om det som ändrats (anropas även när barn läggs till)
  const sig = decorSig(p); if (m.userData.dsig === sig) return false; m.userData.dsig = sig;
  const { mesh } = meshSrcOf(p);
  if (mesh !== m.userData.meshSrc) {
    m.userData.meshSrc = mesh; m.userData.fileGeo = null; m.userData.fileNative = null; m.userData.meshErr = '';
    if (mesh) loadMesh(mesh).then(r => { if (m.userData.meshSrc !== mesh) return; m.userData.fileGeo = r.geometry; m.userData.fileNative = r.native; updatePartMesh(m, p); if (meshHook) meshHook(p, r); })
      .catch(e => { m.userData.meshErr = String(e && e.message || e); console.warn('MeshId ' + mesh + ': ' + m.userData.meshErr); if (meshHook) meshHook(p, null, m.userData.meshErr); });
  }
  buildDecor(m, p);
  return true;
}
function pickMaterial(m, p) {
  const { tex } = meshSrcOf(p);
  if (tex && (m.userData.fileGeo || p.cls === 'MeshPart')) { const tm = texturedMaterial(tex, p.transparency, p.material); if (tm) return tm; }
  return partMaterial(p.color, p.transparency, p.material);
}
export function makePartMesh(p) {
  const m = new THREE.Mesh(partGeometry(p.kind), partMaterial(p.color, p.transparency, p.material));
  m.userData.inst = p; refreshDecor(m, p); updatePartMesh(m, p);
  return m;
}
export function updatePartMesh(m, p) {
  refreshDecor(m, p);
  m.geometry = m.userData.fileGeo || partGeometry(p.kind); m.material = pickMaterial(m, p);
  applyTransform(m, p); m.castShadow = m.receiveShadow = p.transparency < 0.5;
}

// ---------- Samla ihop världen ----------
const FX_CLASSES = new Set(['ParticleEmitter', 'Fire', 'Smoke', 'Sparkles', 'Explosion', 'Beam', 'Trail', 'Highlight', 'PointLight', 'SpotLight', 'SurfaceLight']);
export function collectWorld(map) {
  const out = { parts: [], terrains: [], fx: [], guis: [] };
  (function go(list, parent) {
    for (const n of list) {
      if (isPartCls(n.cls)) out.parts.push(n);
      else if (n.cls === 'Terrain') out.terrains.push(n);
      else if (FX_CLASSES.has(n.cls)) out.fx.push({ inst: n, part: parent && isPartCls(parent.cls) ? parent : null });
      else if (n.cls === 'SurfaceGui' || n.cls === 'BillboardGui') out.guis.push({ inst: n, part: parent && isPartCls(parent.cls) ? parent : null });
      go(n.c, n);
    }
  })(map.workspace, null);
  walk(map.startergui, n => {      // Adornee: SurfaceGui/BillboardGui i StarterGui som pekar på en del
    if ((n.cls === 'SurfaceGui' || n.cls === 'BillboardGui') && n.p.Adornee) { const f = findNode(map, n.p.Adornee); if (f && isPartCls(f.n.cls) && f.root === 'workspace') out.guis.push({ inst: n, part: f.n }); }
  });
  for (const g of out.guis) if (g.inst.p.Adornee) { const f = findNode(map, g.inst.p.Adornee); if (f && isPartCls(f.n.cls)) g.part = f.n; }
  return out;
}

export function collectFxFromTree(root, out = [], parent = null) {   // fx i ett runtime-träd (t.ex. karaktären): fångar upp Trail/Beam/Particle m.m. som scripts satt på karaktärsdelar
  for (const n of root.c || []) {
    if (FX_CLASSES.has(n.cls)) out.push({ inst: n, part: parent && isPartCls(parent.cls) ? parent : null });
    collectFxFromTree(n, out, n);
  }
  return out;
}

// Bygger hela världen i en scen (spelet).
export function buildWorld(scene, map) {
  const world = collectWorld(map), settled = settle(world.parts, map.baseplate.enabled);
  const fin = new Map(settled.map(s => [s.part, s])), falling = [], meshOf = new Map(), colliders = [], collOf = new Map();
  for (const p of world.parts) {
    const s = fin.get(p), m = makePartMesh(p); meshOf.set(p, m); scene.add(m);
    if (s && s.y1 === null) falling.push({ m, v: 0, y1: -1e9, kill: true });
    else {
      if (s && Math.abs(s.y1 - s.y0) > 0.01) { m.position.y = s.y0; falling.push({ m, v: 0, y1: s.y1 }); }
      if (p.canCollide) { const c = colliderOf(p, s ? s.y1 : p.y); colliders.push(c); collOf.set(p, c); }
    }
  }
  for (const t of world.terrains) { const b = buildTerrain(t, scene); colliders.push(b.collider); }
  function update(dt, gravity = 72) {
    for (let i = falling.length - 1; i >= 0; i--) {
      const f = falling[i]; f.v += gravity * dt; f.m.position.y -= f.v * dt;
      if (f.kill ? f.m.position.y < -150 : f.m.position.y <= f.y1) { if (f.kill) scene.remove(f.m); else f.m.position.y = f.y1; falling.splice(i, 1); }
    }
  }
  const spawns = world.parts.filter(p => p.cls === 'SpawnLocation' && p.anchored).map(p => ({ x: p.x, y: p.y + p.sy / 2, z: p.z, hx: Math.max(0, p.sx / 2 - 1), hz: Math.max(0, p.sz / 2 - 1) }));
  return { colliders, spawns, update, meshOf, collOf, world, scene };
}

// =====================================================================
//  UI (DOM)
// =====================================================================
const rgba = (hex, a) => { const v = parseInt(hex.slice(1), 16); return `rgba(${v >> 16},${(v >> 8) & 255},${v & 255},${a})`; };
const udimCss = (s, o) => `calc(${s * 100}% + ${o}px)`;
const vpCache = new Map();    // ViewportFrame-canvas per id (återanvänds så att WebGL-kontexter inte läcker)
let vpT = 0;                  // optimering: varje ViewportFrame är en hel WebGL-render – kör max 20 ggr/s
export function tickViewports(t) {
  if (t - vpT < 0.05) return;
  vpT = t;
  for (const v of vpCache.values()) {
    if (!v.canvas.isConnected) continue;
    if (v.spin) v.group.rotation.y = t * v.spin;
    v.renderer.render(v.scene, v.camera);
  }
}
function viewportCanvas(n) {
  let v = vpCache.get(n.id);
  if (!v) {
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }); renderer.setSize(256, 256, false); renderer.setClearColor(0x000000, 0);
    renderer.domElement.style.cssText = 'width:100%;height:100%;display:block';
    const scene = new THREE.Scene(); scene.add(new THREE.HemisphereLight(0xffffff, 0x667788, 0.9)); const dl = new THREE.DirectionalLight(0xffffff, 0.7); dl.position.set(3, 6, 4); scene.add(dl);
    v = { renderer, scene, canvas: renderer.domElement, camera: new THREE.PerspectiveCamera(45, 1, 0.1, 1000), group: new THREE.Group(), spin: 0 }; scene.add(v.group); vpCache.set(n.id, v);
  }
  while (v.group.children.length) v.group.remove(v.group.children[0]);
  const parts = []; walk(n.c, c => { if (isPartCls(c.cls)) parts.push(c); });
  let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
  for (const p of parts) { mn = [Math.min(mn[0], p.x - p.sx / 2), Math.min(mn[1], p.y - p.sy / 2), Math.min(mn[2], p.z - p.sz / 2)]; mx = [Math.max(mx[0], p.x + p.sx / 2), Math.max(mx[1], p.y + p.sy / 2), Math.max(mx[2], p.z + p.sz / 2)]; }
  const c = parts.length ? [0, 1, 2].map(i => (mn[i] + mx[i]) / 2) : [0, 0, 0], ext = parts.length ? Math.max(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2], 0.5) : 4;
  for (const p of parts) { const m = makePartMesh(p); m.position.set(p.x - c[0], p.y - c[1], p.z - c[2]); v.group.add(m); }
  v.camera.position.set(ext * 1.3, ext * 0.9, ext * 1.6); v.camera.lookAt(0, 0, 0); v.spin = n.p.Spin ? n.p.SpinSpeed : 0;
  if (!n.p.Spin) v.group.rotation.y = 0;
  return v.canvas;
}

// ---- GUI: skapa element, (om)styla på plats, event ----
const GUI_REG = new Set();            // alla levande ctx (StarterGui-lagret + Surface/Billboard)
const MODS = new Set(['UICorner', 'UIStroke', 'UIGradient', 'UIListLayout', 'UIGridLayout', 'UIScale']);
const fitQueue = new Set(); let fitScheduled = false;
function fitText(el, span) {
  if (!el.isConnected || !span.isConnected) return;
  let lo = 4, hi = 100;
  for (let i = 0; i < 7; i++) { const mid = (lo + hi) / 2; span.style.fontSize = mid + 'px'; if (span.scrollWidth > el.clientWidth + 1 || span.scrollHeight > el.clientHeight + 1) hi = mid; else lo = mid; }
  span.style.fontSize = Math.floor(lo) + 'px';
}
function queueFit(el, span) { fitQueue.add([el, span]); if (!fitScheduled) { fitScheduled = true; requestAnimationFrame(() => { fitScheduled = false; for (const [e, sp] of fitQueue) fitText(e, sp); fitQueue.clear(); }); } }
if (typeof window !== 'undefined') window.addEventListener('resize', () => { for (const c of GUI_REG) for (const [id, el] of c.els) { const sp = el.querySelector(':scope > [data-fit]'); if (sp) queueFit(el, sp); } });
function richInto(span, text) {    // säker RichText: <b> <i> <u> <s> <br/> <font color size>
  const stack = [span]; const re = /<(\/?)(b|i|u|s|br|font)([^>]*)>|([^<]+|<)/gi; let m;
  while ((m = re.exec(text))) {
    const top = stack[stack.length - 1];
    if (m[4] !== undefined) { top.appendChild(document.createTextNode(m[4])); continue; }
    const close = m[1] === '/', tag = m[2].toLowerCase();
    if (close) { if (stack.length > 1 && stack[stack.length - 1].dataset.tag === tag) stack.pop(); continue; }
    if (tag === 'br') { top.appendChild(document.createElement('br')); continue; }
    const e = document.createElement('span'); e.dataset.tag = tag;
    if (tag === 'b') e.style.fontWeight = '700'; else if (tag === 'i') e.style.fontStyle = 'italic'; else if (tag === 'u') e.style.textDecoration = 'underline'; else if (tag === 's') e.style.textDecoration = 'line-through';
    else { const c = /color\s*=\s*"(#[0-9a-fA-F]{6})"/.exec(m[3]), z = /size\s*=\s*"(\d{1,3})"/.exec(m[3]); if (c) e.style.color = c[1]; if (z) e.style.fontSize = Math.min(100, +z[1]) + 'px'; }
    top.appendChild(e); stack.push(e);
  }
}
function modsOf(n) { const m = {}; for (const c of n.c) if (!m[c.cls]) m[c.cls] = c; return m; }
function layoutFor(n) {
  const mods = modsOf(n);
  if (mods.UIListLayout) return { kind: 'list' };
  if (mods.UIGridLayout) return { kind: 'grid', cw: mods.UIGridLayout.p.CellSize[1], ch: mods.UIGridLayout.p.CellSize[3] };
  return null;
}
function styleGui(n, el, ctx) {
  const p = n.p, s = el.style, cls = n.cls, parentNode = ctx.parent.get(n.id), layout = parentNode && isGuiObjectCls(parentNode.cls) ? layoutFor(parentNode) : null;
  const old = new Map(); for (const ch of [...el.children]) if (ch.dataset.c) { old.set(ch.dataset.c, ch); if (ch.dataset.c !== 'input') ch.remove(); }
  el.style.cssText = ''; el.dataset.fitkey = '';
  s.boxSizing = 'border-box'; s.pointerEvents = 'none';
  const isText = cls === 'TextLabel' || cls === 'TextButton' || cls === 'TextBox';
  const mods = modsOf(n), sc = mods.UIScale ? mods.UIScale.p.Scale : 1, scl = sc !== 1 ? ` scale(${sc})` : '';
  if (layout) {
    s.position = 'relative'; s.flex = 'none'; s.order = p.LayoutOrder;
    if (layout.kind === 'grid') { s.width = layout.cw + 'px'; s.height = layout.ch + 'px'; } else { s.width = udimCss(p.Size[0], p.Size[1]); s.height = udimCss(p.Size[2], p.Size[3]); }
    s.transform = `rotate(${p.Rotation}deg)${scl}`;
  } else {
    s.position = 'absolute'; s.left = udimCss(p.Position[0], p.Position[1]); s.top = udimCss(p.Position[2], p.Position[3]);
    s.width = udimCss(p.Size[0], p.Size[1]); s.height = udimCss(p.Size[2], p.Size[3]);
    s.transform = `translate(${-p.AnchorPoint[0] * 100}%,${-p.AnchorPoint[1] * 100}%) rotate(${p.Rotation}deg)${scl}`;
  }
  s.zIndex = p.ZIndex;
  s.background = rgba(p.BackgroundColor3, 1 - p.BackgroundTransparency);
  s.border = p.BorderSizePixel ? `${p.BorderSizePixel}px solid ${p.BorderColor3}` : 'none';
  if (mods.UICorner) s.borderRadius = udimCss(mods.UICorner.p.CornerRadius[0], mods.UICorner.p.CornerRadius[1]);
  if (mods.UIStroke) { const k = mods.UIStroke.p; s.boxShadow = `0 0 0 ${k.Thickness}px ${rgba(k.Color, 1 - k.Transparency)}`; }
  if (mods.UIGradient) { const k = mods.UIGradient.p; s.background = `linear-gradient(${k.Rotation}deg, ${rgba(k.Color0, 1 - k.Transparency0)}, ${rgba(k.Color1, 1 - k.Transparency1)})`; }
  let disp = 'block', childLayout = null;
  if (isText) {
    disp = 'flex'; s.alignItems = { Top: 'flex-start', Center: 'center', Bottom: 'flex-end' }[p.TextYAlignment]; s.justifyContent = { Left: 'flex-start', Center: 'center', Right: 'flex-end' }[p.TextXAlignment];
    s.textAlign = p.TextXAlignment.toLowerCase(); s.color = rgba(p.TextColor3, 1 - p.TextTransparency); s.fontSize = p.TextSize + 'px'; s.fontFamily = GUI_FONTS[p.Font]; s.fontWeight = BOLD_FONTS.has(p.Font) ? '700' : '400';
    s.lineHeight = String(1.15 * p.LineHeight); s.userSelect = 'none'; s.overflow = 'hidden';
    if (p.TextStrokeTransparency < 1) { const c = rgba(p.TextStrokeColor3, 1 - p.TextStrokeTransparency); s.textShadow = `-1px -1px 0 ${c},1px -1px 0 ${c},-1px 1px 0 ${c},1px 1px 0 ${c}`; }
    if (cls === 'TextBox' && ctx.interactive) {
      let inp = old.get('input');
      if (!inp) {
        inp = document.createElement(p.MultiLineEditing ? 'textarea' : 'input'); inp.dataset.c = 'input'; if (!p.MultiLineEditing) inp.type = 'text'; inp.maxLength = 200;
        inp.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter' && !p.MultiLineEditing) { inp.dataset.enter = '1'; inp.blur(); } });
        inp.addEventListener('keyup', e => e.stopPropagation());
        inp.addEventListener('input', () => { n.p.Text = inp.value; ctx.onEvent && ctx.onEvent(n, 'text', null); });
        inp.addEventListener('focus', () => { if (p.ClearTextOnFocus && inp.value) { inp.value = ''; n.p.Text = ''; ctx.onEvent && ctx.onEvent(n, 'text', null); } ctx.onEvent && ctx.onEvent(n, 'focus', null); });
        inp.addEventListener('blur', () => { const en = inp.dataset.enter === '1'; inp.dataset.enter = ''; ctx.onEvent && ctx.onEvent(n, 'focuslost', en); });
        el.prepend(inp);
      }
      if (document.activeElement !== inp) inp.value = p.Text;
      inp.placeholder = p.PlaceholderText;
      Object.assign(inp.style, { all: 'unset', width: '100%', height: '100%', boxSizing: 'border-box', padding: '0 4px', color: s.color, font: 'inherit', textAlign: s.textAlign, userSelect: 'text', whiteSpace: p.MultiLineEditing ? 'pre-wrap' : 'pre', overflow: 'hidden' });
      s.pointerEvents = 'auto';
    } else {
      const t = document.createElement('span'), empty = cls === 'TextBox' && !p.Text; t.dataset.c = 'text';
      Object.assign(t.style, { minWidth: '0', maxWidth: '100%', overflowWrap: 'anywhere', whiteSpace: p.TextWrapped ? 'pre-wrap' : 'pre' });
      if (p.TextTruncate === 'AtEnd') Object.assign(t.style, { display: 'block', width: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' });
      const txt = empty ? p.PlaceholderText : p.Text;
      if (p.RichText && !empty) richInto(t, txt); else t.textContent = txt;
      if (empty) t.style.color = p.PlaceholderColor3;
      if (p.TextScaled) { t.dataset.fit = '1'; t.style.whiteSpace = 'pre-wrap'; el.prepend(t); queueFit(el, t); } else el.prepend(t);
    }
  } else if (cls === 'ImageLabel' || cls === 'ImageButton') {
    if (assetSrc(p.Image)) {
      const im = document.createElement('img'); im.dataset.c = 'img'; im.src = assetSrc(p.Image) || p.Image; im.referrerPolicy = 'no-referrer'; im.draggable = false;
      Object.assign(im.style, { width: '100%', height: '100%', objectFit: { Stretch: 'fill', Fit: 'contain', Crop: 'cover' }[p.ScaleType], opacity: 1 - p.ImageTransparency, display: 'block', borderRadius: 'inherit', pointerEvents: 'none' });
      if (p.ImageColor3 && p.ImageColor3 !== '#ffffff') im.style.filter = 'none';
      el.prepend(im);
    }
  } else if (cls === 'ViewportFrame') {
    if (ctx.THREE !== false && THREE) { const c = viewportCanvas(n); c.dataset.c = 'vp'; el.prepend(c); }
  } else if (cls === 'ScrollingFrame') {
    s.overflow = { Y: 'hidden auto', X: 'auto hidden', XY: 'auto' }[p.ScrollingDirection]; s.scrollbarWidth = p.ScrollBarThickness ? 'thin' : 'none'; s.scrollbarColor = `${p.ScrollBarImageColor3} transparent`;
    if (p.AutomaticCanvasSize === 'None') { const sp = document.createElement('div'); sp.dataset.c = 'span'; Object.assign(sp.style, { position: 'absolute', left: '0', top: '0', width: udimCss(p.CanvasSize[0], p.CanvasSize[1]), height: udimCss(p.CanvasSize[2], p.CanvasSize[3]), pointerEvents: 'none' }); el.prepend(sp); }
    if (ctx.interactive) s.pointerEvents = 'auto';
    if (p.CanvasPosition[0] || p.CanvasPosition[1]) requestAnimationFrame(() => { el.scrollLeft = p.CanvasPosition[0]; el.scrollTop = p.CanvasPosition[1]; });
  } else if (p.ClipsDescendants) s.overflow = 'hidden';
  if (p.ClipsDescendants && cls !== 'ScrollingFrame' && !isText) s.overflow = 'hidden';
  if (!isText) {
    if (mods.UIListLayout) {
      const k = mods.UIListLayout.p, row = k.FillDirection === 'Horizontal'; disp = 'flex'; s.flexDirection = row ? 'row' : 'column'; s.gap = udimCss(k.Padding[0], k.Padding[1]);
      const h = { Left: 'flex-start', Center: 'center', Right: 'flex-end' }[k.HorizontalAlignment], v = { Top: 'flex-start', Center: 'center', Bottom: 'flex-end' }[k.VerticalAlignment];
      s.justifyContent = row ? h : v; s.alignItems = row ? v : h; childLayout = { kind: 'list' };
    } else if (mods.UIGridLayout) {
      const k = mods.UIGridLayout.p; disp = 'grid'; s.gridTemplateColumns = `repeat(auto-fill, ${k.CellSize[1]}px)`; s.gridAutoRows = k.CellSize[3] + 'px'; s.gap = `${k.CellPadding[3]}px ${k.CellPadding[1]}px`;
      s.alignContent = 'start'; s.justifyContent = 'start'; childLayout = { kind: 'grid' };
    }
  }
  const button = cls === 'TextButton' || cls === 'ImageButton';
  if (ctx.interactive && (button || p.Active || cls === 'TextBox' || cls === 'ScrollingFrame')) s.pointerEvents = 'auto';
  if (ctx.interactive && button) { s.cursor = 'pointer'; el.dataset.auto = p.AutoButtonColor ? '1' : ''; }
  el.dataset.disp = disp; s.display = p.Visible ? disp : 'none';
}
function createGui(n, parentEl, ctx, parentNode) {
  if (!isGuiObjectCls(n.cls)) return;
  const el = document.createElement('div'); el.dataset.gid = n.id; ctx.els.set(n.id, el); ctx.order.push(n); ctx.parent.set(n.id, parentNode);
  for (const c of n.c) if (!isGuiObjectCls(c.cls)) ctx.modParent.set(c.id, n);
  if (ctx.interactive) {
    const cls = n.cls, button = cls === 'TextButton' || cls === 'ImageButton';
    el.addEventListener('mouseenter', e => { if (button && el.dataset.auto) el.style.filter = 'brightness(1.12)'; ctx.onEvent && ctx.onEvent(n, 'enter', e); });
    el.addEventListener('mouseleave', e => { if (button) el.style.filter = ''; ctx.onEvent && ctx.onEvent(n, 'leave', e); });
    el.addEventListener('mousedown', e => ctx.onEvent && ctx.onEvent(n, 'down', e)); el.addEventListener('mouseup', e => ctx.onEvent && ctx.onEvent(n, 'up', e));
    el.addEventListener('mousemove', e => ctx.onEvent && ctx.onEvent(n, 'move', e)); el.addEventListener('contextmenu', e => { if (ctx.onEvent && n.p.Active) { e.preventDefault(); ctx.onEvent(n, 'rclick', e); } });
    el.addEventListener('click', e => {
      if (button) { const t = ctx.els.get(n.p.ToggleTarget); if (t) t.style.display = t.style.display === 'none' ? t.dataset.disp : 'none'; }
      ctx.onEvent && ctx.onEvent(n, 'click', e);
    });
  }
  styleGui(n, el, ctx); parentEl.appendChild(el);
  for (const c of n.c) createGui(c, el, ctx, n);
}
function restyleTree(n, ctx) { const el = ctx.els.get(n.id); if (!el) return; styleGui(n, el, ctx); for (const c of n.c) if (isGuiObjectCls(c.cls)) restyleTree(c, ctx); }
// Uppdaterar ett UI-objekt på plats efter att dess egenskaper ändrats (används av skript/Tween). Returnerar false om det inte finns i något UI-lager.
export function restyleGui(n) {
  for (const ctx of GUI_REG) {
    if (ctx.els.has(n.id)) {
      if (n.cls === 'SurfaceGui' || n.cls === 'BillboardGui') return true;
      if (n.cls === 'ScreenGui') { const el = ctx.els.get(n.id); el.style.display = n.p.Enabled ? 'block' : 'none'; el.style.zIndex = n.p.DisplayOrder; return true; }
      restyleTree(n, ctx); return true;
    }
    const mp = ctx.modParent.get(n.id); if (mp) { restyleTree(mp, ctx); return true; }
  }
  return false;
}
export function guiElement(id) { for (const ctx of GUI_REG) { const el = ctx.els.get(id); if (el) return el; } return null; }
// Ritar StarterGui (alla aktiverade ScreenGui) i `layer`. Returnerar {els, order} för träfftest i editorn.
export function renderGui(layer, roots, opts = {}) {
  layer.textContent = '';
  if (layer.__ctx) GUI_REG.delete(layer.__ctx);
  const ctx = { els: new Map(), order: [], parent: new Map(), modParent: new Map(), interactive: !!opts.interactive, THREE: opts.THREE, onEvent: opts.onEvent };
  layer.__ctx = ctx; GUI_REG.add(ctx);
  const screens = (roots || []).filter(n => n.cls === 'ScreenGui').sort((a, b) => a.p.DisplayOrder - b.p.DisplayOrder);
  for (const sg of screens) {
    const el = document.createElement('div'); el.dataset.gid = sg.id; ctx.els.set(sg.id, el); ctx.order.push(sg);
    for (const c of sg.c) if (!isGuiObjectCls(c.cls)) ctx.modParent.set(c.id, sg);
    Object.assign(el.style, { position: 'absolute', left: '0', top: '0', right: '0', bottom: '0', pointerEvents: 'none', zIndex: sg.p.DisplayOrder });
    el.dataset.disp = 'block'; el.style.display = sg.p.Enabled ? 'block' : 'none'; layer.appendChild(el);
    for (const c of sg.c) createGui(c, el, ctx, sg);
  }
  return ctx;
}

// ---------- SurfaceGui / BillboardGui (följer 3D-delar) ----------
export function solveHomography(src, dst) {           // 4 punkter -> 3x3-matris (h33 = 1)
  const A = [], b = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = src[i], [u, v] = dst[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
  }
  for (let c = 0; c < 8; c++) {
    let piv = c; for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[piv][c])) piv = r;
    [A[c], A[piv]] = [A[piv], A[c]]; [b[c], b[piv]] = [b[piv], b[c]];
    if (Math.abs(A[c][c]) < 1e-12) return null;
    for (let r = 0; r < 8; r++) if (r !== c) { const f = A[r][c] / A[c][c]; for (let k = c; k < 8; k++) A[r][k] -= f * A[c][k]; b[r] -= f * b[c]; }
  }
  const h = b.map((v, i) => v / A[i][i]);
  return [[h[0], h[1], h[2]], [h[3], h[4], h[5]], [h[6], h[7], 1]];
}
const FACES = {   // normal, höger, upp (sett utifrån)
  Front: [[0, 0, -1], [-1, 0, 0], [0, 1, 0]], Back: [[0, 0, 1], [1, 0, 0], [0, 1, 0]], Right: [[1, 0, 0], [0, 0, -1], [0, 1, 0]],
  Left: [[-1, 0, 0], [0, 0, 1], [0, 1, 0]], Top: [[0, 1, 0], [1, 0, 0], [0, 0, -1]], Bottom: [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
};
export function faceQuad(face, c, size) {              // 4 hörn (TL,TR,BR,BL) + bredd/höjd i studs
  const [n, r, u] = FACES[face] || FACES.Front, ax = n.map(Math.abs);
  const half = [size[0] / 2, size[1] / 2, size[2] / 2], hn = ax[0] * half[0] + ax[1] * half[1] + ax[2] * half[2];
  const w = Math.abs(r[0]) * size[0] + Math.abs(r[1]) * size[1] + Math.abs(r[2]) * size[2], h = Math.abs(u[0]) * size[0] + Math.abs(u[1]) * size[1] + Math.abs(u[2]) * size[2];
  const ctr = V.add(c, V.mul(n, hn + 0.01));
  const pt = (sr, su) => V.add(ctr, V.add(V.mul(r, sr * w / 2), V.mul(u, su * h / 2)));
  return { corners: [pt(-1, 1), pt(1, 1), pt(1, -1), pt(-1, -1)], w, h, center: ctr, normal: n };
}
// entries: [{inst, part}]; meshOf: Map(part -> mesh) (för delar som faller); getCam() -> {pos,yaw,pitch,fov}
export function createWorldGuis(layer, entries, meshOf, opts = {}) {
  const items = [];
  for (const e of entries) {
    if (!e.part) continue;
    const box = document.createElement('div'); Object.assign(box.style, { position: 'absolute', left: '0', top: '0', transformOrigin: '0 0', pointerEvents: 'none', display: 'none' });
    layer.appendChild(box);
    const ctx = { els: new Map(), order: [], parent: new Map(), modParent: new Map(), interactive: !!opts.interactive, THREE: opts.THREE, onEvent: opts.onEvent };
    GUI_REG.add(ctx); ctx.els.set(e.inst.id, box);
    for (const c of e.inst.c) if (!isGuiObjectCls(c.cls)) ctx.modParent.set(c.id, e.inst);
    for (const c of e.inst.c) createGui(c, box, ctx, e.inst);
    items.push({ ...e, box, ctx });
  }
  // Optimerat: camBasis (trig + 3 arrayer) beräknas EN gång per frame istället för per projektion,
  // projektion/oklusion är allokeringfria (scratches) – gamla koden allokerade ~10 arrayer/objekt
  // PER GUI PER frame (GC-lag).
  const _pr = { x: 0, y: 0, z: 0 }, _off = [0, 0, 0], _pos = [0, 0, 0], _sz = [0, 0, 0];
  function update(cam, vw, vh) {
    const cb = camBasis(cam), cf = cb.f, cr = cb.r, cu = cb.u, cpos = cam.pos;
    const th = Math.tan(cam.fov * Math.PI / 360), asp = vw / vh, kPx = (vh / 2) / th;
    const proj = (px, py, pz) => {          // allokeringfri projektion (svar i _pr, gäller tills nästa anrop)
      const vx = px - cpos[0], vy = py - cpos[1], vz = pz - cpos[2];
      const z = vx * cf[0] + vy * cf[1] + vz * cf[2];
      if (z < 0.05) return null;
      _pr.x = ((vx * cr[0] + vy * cr[1] + vz * cr[2]) / (z * th * asp) * 0.5 + 0.5) * vw;
      _pr.y = ((-(vx * cu[0] + vy * cu[1] + vz * cu[2])) / (z * th) * 0.5 + 0.5) * vh;
      _pr.z = z; return _pr;
    };
    const occ = (always, tx, ty, tz, part) => {     // samma sak som gamla hid(), utan stängning per GUI
      if (always || !opts.occluded) return false;
      _off[0] = tx; _off[1] = ty; _off[2] = tz;
      return opts.occluded(cpos, _off, part);
    };
    for (const it of items) {
      const p = it.part, g = it.inst.p, m = meshOf && meshOf.get(p), bs = it.box.style;
      if (!g.Enabled) { bs.display = 'none'; continue; }
      _pos[0] = m ? m.position.x : p.x; _pos[1] = m ? m.position.y : p.y; _pos[2] = m ? m.position.z : p.z;
      const pos = _pos;
      if (it.inst.cls === 'BillboardGui') {
        const ox = pos[0] + g.StudsOffset[0], oy = pos[1] + g.StudsOffset[1], oz = pos[2] + g.StudsOffset[2];
        const sp = proj(ox, oy, oz);
        if (!sp) { bs.display = 'none'; continue; }
        if (g.MaxDistance > 0) { const ddx = pos[0] - cpos[0], ddy = pos[1] - cpos[1], ddz = pos[2] - cpos[2]; if (Math.sqrt(ddx * ddx + ddy * ddy + ddz * ddz) > g.MaxDistance) { bs.display = 'none'; continue; } }
        const far = g.ScaleWithDistance !== false;       // på: pixelstorleken gäller på ReferenceDistance och krymper/växer med avståndet
        const pps = kPx / (far ? Math.max(1, g.ReferenceDistance || 40) : sp.z), W = g.Size[0] * pps + g.Size[1], H = g.Size[2] * pps + g.Size[3];
        const f = far ? Math.max(0.03, Math.min(6, (g.ReferenceDistance || 40) / Math.max(0.5, sp.z))) : 1;
        if (occ(g.AlwaysOnTop, ox, oy, oz, p)) continue;
        bs.display = 'block'; bs.width = W + 'px'; bs.height = H + 'px'; bs.transform = `translate(${sp.x - W * f / 2}px,${sp.y - H * f / 2}px) scale(${f})`;
      } else {
        _sz[0] = p.sx; _sz[1] = p.sy; _sz[2] = p.sz;
        const q = faceQuad(g.Face, pos, _sz);
        const vx = cpos[0] - q.center[0], vy = cpos[1] - q.center[1], vz = cpos[2] - q.center[2];
        if (q.normal[0] * vx + q.normal[1] * vy + q.normal[2] * vz <= 0) { bs.display = 'none'; continue; }     // baksidan syns inte
        if (occ(g.AlwaysOnTop, q.center[0], q.center[1], q.center[2], p)) continue;
        const pts = q.corners.map(c => { const s = proj(c[0], c[1], c[2]); return s ? [s.x, s.y] : null; });
        if (pts.some(x => !x)) { bs.display = 'none'; continue; }
        const W = Math.max(1, q.w * g.PixelsPerStud), H = Math.max(1, q.h * g.PixelsPerStud);
        const Hm = solveHomography([[0, 0], [W, 0], [W, H], [0, H]], pts);
        if (!Hm) { bs.display = 'none'; continue; }
        bs.display = 'block'; bs.width = W + 'px'; bs.height = H + 'px';
        bs.transform = `matrix3d(${Hm[0][0]},${Hm[1][0]},0,${Hm[2][0]},${Hm[0][1]},${Hm[1][1]},0,${Hm[2][1]},0,0,1,0,${Hm[0][2]},${Hm[1][2]},0,1)`;
      }
    }
  }
  return { update, items, dispose() { for (const it of items) { it.box.remove(); GUI_REG.delete(it.ctx); } } };
}
// three.js-kamera -> editorns kameraformat
export function camFromThree(camera, tmp) {
  camera.getWorldDirection(tmp);
  return { pos: [camera.position.x, camera.position.y, camera.position.z], yaw: Math.atan2(tmp.x, tmp.z), pitch: Math.asin(clamp(tmp.y, -1, 1)), fov: camera.fov };
}

// ---------- Editor-matte (ren matte, inget beroende av three.js) ----------
export const V = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  mul: (a, k) => [a[0] * k, a[1] * k, a[2] * k], dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len: a => Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]), norm: a => { const l = Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
};
// Kamera: { pos:[x,y,z], yaw, pitch (positivt = uppåt), fov (grader, vertikalt) }
export function camBasis(c) {
  const cp = Math.cos(c.pitch), f = [cp * Math.sin(c.yaw), Math.sin(c.pitch), cp * Math.cos(c.yaw)];
  const r = V.norm(V.cross(f, [0, 1, 0])), u = V.cross(r, f);
  return { f, r, u };
}
export function rayFromScreen(c, px, py, w, h) {
  const { f, r, u } = camBasis(c), th = Math.tan(c.fov * Math.PI / 360), ax = (px / w * 2 - 1) * th * (w / h), ay = -(py / h * 2 - 1) * th;
  return { o: c.pos, d: V.norm(V.add(f, V.add(V.mul(r, ax), V.mul(u, ay)))) };
}
export function project(c, p, w, h) {
  const { f, r, u } = camBasis(c), v = V.sub(p, c.pos), z = V.dot(v, f);
  if (z < 0.05) return null;
  const th = Math.tan(c.fov * Math.PI / 360);
  return { x: (V.dot(v, r) / (z * th * (w / h)) * 0.5 + 0.5) * w, y: (-V.dot(v, u) / (z * th) * 0.5 + 0.5) * h, z };
}
export function rayBox(o, d, mn, mx) {           // slab-test, ger närmaste t eller null
  let t0 = 0, t1 = Infinity;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-9) { if (o[i] < mn[i] || o[i] > mx[i]) return null; continue; }
    let a = (mn[i] - o[i]) / d[i], b = (mx[i] - o[i]) / d[i]; if (a > b) [a, b] = [b, a];
    t0 = Math.max(t0, a); t1 = Math.min(t1, b); if (t0 > t1) return null;
  }
  return t0;
}
export function lineClosest(P0, a, o, d) {       // t längs linjen P0 + t*a som ligger närmast strålen o + s*d (a, d enhetsvektorer)
  const w0 = V.sub(P0, o), B = V.dot(a, d), D = V.dot(a, w0), E = V.dot(d, w0), den = 1 - B * B;
  if (Math.abs(den) < 1e-6) return null;
  return (B * E - D) / den;
}
export function rayPlaneY(o, d, y) { if (Math.abs(d[1]) < 1e-6) return null; const t = (y - o[1]) / d[1]; return t > 0 ? V.add(o, V.mul(d, t)) : null; }
export function distSeg2D(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy, t = l2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
  return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
}
