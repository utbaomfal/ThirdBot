// Läser Roblox-filer (.rbxl .rbxm binärt, .rbxlx .rbxmx XML) och gör om dem till Studios instansträd (workspace + startergui).
// parseRbx(arrayBuffer) -> { roots:[{cls, ref, props:{namn:{t,v}}, children:[]}] }
// convertRbx(parsed, SCHEMA, classProps, cleanAsset) -> { workspace, startergui, report }
const TD = new TextDecoder('utf-8');

// ---------------- LZ4 (block) ----------------
export function lz4(src, outLen) {
  const out = new Uint8Array(outLen); let i = 0, o = 0;
  while (i < src.length) {
    const tok = src[i++]; let lit = tok >> 4;
    if (lit === 15) { let b; do { b = src[i++]; lit += b; } while (b === 255); }
    if (o + lit > outLen || i + lit > src.length) throw new Error('LZ4: corrupt literal run');
    for (let k = 0; k < lit; k++) out[o++] = src[i++];
    if (i >= src.length) break;
    const off = src[i] | (src[i + 1] << 8); i += 2;
    let ml = tok & 15; if (ml === 15) { let b; do { b = src[i++]; ml += b; } while (b === 255); }
    ml += 4;
    if (off === 0 || off > o || o + ml > outLen) throw new Error('LZ4: corrupt match');
    for (let k = 0; k < ml; k++) { out[o] = out[o - off]; o++; }
  }
  if (o !== outLen) throw new Error('LZ4: wrong output length');
  return out;
}

