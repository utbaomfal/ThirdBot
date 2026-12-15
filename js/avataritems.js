// Avatar-artiklar: katalog (cachas i webbläsaren => minimal fördröjning), mesh-bygge och fästning på riggen.
// En artikel = primitiv form + färg, fäst vid en riggled med position/rotation/storlek i ledens lokala system.
// Samma kod används av spelet (egen + andras avatarer) och av skaparsidans testrigg => identisk rendering överallt.
const THREE = window.THREE;
import { mat } from './character.js';

export const CATS = ['tshirt', 'shirt', 'pants', 'hat', 'hair', 'glasses', 'accessory'];
export const SHAPES = ['box', 'cylinder', 'ball', 'wedge', 'fire', 'sparkle', 'smoke'];
export const JOINTS = ['head', 'torso', 'armL', 'armR', 'legL', 'legR'];
// Led-pivot i root-lokalt system (från rig.js) – används av fristående previews (marketplace) så att
// klädelar som är fästa vid armar/ben hamnar rätt även utan en rigg.
export const JOINT_PIV = { head: [0, 0, 0], torso: [0, 0, 0], armL: [1.5, 4, 0], armR: [-1.5, 4, 0], legL: [0.5, 2, 0], legR: [-0.5, 2, 0] };
// En parts effektiva joint: part.joint vinner, annars artikelns joint (bakåtkompatibelt).
export const partJoint = (def, p) => (p && JOINTS.includes(p.joint) ? p.joint : JOINTS.includes(def.joint) ? def.joint : 'torso');
const CAT_LABEL = { tshirt: 'T-Shirt', shirt: 'Shirt', pants: 'Pants', hat: 'Hat', hair: 'Hair', glasses: 'Glasses', accessory: 'Accessory' };
export const catLabel = c => CAT_LABEL[c] || c;

const LS_KEY = 'rbx_item_catalog_v2';   // v2: ogiltigforklarar gamla cachar sa att publicerade artiklar alltid hamtas farskt
let catalog = null;                 // Map id -> def
let catalogV = 0;
let loading = null;
const waiters = [];

function cacheGet() {
  try { const d = JSON.parse(localStorage.getItem(LS_KEY) || 'null'); if (d && d.items) return d; } catch (e) { }
  return null;
}
function cacheSet(d) { try { localStorage.setItem(LS_KEY, JSON.stringify(d)); } catch (e) { } }
function apply(d) {
  catalog = new Map();
  for (const it of d.items || []) catalog.set(+it.id, it);
  catalogV = d.v || catalogV;
}
// Hämta katalogen en gång: cachen visas direkt, sedan uppdateras den i bakgrunden från servern.
export function loadCatalog() {
  if (loading) return loading;
  const cached = cacheGet();
  if (cached) apply(cached);
  loading = fetch('api.php?action=avatar_items', { cache: 'no-cache' })
    .then(r => r.json())
    .then(j => {
      if (j && Array.isArray(j.items)) { apply(j); cacheSet({ v: j.v || 1, items: j.items }); }
      flush();
      return catalog;
    })
    .catch(() => { flush(); return catalog; });
  return loading;
}
function flush() { const w = waiters.splice(0); for (const fn of w) fn(); }
// Anropa cb när katalogen finns (direkt om redan laddad). Aldrig något hårt beroende i spel-loopen.
export function withCatalog(cb) {
  if (catalog) { cb(catalog); loadCatalog(); return; }
  loadCatalog();
  waiters.push(() => cb(catalog));
}
export function defsFor(ids) {
  if (!catalog || !Array.isArray(ids)) return [];
  const out = [];
  for (const id of ids) { const d = catalog.get(+id); if (d) out.push(d); }
  return out;
}
export const catalogVersion = () => catalogV;

