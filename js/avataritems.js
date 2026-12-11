// Avatar-artiklar: katalog (cachas i webbläsaren => minimal fördröjning), mesh-bygge och fästning på riggen.
// En artikel = primitiv form + färg, fäst vid en riggled med position/rotation/storlek i ledens lokala system.
// Samma kod används av spelet (egen + andras avatarer) och av skaparsidans testrigg => identisk rendering överallt.
const THREE = window.THREE;
import { mat } from './character.js';

export const CATS = ['tshirt', 'shirt', 'pants', 'hat', 'hair', 'glasses', 'accessory'];
export const SHAPES = ['box', 'cylinder', 'ball', 'wedge'];
export const JOINTS = ['head', 'torso', 'armL', 'armR', 'legL', 'legR'];
const CAT_LABEL = { tshirt: 'T-Shirt', shirt: 'Shirt', pants: 'Pants', hat: 'Hat', hair: 'Hair', glasses: 'Glasses', accessory: 'Accessory' };
export const catLabel = c => CAT_LABEL[c] || c;

const LS_KEY = 'rbx_item_catalog';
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
export function itemMesh(def) {
  const s = def.size || [1, 1, 1];
  let g;
  if (def.shape === 'cylinder') g = new THREE.CylinderGeometry(s[0] / 2, s[0] / 2, s[1], 14);
  else if (def.shape === 'ball') g = new THREE.SphereGeometry(Math.max(s[0], s[1], s[2]) / 2, 14, 10);
  else if (def.shape === 'wedge') g = wedgeGeo(s[0], s[1], s[2]);
  else g = new THREE.BoxGeometry(s[0], s[1], s[2]);
  const m = new THREE.Mesh(g, mat(def.color || '#ffffff'));
  m.castShadow = m.receiveShadow = true;
  const p = def.pos || [0, 0, 0], r = def.rot || [0, 0, 0];
  m.position.set(p[0], p[1], p[2]);
  m.rotation.set(r[0] * D, r[1] * D, r[2] * D);
  m.userData.isItem = true;
  return m;
}
export function disposeItem(m) {
  if (m.parent) m.parent.remove(m);
  m.traverse(o => { if (o.geometry) o.geometry.dispose(); });
}
// Parts i en artikel: nya artiklar har parts[] (flera delar, som en Roblox-modell);
// gamla enpartsartiklar har formen på toppnivå.
export const itemParts = def => (def && Array.isArray(def.parts) && def.parts.length ? def.parts : [def]);
// Bygg en hel artikel som grupp: en mesh per part, alla i ledens lokala system.
export function itemGroup(def) {
  const g = new THREE.Group();
  for (const p of itemParts(def)) g.add(itemMesh(p));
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
    const joint = JOINTS.includes(def.joint) ? def.joint : 'torso';
    const host = u[joint] || av;
    const g = itemGroup(def);
    host.add(g);
    u.items.push(g);
  }
}
// Utrustning från nätverk/konto: slår upp id:n i katalogen (cachad) och fäster. Idempotent per avatar+id-lista.
export function applyEquipped(av, ids, force) {
  if (!av) return;
  const sig = (ids || []).join(',');
  if (!force && av.userData.eqSig === sig) return;
  av.userData.eqSig = sig;
  withCatalog(cat => {
    if (av.userData.eqSig !== sig) return;
    attachDefs(av, defsFor(ids));
  });
}