// ---------------- Binärformat ----------------
const CF_ROT = {
  0x02: [1, 0, 0, 0, 1, 0, 0, 0, 1], 0x03: [1, 0, 0, 0, 0, -1, 0, 1, 0], 0x05: [1, 0, 0, 0, -1, 0, 0, 0, -1], 0x06: [1, 0, 0, 0, 0, 1, 0, -1, 0],
  0x07: [0, 1, 0, 1, 0, 0, 0, 0, -1], 0x09: [0, 0, 1, 1, 0, 0, 0, 1, 0], 0x0A: [0, -1, 0, 1, 0, 0, 0, 0, 1], 0x0C: [0, 0, -1, 1, 0, 0, 0, -1, 0],
  0x0D: [0, 1, 0, 0, 0, 1, 1, 0, 0], 0x0E: [0, 0, -1, 0, 1, 0, 1, 0, 0], 0x10: [0, -1, 0, 0, 0, -1, 1, 0, 0], 0x11: [0, 0, 1, 0, -1, 0, 1, 0, 0],
  0x14: [-1, 0, 0, 0, 1, 0, 0, 0, -1], 0x15: [-1, 0, 0, 0, 0, 1, 0, 1, 0], 0x17: [-1, 0, 0, 0, -1, 0, 0, 0, 1], 0x18: [-1, 0, 0, 0, 0, -1, 0, -1, 0],
  0x19: [0, 1, 0, -1, 0, 0, 0, 0, 1], 0x1B: [0, 0, -1, -1, 0, 0, 0, 1, 0], 0x1C: [0, -1, 0, -1, 0, 0, 0, 0, -1], 0x1E: [0, 0, 1, -1, 0, 0, 0, -1, 0],
  0x1F: [0, 1, 0, 0, 0, -1, -1, 0, 0], 0x20: [0, 0, 1, 0, 1, 0, -1, 0, 0], 0x22: [0, -1, 0, 0, 0, 1, -1, 0, 0], 0x23: [0, 0, -1, 0, -1, 0, -1, 0, 0],
};
class Rd {
  constructor(u8) { this.u = u8; this.dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength); this.p = 0; }
  u8() { return this.u[this.p++]; } u16() { const v = this.dv.getUint16(this.p, true); this.p += 2; return v; }
  u32() { const v = this.dv.getUint32(this.p, true); this.p += 4; return v; } i32() { const v = this.dv.getInt32(this.p, true); this.p += 4; return v; }
  f32() { const v = this.dv.getFloat32(this.p, true); this.p += 4; return v; } f64() { const v = this.dv.getFloat64(this.p, true); this.p += 8; return v; }
  str() { const n = this.u32(); const s = TD.decode(this.u.subarray(this.p, this.p + n)); this.p += n; return s; }
  planes(n, b) {                         // byte-interleaved (big endian) array av n element med b byte
    const out = new Array(n), base = this.p;
    for (let i = 0; i < n; i++) { let v = 0; for (let k = 0; k < b; k++) v = (v * 256) + this.u[base + k * n + i]; out[i] = v; }
    this.p += n * b; return out;
  }
  uints(n) { return this.planes(n, 4); }
  ints(n) { return this.planes(n, 4).map(v => (v >>> 1) ^ -(v & 1)); }
  refs(n) { const a = this.ints(n); for (let i = 1; i < n; i++) a[i] += a[i - 1]; return a; }
  floats(n) { const t = new DataView(new ArrayBuffer(4)); return this.planes(n, 4).map(v => { t.setUint32(0, ((v >>> 1) | (v << 31)) >>> 0); return t.getFloat32(0); }); }
}
const hex2 = v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
const toHex = (r, g, b) => '#' + hex2(r * 255) + hex2(g * 255) + hex2(b * 255);
export function parseBinary(buf) {
  const u8 = new Uint8Array(buf), r = new Rd(u8);
  const magic = String.fromCharCode(...u8.subarray(0, 8));
  if (magic !== '<roblox!') throw new Error('Not a Roblox file');
  r.p = 14; const ver = r.u16(); if (ver !== 0) throw new Error('Unsupported rbx version ' + ver);
  const nClasses = r.i32(); r.i32(); r.p += 8;
  const classes = new Map(), inst = new Map();       // classId -> {name, refs:[]}, ref -> node
  const props = [], prnt = [];
  while (r.p + 16 <= u8.length) {
    const name = String.fromCharCode(...u8.subarray(r.p, r.p + 4)); r.p += 4;
    const cl = r.u32(), ul = r.u32(); r.u32();
    let data;
    if (cl === 0) { data = u8.subarray(r.p, r.p + ul); r.p += ul; } else { data = lz4(u8.subarray(r.p, r.p + cl), ul); r.p += cl; }
    if (name === 'END\0') break;
    const c = new Rd(data);
    if (name === 'INST') {
      const id = c.u32(), cname = c.str(), svc = c.u8(), n = c.u32(), refs = c.refs(n);
      classes.set(id, { name: cname, refs });
      for (const ref of refs) inst.set(ref, { cls: cname, ref, props: {}, children: [], service: !!svc });
    } else if (name === 'PROP') props.push(c); else if (name === 'PRNT') prnt.push(c);
  }
  for (const c of props) {
    const id = c.u32(), pname = c.str(), type = c.u8(), cls = classes.get(id); if (!cls) continue;
    const n = cls.refs.length; let vals = null;
    try {
      switch (type) {
        case 1: case 0x1D: { vals = []; for (let i = 0; i < n; i++) vals.push(c.str()); break; }
        case 2: vals = []; for (let i = 0; i < n; i++) vals.push(!!c.u8()); break;
        case 3: vals = c.ints(n); break;
        case 4: vals = c.floats(n); break;
        case 5: vals = []; for (let i = 0; i < n; i++) vals.push(c.f64()); break;
        case 6: { const s = c.floats(n), o = c.ints(n); vals = s.map((x, i) => [x, o[i]]); break; }
        case 7: { const sx = c.floats(n), sy = c.floats(n), ox = c.ints(n), oy = c.ints(n); vals = sx.map((x, i) => [x, ox[i], sy[i], oy[i]]); break; }
        case 0x0B: vals = c.uints(n); break;
        case 0x0C: { const R = c.floats(n), G = c.floats(n), B = c.floats(n); vals = R.map((x, i) => [x, G[i], B[i]]); break; }
        case 0x0D: { const X = c.floats(n), Y = c.floats(n); vals = X.map((x, i) => [x, Y[i]]); break; }
        case 0x0E: { const X = c.floats(n), Y = c.floats(n), Z = c.floats(n); vals = X.map((x, i) => [x, Y[i], Z[i]]); break; }
        case 0x10: {
          const rots = [];
          for (let i = 0; i < n; i++) { const id2 = c.u8(); if (id2 === 0) { const m = []; for (let k = 0; k < 9; k++) m.push(c.f32()); rots.push(m); } else rots.push(CF_ROT[id2] || CF_ROT[0x02]); }
          const X = c.floats(n), Y = c.floats(n), Z = c.floats(n); vals = rots.map((m, i) => ({ p: [X[i], Y[i], Z[i]], r: m })); break;
        }
        case 0x12: vals = c.uints(n); break;
        case 0x13: vals = c.refs(n); break;
        case 0x1B: vals = c.planes(n, 8).map(v => (v % 2 ? -(v + 1) / 2 : v / 2)); break;
        case 0x1A: { const R = c.planes(n, 1), G = c.planes(n, 1), B = c.planes(n, 1); vals = R.map((x, i) => [x / 255, G[i] / 255, B[i] / 255]); break; }
        default: vals = null;
      }
    } catch (e) { vals = null; }
    if (!vals) continue;
    const T = { 1: 'string', 0x1D: 'string', 2: 'bool', 3: 'int', 4: 'float', 5: 'double', 6: 'udim', 7: 'udim2', 0x0B: 'brick', 0x0C: 'color3', 0x0D: 'vec2', 0x0E: 'vec3', 0x10: 'cframe', 0x12: 'enum', 0x13: 'ref', 0x1A: 'color3', 0x1B: 'int' }[type];
    cls.refs.forEach((ref, i) => { const nd = inst.get(ref); if (nd) nd.props[pname] = { t: T, v: vals[i] }; });
  }
  const roots = [];
  for (const c of prnt) {
    c.u8(); const n = c.u32(), kids = c.refs(n), pars = c.refs(n);
    for (let i = 0; i < n; i++) { const k = inst.get(kids[i]); if (!k) continue; const pr = pars[i] === -1 ? null : inst.get(pars[i]); if (pr) pr.children.push(k); else roots.push(k); }
  }
  return { roots };
}