// ---------- mesh-bygge ----------
const D = Math.PI / 180;
function wedgeGeo(sx, sy, sz) {
  const x = sx / 2, y = sy / 2, z = sz / 2;
  const A = [-x, -y, -z], B = [x, -y, -z], C = [x, y, -z], F = [-x, -y, z], G = [x, -y, z], H = [-x, y, z];
  const quad = (p, q, r, s) => [...p, ...q, ...r, ...p, ...r, ...s];
  const tri = (p, q, r) => [...p, ...q, ...r];
  const pos = new Float32Array([
    ...quad(A, B, G, F),                    // undersida
    ...quad(C, B, A, H),                    // bakre väggen
    ...quad(F, G, C, H),                    // sluttande yta
    ...tri(A, H, F), ...tri(B, C, G),       // sidotrianglar
  ]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}
// Geometry-cache: alla klädelager/artiklar med samma form+storlek delar EN geometry (största vinsten –
// tidigare skapades en ny BufferGeometry per mesh per avatar).
const geoCache2 = new Map();
function partGeo(shape, s) {
  const k = shape + '|' + s.join(',');
  let g = geoCache2.get(k);
  if (!g) {
    if (shape === 'cylinder') g = new THREE.CylinderGeometry(s[0] / 2, s[0] / 2, s[1], 14);
    else if (shape === 'ball') g = new THREE.SphereGeometry(Math.max(s[0], s[1], s[2]) / 2, 14, 10);
    else if (shape === 'wedge') g = wedgeGeo(s[0], s[1], s[2]);
    else g = new THREE.BoxGeometry(s[0], s[1], s[2]);
    g.userData = { shared: true };
    geoCache2.set(k, g);
  }
  return g;
}
export function itemMesh(def) {
  const s = def.size || [1, 1, 1];
  let obj;
  if (PARTICLE[def.shape]) {
    obj = particleObj(def, s);                                  // partikelemitters: GPU-drivna THREE.Points
  } else {
    obj = new THREE.Mesh(partGeo(def.shape, s), mat(def.color || '#ffffff'));
    obj.castShadow = obj.receiveShadow = true;
  }
  const p = def.pos || [0, 0, 0], r = def.rot || [0, 0, 0];
  obj.position.set(p[0], p[1], p[2]);
  obj.rotation.set(r[0] * D, r[1] * D, r[2] * D);
  obj.userData.isItem = true;
  obj.userData.base = s.slice();
  return obj;
}
// Skriv tillbaka gizmo-drag (TransformControls) till en parts definierade pos/rot/size.
export function syncPartFromMesh(p, m) {
  if (!p || !m) return p;
  p.pos = [m.position.x, m.position.y, m.position.z].map(v => Math.round(v * 100) / 100);
  p.rot = [m.rotation.x, m.rotation.y, m.rotation.z].map(v => Math.round(v / D));
  const base = m.userData.base || p.size || [1, 1, 1];
  p.size = base.map((b, i) => Math.round(Math.max(0.05, Math.min(6, b * m.scale.getComponent(i))) * 100) / 100);
  return p;
}
// ---------- partikelemitters (fire, sparkle, smoke) ----------
const PARTICLE = {
  fire: { rate: 0.9, colA: '#ffe066', colB: '#ff4422', alpha: 0.9, add: true, count: 36 },
  sparkle: { rate: 0.35, colA: '#ffffff', colB: '#ffdd55', alpha: 0.95, add: true, count: 30 },
  smoke: { rate: 0.22, colA: '#aaaaaa', colB: '#444444', alpha: 0.3, add: false, count: 30 },
};
const P_VS = `
uniform float uTime, uRate, uRise, uSway, uSize;
attribute float aSeed;
varying float vLife, vTw;
void main() {
  float life = fract(uTime * uRate + aSeed * 7.31);
  vLife = life;
  vec3 p = position;
  p.y += life * uRise;
  p.x += sin(uTime * (1.5 + aSeed) + aSeed * 40.0) * uSway * life;
  p.z += cos(uTime * (1.3 + aSeed * 0.7) + aSeed * 29.0) * uSway * life;
  vTw = 0.6 + 0.4 * sin(uTime * (8.0 + aSeed * 6.0) + aSeed * 90.0);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_PointSize = uSize * (1.0 - life * 0.5) * (0.7 + 0.3 * vTw) * (60.0 / max(1.0, -mv.z));
  gl_Position = projectionMatrix * mv;
}`;
const P_FS = `
precision mediump float;
uniform vec3 uColA, uColB;
uniform float uAlpha;
varying float vLife, vTw;
void main() {
  vec2 d = gl_PointCoord - vec2(0.5);
  float a = smoothstep(0.5, 0.05, length(d)) * uAlpha * (1.0 - vLife) * (0.55 + 0.45 * vTw);
  if (a < 0.02) discard;
  gl_FragColor = vec4(mix(uColA, uColB, vLife), a);
}`;
function particleObj(def, s) {
  const cfg = PARTICLE[def.shape] || PARTICLE.fire;
  const N = cfg.count;
  const pos = new Float32Array(N * 3), seed = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    pos[i * 3] = (Math.random() - 0.5) * s[0] * 0.6;
    pos[i * 3 + 1] = -s[1] / 2 + Math.random() * s[1] * 0.2;
    pos[i * 3 + 2] = (Math.random() - 0.5) * s[2] * 0.6;
    seed[i] = Math.random();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  const m = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 }, uRate: { value: cfg.rate }, uRise: { value: s[1] }, uSway: { value: Math.min(s[0], s[2]) * 0.35 },
      uSize: { value: Math.max(6, Math.min(48, Math.min(s[0], s[2]) * 14)) },
      uColA: { value: new THREE.Color(cfg.colA) }, uColB: { value: new THREE.Color(cfg.colB) }, uAlpha: { value: cfg.alpha },
    },
    vertexShader: P_VS, fragmentShader: P_FS,
    transparent: true, depthWrite: false,
    blending: cfg.add ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
  const pts = new THREE.Points(g, m);
  pts.onBeforeRender = (r, sc, cam, geo, mat) => { mat.uniforms.uTime.value = performance.now() * 0.001; };
  return pts;
}
export function disposeItem(m) {
  if (m.parent) m.parent.remove(m);
  m.traverse(o => {
    if (o.geometry && !(o.geometry.userData && o.geometry.userData.shared)) o.geometry.dispose();   // cachade geometrier delas – disposas aldrig
    if (o.material && o.material.isShaderMaterial) o.material.dispose();   // partiklar: egna material, måste disposas
  });
}
// Parts i en artikel: nya artiklar har parts[] (flera delar, som en Roblox-modell);
// gamla enpartsartiklar har formen på toppnivå.
export const itemParts = def => (def && Array.isArray(def.parts) && def.parts.length ? def.parts : [def]);
// Bygg en hel artikel som grupp (fristående preview, t.ex. marketplace): en mesh per part,
// förskjuten med led-pivoten så att alla kroppsdelar hamnar rätt i förhållande till varandra.
// ---------- prestanda: sammanslagna meshar (1 draw call per plagg) + bild-texturer ----------
// Alla parts i en (joint, bild)-grupp slås ihop till EN mesh: färg bakas in som vertexfärger,
// geometrier cachas och delas mellan alla avatars. En klädnad med 9 delar => 1–3 meshar istället
// för 9, och inga geometrier allokeras om när spelare går in i spelet.
const texCache = new Map(), texMatCache = new Map();
function texFor(key) {
  let t = texCache.get(key);
  if (!t) {
    t = new THREE.Texture();
    const im = new Image();
    im.onload = () => { t.image = im; t.needsUpdate = true; };
    im.src = key;
    t.magFilter = t.minFilter = THREE.LinearFilter; t.generateMipmaps = false;
    texCache.set(key, t);
  }
  return t;
}
function texMat(img) {
  let m = texMatCache.get(img);
  if (!m) texMatCache.set(img, m = new THREE.MeshLambertMaterial({ map: texFor(img) }));
  return m;
}
let _vcMat = null;
const vertexMat = () => _vcMat || (_vcMat = new THREE.MeshLambertMaterial({ vertexColors: true }));
const mergeCache = new Map();
function buildJointMeshes(parts, defImg, piv) {
  const buckets = new Map();
  for (const p of parts) {
    const img = (p.img || defImg || '') && !(PARTICLE[p.shape]) ? (p.img || defImg || '') : '';
    if (PARTICLE[p.shape]) { if (!buckets.has('#p')) buckets.set('#p', []); buckets.get('#p').push(p); continue; }
    if (!buckets.has(img)) buckets.set(img, []);
    buckets.get(img).push(p);
  }
  const g = new THREE.Group();
  for (const [img, ps] of buckets) {
    if (img === '#p') { for (const p of ps) g.add(itemMesh(p)); continue; }   // partikelemitters: egna objekt
    const sig = img + '#' + piv.join(',') + '#' + ps.map(p => [p.shape, (p.size || [1,1,1]).join(','), (p.pos || [0,0,0]).join(','), (p.rot || [0,0,0]).join(','), p.color || '#ffffff', p.joint || ''].join('~')).join('|');
    let geo = mergeCache.get(sig);
    if (!geo) {
      const pos = [], nor = [], col = [], uv = [];
      const e = new THREE.Euler(), q = new THREE.Quaternion(), v = new THREE.Vector3(), nn = new THREE.Vector3(), c = new THREE.Color();
      for (const p of ps) {
        const s = p.size || [1, 1, 1];
        const base = partGeo(p.shape, s), src = base.toNonIndexed();
        const P = src.attributes.position, N = src.attributes.normal, U = src.attributes.uv;
        const pr = p.pos || [0, 0, 0], rr = p.rot || [0, 0, 0];
        e.set(rr[0] * D, rr[1] * D, rr[2] * D); q.setFromEuler(e);
        c.set(p.color || '#ffffff');
        for (let i = 0; i < P.count; i++) {
          v.set(P.getX(i), P.getY(i), P.getZ(i)).applyQuaternion(q);
          pos.push(v.x + pr[0] + piv[0], v.y + pr[1] + piv[1], v.z + pr[2] + piv[2]);
          nn.set(N.getX(i), N.getY(i), N.getZ(i)).applyQuaternion(q);
          nor.push(nn.x, nn.y, nn.z);
          col.push(c.r, c.g, c.b);
          uv.push(U ? U.getX(i) : 0.5, U ? U.getY(i) : 0.5);
        }
        if (src !== base) src.dispose();
      }
      geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geo.userData = { shared: true };
      mergeCache.set(sig, geo);
    }
    const m = new THREE.Mesh(geo, img ? texMat(img) : vertexMat());
    m.castShadow = m.receiveShadow = true;
    m.userData.isItem = true;
    g.add(m);
  }
  g.userData.isItem = true;
  return g;
}

// Bygg en hel artikel som grupp (fristående preview, t.ex. marketplace): en sammanslagen mesh per
// joint+bild, förskjuten med led-pivoten så att alla kroppsdelar hamnar rätt i förhållande till varandra.
export function itemGroup(def) {
  const byJ = new Map();
  for (const p of itemParts(def)) {
    const j = partJoint(def, p);
    if (!byJ.has(j)) byJ.set(j, []);
    byJ.get(j).push(p);
  }
  const g = new THREE.Group();
  for (const [joint, parts] of byJ) g.add(buildJointMeshes(parts, def.img || '', JOINT_PIV[joint] || [0, 0, 0]));
  g.userData.isItem = true;
  return g;
}

// ---------- fästning ----------
// pos/rot förvaras i ledens lokala system (ledens pivot = origo) så att artikeln följer leden när den animeras.
export function attachDefs(av, defs) {
  if (!av || !av.userData) return;
  const u = av.userData;
  for (const m of u.items || []) disposeItem(m);
  u.items = [];
  for (const def of defs) {
    const byJ = new Map();
    for (const p of itemParts(def)) {
      const j = partJoint(def, p);
      if (!byJ.has(j)) byJ.set(j, []);
      byJ.get(j).push(p);
    }
    for (const [joint, parts] of byJ) {
      const host = u[joint] || av;
      const g = buildJointMeshes(parts, def.img || '', [0, 0, 0]);
      host.add(g);
      u.items.push(g);
    }
  }
}
// Utrustning från nätverk/konto: slår upp id:n i katalogen (cachad) och fäster. Idempotent per avatar+id-lista.
export function applyEquipped(av, ids, force) {
  if (!av) return;
  const sig = (ids || []).join(',');
  if (!force && av.userData.eqSig === sig) return;
  av.userData.eqSig = sig;
  const attach = () => { if (av.userData && av.userData.eqSig === sig) attachDefs(av, defsFor(ids)); };
  attach();
  // Fäst om när en nyare katalog haulits från servern.
  const v0 = catalogV;
  loadCatalog().then(() => { if (catalogV !== v0) attach(); });
}