// ---------------- XML-format ----------------
export function parseXml(text) {
  const doc = new DOMParser().parseFromString(text, 'text/xml');
  if (doc.getElementsByTagName('parsererror').length) throw new Error('The XML file is not valid');
  const root = doc.documentElement; if (!root || root.nodeName !== 'roblox') throw new Error('Not a Roblox file');
  const kid = (e, n) => { for (const c of e.children) if (c.nodeName === n) return c; return null; };
  const num = (e, n) => { const c = kid(e, n); return c ? parseFloat(c.textContent) || 0 : 0; };
  function item(e) {
    const nd = { cls: e.getAttribute('class'), ref: e.getAttribute('referent'), props: {}, children: [] };
    const pe = kid(e, 'Properties');
    if (pe) for (const q of pe.children) {
      const name = q.getAttribute('name'), tn = q.nodeName, tx = q.textContent; let t = null, v = null;
      switch (tn) {
        case 'string': case 'ProtectedString': case 'BinaryString': t = 'string'; v = tx; break;
        case 'bool': t = 'bool'; v = tx.trim() === 'true'; break;
        case 'int': case 'int64': t = 'int'; v = parseInt(tx, 10) || 0; break;
        case 'float': case 'double': t = 'float'; v = parseFloat(tx) || 0; break;
        case 'token': t = 'enum'; v = parseInt(tx, 10) || 0; break;
        case 'BrickColor': t = 'brick'; v = parseInt(tx, 10) || 0; break;
        case 'Content': { const u = kid(q, 'url'); t = 'string'; v = u ? u.textContent.trim() : tx.trim(); break; }
        case 'Ref': t = 'ref'; v = tx.trim() === 'null' ? null : tx.trim(); break;
        case 'Vector3': t = 'vec3'; v = [num(q, 'X'), num(q, 'Y'), num(q, 'Z')]; break;
        case 'Vector2': t = 'vec2'; v = [num(q, 'X'), num(q, 'Y')]; break;
        case 'UDim': t = 'udim'; v = [num(q, 'S'), num(q, 'O')]; break;
        case 'UDim2': t = 'udim2'; v = [num(q, 'XS'), num(q, 'XO'), num(q, 'YS'), num(q, 'YO')]; break;
        case 'Color3': { if (kid(q, 'R')) v = [num(q, 'R'), num(q, 'G'), num(q, 'B')]; else { const u = parseInt(tx, 10) >>> 0; v = [((u >> 16) & 255) / 255, ((u >> 8) & 255) / 255, (u & 255) / 255]; } t = 'color3'; break; }
        case 'Color3uint8': { const u = parseInt(tx, 10) >>> 0; t = 'color3'; v = [((u >> 16) & 255) / 255, ((u >> 8) & 255) / 255, (u & 255) / 255]; break; }
        case 'CoordinateFrame': case 'CFrame': t = 'cframe'; v = { p: [num(q, 'X'), num(q, 'Y'), num(q, 'Z')], r: ['R00', 'R01', 'R02', 'R10', 'R11', 'R12', 'R20', 'R21', 'R22'].map(k => num(q, k)) }; break;
        default: break;
      }
      if (t) nd.props[name] = { t, v };
    }
    for (const c of e.children) if (c.nodeName === 'Item') nd.children.push(item(c));
    return nd;
  }
  const roots = []; for (const c of root.children) if (c.nodeName === 'Item') roots.push(item(c));
  return { roots };
}
export function parseRbx(buf) {
  const u8 = new Uint8Array(buf);
  if (String.fromCharCode(...u8.subarray(0, 8)) === '<roblox!') return parseBinary(buf);
  const head = TD.decode(u8.subarray(0, 200));
  if (/<roblox\b/.test(head)) return parseXml(TD.decode(u8));
  throw new Error('This is not a Roblox place/model file (.rbxl, .rbxm, .rbxlx, .rbxmx)');
}

// ---------------- Konvertering till Studio-instanser ----------------
const NORMAL_ID = ['Right', 'Top', 'Back', 'Left', 'Bottom', 'Front'];
const ENUMS = {
  Shape: ['Ball', 'Block', 'Cylinder'], TextXAlignment: ['Left', 'Right', 'Center'], TextYAlignment: ['Top', 'Center', 'Bottom'],
  Face: NORMAL_ID, EmitDirection: NORMAL_ID, ScaleType: ['Stretch', 'Stretch', 'Stretch', 'Fit', 'Crop'],
  FillDirection: ['Horizontal', 'Vertical'], HorizontalAlignment: ['Center', 'Left', 'Right'], VerticalAlignment: ['Center', 'Top', 'Bottom'],
  SortOrder: ['Name', 'LayoutOrder', 'LayoutOrder'], TextTruncate: ['None', 'AtEnd'], AutomaticCanvasSize: ['None', 'X', 'Y', 'XY'],
};
const MATERIAL = { 256: 'Plastic', 272: 'SmoothPlastic', 288: 'Neon', 512: 'Wood', 528: 'Wood', 784: 'Marble', 788: 'Slate', 800: 'Slate', 804: 'Concrete', 816: 'Concrete', 820: 'Concrete', 832: 'Concrete', 836: 'Concrete', 848: 'Brick', 864: 'Brick', 880: 'Brick', 896: 'Concrete', 912: 'Sand',
  1040: 'Metal', 1056: 'Metal', 1072: 'Metal', 1088: 'Metal', 1280: 'Grass', 1284: 'Grass', 1296: 'Sand', 1312: 'Plastic', 1328: 'Ice', 1344: 'Concrete', 1360: 'Concrete', 1376: 'Concrete', 1392: 'Sand', 1536: 'Ice', 1552: 'Ice', 1568: 'Glass', 1584: 'ForceField' };
const MESHTYPE = { 3: 'Sphere', 4: 'Cylinder', 5: 'FileMesh', 6: 'Brick', 2: 'Wedge' };
const FONT = { 1: 'Arial', 2: 'ArialBold', 3: 'SourceSans', 4: 'SourceSansBold', 5: 'SourceSans', 6: 'SourceSans', 9: 'Cartoon', 10: 'Code', 14: 'Fantasy', 16: 'SourceSans', 17: 'Gotham', 18: 'Gotham', 19: 'GothamBold', 20: 'GothamBold' };
const SCROLLDIR = { 1: 'X', 2: 'Y', 4: 'XY' };
const BRICK = { 1: '#f2f3f3', 5: '#d7c59a', 9: '#e8bac8', 11: '#80bbdc', 18: '#cc8e69', 21: '#c4281c', 23: '#0d69ab', 24: '#f5cd30', 26: '#1b2a35', 28: '#287f47', 37: '#4b974b', 38: '#a05f35', 100: '#eeb598', 101: '#da867a', 102: '#6e99ca', 104: '#6b327c', 105: '#e29b40', 106: '#da8541', 119: '#a4bd47', 124: '#923978', 125: '#eab892', 194: '#a3a2a5', 199: '#635f62', 208: '#e5e4df', 217: '#7c5c46', 226: '#fdea8d', 301: '#50725c', 302: '#5b5d69', 306: '#335882', 308: '#3d1585', 310: '#5b9a4c', 311: '#9fa1ac', 312: '#592259', 313: '#1f801d', 316: '#7b2e2f', 317: '#7c9c6b', 318: '#8aab85', 320: '#cb9e4a', 321: '#a75e9b', 322: '#7b2e2f', 323: '#94be81', 324: '#a8bd99', 325: '#dfdfde', 326: '#e2dcbc', 327: '#a3a2a5', 328: '#b1e5a6', 329: '#98c2db', 330: '#ff98dc', 331: '#ff5959', 332: '#750000', 333: '#efb838', 334: '#f8d96d', 335: '#e7e7ec', 336: '#c7d4e4', 337: '#ff9494', 338: '#be6862', 339: '#562424', 340: '#f1e7c7', 341: '#fecdc7', 342: '#e0a3b1', 343: '#d36f4c', 344: '#e29b40', 345: '#8f4c2a', 346: '#d3be96', 347: '#e2dcbc', 348: '#edeaea', 349: '#e9dada', 350: '#883e3e', 351: '#bc9b5d', 352: '#c7ac7c', 353: '#cabeba', 354: '#bbb3b2', 355: '#6c584b', 356: '#a0844f', 357: '#958a73', 358: '#abadac', 359: '#af9483', 360: '#966766', 361: '#564236', 362: '#7e683f', 363: '#69665c', 364: '#5a4c42', 365: '#6a3909', 1001: '#f8f8f8', 1002: '#cdcdcd', 1003: '#111111', 1004: '#ff0000', 1005: '#ffaf00', 1006: '#b480ff', 1007: '#a34b4b', 1008: '#c1be42', 1009: '#ffff00', 1010: '#0000ff', 1011: '#002060', 1012: '#2154b9', 1013: '#04afec', 1014: '#aa5500', 1015: '#aa00aa', 1016: '#ff66cc', 1017: '#ffaf00', 1018: '#12eed4', 1019: '#00ffff', 1020: '#00ff00', 1021: '#3a7d15', 1022: '#7f8e64', 1023: '#8c5b9f', 1024: '#afddff', 1025: '#ffc9c9', 1026: '#b1a7ff', 1027: '#9ff3e9', 1028: '#ccffcc', 1029: '#ffffcc', 1030: '#ffcc99', 1031: '#6225d1', 1032: '#ff00bf' };
const SERVICES = new Set(['Workspace', 'StarterGui']);
const CLS_MAP = { Part: 'Part', WedgePart: 'WedgePart', CornerWedgePart: 'CornerWedgePart', SpawnLocation: 'SpawnLocation', Seat: 'Seat', VehicleSeat: 'Seat', TrussPart: 'Part', MeshPart: 'MeshPart',
  UnionOperation: 'Part', IntersectOperation: 'Part', NegateOperation: 'Part', Model: 'Model', Folder: 'Folder', SpecialMesh: 'SpecialMesh', Decal: 'Decal', Texture: 'Texture', SurfaceAppearance: 'SurfaceAppearance', Sound: 'Sound',
  PointLight: 'PointLight', SpotLight: 'SpotLight', SurfaceLight: 'SurfaceLight', ParticleEmitter: 'ParticleEmitter', Fire: 'Fire', Smoke: 'Smoke', Sparkles: 'Sparkles', Highlight: 'Highlight', Explosion: 'Explosion',
  BillboardGui: 'BillboardGui', SurfaceGui: 'SurfaceGui', ScreenGui: 'ScreenGui', Frame: 'Frame', ScrollingFrame: 'ScrollingFrame', TextLabel: 'TextLabel', TextButton: 'TextButton', TextBox: 'TextBox', ImageLabel: 'ImageLabel', ImageButton: 'ImageButton', ViewportFrame: 'ViewportFrame',
  UICorner: 'UICorner', UIListLayout: 'UIListLayout', UIGridLayout: 'UIGridLayout', UIStroke: 'UIStroke', UIGradient: 'UIGradient', UIScale: 'UIScale', LocalScript: 'LocalScript', Script: 'Script', ModuleScript: 'ModuleScript', StringValue: 'StringValue', NumberValue: 'NumberValue', IntValue: 'IntValue', BoolValue: 'BoolValue', ObjectValue: 'ObjectValue', Color3Value: 'Color3Value', Vector3Value: 'Vector3Value', RemoteEvent: 'RemoteEvent', RemoteFunction: 'RemoteFunction', BindableEvent: 'BindableEvent', BindableFunction: 'BindableFunction', UnreliableRemoteEvent: 'RemoteEvent', Configuration: 'Configuration' };
const APPROX = new Set(['TrussPart', 'UnionOperation', 'IntersectOperation', 'NegateOperation', 'VehicleSeat']);
const euler = m => {         // rotationsmatris (rad-major) -> Roblox Orientation (grader, ordning YXZ)
  const x = Math.asin(-Math.max(-1, Math.min(1, m[5])));
  let y, z; if (Math.abs(m[5]) < 0.9999999) { y = Math.atan2(m[2], m[8]); z = Math.atan2(m[3], m[4]); } else { y = Math.atan2(-m[6], m[0]); z = 0; }
  return [x, y, z].map(r => { const d = Math.round(r * 180 / Math.PI * 1000) / 1000; return Math.abs(d) < 0.001 ? 0 : d; });
};

export function convertRbx(parsed, SCHEMA, classProps, cleanAsset, opts = {}) {
  const maxNodes = opts.maxNodes || 3000, report = { imported: 0, parts: 0, meshes: 0, sounds: 0, decals: 0, scripts: 0, guis: 0, skipped: {}, approximated: {}, truncated: false, notes: [] };
  const bump = (o, k) => { o[k] = (o[k] || 0) + 1; };
  let nid = opts.startId || 1; const refMap = new Map(), pendingRefs = [];
  const get = (nd, ...names) => { for (const k of names) if (nd.props[k]) return nd.props[k]; return null; };
  function colorOf(nd) {
    const c = get(nd, 'Color3uint8', 'Color'); if (c && c.t === 'color3') return toHex(...c.v);
    const b = get(nd, 'BrickColor'); if (b && BRICK[b.v]) return BRICK[b.v];
    return null;
  }
  function value(def, pr, k, cls) {
    if (!pr) return undefined; const v = pr.v;
    switch (def.t) {
      case 'num': case 'int': return (typeof v === 'number') ? v : undefined;
      case 'bool': return typeof v === 'boolean' ? v : undefined;
      case 'color': return pr.t === 'color3' ? toHex(...v) : undefined;
      case 'str': case 'code': return typeof v === 'string' ? v : undefined;
      case 'asset': case 'url': return typeof v === 'string' ? (cleanAsset(v) || undefined) : undefined;
      case 'vec2': return pr.t === 'vec2' ? v : undefined;
      case 'vec3': return pr.t === 'vec3' ? v : undefined;
      case 'udim': return pr.t === 'udim' ? v : undefined;
      case 'udim2': return pr.t === 'udim2' ? v : undefined;
      case 'enum': {
        if (typeof v !== 'number') return typeof v === 'string' && def.o.includes(v) ? v : undefined;
        if (k === 'Material') return MATERIAL[v] || 'Plastic';
        if (k === 'MeshType') return MESHTYPE[v] || 'Brick';
        if (k === 'Font') return FONT[v] || 'Gotham';
        if (k === 'ScrollingDirection') return SCROLLDIR[v] || 'Y';
        const tbl = ENUMS[k]; const nm = tbl ? tbl[v] : def.o[v]; return nm && def.o.includes(nm) ? nm : undefined;
      }
      case 'ref': return pr.t === 'ref' ? { ref: v } : undefined;
    }
    return undefined;
  }
  function conv(nd, depth) {
    const target = CLS_MAP[nd.cls];
    if (!target || !SCHEMA.classes[target]) { bump(report.skipped, nd.cls); return null; }
    if (report.imported >= maxNodes) { report.truncated = true; return null; }
    report.imported++;
    if (APPROX.has(nd.cls)) bump(report.approximated, nd.cls);
    const defs = classProps(target), p = {}, isPart = SCHEMA.classes[target].bases.includes('BasePart');
    const nm = get(nd, 'Name');
    const out = { id: nid++, cls: target, name: (nm && nm.v) || nd.cls, p, c: [] };
    if (nd.ref) refMap.set(nd.ref, out);
    for (const [k, def] of Object.entries(defs)) {
      if (isPart && (k === 'Position' || k === 'Rotation' || k === 'Size' || k === 'Color' || k === 'Orientation')) continue;
      let pr = nd.props[k];
      if (!pr && k === 'MeshSize') pr = nd.props.InitialSize;
      if (!pr && target === 'Sound' && k === 'RollOffMaxDistance') pr = nd.props.EmitterSize;
      const v = value(def, pr, k, target);
      if (v === undefined) continue;
      if (def.t === 'ref') pendingRefs.push([out, k, v.ref]); else p[k] = v;
    }
    if (isPart) {
      const cf = get(nd, 'CFrame'), sz = get(nd, 'size', 'Size', 'Size3');
      if (cf && cf.t === 'cframe') { p.Position = cf.v.p; const rot = euler(cf.v.r); if (rot.some(x => x)) p.Rotation = rot; }
      if (sz && sz.t === 'vec3') p.Size = sz.v;
      const col = colorOf(nd); if (col) p.Color = col;
      if (nd.cls === 'TrussPart') p.Shape = 'Block';
      if (target === 'Part' && !nd.props.shape) p.Shape = 'Block';
      report.parts++; if (target === 'MeshPart') report.meshes++;
    }
    if (target === 'Sound') report.sounds++; else if (target === 'Decal' || target === 'Texture') report.decals++; else if (target === 'LocalScript' || target === 'Script' || target === 'ModuleScript') report.scripts++;
    else if (SCHEMA.classes[target].cat === 'Interface (GUI)') report.guis++;
    if (target === 'SpecialMesh' && !p.MeshType) p.MeshType = 'FileMesh';
    for (const ch of nd.children) { const c = conv(ch, depth + 1); if (c) out.c.push(c); }
    return out;
  }
  const workspace = [], startergui = [], serverscriptservice = [], replicatedstorage = [], serverstorage = []; let sawDataModel = false;
  const SERVICE_ROOTS = new Set(['Workspace', 'StarterGui', 'Lighting', 'Players', 'ReplicatedStorage', 'ServerScriptService', 'ServerStorage', 'StarterPlayer', 'StarterPack', 'ReplicatedFirst', 'SoundService', 'Teams', 'Chat', 'TextChatService', 'MaterialService', 'HttpService']);
  const top = []; for (const r of parsed.roots) { if (r.cls === 'DataModel') { sawDataModel = true; top.push(...r.children); } else top.push(r); }
  for (const s of top) {
    if (s.cls === 'Workspace') { for (const ch of s.children) { if (ch.cls === 'Terrain') { bump(report.skipped, 'Terrain (voxel terrain is not supported)'); continue; } const c = conv(ch, 1); if (c) workspace.push(c); } }
    else if (s.cls === 'StarterGui') { for (const ch of s.children) { const c = conv(ch, 1); if (c) startergui.push(c); } }
    else if (s.cls === 'ServerScriptService') { for (const ch of s.children) { const c = conv(ch, 1); if (c) serverscriptservice.push(c); } }
    else if (s.cls === 'ReplicatedStorage') { for (const ch of s.children) { const c = conv(ch, 1); if (c) replicatedstorage.push(c); } }
    else if (s.cls === 'ServerStorage') { for (const ch of s.children) { const c = conv(ch, 1); if (c) serverstorage.push(c); } }
    else if (SERVICE_ROOTS.has(s.cls)) { let cnt = 0; (function cc(n) { for (const k of n.children) { cnt++; cc(k); } })(s); if (cnt) report.skipped[s.cls + ' (' + cnt + ' objects)'] = 1; }
    else {                     // .rbxm / .rbxmx: modeller och delar hamnar i Workspace, ScreenGui i StarterGui
      const c = conv(s, 0); if (!c) continue;
      if (c.cls === 'ScreenGui') startergui.push(c); else if (c.cls === 'ModuleScript' || /^(Remote|Bindable)/.test(c.cls)) replicatedstorage.push(c); else if (c.cls === 'Script') serverscriptservice.push(c); else workspace.push(c);
    }
  }
  for (const [node, k, ref] of pendingRefs) { const t = refMap.get(ref); if (t) node.p[k] = t.id; }
  report.dataModel = sawDataModel; report.nextId = nid;
  return { workspace, startergui, serverscriptservice, replicatedstorage, serverstorage, report };
}
