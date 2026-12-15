// Roblox-API ovanpå Luau-tolken: Instance, services (TweenService, RunService, UserInputService, Players ...), datatyper, events.
// LocalScripts körs i spelet (play.php). Allt arbetar direkt på kartans instansträd (map.workspace / map.startergui).
// Moduler hämtas med samma ?v= som rbx.js själv, annars kan webbläsaren/hosten ge en gammal cachad mapkit.js/luau.js
const _Q = new URL(import.meta.url).search;
const L = await import('./luau.js' + _Q);
const MK = await import('./mapkit.js' + _Q);
const ROOT_KEYS = MK.ROOT_KEYS || ['workspace', 'startergui', 'serverscriptservice', 'replicatedstorage', 'serverstorage'];
const { LuaTable, LuaError, LuaThread, typeofRbx, tostr } = L;
const { classProps, cleanProp, isPartCls, isGuiObjectCls, walk, V, rayFromScreen, rayBox, project, restyleGui, guiElement, SCHEMA } = MK;
const err = m => L.rtErr(m);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const r3 = v => Math.round(v * 1000) / 1000;
const num = (v, n, f) => L.argNum(v, n, f);
const lerp = (a, b, t) => a + (b - a) * t;

// =====================================================================  datatyper
class RData {                       // basklass för värdetyper (userdata i Lua)
  lget(k) { const C = this.constructor, g = C.props && C.props[k]; if (g) return g(this); const m = C.methods && C.methods[k]; if (m) return m; throw err(`${k} is not a valid member of ${C.tname}`); }
  lset(k) { throw err(`Attempt to modify a readonly value (${this.constructor.tname}.${k})`); }
  get ltypeof() { return this.constructor.tname; }
}
const f3 = v => r3(v);
class Vector3 extends RData {
  constructor(x = 0, y = 0, z = 0) { super(); this.x = x; this.y = y; this.z = z; }
  ltostr() { return `${L.numStr(this.x)}, ${L.numStr(this.y)}, ${L.numStr(this.z)}`; }
  leq(o) { return o instanceof Vector3 && o.x === this.x && o.y === this.y && o.z === this.z; }
  larith(op, a, b) {
    const va = a instanceof Vector3, vb = b instanceof Vector3;
    if (op === 'unm') return new Vector3(-a.x, -a.y, -a.z);
    const f = { '+': (p, q) => p + q, '-': (p, q) => p - q, '*': (p, q) => p * q, '/': (p, q) => p / q, '//': (p, q) => Math.floor(p / q) }[op]; if (!f) return undefined;
    if (va && vb) return new Vector3(f(a.x, b.x), f(a.y, b.y), f(a.z, b.z));
    if (va && typeof b === 'number') return new Vector3(f(a.x, b), f(a.y, b), f(a.z, b));
    if (vb && typeof a === 'number') return new Vector3(f(a, b.x), f(a, b.y), f(a, b.z));
  }
  mag() { return Math.hypot(this.x, this.y, this.z); }
}
Vector3.tname = 'Vector3';
Vector3.props = { X: v => v.x, Y: v => v.y, Z: v => v.z, x: v => v.x, y: v => v.y, z: v => v.z, Magnitude: v => v.mag(), Unit: v => { const m = v.mag() || 1; return new Vector3(v.x / m, v.y / m, v.z / m); } };   // gemener x/y/z = Roblox-alias
Vector3.methods = {
  Dot: (a, b) => a.x * b.x + a.y * b.y + a.z * b.z, Cross: (a, b) => new Vector3(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x),
  Lerp: (a, b, t) => new Vector3(lerp(a.x, b.x, t), lerp(a.y, b.y, t), lerp(a.z, b.z, t)),
  FuzzyEq: (a, b, e = 1e-5) => Math.abs(a.x - b.x) <= e && Math.abs(a.y - b.y) <= e && Math.abs(a.z - b.z) <= e,
  Angle: (a, b) => Math.acos(clamp((a.x * b.x + a.y * b.y + a.z * b.z) / ((a.mag() * b.mag()) || 1), -1, 1)),
  Abs: a => new Vector3(Math.abs(a.x), Math.abs(a.y), Math.abs(a.z)), Floor: a => new Vector3(Math.floor(a.x), Math.floor(a.y), Math.floor(a.z)), Ceil: a => new Vector3(Math.ceil(a.x), Math.ceil(a.y), Math.ceil(a.z)),
  Max: (a, b) => new Vector3(Math.max(a.x, b.x), Math.max(a.y, b.y), Math.max(a.z, b.z)), Min: (a, b) => new Vector3(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.min(a.z, b.z)),
};
class Vector2 extends RData {
  constructor(x = 0, y = 0) { super(); this.x = x; this.y = y; }
  ltostr() { return `${L.numStr(this.x)}, ${L.numStr(this.y)}`; }
  leq(o) { return o instanceof Vector2 && o.x === this.x && o.y === this.y; }
  larith(op, a, b) {
    const va = a instanceof Vector2, vb = b instanceof Vector2;
    if (op === 'unm') return new Vector2(-a.x, -a.y);
    const f = { '+': (p, q) => p + q, '-': (p, q) => p - q, '*': (p, q) => p * q, '/': (p, q) => p / q }[op]; if (!f) return undefined;
    if (va && vb) return new Vector2(f(a.x, b.x), f(a.y, b.y)); if (va && typeof b === 'number') return new Vector2(f(a.x, b), f(a.y, b)); if (vb && typeof a === 'number') return new Vector2(f(a, b.x), f(a, b.y));
  }
}
Vector2.tname = 'Vector2';
Vector2.props = { X: v => v.x, Y: v => v.y, x: v => v.x, y: v => v.y, Magnitude: v => Math.hypot(v.x, v.y), Unit: v => { const m = Math.hypot(v.x, v.y) || 1; return new Vector2(v.x / m, v.y / m); } };   // gemener x/y = Roblox-alias
Vector2.methods = { Dot: (a, b) => a.x * b.x + a.y * b.y, Lerp: (a, b, t) => new Vector2(lerp(a.x, b.x, t), lerp(a.y, b.y, t)), Cross: (a, b) => a.x * b.y - a.y * b.x };
const hex2 = v => Math.round(clamp(v, 0, 1) * 255).toString(16).padStart(2, '0');
class Color3 extends RData {
  constructor(r = 0, g = 0, b = 0) { super(); this.r = r; this.g = g; this.b = b; }
  ltostr() { return `${L.numStr(this.r)}, ${L.numStr(this.g)}, ${L.numStr(this.b)}`; }
  leq(o) { return o instanceof Color3 && o.r === this.r && o.g === this.g && o.b === this.b; }
  hex() { return '#' + hex2(this.r) + hex2(this.g) + hex2(this.b); }
  static fromHex(h) { const v = parseInt(String(h).slice(1), 16) || 0; return new Color3(((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255); }
}
Color3.tname = 'Color3';
Color3.props = { R: c => c.r, G: c => c.g, B: c => c.b };
const hsv2rgb = (h, s, v) => { h = ((h % 1) + 1) % 1; const i = Math.floor(h * 6), f = h * 6 - i, p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s); return [[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]][i % 6]; };
Color3.methods = {
  Lerp: (a, b, t) => new Color3(lerp(a.r, b.r, t), lerp(a.g, b.g, t), lerp(a.b, b.b, t)), ToHex: c => c.hex().slice(1),
  ToHSV: c => { const mx = Math.max(c.r, c.g, c.b), mn = Math.min(c.r, c.g, c.b), d = mx - mn; let h = 0; if (d) { if (mx === c.r) h = ((c.g - c.b) / d) % 6; else if (mx === c.g) h = (c.b - c.r) / d + 2; else h = (c.r - c.g) / d + 4; h /= 6; if (h < 0) h += 1; } return [h, mx ? d / mx : 0, mx]; },
};
class UDim extends RData {
  constructor(s = 0, o = 0) { super(); this.s = s; this.o = o; }
  ltostr() { return `${L.numStr(this.s)}, ${L.numStr(this.o)}`; } leq(x) { return x instanceof UDim && x.s === this.s && x.o === this.o; }
  larith(op, a, b) { if (a instanceof UDim && b instanceof UDim) { if (op === '+') return new UDim(a.s + b.s, a.o + b.o); if (op === '-') return new UDim(a.s - b.s, a.o - b.o); } }
}
UDim.tname = 'UDim'; UDim.props = { Scale: u => u.s, Offset: u => u.o }; UDim.methods = { Lerp: (a, b, t) => new UDim(lerp(a.s, b.s, t), lerp(a.o, b.o, t)) };
class UDim2 extends RData {
  constructor(xs = 0, xo = 0, ys = 0, yo = 0) { super(); this.v = [xs, xo, ys, yo]; }
  ltostr() { return `{${L.numStr(this.v[0])}, ${L.numStr(this.v[1])}}, {${L.numStr(this.v[2])}, ${L.numStr(this.v[3])}}`; }
  leq(x) { return x instanceof UDim2 && x.v.every((q, i) => q === this.v[i]); }
  larith(op, a, b) { if (a instanceof UDim2 && b instanceof UDim2) { if (op === '+') return new UDim2(...a.v.map((q, i) => q + b.v[i])); if (op === '-') return new UDim2(...a.v.map((q, i) => q - b.v[i])); } }
}
UDim2.tname = 'UDim2';
UDim2.props = { X: u => new UDim(u.v[0], u.v[1]), Y: u => new UDim(u.v[2], u.v[3]), Width: u => new UDim(u.v[0], u.v[1]), Height: u => new UDim(u.v[2], u.v[3]) };
UDim2.methods = { Lerp: (a, b, t) => new UDim2(...a.v.map((q, i) => lerp(q, b.v[i], t))) };
// CFrame: p = position, m = rotationsmatris radvis [r00 r01 r02 r10 ...] (kolumner = Right, Up, Back)
class CFrame extends RData {
  constructor(p = [0, 0, 0], m = [1, 0, 0, 0, 1, 0, 0, 0, 1]) { super(); this.p = p; this.m = m; }
  ltostr() { return [...this.p, ...this.m].map(L.numStr).join(', '); }
  leq(o) { return o instanceof CFrame && o.p.every((x, i) => x === this.p[i]) && o.m.every((x, i) => x === this.m[i]); }
  rot(v) { const m = this.m; return [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]]; }
  larith(op, a, b) {
    if (op === '*' && a instanceof CFrame) {
      if (b instanceof CFrame) { const A = a.m, B = b.m, m = []; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) m.push(A[i * 3] * B[j] + A[i * 3 + 1] * B[3 + j] + A[i * 3 + 2] * B[6 + j]); const r = a.rot(b.p); return new CFrame([a.p[0] + r[0], a.p[1] + r[1], a.p[2] + r[2]], m); }
      if (b instanceof Vector3) { const r = a.rot([b.x, b.y, b.z]); return new Vector3(a.p[0] + r[0], a.p[1] + r[1], a.p[2] + r[2]); }
    }
    if (a instanceof CFrame && b instanceof Vector3) { if (op === '+') return new CFrame([a.p[0] + b.x, a.p[1] + b.y, a.p[2] + b.z], a.m); if (op === '-') return new CFrame([a.p[0] - b.x, a.p[1] - b.y, a.p[2] - b.z], a.m); }
  }
  inv() { const m = this.m, t = [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]], c = new CFrame([0, 0, 0], t), r = c.rot(this.p); c.p = [-r[0], -r[1], -r[2]]; return c; }
}
CFrame.tname = 'CFrame';
const mulM = (A, B) => { const m = []; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) m.push(A[i * 3] * B[j] + A[i * 3 + 1] * B[3 + j] + A[i * 3 + 2] * B[6 + j]); return m; };
const RX = a => [1, 0, 0, 0, Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a)], RY = a => [Math.cos(a), 0, Math.sin(a), 0, 1, 0, -Math.sin(a), 0, Math.cos(a)], RZ = a => [Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a), 0, 0, 0, 1];
const col = (m, i) => new Vector3(m[i], m[3 + i], m[6 + i]);
CFrame.props = {
  Position: c => new Vector3(...c.p), X: c => c.p[0], Y: c => c.p[1], Z: c => c.p[2],
  RightVector: c => col(c.m, 0), UpVector: c => col(c.m, 1), LookVector: c => { const b = col(c.m, 2); return new Vector3(-b.x, -b.y, -b.z); }, Rotation: c => new CFrame([0, 0, 0], c.m),
};
CFrame.methods = {
  Inverse: c => c.inv(), ToWorldSpace: (c, o) => c.larith('*', c, o), ToObjectSpace: (c, o) => c.inv().larith('*', c.inv(), o),
  PointToWorldSpace: (c, v) => c.larith('*', c, v), PointToObjectSpace: (c, v) => c.inv().larith('*', c.inv(), v),
  VectorToWorldSpace: (c, v) => { const r = c.rot([v.x, v.y, v.z]); return new Vector3(...r); }, VectorToObjectSpace: (c, v) => { const r = c.inv().rot([v.x, v.y, v.z]); return new Vector3(...r); },
  Lerp: (a, b, t) => { const m = a.m.map((x, i) => lerp(x, b.m[i], t)); let r = [m[0], m[3], m[6]], u = [m[1], m[4], m[7]]; const n = v => { const l = Math.hypot(...v) || 1; return v.map(x => x / l); }; r = n(r); const bk = n([r[1] * u[2] - r[2] * u[1], r[2] * u[0] - r[0] * u[2], r[0] * u[1] - r[1] * u[0]]); const up = [bk[1] * r[2] - bk[2] * r[1], bk[2] * r[0] - bk[0] * r[2], bk[0] * r[1] - bk[1] * r[0]]; return new CFrame(a.p.map((x, i) => lerp(x, b.p[i], t)), [r[0], up[0], bk[0], r[1], up[1], bk[1], r[2], up[2], bk[2]]); },
  ToEulerAnglesXYZ: c => { const m = c.m; return [Math.atan2(-m[5], m[8]), Math.asin(clamp(m[2], -1, 1)), Math.atan2(-m[1], m[0])]; },
  ToOrientation: c => { const m = c.m; return [Math.asin(clamp(-m[5], -1, 1)), Math.atan2(m[2], m[8]), Math.atan2(m[3], m[4])]; },
  GetComponents: c => [...c.p, ...c.m],
};
const cfLookAt = (at, to, up = [0, 1, 0]) => {
  const n = v => { const l = Math.hypot(...v) || 1; return v.map(x => x / l); }, cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const back = n([at[0] - to[0], at[1] - to[1], at[2] - to[2]]); let right = cr(up, back); if (Math.hypot(...right) < 1e-6) right = [1, 0, 0]; right = n(right); const u = cr(back, right);
  return new CFrame([...at], [right[0], u[0], back[0], right[1], u[1], back[1], right[2], u[2], back[2]]);
};
const yawOf = cf => { const b = col(cf.m, 2); return Math.atan2(b.x, b.z) * 180 / Math.PI; };
class EnumItem extends RData {
  constructor(type, name, value) { super(); this.type = type; this.name = name; this.value = value; }
  ltostr() { return `Enum.${this.type.name}.${this.name}`; } get ltypeof() { return 'EnumItem'; }
  lget(k) { if (k === 'Name') return this.name; if (k === 'Value') return this.value; if (k === 'EnumType') return this.type; throw err(`${k} is not a valid member of EnumItem`); }
}
class EnumType extends RData {
  constructor(name) { super(); this.name = name; this.items = new Map(); }
  add(n, v) { const it = new EnumItem(this, n, v ?? this.items.size); this.items.set(n, it); return it; }
  ltostr() { return `Enum.${this.name}`; } get ltypeof() { return 'Enum'; }
  lget(k) { if (k === 'GetEnumItems') return () => LuaTable.from([...this.items.values()]); const it = this.items.get(k); if (!it) throw err(`${k} is not a valid member of Enum.${this.name}`); return it; }
}
const ENUMS = new Map();
function defEnum(name, items) { const e = new EnumType(name); items.forEach((n, i) => e.add(n, i)); ENUMS.set(name, e); return e; }
const ENUM_OF_PROP = { Material: 'Material', Shape: 'PartType', Font: 'Font', TextXAlignment: 'TextXAlignment', TextYAlignment: 'TextYAlignment', ScaleType: 'ScaleType', FillDirection: 'FillDirection', HorizontalAlignment: 'HorizontalAlignment', VerticalAlignment: 'VerticalAlignment', ScrollingDirection: 'ScrollingDirection', Face: 'NormalId', EmitDirection: 'NormalId', SortOrder: 'SortOrder', TextTruncate: 'TextTruncate', AutomaticCanvasSize: 'AutomaticSize' };
function setupEnums() {
  const seen = new Map();
  for (const cls of Object.keys(SCHEMA.classes)) for (const [k, d] of Object.entries(classProps(cls))) if (d.t === 'enum' && typeof d.o[0] === 'string') { const en = ENUM_OF_PROP[k] || k; if (!seen.has(en)) seen.set(en, new Set()); for (const o of d.o) seen.get(en).add(o); }
  for (const [n, set] of seen) defEnum(n, [...set]);
  defEnum('EasingStyle', ['Linear', 'Sine', 'Back', 'Quad', 'Quart', 'Quint', 'Bounce', 'Elastic', 'Exponential', 'Circular', 'Cubic']);
  defEnum('EasingDirection', ['In', 'Out', 'InOut']); defEnum('PlaybackState', ['Begin', 'Delayed', 'Playing', 'Paused', 'Completed', 'Cancelled']);
  defEnum('UserInputType', ['MouseButton1', 'MouseButton2', 'MouseButton3', 'MouseWheel', 'MouseMovement', 'Keyboard', 'Touch', 'None']); defEnum('UserInputState', ['Begin', 'Change', 'End', 'Cancel', 'None']);
  defEnum('RaycastFilterType', ['Exclude', 'Include', 'Blacklist', 'Whitelist']); defEnum('MouseBehavior', ['Default', 'LockCenter', 'LockCurrentPosition']); defEnum('CameraType', ['Fixed', 'Watch', 'Attach', 'Track', 'Follow', 'Custom', 'Scriptable', 'Orbital']);
  defEnum('HumanoidStateType', ['Idle', 'FallingDown', 'Running', 'Climbing', 'Freefall', 'Jumping', 'Landed', 'Seated', 'Dead', 'Physics', 'GettingUp', 'Swimming', 'None']);
  defEnum('ThumbnailType', ['HeadShot', 'AvatarBust', 'AvatarThumbnail']); defEnum('ThumbnailSize', ['Size48x48', 'Size60x60', 'Size100x100', 'Size150x150', 'Size180x180', 'Size420x420']);
  defEnum('KeyCode', KEYNAMES);
  if (!ENUMS.has('AutomaticSize')) defEnum('AutomaticSize', ['None', 'X', 'Y', 'XY']);
}
const KEYNAMES = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', ...Array.from({ length: 12 }, (_, i) => 'F' + (i + 1)),
  'Space', 'Return', 'Tab', 'Backspace', 'Escape', 'Left', 'Right', 'Up', 'Down', 'LeftShift', 'RightShift', 'LeftControl', 'RightControl', 'LeftAlt', 'RightAlt', 'Slash', 'BackSlash', 'Comma', 'Period', 'Minus', 'Equals', 'Semicolon', 'Quote', 'LeftBracket', 'RightBracket', 'Backquote', 'Delete', 'Insert', 'Home', 'End', 'PageUp', 'PageDown', 'CapsLock', 'Unknown'];
const DIGITS = ['Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];
const CODEMAP = { Enter: 'Return', NumpadEnter: 'Return', ShiftLeft: 'LeftShift', ShiftRight: 'RightShift', ControlLeft: 'LeftControl', ControlRight: 'RightControl', AltLeft: 'LeftAlt', AltRight: 'RightAlt', ArrowLeft: 'Left', ArrowRight: 'Right', ArrowUp: 'Up', ArrowDown: 'Down', Backquote: 'Backquote', IntlBackslash: 'BackSlash' };
const keyName = code => /^Key[A-Z]$/.test(code) ? code[3] : /^Digit\d$/.test(code) ? DIGITS[+code[5]] : CODEMAP[code] || (KEYNAMES.includes(code) ? code : 'Unknown');
const enumItem = (type, name) => { const t = ENUMS.get(type); return t && t.items.get(name); };
class TweenInfo extends RData {
  constructor(t = 1, st = 'Quad', dir = 'Out', rep = 0, rev = false, delay = 0) { super(); Object.assign(this, { time: t, style: st, dir, rep, rev, delay }); }
  lget(k) { const m = { Time: this.time, EasingStyle: enumItem('EasingStyle', this.style), EasingDirection: enumItem('EasingDirection', this.dir), RepeatCount: this.rep, Reverses: this.rev, DelayTime: this.delay }; if (k in m) return m[k]; throw err(`${k} is not a valid member of TweenInfo`); }
}
TweenInfo.tname = 'TweenInfo';
class NumberRange extends RData { constructor(a, b) { super(); this.min = a; this.max = b; } lget(k) { if (k === 'Min') return this.min; if (k === 'Max') return this.max; throw err(`${k} is not a valid member of NumberRange`); } ltostr() { return `${this.min} ${this.max}`; } }
NumberRange.tname = 'NumberRange';
class Seq extends RData {           // ColorSequence / NumberSequence: lista av {time,value}
  constructor(kind, pts) { super(); this.kind = kind; this.pts = pts; }
  get ltypeof() { return this.kind; }
  lget(k) { if (k === 'Keypoints') return LuaTable.from(this.pts.map(p => new Keypoint(this.kind + 'Keypoint', p[0], p[1]))); throw err(`${k} is not a valid member of ${this.kind}`); }
}
class Keypoint extends RData { constructor(kind, t, v) { super(); this.kind = kind; this.t = t; this.v = v; } get ltypeof() { return this.kind; } lget(k) { if (k === 'Time') return this.t; if (k === 'Value') return this.v; if (k === 'Envelope') return 0; throw err(`${k} is not a valid member of ${this.kind}`); } }
class Ray extends RData { constructor(o, d) { super(); this.o = o; this.d = d; } lget(k) { if (k === 'Origin') return new Vector3(...this.o); if (k === 'Direction') return new Vector3(...this.d); if (k === 'Unit') return new Ray(this.o, V.norm(this.d)); throw err(`${k} is not a valid member of Ray`); } }
Ray.tname = 'Ray';
class RandomGen extends RData {
  constructor(seed, host) { super(); this.s = (seed === undefined ? Math.floor(host.rnd() * 4294967296) : Math.floor(seed)) >>> 0; }
  next() { this.s = (this.s + 0x6D2B79F5) >>> 0; let t = this.s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
  lget(k) {
    const self = this; const m = {
      NextNumber: (_, a, b) => a === undefined ? self.next() : a + self.next() * (b - a), NextInteger: (_, a, b) => a + Math.floor(self.next() * (b - a + 1)),
      NextUnitVector: () => { const z = self.next() * 2 - 1, t = self.next() * Math.PI * 2, r = Math.sqrt(1 - z * z); return new Vector3(r * Math.cos(t), r * Math.sin(t), z); },
      Shuffle: (_, t) => { for (let i = t.length(); i > 1; i--) { const j = 1 + Math.floor(self.next() * i), a = t.get(i); t.set(i, t.get(j)); t.set(j, a); } }, Clone: () => new RandomGen(self.s, { rnd: () => 0 }),
    };
    if (k in m) return m[k]; throw err(`${k} is not a valid member of Random`);
  }
}
RandomGen.tname = 'Random';

// =====================================================================  signals
class Signal extends RData {
  constructor(rbx, name) { super(); this.rbx = rbx; this.conns = []; this.waiters = []; this.name = name; }
  get ltypeof() { return 'RBXScriptSignal'; }
  ltostr() { return 'Signal ' + (this.name || ''); }
  get active() { return this.conns.length > 0 || this.waiters.length > 0; }
  fire(...args) {
    for (const c of this.conns.slice()) if (c.connected) { this.rbx.sched.spawn(c.fn, args, false, 'event'); if (c.once) c.disconnect(); }
    if (this.waiters.length) { const w = this.waiters; this.waiters = []; for (const th of w) this.rbx.sched.step(th, args); }
  }
  lget(k) {
    const self = this;
    if (k === 'Connect' || k === 'ConnectParallel') return (_, fn) => { if (typeof fn !== 'function' && !(fn instanceof L.LuaFunction)) throw err('Attempt to connect failed: Passed value is not a function'); const c = new Connection(self, fn); self.conns.push(c); return c; };
    if (k === 'Once') return (_, fn) => { const c = new Connection(self, fn); c.once = true; self.conns.push(c); return c; };
    if (k === 'Wait') { const f = function* () { return yield { k: 'sig', sig: self }; }; f.gen = true; return f; }
    throw err(`${k} is not a valid member of RBXScriptSignal`);
  }
}
class Connection extends RData {
  constructor(sig, fn) { super(); this.sig = sig; this.fn = fn; this.connected = true; }
  disconnect() { this.connected = false; const i = this.sig.conns.indexOf(this); if (i >= 0) this.sig.conns.splice(i, 1); }
  get ltypeof() { return 'RBXScriptConnection'; }
  lget(k) { if (k === 'Connected') return this.connected; if (k === 'Disconnect') return () => this.disconnect(); throw err(`${k} is not a valid member of RBXScriptConnection`); }
}

// =====================================================================  easing
const EASE = {
  Linear: { In: t => t, Out: t => t, InOut: t => t },
  Sine: { In: t => 1 - Math.cos(t * Math.PI / 2), Out: t => Math.sin(t * Math.PI / 2), InOut: t => -(Math.cos(Math.PI * t) - 1) / 2 },
  Quad: { In: t => t * t, Out: t => 1 - (1 - t) * (1 - t), InOut: t => t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2 },
  Cubic: { In: t => t ** 3, Out: t => 1 - Math.pow(1 - t, 3), InOut: t => t < .5 ? 4 * t ** 3 : 1 - Math.pow(-2 * t + 2, 3) / 2 },
  Quart: { In: t => t ** 4, Out: t => 1 - Math.pow(1 - t, 4), InOut: t => t < .5 ? 8 * t ** 4 : 1 - Math.pow(-2 * t + 2, 4) / 2 },
  Quint: { In: t => t ** 5, Out: t => 1 - Math.pow(1 - t, 5), InOut: t => t < .5 ? 16 * t ** 5 : 1 - Math.pow(-2 * t + 2, 5) / 2 },
  Exponential: { In: t => t === 0 ? 0 : Math.pow(2, 10 * t - 10), Out: t => t === 1 ? 1 : 1 - Math.pow(2, -10 * t), InOut: t => t === 0 ? 0 : t === 1 ? 1 : t < .5 ? Math.pow(2, 20 * t - 10) / 2 : (2 - Math.pow(2, -20 * t + 10)) / 2 },
  Circular: { In: t => 1 - Math.sqrt(1 - t * t), Out: t => Math.sqrt(1 - Math.pow(t - 1, 2)), InOut: t => t < .5 ? (1 - Math.sqrt(1 - Math.pow(2 * t, 2))) / 2 : (Math.sqrt(1 - Math.pow(-2 * t + 2, 2)) + 1) / 2 },
};
const c1 = 1.70158, c3 = c1 + 1, c2 = c1 * 1.525;
EASE.Back = { In: t => c3 * t ** 3 - c1 * t * t, Out: t => 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2), InOut: t => t < .5 ? (Math.pow(2 * t, 2) * ((c2 + 1) * 2 * t - c2)) / 2 : (Math.pow(2 * t - 2, 2) * ((c2 + 1) * (t * 2 - 2) + c2) + 2) / 2 };
const bOut = t => { const n = 7.5625, d = 2.75; if (t < 1 / d) return n * t * t; if (t < 2 / d) return n * (t -= 1.5 / d) * t + .75; if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + .9375; return n * (t -= 2.625 / d) * t + .984375; };
EASE.Bounce = { In: t => 1 - bOut(1 - t), Out: bOut, InOut: t => t < .5 ? (1 - bOut(1 - 2 * t)) / 2 : (1 + bOut(2 * t - 1)) / 2 };
const c4 = 2 * Math.PI / 3, c5 = 2 * Math.PI / 4.5;
EASE.Elastic = { In: t => t === 0 ? 0 : t === 1 ? 1 : -Math.pow(2, 10 * t - 10) * Math.sin((t * 10 - 10.75) * c4), Out: t => t === 0 ? 0 : t === 1 ? 1 : Math.pow(2, -10 * t) * Math.sin((t * 10 - .75) * c4) + 1, InOut: t => t === 0 ? 0 : t === 1 ? 1 : t < .5 ? -(Math.pow(2, 20 * t - 10) * Math.sin((20 * t - 11.125) * c5)) / 2 : (Math.pow(2, -20 * t + 10) * Math.sin((20 * t - 11.125) * c5)) / 2 + 1 };
const ease = (style, dir, t) => ((EASE[style] || EASE.Quad)[dir] || EASE.Quad.Out)(clamp(t, 0, 1));
function lerpValue(a, b, t) {
  if (typeof a === 'number') return lerp(a, b, t);
  if (a instanceof Vector3) return new Vector3(lerp(a.x, b.x, t), lerp(a.y, b.y, t), lerp(a.z, b.z, t));
  if (a instanceof Vector2) return new Vector2(lerp(a.x, b.x, t), lerp(a.y, b.y, t));
  if (a instanceof Color3) return new Color3(lerp(a.r, b.r, t), lerp(a.g, b.g, t), lerp(a.b, b.b, t));
  if (a instanceof UDim2) return new UDim2(...a.v.map((q, i) => lerp(q, b.v[i], t)));
  if (a instanceof UDim) return new UDim(lerp(a.s, b.s, t), lerp(a.o, b.o, t));
  if (a instanceof CFrame) return CFrame.methods.Lerp(a, b, t);
  if (a instanceof NumberRange) return new NumberRange(lerp(a.min, b.min, t), lerp(a.max, b.max, t));
  return t >= 1 ? b : a;
}

// =====================================================================  Instance
const SERVICE_NAMES = ['Workspace', 'Players', 'Lighting', 'ReplicatedStorage', 'ServerStorage', 'StarterGui', 'StarterPack', 'ReplicatedFirst', 'SoundService', 'Debris', 'RunService', 'UserInputService', 'TweenService', 'HttpService', 'CollectionService', 'ContextActionService', 'TextService', 'GuiService', 'MarketplaceService', 'Teams'];
const RT_CLASSES = {          // klasser som bara finns när spelet körs (inte i Studio)
  Humanoid: { WalkSpeed: 16, JumpPower: 50, JumpHeight: 7.2, Health: 100, MaxHealth: 100, HipHeight: 2, Sit: false, Jump: false, AutoRotate: true, PlatformStand: false, DisplayName: '' },
  StringValue: { Value: '' }, NumberValue: { Value: 0 }, IntValue: { Value: 0 }, BoolValue: { Value: false }, ObjectValue: { Value: null }, Color3Value: { Value: '#000000' }, Vector3Value: { Value: [0, 0, 0] },
  BindableEvent: {}, BindableFunction: {}, RemoteEvent: {}, RemoteFunction: {}, Configuration: {}, Attachment: { Position: [0, 0, 0] },
  ClickDetector: { MaxActivationDistance: 32 }, Sound: { SoundId: '', Volume: 0.5, Looped: false, Playing: false, PlaybackSpeed: 1, TimePosition: 0 },
  Camera: { FieldOfView: 70 }, Tool: {}, Player: {}, Workspace: {}, DataModel: {}, PhysicsService: {},
};
const VALUE_CLASSES = new Set(['StringValue', 'NumberValue', 'IntValue', 'BoolValue', 'ObjectValue', 'Color3Value', 'Vector3Value']);
const IS_A = { BasePart: n => isPartCls(n.cls), GuiObject: n => isGuiObjectCls(n.cls), GuiBase2d: n => isGuiObjectCls(n.cls) || ['ScreenGui', 'SurfaceGui', 'BillboardGui'].includes(n.cls), LayerCollector: n => ['ScreenGui', 'SurfaceGui', 'BillboardGui'].includes(n.cls), PVInstance: n => isPartCls(n.cls) || n.cls === 'Model', GuiButton: n => n.cls === 'TextButton' || n.cls === 'ImageButton', ValueBase: n => VALUE_CLASSES.has(n.cls), LuaSourceContainer: n => n.cls === 'LocalScript' || n.cls === 'Script' || n.cls === 'ModuleScript', BaseScript: n => n.cls === 'LocalScript' || n.cls === 'Script', Instance: () => true, Model: n => n.cls === 'Model', Part: n => n.cls === 'Part' || n.cls === 'SpawnLocation', TriggerPart: n => n.cls === 'SpawnLocation', UIComponent: n => /^UI/.test(n.cls), UIGridStyleLayout: n => n.cls === 'UIListLayout' || n.cls === 'UIGridLayout', GuiLabel: n => n.cls === 'TextLabel' || n.cls === 'ImageLabel', Light: n => /Light$/.test(n.cls), ParticleEmitter: n => n.cls === 'ParticleEmitter', Script: () => false };
const isA = (n, c) => n.cls === c || (IS_A[c] ? IS_A[c](n) : false);
const inRtDef = (cls, k) => RT_CLASSES[cls] && (k in RT_CLASSES[cls]);
const fxCls = new Set(['ParticleEmitter', 'Fire', 'Smoke', 'Sparkles', 'Explosion', 'Beam', 'Trail', 'Highlight', 'PointLight', 'SpotLight', 'SurfaceLight']);
const DEFAULT_RT = k => (typeof RT_CLASSES[k] === 'object' ? JSON.parse(JSON.stringify(RT_CLASSES[k])) : {});

export function createRbx(ctx) {
  const cgNames = () => { try { return ctx.hooks.collisionGroupNames ? ctx.hooks.collisionGroupNames() : ['Default']; } catch (e) { return ['Default']; } };
  const host = { print: (t, kind) => log(t, kind), reportError: m => log(m, 'error'), currentThread: null, sched: null, rnd: Math.random, mainThread: null };
  const sched = new L.Scheduler(host); L.installBase(host);
  host.mainThread = new LuaThread(null, null); host.mainThread.status = 'running';
  const rbx = { sched, host };
  const map = ctx.map, GL = L.GLOBALS;
  setupEnums();
  let nextRt = 1e6;
  const logs = [];
  function log(text, kind = 'print') {
    logs.push({ text, kind, t: Date.now() }); if (logs.length > 400) logs.shift();
    (kind === 'error' ? console.error : kind === 'warn' ? console.warn : console.log)('[Lua] ' + text);
    if (rbx.onLog) rbx.onLog(text, kind);
  }
  rbx.logs = logs; rbx.log = log;

  // ---- noder & wrappers
  const mkNode = (cls, name, p, c = []) => ({ id: nextRt++, cls, name, p, c, rt: true });
  const dirty = { tree: false, gui: false, fx: false, parts: new Set() };
  rbx.dirty = dirty;
  function wrap(n) { if (!n) return undefined; return n.__w || (Object.defineProperty(n, '__w', { value: new RInst(n), enumerable: false }), n.__w); }
  const unwrap = v => { if (v instanceof RInst) return v.n; return null; };
  function setParentLink(n, par) { Object.defineProperty(n, '__par', { value: par, writable: true, configurable: true, enumerable: false }); }
  function linkTree(list, par) { for (const n of list) { setParentLink(n, par); linkTree(n.c, n); } }
  const isDesc = (anc, n) => { for (let p = n.__par; p; p = p.__par) if (p === anc) return true; return false; };

  // service-noder
  const gameN = mkNode('DataModel', 'Game', {});
  const services = {};
  const addService = (name, c = [], cls = name) => { const n = mkNode(cls, name, DEFAULT_RT(cls), c); services[name] = n; gameN.c.push(n); setParentLink(n, gameN); return n; };
  for (const k of ROOT_KEYS) map[k] = map[k] || [];
  const wsN = addService('Workspace', map.workspace), sgN = addService('StarterGui', map.startergui), sssN = addService('ServerScriptService', map.serverscriptservice);
  const ROOT_LISTS = { ReplicatedStorage: map.replicatedstorage, ServerStorage: map.serverstorage };
  for (const nm of ['Players', 'Lighting', 'ReplicatedStorage', 'ServerStorage', 'StarterPack', 'StarterPlayer', 'ReplicatedFirst', 'SoundService', 'Debris', 'RunService', 'UserInputService', 'TweenService', 'HttpService', 'CollectionService', 'ContextActionService', 'TextService', 'GuiService', 'MarketplaceService', 'Teams', 'DataStoreService', 'PhysicsService']) addService(nm, ROOT_LISTS[nm]);
  const rsN = services.ReplicatedStorage, ssN = services.ServerStorage;
  linkTree(map.workspace, wsN); linkTree(map.startergui, sgN); linkTree(map.serverscriptservice, sssN); linkTree(map.replicatedstorage, rsN); linkTree(map.serverstorage, ssN);

  // ---- server/klient-kontext: varje tråd vet om den kommer från ett Script (server) eller LocalScript (klient)
  const curCtx = () => (host.curTh && host.curTh.ctx) || 'client';
  const hiddenFromCtx = n => (n === sssN || n === ssN) && curCtx() !== 'server';      // klienten ser inte ServerScriptService/ServerStorage
  let joined = false;                                                                  // spelaren "ansluter" efter att serverskripten startat
  function later(fn) { const th = new LuaThread(null, null); th.gen = (function* () { fn(); return []; })(); th.started = true; sched.deferred.push([th, undefined]); }
  function cloneArg(v, d = 0) { if (d > 30) return undefined; if (v instanceof LuaTable) { const t = new LuaTable(); for (const k of v.keys()) t.set(k, cloneArg(v.get(k), d + 1)); return t; } return v; }
  const cloneArgs = a => a.map(x => cloneArg(x));
  function* callInCtx(fn, args, ctxName) {       // kör en callback (OnServerInvoke/OnClientInvoke) i rätt kontext och väntar på svaret
    let done = false, res;
    const th = new LuaThread(null, fn); th.ctx = ctxName; th.started = true; th.name = 'remote';
    th.gen = (function* () { res = yield* L.callv(fn, args); done = true; return res; })();
    sched.step(th, undefined);
    while (!done) { if (th.status === 'dead') return [undefined]; yield { k: 'wait', t: 0 }; }
    return Array.isArray(res) ? res : [res];
  }
  function fireCtx(sig, ctxName, ...args) { if (!sig) return; for (const c of sig.conns.slice()) if (c.connected && L.fnCtx(c.fn) === ctxName) { sched.spawn(c.fn, args, false, 'event'); if (c.once) c.disconnect(); } }
  services.Players.p.LocalPlayerName = 'Player';
  for (const nm of ['StarterPlayerScripts', 'StarterCharacterScripts']) { const k = mkNode('Folder', nm, {}); k.virtual = true; setParentLink(k, services.StarterPlayer); services.StarterPlayer.c.push(k); }
  const camN = mkNode('Camera', 'Camera', DEFAULT_RT('Camera')); setParentLink(camN, wsN);
  const lightingProps = { Brightness: 2, ClockTime: 14, FogEnd: 100000, FogStart: 0, FogColor: '#c0c0c0', Ambient: '#808080', OutdoorAmbient: '#808080', GlobalShadows: true, TimeOfDay: '14:00:00' };
  Object.assign(services.Lighting.p, lightingProps);

  function describeNode(n) { return `${n.cls} "${n.name}"`; }
  // ---------------- egenskaper <-> Lua-värden
  function toLua(def, v, cls, k) {
    switch (def.t) {
      case 'color': return Color3.fromHex(v);
      case 'vec3': return new Vector3(v[0], v[1], v[2]);
      case 'vec2': return (cls === 'ParticleEmitter' && (k === 'Lifetime' || k === 'Speed')) ? new NumberRange(v[0], v[1]) : new Vector2(v[0], v[1]);
      case 'udim2': return new UDim2(...v); case 'udim': return new UDim(v[0], v[1]);
      case 'enum': return typeof def.o[0] === 'number' ? v : enumItem(ENUM_OF_PROP[k] || k, v) || v;
      case 'ref': { if (!v) return undefined; const f = findById(v); return f ? wrap(f) : undefined; }
      default: return v;
    }
  }
  function fromLua(def, v, k) {
    const bad = want => { throw err(`Unable to assign property ${k}. ${want} expected, got ${typeofRbx(v)}`); };
    switch (def.t) {
      case 'num': case 'int': if (typeof v !== 'number') bad('number'); return v;
      case 'bool': if (typeof v !== 'boolean') bad('boolean'); return v;
      case 'str': case 'url': case 'code': if (typeof v !== 'string') { if (typeof v === 'number') return tostr(v); bad('string'); } return v;
      case 'color': if (!(v instanceof Color3)) bad('Color3'); return v.hex();
      case 'vec3': if (!(v instanceof Vector3)) bad('Vector3'); return [v.x, v.y, v.z];
      case 'vec2': if (v instanceof Vector2) return [v.x, v.y]; if (v instanceof NumberRange) return [v.min, v.max]; return bad('Vector2');
      case 'udim2': if (!(v instanceof UDim2)) bad('UDim2'); return v.v.slice();
      case 'udim': if (!(v instanceof UDim)) bad('UDim'); return [v.s, v.o];
      case 'enum': if (v instanceof EnumItem) return typeof def.o[0] === 'number' ? v.value : v.name; if (typeof v === 'string' || typeof v === 'number') return v; return bad('EnumItem');
      case 'ref': if (v === undefined) return 0; if (!(v instanceof RInst)) bad('Instance'); return v.n.id;
    }
    return v;
  }
  function findById(id) { let r = null; const go = list => { for (const n of list) { if (n.id === id) { r = n; return; } go(n.c); if (r) return; } }; for (const k of ROOT_KEYS) { if (!r) go(map[k]); } if (!r && charNode) go([charNode]); return r; }
  const propDef = (n, k) => { if (n.rt) { const d = RT_CLASSES[n.cls]; return d && (k in d) ? rtDef(n.cls, k) : null; } const P = classProps(n.cls); return P ? P[k] : null; };
  const rtDefCache = {};
  function rtDef(cls, k) {
    const key = cls + '.' + k; if (rtDefCache[key]) return rtDefCache[key];
    const d = RT_CLASSES[cls][k]; let t = typeof d === 'number' ? 'num' : typeof d === 'boolean' ? 'bool' : typeof d === 'string' ? (/^#[0-9a-f]{6}$/i.test(d) ? 'color' : 'str') : Array.isArray(d) ? 'vec3' : 'ref';
    if (cls === 'ObjectValue') t = 'ref';
    return (rtDefCache[key] = { t, d });
  }
  // generiska get/set för alla noder (används av Lua, Tween och interna hooks)
  function getProp(n, k) {
    if (k === 'Name') return n.name; if (k === 'ClassName') return n.cls; if (k === 'Parent') return wrap(n.__par);
    if (n.cls === 'Humanoid') { const h = humanoidGet(n, k); if (h !== NOPROP) return h; }
    if (isPartCls(n.cls)) { const sp = partGet(n, k); if (sp !== NOPROP) return sp; }
    if (n.cls === 'Camera') { const c = cameraGet(n, k); if (c !== NOPROP) return c; }
    if (n.cls === 'Workspace') { if (k === 'Gravity') return ctx.P.gravity; if (k === 'CurrentCamera') return wrap(camN); if (k === 'Terrain') { const t = n.c.find(x => x.cls === 'Terrain'); return t ? wrap(t) : undefined; } if (k === 'DistributedGameTime') return sched.time; }
    if (n.cls === 'Lighting' && k in lightingProps) return typeof lightingProps[k] === 'string' && lightingProps[k][0] === '#' ? Color3.fromHex(n.p[k]) : n.p[k];
    if (n.cls === 'Model' || n.cls === 'Folder') { const m = modelGet(n, k); if (m !== NOPROP) return m; }
    if (isGuiObjectCls(n.cls)) { const g = guiGet(n, k); if (g !== NOPROP) return g; }
    if (n.cls === 'UserInputService') { const u = { MouseEnabled: true, KeyboardEnabled: true, TouchEnabled: 'ontouchstart' in window, GamepadEnabled: false, MouseIconEnabled: true, ModalEnabled: false }; if (k in u) return u[k]; if (k === 'MouseBehavior') return enumItem('MouseBehavior', document.pointerLockElement ? 'LockCenter' : 'Default'); if (k === 'MouseDeltaSensitivity') return 1; }
    if ((n.cls === 'RemoteFunction' && (k === 'OnServerInvoke' || k === 'OnClientInvoke')) || (n.cls === 'BindableFunction' && k === 'OnInvoke')) return n.cbs && n.cbs[k];
    if (n.cls === 'HttpService' && k === 'HttpEnabled') return httpEnabled();
    if (n.cls === 'Players') { if (k === 'LocalPlayer') return curCtx() === 'server' ? undefined : wrap(playerNode); if (k === 'MaxPlayers') return (window.GAME_CONFIG && window.GAME_CONFIG.maxPlayers) || 20; if (k === 'NumPlayers') return 1 + (ctx.hooks.playersCount ? ctx.hooks.playersCount() : 0); }
    if (n.cls === 'StarterPlayer') { if (k === 'EnableMouseLockOption') return ctx.hooks.devShiftLock ? ctx.hooks.devShiftLock() : true; }
    if (n.cls === 'Player') { const pl = playerGet(n, k); if (pl !== NOPROP) return pl; }
    if (n.cls === 'Sound' && k === 'Playing') return !!n.audio && !n.audio.paused;
    if (n.cls === 'Tool') return NOPROP;
    const d = propDef(n, k);
    if (d) { let v = n.p[k]; if (VALUE_CLASSES.has(n.cls) && k === 'Value') { if (n.cls === 'ObjectValue') return v ? wrap(findById(v)) : undefined; if (n.cls === 'Color3Value') return Color3.fromHex(v); if (n.cls === 'Vector3Value') return new Vector3(...v); return v; } return toLua(d, v, n.cls, k); }
    return NOPROP;
  }
  const NOPROP = Symbol('noprop');
  function setProp(n, k, v, internal) {
    if (k === 'Name') { n.name = tostr(v).slice(0, 100); fireChanged(n, 'Name'); return; }
    if (k === 'Parent') { setParent(n, v === undefined ? null : unwrapChecked(v)); return; }
    if ((n.cls === 'RemoteFunction' && (k === 'OnServerInvoke' || k === 'OnClientInvoke')) || (n.cls === 'BindableFunction' && k === 'OnInvoke')) { (n.cbs = n.cbs || {})[k] = v; return; }
    let handled = NOPROP;
    if (n.cls === 'Humanoid') handled = humanoidSet(n, k, v);
    else if (isPartCls(n.cls)) handled = partSet(n, k, v);
    else if (n.cls === 'Camera') handled = cameraSet(n, k, v);
    else if (n.cls === 'Workspace') { if (k === 'Gravity') { ctx.P.gravity = Math.max(1, num(v, 1, 'Gravity')); return; } }   // 196.2 = Roblox
    else if (n.cls === 'StarterPlayer' && k === 'EnableMouseLockOption') { if (ctx.hooks.setDevShiftLock) ctx.hooks.setDevShiftLock(!!v); return; }
    else if (n.cls === 'Lighting' && k in lightingProps) { n.p[k] = typeof lightingProps[k] === 'string' && lightingProps[k][0] === '#' ? v.hex() : v; ctx.hooks.lighting && ctx.hooks.lighting(n.p); fireChanged(n, k); return; }
    else if (isGuiObjectCls(n.cls)) handled = guiSet(n, k, v);
    else if (n.cls === 'Sound') handled = soundSet(n, k, v);
    if (handled !== NOPROP) return;
    const d = propDef(n, k);
    if (!d) throw err(`${k} is not a valid member of ${describeNode(n)}`);
    let val;
    if (VALUE_CLASSES.has(n.cls) && k === 'Value') {
      if (n.cls === 'ObjectValue') val = v === undefined ? 0 : v.n.id; else if (n.cls === 'Color3Value') val = v.hex(); else if (n.cls === 'Vector3Value') val = [v.x, v.y, v.z]; else val = v;
    } else if (n.cls === 'UIGradient' && (k === 'Color' || k === 'Transparency')) return;
    else { val = fromLua(d, v, k); if (!n.rt) val = cleanProp(d, val); }
    if (JSON.stringify(n.p[k]) === JSON.stringify(val)) return;
    n.p[k] = val; propChanged(n, k);
  }
  const unwrapChecked = v => { const n = unwrap(v); if (!n) throw err(`Unable to assign property Parent. Instance expected, got ${typeofRbx(v)}`); return n; };
  function propChanged(n, k) {
    if (isPartCls(n.cls)) { ctx.hooks.partChanged(n); if (k === 'Position' && n === hrpNode) { } }
    else if (n.cls === 'Terrain') { /* ändras ej live */ }
    else if (fxCls.has(n.cls)) dirty.fx = true;
    else if (SCHEMA.classes[n.cls] && SCHEMA.classes[n.cls].cat === 'Interface (GUI)') { if (!restyleGui(n)) dirty.gui = true; if (n.cls === 'SurfaceGui' || n.cls === 'BillboardGui') { } }
    if (VALUE_CLASSES.has(n.cls) && k === 'Value') { const w = n.__w; if (w) { const s = w.sigs.get('Changed'); if (s) s.fire(getProp(n, 'Value')); } }
    fireChanged(n, k);
  }
  function fireChanged(n, k) { const w = n.__w; if (!w) return; const s = w.sigs.get('Changed'); if (s && !VALUE_CLASSES.has(n.cls)) s.fire(k); const ps = w.psigs && w.psigs.get(k); if (ps) ps.fire(); }

  // ---- delar
  function partGet(n, k) {
    if (n.cls === 'Seat') { if (k === 'Occupant') return ctx.hooks.seatNode() === n ? wrap(humNode) : undefined; if (k === 'Disabled') return !!n.p.Disabled; }
    switch (k) {
      case 'CFrame': return partCFrame(n);
      case 'Orientation': case 'Rotation': return new Vector3(0, n.cls === 'WedgePart' || n.cls === 'CornerWedgePart' ? n.p.Orientation : 0, 0);
      case 'Velocity': case 'AssemblyLinearVelocity': case 'AssemblyAngularVelocity': case 'RotVelocity': return new Vector3();
      case 'Mass': return n.p.Size[0] * n.p.Size[1] * n.p.Size[2]; case 'Reflectance': return 0;
      case 'BrickColor': return NOPROP; case 'Locked': case 'Massless': return false; case 'CanQuery': return true;
      case 'Position': return new Vector3(...n.p.Position);
      case 'Size': return new Vector3(...n.p.Size);
      case 'ClassName': return n.cls;
    }
    return NOPROP;
  }
  function partCFrame(n) { const yaw = (n.cls === 'WedgePart' || n.cls === 'CornerWedgePart' ? n.p.Orientation : 0) * Math.PI / 180; return new CFrame([...n.p.Position], RY(yaw)); }
  function partSet(n, k, v) {
    switch (k) {
      case 'CFrame': if (!(v instanceof CFrame)) throw err(`Unable to assign property CFrame. CFrame expected, got ${typeofRbx(v)}`); setPos(n, v.p); if (n.cls === 'WedgePart' || n.cls === 'CornerWedgePart') { n.p.Orientation = ((Math.round(yawOf(v) / 90) % 4) + 4) % 4 * 90; ctx.hooks.partChanged(n); } fireChanged(n, 'CFrame'); fireChanged(n, 'Position'); return;
      case 'Position': if (!(v instanceof Vector3)) throw err(`Unable to assign property Position. Vector3 expected, got ${typeofRbx(v)}`); setPos(n, [v.x, v.y, v.z]); fireChanged(n, 'Position'); fireChanged(n, 'CFrame'); return;
      case 'Orientation': case 'Rotation': if (n.cls === 'WedgePart' || n.cls === 'CornerWedgePart') { const y = v instanceof Vector3 ? v.y : 0; n.p.Orientation = ((Math.round(y / 90) % 4) + 4) % 4 * 90; ctx.hooks.partChanged(n); } return;
      case 'Velocity': case 'AssemblyLinearVelocity': case 'AssemblyAngularVelocity': case 'RotVelocity': case 'Reflectance': case 'Locked': case 'Massless': case 'CanQuery': case 'BrickColor': return;
    }
    return NOPROP;
  }
  function setPos(n, p) {
    if (n === hrpNode) { ctx.hooks.teleport(p[0], p[1] - hrpOffset(), p[2]); return; }
    for (let i = 0; i < 3; i++) if (!Number.isFinite(p[i])) throw err('Invalid position');
    n.p.Position = [r3(clamp(p[0], -2000, 2000)), r3(clamp(p[1], -2000, 2000)), r3(clamp(p[2], -2000, 2000))]; ctx.hooks.partChanged(n);
  }
  const hrpOffset = () => 3;
  function modelGet(n, k) {
    if (k === 'PrimaryPart') return undefined; if (k === 'WorldPivot') return NOPROP;
    return NOPROP;
  }
  function modelParts(n, out = []) { if (isPartCls(n.cls)) out.push(n); for (const c of n.c) modelParts(c, out); return out; }
  function pivotOf(n) { if (isPartCls(n.cls)) return n.p.Position.slice(); const ps = modelParts(n); if (!ps.length) return [0, 0, 0]; const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9]; for (const p of ps) for (let i = 0; i < 3; i++) { mn[i] = Math.min(mn[i], p.p.Position[i] - p.p.Size[i] / 2); mx[i] = Math.max(mx[i], p.p.Position[i] + p.p.Size[i] / 2); } return [0, 1, 2].map(i => (mn[i] + mx[i]) / 2); }
  function pivotTo(n, p) { const o = pivotOf(n), d = [p[0] - o[0], p[1] - o[1], p[2] - o[2]]; for (const q of modelParts(n)) setPos(q, [q.p.Position[0] + d[0], q.p.Position[1] + d[1], q.p.Position[2] + d[2]]); }
  // ---- GUI
  function guiGet(n, k) {
    const el = guiElement(n.id);
    switch (k) {
      case 'AbsoluteSize': { if (!el) return new Vector2(); const r = el.getBoundingClientRect(); return new Vector2(r.width, r.height); }
      case 'AbsolutePosition': { if (!el) return new Vector2(); const r = el.getBoundingClientRect(); return new Vector2(r.left, r.top); }
      case 'TextBounds': { if (!el) return new Vector2(); const s = el.querySelector(':scope > [data-c=text]'); if (!s) return new Vector2(); return new Vector2(s.scrollWidth, s.scrollHeight); }
      case 'Text': if (n.cls === 'TextBox') { const inp = el && el.querySelector(':scope > input,:scope > textarea'); if (inp) return inp.value; } return NOPROP;
      case 'CanvasPosition': if (n.cls === 'ScrollingFrame') return el ? new Vector2(el.scrollLeft, el.scrollTop) : new Vector2(...n.p.CanvasPosition); return NOPROP;
      case 'IsFocused': return !!el && el.contains(document.activeElement) && document.activeElement !== document.body;
      case 'Draggable': case 'Selectable': case 'AutomaticSize': return NOPROP;
    }
    return NOPROP;
  }
  function guiSet(n, k, v) {
    if (k === 'Draggable' || k === 'Selectable' || k === 'AutomaticSize' || k === 'AutoLocalize') return;
    if (k === 'CanvasPosition' && n.cls === 'ScrollingFrame' && v instanceof Vector2) { n.p.CanvasPosition = [v.x, v.y]; const el = guiElement(n.id); if (el) { el.scrollLeft = v.x; el.scrollTop = v.y; } return; }
    return NOPROP;
  }
  function soundSet(n, k, v) { if (k === 'Playing') { if (v) soundPlay(n); else soundPause(n); return; } if (k === 'TimePosition') { if (n.audio) n.audio.currentTime = v; return; } return NOPROP; }
  function soundPlay(n) { if (window.__sound) { n.__script = true; window.__sound.play(n); return; } const src = MK.assetSrc(n.p.SoundId); if (!src) return; if (!n.audio || n.audio.__src !== src) { n.audio = new Audio(src); n.audio.__src = src; n.audio.crossOrigin = 'anonymous'; n.audio.addEventListener('ended', () => { const s = n.__w && n.__w.sigs.get('Ended'); if (s) s.fire(); }); } n.audio.volume = clamp(n.p.Volume, 0, 1); n.audio.loop = n.p.Looped; n.audio.playbackRate = clamp(n.p.PlaybackSpeed, .1, 4); n.audio.play().catch(() => { }); }
  function soundPause(n) { if (n.audio) n.audio.pause(); }

  // ---- Humanoid / Player / Camera
  const hum = { speed: 16, jump: 50, health: 100, max: 100 };
  function humanoidGet(n, k) {
    if (n !== humNode) return NOPROP;
    switch (k) {
      case 'DisplayName': return n.p.DisplayName || (ctx.identity.name || 'Player ' + ctx.identity.num); case 'AutoRotate': case 'PlatformStand': case 'HipHeight': return n.p[k];
      case 'WalkSpeed': return ctx.P.walkSpeed; case 'JumpPower': return ctx.P.jumpPower; case 'JumpHeight': return (ctx.P.jumpPower * ctx.P.jumpPower) / (2 * ctx.P.gravity);
      case 'Health': return n.p.Health; case 'MaxHealth': return n.p.MaxHealth; case 'Sit': return !!ctx.hooks.seatNode(); case 'SeatPart': { const s = ctx.hooks.seatNode(); return s ? wrap(s) : undefined; }
      case 'MoveDirection': { const b = ctx.body; const m = Math.hypot(b.vx, b.vz) || 1; return b.speed > 0.1 ? new Vector3(b.vx / m, 0, b.vz / m) : new Vector3(); }
      case 'FloorMaterial': return enumItem('Material', 'Plastic'); case 'RigType': return 'R15'; case 'Jump': return false;
    }
    return NOPROP;
  }
  function humanoidSet(n, k, v) {
    if (n !== humNode) return NOPROP;
    const H = ctx.hum;
    switch (k) {
      case 'WalkSpeed': H.setProp(k, clamp(num(v, 1, k), 0, 500)); return;
      case 'JumpPower': H.setProp(k, clamp(num(v, 1, k), 0, 1000)); return;
      case 'Health': H.setHealth(num(v, 1, k)); return;
      case 'MaxHealth': H.setProp(k, num(v, 1, k)); return;
      case 'HipHeight': H.setProp(k, clamp(num(v, 1, k), 0, 50)); return;
      case 'AutoRotate': case 'PlatformStand': case 'Sit': H.setProp(k, !!v); if (k === 'Sit' && !v) ctx.hooks.unseat(); return;
      case 'DisplayName': H.setProp(k, String(v).slice(0, 40)); return;
    }
    switch (k) {
      case 'WalkSpeed': ctx.P.walkSpeed = clamp(num(v, 1, 'WalkSpeed'), 0, 500); return;
      case 'JumpPower': ctx.P.jumpPower = clamp(num(v, 1, 'JumpPower'), 0, 1000); H.p.JumpPower = ctx.P.jumpPower; return;
      case 'JumpHeight': ctx.P.jumpPower = Math.sqrt(2 * ctx.P.gravity * clamp(num(v, 1, 'JumpHeight'), 0, 500)); H.p.JumpPower = ctx.P.jumpPower; return;
      case 'Health': { const h = clamp(num(v, 1, 'Health'), 0, n.p.MaxHealth); const old = n.p.Health; n.p.Health = h; if (h !== old) { const s = n.__w && n.__w.sigs.get('HealthChanged'); if (s) s.fire(h); } if (h <= 0 && old > 0) die(); return; }
      case 'MaxHealth': n.p.MaxHealth = Math.max(1, num(v, 1, 'MaxHealth')); return;
      case 'Sit': if (!v) ctx.hooks.unseat(); return;
      case 'Jump': if (v) ctx.hooks.jump(); return;
      case 'HipHeight': case 'AutoRotate': case 'PlatformStand': case 'DisplayName': return;
    }
    return NOPROP;
  }
  function respawn() { ctx.hooks.respawnNow(); }   // Player:LoadCharacter()
  const sigFire = (node, name, ...a) => { const sg = node.__w && node.__w.sigs.get(name); if (sg) sg.fire(...a); };
  // Händelser från humanoid.js -> Roblox-signaler
  rbx.humEvent = (name, a, b) => {
    switch (name) {
      case 'HealthChanged': sigFire(humNode, 'HealthChanged', a); fireChanged(humNode, 'Health'); break;
      case 'StateChanged': sigFire(humNode, 'StateChanged', enumItem('HumanoidStateType', a), enumItem('HumanoidStateType', b)); break;
      case 'Died': sigFire(humNode, 'Died'); break;
      case 'Running': case 'Jumping': case 'FreeFalling': case 'Swimming': case 'Climbing': case 'GettingUp': case 'FallingDown': sigFire(humNode, name, a); break;
    }
  };
  rbx.respawned = () => { sigFire(playerNode, 'CharacterAdded', wrap(charNode)); };
  function playerGet(n, k) {
    switch (k) {
      case 'Name': return n.name; case 'DisplayName': return n.name; case 'UserId': return ctx.identity.uid || ctx.identity.num; case 'Character': return wrap(charNode); case 'PlayerGui': return wrap(sgN); case 'Backpack': return wrap(mkNode('Folder', 'Backpack', {}));
      case 'AccountAge': return 365; case 'Team': return undefined; case 'Neutral': return true; case 'TeamColor': return NOPROP; case 'CameraMode': return NOPROP;
    }
    return NOPROP;
  }
  const camState = { type: 'Custom', cf: null };
  function cameraGet(n, k) {
    const c = ctx.cameraInfo();
    switch (k) {
      case 'FieldOfView': return c.fov; case 'ViewportSize': return new Vector2(innerWidth, innerHeight);
      case 'CFrame': { if (camState.type === 'Scriptable' && camState.cf) return camState.cf; const cp = Math.cos(c.pitch), f = [cp * Math.sin(c.yaw), Math.sin(c.pitch), cp * Math.cos(c.yaw)]; return cfLookAt(c.pos, [c.pos[0] + f[0], c.pos[1] + f[1], c.pos[2] + f[2]]); }
      case 'Focus': return NOPROP; case 'CameraType': return enumItem('CameraType', camState.type); case 'CameraSubject': return humNode ? wrap(humNode) : undefined;
    }
    return NOPROP;
  }
  function cameraSet(n, k, v) {
    if (k === 'FieldOfView') { ctx.hooks.fov(clamp(num(v, 1, 'FieldOfView'), 1, 120)); return; }
    if (k === 'CameraType' || k === 'CFrame' || k === 'CameraSubject' || k === 'Focus') { if (k === 'CFrame') { camState.cf = v; if (camState.type === 'Scriptable') ctx.hooks.cameraCF && ctx.hooks.cameraCF(v); } if (k === 'CameraType') { camState.type = v && v.name || String(v); ctx.hooks.cameraCF && ctx.hooks.cameraCF(camState.type === 'Scriptable' ? camState.cf : null); } return; }
    return NOPROP;
  }

  // ---- karaktär (virtuella noder som följer fysikkroppen)
  const playerNode = mkNode('Player', (ctx.identity.name || 'Player ' + ctx.identity.num), {}); setParentLink(playerNode, services.Players); services.Players.c.push(playerNode);
  services.Players.p.LocalPlayerName = playerNode.name;
  const charNode = mkNode('Model', playerNode.name, {});
  const hrpNode = mkNode('Part', 'HumanoidRootPart', { Position: [0, 3, 0], Size: [2, 2, 1], Color: '#a3a2a5', Transparency: 1, Material: 'Plastic', Anchored: false, CanCollide: false, CanTouch: true, Shape: 'Block' });
  const headNode = mkNode('Part', 'Head', { Position: [0, 4.5, 0], Size: [2, 1, 1], Color: '#f5cd30', Transparency: 0, Material: 'Plastic', Anchored: false, CanCollide: false, CanTouch: true, Shape: 'Block' });
  const humNode = mkNode('Humanoid', 'Humanoid', DEFAULT_RT('Humanoid'));
  Object.assign(ctx.hum.p, { Jump: false, JumpHeight: 7.2 }); humNode.p = ctx.hum.p;
  const limb = (name, color, size) => { const n = mkNode('Part', name, { Position: [0, 0, 0], Size: size, Color: color, Transparency: 0, Material: 'Plastic', Anchored: false, CanCollide: false, CanTouch: true, Shape: 'Block' }); n.virtual = true; return n; };
  const torsoNode = limb('Torso', '#0d69ac', [2, 2, 1]), laNode = limb('Left Arm', '#f5cd30', [1, 2, 1]), raNode = limb('Right Arm', '#f5cd30', [1, 2, 1]), llNode = limb('Left Leg', '#a2c429', [1, 2, 1]), rlNode = limb('Right Leg', '#a2c429', [1, 2, 1]);
  const faceNode = mkNode('Decal', 'face', { Texture: 'rbxasset://textures/face.png', Face: 'Front' }); faceNode.virtual = true; faceNode.__par = headNode; headNode.c.push(faceNode);
  const LIMBS = [[torsoNode, 0, 3], [laNode, -1.5, 3], [raNode, 1.5, 3], [llNode, -0.5, 1], [rlNode, 0.5, 1]];
  charNode.c.push(headNode, torsoNode, laNode, raNode, llNode, rlNode, hrpNode, humNode); for (const c of charNode.c) setParentLink(c, charNode); setParentLink(charNode, wsN);
  for (const c of [hrpNode, headNode, torsoNode, laNode, raNode, llNode, rlNode]) MK.decorate(c);   // x/y/z/sx-alias: fx-motorns live() laeser laege/stoerlek live (Trail/Beam/particles pa karaktaeren)
  hrpNode.virtual = headNode.virtual = true;
  rbx.charNode = charNode;
  // Optimerat: atervanvander 7 persistenta position-arrayer istaellet foer att allokera 7 nya per frame
  // (Lua laeser alltid en kopia via new Vector3(...), sa inga externe referenser haengs upp i arrayerna).
  const _charPos = [[hrpNode, 0, 3], [headNode, 0, 4.5], ...LIMBS].map(([n, dx, dy]) => ({ n, dx, dy, arr: n.p.Position }));
  function syncChar() {
    const b = ctx.body;
    for (const e of _charPos) { const a = e.arr; a[0] = b.x + e.dx; a[1] = b.y + e.dy; a[2] = b.z; e.n.p.Position = a; }
  }

  // ---- träd: skapa, föräldra, förstör
  function setParent(n, par) {
    if (n.virtual || n === gameN || n.cls === 'DataModel' || services[n.name] === n) throw err('The Parent property of ' + n.name + ' is locked');
    if (par === n || (par && isDesc(n, par))) throw err(`Attempt to set ${n.name} as its own descendant`);
    const old = n.__par; if (old === par) return;
    if (old) { const i = old.c.indexOf(n); if (i >= 0) old.c.splice(i, 1); }
    setParentLink(n, par);
    if (par) { par.c.push(n); }
    treeChanged(n, old, par);
    if (old && old.__w) { const s = old.__w.sigs.get('ChildRemoved'); if (s) s.fire(wrap(n)); }
    if (par && par.__w) { const s = par.__w.sigs.get('ChildAdded'); if (s) s.fire(wrap(n)); }
    for (let a = par; a; a = a.__par) if (a.__w) { const s = a.__w.sigs.get('DescendantAdded'); if (s) s.fire(wrap(n)); }
    const as = n.__w && n.__w.sigs.get('AncestryChanged'); if (as) as.fire(wrap(n), par ? wrap(par) : undefined);
  }
  function treeChanged(n, oldP, newP) {
    touchCache = touchActive = null;
    const cats = new Set(); (function go(x) { const c = SCHEMA.classes[x.cls]; cats.add(x.cls); if (c) cats.add(c.cat); for (const k of x.c) go(k); })(n);
    const inRoot = (p, r) => { for (let a = p; a; a = a.__par) if (a === r) return true; return false; };
    const touchesWs = inRoot(oldP, wsN) || inRoot(newP, wsN), touchesSg = inRoot(oldP, sgN) || inRoot(newP, sgN);
    if (touchesWs) { dirty.tree = true; if ([...cats].some(c => fxCls.has(c))) dirty.fx = true; if (cats.has('Interface (GUI)')) dirty.gui = true; }
    if (touchesSg || (cats.has('Interface (GUI)'))) dirty.gui = true;
    if ((cats.has('LocalScript') || cats.has('Script')) && newP && !n.started) startScriptsIn([n]);
  }
  function destroyNode(n) {
    if (n.virtual || services[n.name] === n) throw err('Cannot destroy ' + n.name);
    for (const c of n.c.slice()) destroyNode(c);
    const s = n.__w && n.__w.sigs.get('Destroying'); if (s) s.fire();
    if (n.__par) { const old = n.__par; const i = old.c.indexOf(n); if (i >= 0) old.c.splice(i, 1); setParentLink(n, null); treeChanged(n, old, null); if (old.__w) { const cs = old.__w.sigs.get('ChildRemoved'); if (cs) cs.fire(wrap(n)); } }
    touchCache = touchActive = null;
    n.destroyed = true; if (n.audio) n.audio.pause();
    if (n.__w) { for (const sig of n.__w.sigs.values()) { sig.conns.length = 0; sig.waiters.length = 0; } }
    if ((n.cls === 'LocalScript' || n.cls === 'Script') && n.threads) for (const t of n.threads) t.status = 'dead';
  }
  let nodeId = 5e5;
  function cloneNode(n) {
    const c = { id: nextRt++, cls: n.cls, name: n.name, p: JSON.parse(JSON.stringify(n.p)), c: n.c.map(cloneNode), rt: n.rt };
    for (const k of c.c) setParentLink(k, c); if (!n.rt) MK.decorate(c);
    return c;
  }
  function newInstance(cls, parent) {
    let n;
    if (SCHEMA.classes[cls]) { n = MK.newInstance(cls, nextRt++); }
    else if (RT_CLASSES[cls] && !['Workspace', 'DataModel', 'Player', 'Camera'].includes(cls)) n = mkNode(cls, cls, DEFAULT_RT(cls));
    else throw err(`Unable to create an Instance of type "${cls}"`);
    setParentLink(n, null);
    if (isPartCls(cls) || fxCls.has(cls)) { /* värden redan från schema */ }
    if (parent) setParent(n, unwrapChecked(parent));
    return wrap(n);
  }

  // ---- RInst: Lua-synlig instans
  const EVENTS = {
    BasePart: ['Touched', 'TouchEnded'], GuiButton: ['Activated', 'MouseButton1Click', 'MouseButton1Down', 'MouseButton1Up', 'MouseButton2Click'],
    GuiObject: ['MouseEnter', 'MouseLeave', 'MouseMoved', 'InputBegan', 'InputEnded'], TextBox: ['FocusLost', 'Focused'],
    Humanoid: ['Died', 'Seated', 'Jumping', 'HealthChanged', 'Running', 'StateChanged', 'FreeFalling', 'Swimming', 'Climbing', 'GettingUp', 'FallingDown'], ClickDetector: ['MouseClick', 'MouseHoverEnter', 'MouseHoverLeave'], Sound: ['Ended', 'Played'],
    Player: ['CharacterAdded', 'CharacterRemoving'], Players: ['PlayerAdded', 'PlayerRemoving'], BindableEvent: ['Event'], RemoteEvent: ['OnClientEvent', 'OnServerEvent'],
    RunService: ['Heartbeat', 'RenderStepped', 'Stepped', 'PreRender', 'PostSimulation', 'PreSimulation'], UserInputService: ['InputBegan', 'InputEnded', 'InputChanged', 'TextBoxFocused', 'TextBoxFocusReleased'],
    Instance: ['ChildAdded', 'ChildRemoved', 'DescendantAdded', 'DescendantRemoving', 'Destroying', 'AncestryChanged', 'Changed'], DataModel: ['Loaded'],
    Mouse: ['Button1Down', 'Button1Up', 'Button2Down', 'Button2Up', 'Move', 'WheelForward', 'WheelBackward'],
  };
  const hasEvent = (n, k) => {
    if (EVENTS.Instance.includes(k)) return true;
    for (const c of Object.keys(EVENTS)) if (c !== 'Instance' && EVENTS[c].includes(k) && (n.cls === c || isA(n, c))) return true;
    if (n.cls === 'DataModel' && k === 'Loaded') return true; return false;
  };
  class RInst extends RData {
    constructor(n) { super(); this.n = n; this.sigs = new Map(); this.psigs = null; }
    get ltypeof() { return 'Instance'; }
    ltostr() { return this.n.name; }
    sig(k) { let s = this.sigs.get(k); if (!s) { s = new Signal(rbx, k); this.sigs.set(k, s); if (k === 'Touched' || k === 'TouchEnded') { this.n._tsig = true; touchSigDirty = true; } } return s; }
    lget(k) {
      const n = this.n;
      if (n.destroyed && k !== 'Name' && k !== 'ClassName' && k !== 'Parent') { /* tillåt läsning */ }
      if (n.cls === 'RemoteEvent') { if (k === 'OnServerEvent' && curCtx() !== 'server') throw err('OnServerEvent can only be accessed from the server'); if (k === 'OnClientEvent' && curCtx() === 'server') throw err('OnClientEvent can only be accessed from the client'); }
      const m = METHODS[k]; if (m && !(k in {}) && isMethodFor(n, k)) return m;
      if (hasEvent(n, k)) { if (k === 'Event' && n.cls === 'BindableEvent') return this.sig('Event'); return this.sig(k); }
      const v = getProp(n, k); if (v !== NOPROP) return v;
      if (n.cls === 'DataModel' || n === gameN) { const s = services[k]; if (s) return wrap(s); }
      if (!hiddenFromCtx(n)) for (const c of kids(n)) if (c.name === k) return wrap(c);
      if (n.cls === 'Workspace' && n.p.__none) return undefined;
      if (n.cls === 'Workspace' && k === charNode.name) return wrap(charNode);
      throw err(`${k} is not a valid member of ${describeNode(n)}`);
    }
    lset(k, v) { setProp(this.n, k, v); }
    leq(o) { return o === this; }
  }
  const fullName = n => { const o = []; for (let a = n; a && a !== gameN; a = a.__par) o.unshift(a.name); return o.join('.'); };
  const kids = n => (hiddenFromCtx(n) ? [] : n.cls === 'Workspace' ? [...n.c, charNode] : n.cls === 'Player' ? [sgN, ...n.c] : n.c);
  const descendants = (n, out = []) => { for (const c of kids(n)) { out.push(c); descendants(c, out); } return out; };
  const findChild = (n, name, rec) => { if (n.cls === 'Player' && name === 'PlayerGui') return sgN; for (const c of kids(n)) if (c.name === name) return c; if (rec) for (const c of kids(n)) { const r = findChild(c, name, true); if (r) return r; } return null; };
  function* waitForChild(self, name, timeout) {
    const n = self.n; let t = 0; const lim = timeout === undefined ? 5 : timeout;
    while (true) { const c = findChild(n, name, false); if (c) return wrap(c); if (timeout !== undefined && t >= lim) return undefined; if (timeout === undefined && t >= 5 && !self.warned) { self.warned = true; log(`Infinite yield possible on '${fullName(n)}:WaitForChild("${name}")'`, 'warn'); } const dt = yield { k: 'wait', t: 0 }; t += (dt && dt[0]) || 0.016; }
  }
  const METHODS = {
    GetChildren: self => LuaTable.from(kids(self.n).map(wrap)), GetDescendants: self => LuaTable.from(descendants(self.n).map(wrap)),
    FindFirstChild: (self, name, rec) => wrap(findChild(self.n, L.argStr(name, 1, 'FindFirstChild'), rec)),
    FindFirstChildOfClass: (self, cls) => wrap(kids(self.n).find(c => c.cls === cls)),
    FindFirstChildWhichIsA: (self, cls, rec) => { const go = n => { for (const c of kids(n)) { if (isA(c, cls)) return c; } if (rec) for (const c of kids(n)) { const r = go(c); if (r) return r; } return null; }; return wrap(go(self.n)); },
    FindFirstAncestor: (self, name) => { for (let a = self.n.__par; a; a = a.__par) if (a.name === name) return wrap(a); }, FindFirstAncestorOfClass: (self, cls) => { for (let a = self.n.__par; a; a = a.__par) if (a.cls === cls) return wrap(a); },
    FindFirstAncestorWhichIsA: (self, cls) => { for (let a = self.n.__par; a; a = a.__par) if (isA(a, cls)) return wrap(a); },
    GetService: (self, name) => { const s = services[name]; if (!s) throw err(`'${name}' is not a valid Service name`); return wrap(s); },
    IsA: (self, cls) => isA(self.n, cls), IsDescendantOf: (self, o) => !!o && isDesc(o.n, self.n), IsAncestorOf: (self, o) => isDesc(self.n, o.n), GetFullName: self => fullName(self.n),
    Destroy: self => { destroyNode(self.n); }, Remove: self => { destroyNode(self.n); }, ClearAllChildren: self => { for (const c of self.n.c.slice()) destroyNode(c); },
    Clone: self => { const c = cloneNode(self.n); setParentLink(c, null); return wrap(c); },
    SetAttribute: (self, k, v) => { (self.n.attrs = self.n.attrs || {})[k] = v; const s = self.psigs && self.psigs.get('@' + k); if (s) s.fire(); }, GetAttribute: (self, k) => self.n.attrs ? self.n.attrs[k] : undefined,
    GetAttributes: self => LuaTable.obj(self.n.attrs || {}), GetAttributeChangedSignal: (self, k) => { self.psigs = self.psigs || new Map(); let s = self.psigs.get('@' + k); if (!s) { s = new Signal(rbx, k); self.psigs.set('@' + k, s); } return s; },
    GetPropertyChangedSignal: (self, k) => { self.psigs = self.psigs || new Map(); let s = self.psigs.get(k); if (!s) { s = new Signal(rbx, k); self.psigs.set(k, s); } return s; },
    WaitForChild: Object.assign(function* (self, name, t) { return yield* waitForChild(self, name, t); }, { gen: true }),
    GetPivot: self => new CFrame(pivotOf(self.n)), PivotTo: (self, cf) => { pivotTo(self.n, cf.p); }, MoveTo: (self, v) => { pivotTo(self.n, [v.x, v.y, v.z]); }, TranslateBy: (self, v) => { const o = pivotOf(self.n); pivotTo(self.n, [o[0] + v.x, o[1] + v.y, o[2] + v.z]); },
    SetNetworkOwner: () => { }, GetNetworkOwner: () => undefined, CanSetNetworkOwnership: () => true, BreakJoints: () => { }, Resize: () => { },
    GetTouchingParts: self => LuaTable.from(touchingParts(self.n).map(wrap)),
    // Humanoid
    TakeDamage: (self, d) => { ctx.hum.takeDamage(num(d, 1, 'TakeDamage')); }, ChangeState: (self, st) => { if (st && st.name) ctx.hum.changeState(st.name); }, GetState: () => enumItem('HumanoidStateType', ctx.hum.state), Move: () => { }, LoadAnimation: () => { throw err('Animations are not supported'); }, EquipTool: () => { }, UnequipTools: () => { },
    // Player
    GetMouse: () => mouseObj, Kick: (self, msg) => { log('Kick: ' + (msg || ''), 'warn'); }, LoadCharacter: () => { respawn(); }, GetPlayers: () => LuaTable.from(curCtx() === 'server' && !joined ? [] : [wrap(playerNode)]),
    GetPlayerFromCharacter: (self, c) => (c && c.n === charNode ? wrap(playerNode) : undefined), GetPlayerByUserId: (self, id) => id === (ctx.identity.uid || ctx.identity.num) ? wrap(playerNode) : undefined,
    // BindableEvent/Remote
    Fire: (self, ...a) => { const s = self.sigs.get('Event'); if (s) s.fire(...a); },
    Invoke: Object.assign(function* (self, ...a) { const cb = self.n.cbs && self.n.cbs.OnInvoke; if (!cb) return [undefined]; const res = yield* L.callv(cb, a); return Array.isArray(res) ? res : [res]; }, { gen: true }),
    FireServer: (self, ...a) => { if (curCtx() === 'server') throw err('FireServer can only be called from the client'); const args = cloneArgs(a); later(() => fireCtx(self.sigs.get('OnServerEvent'), 'server', wrap(playerNode), ...args)); },
    FireClient: (self, plr, ...a) => { if (curCtx() !== 'server') throw err('FireClient can only be called from the server'); const args = cloneArgs(a); later(() => fireCtx(self.sigs.get('OnClientEvent'), 'client', ...args)); },
    FireAllClients: (self, ...a) => { if (curCtx() !== 'server') throw err('FireAllClients can only be called from the server'); const args = cloneArgs(a); later(() => fireCtx(self.sigs.get('OnClientEvent'), 'client', ...args)); },
    InvokeServer: Object.assign(function* (self, ...a) {
      if (curCtx() === 'server') throw err('InvokeServer can only be called from the client');
      const cb = self.n.cbs && self.n.cbs.OnServerInvoke; if (!cb) { log(`${fullName(self.n)}: OnServerInvoke is not set – returning nil`, 'warn'); return [undefined]; }
      yield { k: 'wait', t: 0 }; const res = yield* callInCtx(cb, [wrap(playerNode), ...cloneArgs(a)], 'server'); return res.map(x => cloneArg(x));
    }, { gen: true }),
    InvokeClient: Object.assign(function* (self, plr, ...a) {
      if (curCtx() !== 'server') throw err('InvokeClient can only be called from the server');
      const cb = self.n.cbs && self.n.cbs.OnClientInvoke; if (!cb) { log(`${fullName(self.n)}: OnClientInvoke is not set – returning nil`, 'warn'); return [undefined]; }
      yield { k: 'wait', t: 0 }; const res = yield* callInCtx(cb, cloneArgs(a), 'client'); return res.map(x => cloneArg(x));
    }, { gen: true }),
    // Sound
    Play: (self) => { soundPlay(self.n); }, Stop: (self) => { if (self.n.audio) { self.n.audio.pause(); self.n.audio.currentTime = 0; } }, Pause: (self) => soundPause(self.n), Resume: (self) => soundPlay(self.n),
    // GUI
    CaptureFocus: self => { const el = guiElement(self.n.id); const i = el && el.querySelector(':scope > input,:scope > textarea'); if (i) i.focus(); }, ReleaseFocus: self => { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); },
    // ParticleEmitter
    Emit: (self, n) => { if (ctx.hooks.emit) ctx.hooks.emit(self.n, n || 1); },
    // Workspace
    Raycast: (self, o, d, params) => raycast(o, d, params), GetServerTimeNow: () => Date.now() / 1000, GetRealPhysicsFPS: () => 60,
    // Camera
    ScreenPointToRay: (self, x, y) => screenRay(x, y), ViewportPointToRay: (self, x, y) => screenRay(x, y),
    WorldToViewportPoint: (self, v) => w2s(v), WorldToScreenPoint: (self, v) => w2s(v),
    // Debris / Collection / Http / Input / Context
    AddItem: (self, inst, t = 10) => { if (!(inst instanceof RInst)) return; const th = new LuaThread(null, null); th.gen = (function* () { yield { k: 'wait', t }; if (!inst.n.destroyed) destroyNode(inst.n); return []; })(); th.started = true; sched.step(th, undefined); },
    AddTag: (self, a, b) => { const [n, tag] = tagArgs(self, a, b); (n.tags = n.tags || new Set()).add(tag); }, RemoveTag: (self, a, b) => { const [n, tag] = tagArgs(self, a, b); n.tags && n.tags.delete(tag); },
    HasTag: (self, a, b) => { const [n, tag] = tagArgs(self, a, b); return !!(n.tags && n.tags.has(tag)); }, GetTags: (self, a) => { const n = self.n.cls === 'CollectionService' ? a.n : self.n; return LuaTable.from(n.tags ? [...n.tags] : []); },
    GetTagged: (self, tag) => { const o = []; for (const k of ROOT_KEYS) walk(map[k], x => { if (x.tags && x.tags.has(tag)) o.push(wrap(x)); }); return LuaTable.from(o); },
    GenerateGUID: (self, wrapB = true) => { const h = () => Math.floor(rbx.host.rnd() * 16).toString(16); const g = 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => c === 'x' ? h() : (8 + Math.floor(rbx.host.rnd() * 4)).toString(16)); return wrapB ? '{' + g + '}' : g; },
    JSONEncode: (self, v) => JSON.stringify(luaToJs(v)), JSONDecode: (self, s) => jsToLua(JSON.parse(s)),
    IsKeyDown: (self, k) => !!(k instanceof EnumItem && keysDown.has(k.name)), GetMouseLocation: () => new Vector2(mouse.x, mouse.y), GetMouseDelta: () => new Vector2(mouse.dx, mouse.dy), GetFocusedTextBox: () => undefined, IsMouseButtonPressed: (self, b) => mouseDown.has(b.name), GetKeysPressed: () => LuaTable.from([]),
    GetGamepadConnected: () => false, GetConnectedGamepads: () => LuaTable.from([]),
    BindAction: (self, name, fn, touch, ...keys) => { actions.set(name, { fn, keys: keys.map(k => k instanceof EnumItem ? k.name : null).filter(Boolean) }); }, UnbindAction: (self, name) => { actions.delete(name); },
    BindToRenderStep: (self, name, prio, fn) => { renderSteps.set(name, { prio, fn }); renderSorted = null; }, UnbindFromRenderStep: (self, name) => { renderSteps.delete(name); renderSorted = null; },
    IsClient: () => curCtx() !== 'server', IsServer: () => curCtx() === 'server', IsStudio: () => false, IsRunning: () => true, IsRunMode: () => true,
    Create: (self, inst, info, goals) => makeTween(inst, info, goals), GetValue: (self, a, st, dir) => ease(st.name, dir.name, a),
    SetCore: () => { }, GetCore: () => undefined, SetCoreGuiEnabled: () => { }, GetGuiInset: () => [new Vector2(0, 36), new Vector2(0, 0)],
    BindToClose: () => { }, IsLoaded: () => true, GetObjects: () => LuaTable.from([]), HttpGet: () => { throw err('HTTP is not allowed'); },
    GetTextSize: (self, text, size, font, bounds) => new Vector2((text || '').length * size * 0.55, size * 1.2),
    UserOwnsGamePassAsync: () => false, PromptPurchase: () => { },
    // PhysicsService (kollisionsgrupper, som i Roblox Studio)
    RegisterCollisionGroup: (self, name) => { const n = L.tostr(name).slice(0, 100); try { ctx.hooks.registerCollisionGroup(n); } catch (e) { throw err(e.message); } return n; },
    CollisionGroupSetCollidable: (self, a, b, on) => { ctx.hooks.setCollisionGroupsCollidable(L.tostr(a), L.tostr(b), on !== undefined && on !== false && on !== null); },
    CollisionGroupsAreCollidable: (self, a, b) => ctx.hooks.areCollisionGroupsCollidable(L.tostr(a), L.tostr(b)),
    GetRegisteredCollisionGroups: () => LuaTable.from(cgNames().map(n => LuaTable.obj({ name: n }))),
    IsCollisionGroupRegistered: (self, name) => cgNames().includes(L.tostr(name)),
  };
  const tagArgs = (self, a, b) => self.n.cls === 'CollectionService' ? [a.n, String(b)] : [self.n, String(a)];
  const METHOD_CLASS = {   // metoder som bara finns på vissa klasser (resten gäller alla Instance)
    TakeDamage: ['Humanoid'], ChangeState: ['Humanoid'], GetState: ['Humanoid'], Move: ['Humanoid'], LoadAnimation: ['Humanoid'], EquipTool: ['Humanoid'], UnequipTools: ['Humanoid'],
    GetMouse: ['Player'], Kick: ['Player'], LoadCharacter: ['Player'], GetPlayers: ['Players'], GetPlayerFromCharacter: ['Players'], GetPlayerByUserId: ['Players'],
    Fire: ['BindableEvent'], Invoke: ['BindableFunction'], FireServer: ['RemoteEvent'], FireClient: ['RemoteEvent'], FireAllClients: ['RemoteEvent'], InvokeServer: ['RemoteFunction'], InvokeClient: ['RemoteFunction'],
    Play: ['Sound'], Stop: ['Sound'], Pause: ['Sound'], Resume: ['Sound'], CaptureFocus: ['TextBox'], ReleaseFocus: ['TextBox'], Emit: ['ParticleEmitter'],
    Raycast: ['Workspace'], GetServerTimeNow: ['Workspace'], GetRealPhysicsFPS: ['Workspace'], ScreenPointToRay: ['Camera'], ViewportPointToRay: ['Camera'], WorldToViewportPoint: ['Camera'], WorldToScreenPoint: ['Camera'],
    AddItem: ['Debris'], GetTagged: ['CollectionService'],
    GenerateGUID: ['HttpService'], JSONEncode: ['HttpService'], JSONDecode: ['HttpService'],
    IsKeyDown: ['UserInputService'], GetMouseLocation: ['UserInputService'], GetMouseDelta: ['UserInputService'], GetFocusedTextBox: ['UserInputService'], IsMouseButtonPressed: ['UserInputService'], GetKeysPressed: ['UserInputService'], GetGamepadConnected: ['UserInputService'], GetConnectedGamepads: ['UserInputService'],
    BindAction: ['ContextActionService'], UnbindAction: ['ContextActionService'], BindToRenderStep: ['RunService'], UnbindFromRenderStep: ['RunService'], IsClient: ['RunService'], IsServer: ['RunService'], IsStudio: ['RunService'], IsRunning: ['RunService'], IsRunMode: ['RunService'],
    Create: ['TweenService'], GetValue: ['TweenService'], SetCore: ['StarterGui'], GetCore: ['StarterGui'], SetCoreGuiEnabled: ['StarterGui'], GetGuiInset: ['GuiService'], BindToClose: ['DataModel'], IsLoaded: ['DataModel'], GetObjects: ['DataModel'], HttpGet: ['DataModel'], GetService: ['DataModel'],
    GetTextSize: ['TextService'], UserOwnsGamePassAsync: ['MarketplaceService'], PromptPurchase: ['MarketplaceService'],
    RegisterCollisionGroup: ['PhysicsService'], CollisionGroupSetCollidable: ['PhysicsService'], CollisionGroupsAreCollidable: ['PhysicsService'], GetRegisteredCollisionGroups: ['PhysicsService'], IsCollisionGroupRegistered: ['PhysicsService'],
    GetTouchingParts: ['BasePart'], SetNetworkOwner: ['BasePart'], GetNetworkOwner: ['BasePart'], CanSetNetworkOwnership: ['BasePart'], BreakJoints: ['BasePart', 'Model'], Resize: ['BasePart'], PivotTo: ['PVInstance'], GetPivot: ['PVInstance'], MoveTo: ['Model'], TranslateBy: ['PVInstance'],
  };

  // ---------------- DataStoreService (bara server-skript). Varje DataStore sparas som en egen fil: datastores/<spel>/<namn>.json (via datastore.php)
  const dsURL = () => new URL('datastore.php?g=' + encodeURIComponent((window.GAME_CONFIG && window.GAME_CONFIG.gameId) || 'sandbox'), document.baseURI).href;
  const dsGuard = () => {
    if (curCtx() !== 'server') throw err("DataStore can't be accessed from the client. Use a Script (server) and RemoteEvents.");
    if (!(map.settings && map.settings.enableApi)) throw err('DataStore: Studio access to API services is not enabled. Open ⚙ Game Settings ▸ Security and turn on "Enable Studio Access to API Services".');
  };
  function dsToJson(v, d = 0) {
    if (d > 20) throw err('DataStore: the table is nested too deeply');
    if (v === undefined) return null;
    if (typeof v === 'number') { if (!Number.isFinite(v)) throw err('DataStore: cannot store NaN or infinity'); return v; }
    if (typeof v === 'string' || typeof v === 'boolean') return v;
    if (v instanceof LuaTable) {
      if (!v.keys().length) return [];
      if (v.hash.size === 0) return v.arr.map(x => dsToJson(x, d + 1));
      const o = {}; for (const k of v.keys()) { if (typeof k !== 'string' && typeof k !== 'number') throw err('DataStore: table keys must be strings or numbers'); o[String(k)] = dsToJson(v.get(k), d + 1); } return o;
    }
    throw err(`DataStore: cannot store a value of type ${typeofRbx(v)}`);
  }
  function dsFromJson(v) {
    if (v === null || v === undefined) return undefined;
    if (Array.isArray(v)) return LuaTable.from(v.map(dsFromJson));
    if (typeof v === 'object') { const t = new LuaTable(); for (const k of Object.keys(v)) t.set(k, dsFromJson(v[k])); return t; }
    return v;
  }
  function* dsCall(body) {
    let done = false, res, fail;
    fetch(dsURL(), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(async r => { let j = null; try { j = await r.json(); } catch (e) { } if (!r.ok || !j || j.error) throw new Error((j && j.error) || 'HTTP ' + r.status); return j; })
      .then(j => { res = j; done = true; }, e => { fail = e; done = true; });
    while (!done) yield { k: 'wait', t: 0 };
    if (fail) throw err('DataStore request failed: ' + (fail.message || fail));
    return res;
  }
  const dsKey = k => { if (typeof k === 'number') k = tostr(k); if (typeof k !== 'string' || !k.length) throw err('DataStore: the key must be a non-empty string'); if (k.length > 50) throw err('DataStore: key name exceeds the 50 character limit'); return k; };
  class RDataPages extends RData {
    constructor(store, prefix, size) { super(); this.store = store; this.prefix = prefix; this.size = size; this.page = []; this.more = true; this.after = ''; }
    get ltypeof() { return 'Instance'; } ltostr() { return 'KeyPages'; }
    * load() { const j = yield* dsCall({ op: 'list', store: this.store.name, scope: this.store.scope, prefix: this.prefix, after: this.after, limit: this.size }); this.page = j.keys || []; this.more = !!j.more; if (this.page.length) this.after = this.page[this.page.length - 1]; }
    lget(k) {
      if (k === 'IsFinished') return !this.more;
      if (k === 'GetCurrentPage') return () => LuaTable.from(this.page.map(n => { const t = new LuaTable(); t.set('KeyName', n); return t; }));
      if (k === 'AdvanceToNextPageAsync') return Object.assign(function* (self) { dsGuard(); yield* self.load(); return []; }, { gen: true });
      throw err(`${k} is not a valid member of KeyPages`);
    }
  }
  class RDataStore extends RData {
    constructor(name, scope) { super(); this.name = name; this.scope = scope; }
    get ltypeof() { return 'Instance'; } ltostr() { return 'DataStore'; }
    lget(k) {
      const S = this, G = (fn) => Object.assign(fn, { gen: true });
      switch (k) {
        case 'Name': return S.name;
        case 'GetAsync': return G(function* (_, key) { dsGuard(); key = dsKey(key); const j = yield* dsCall({ op: 'get', store: S.name, scope: S.scope, key }); return [dsFromJson(j.value)]; });
        case 'SetAsync': return G(function* (_, key, value) { dsGuard(); key = dsKey(key); if (value === undefined) throw err('DataStore: cannot store nil – use RemoveAsync'); const j = yield* dsCall({ op: 'set', store: S.name, scope: S.scope, key, value: dsToJson(value) }); return [String(j.rev)]; });
        case 'IncrementAsync': return G(function* (_, key, delta) { dsGuard(); key = dsKey(key); if (delta === undefined) delta = 1; if (typeof delta !== 'number') throw err('DataStore: the increment must be a number'); const j = yield* dsCall({ op: 'inc', store: S.name, scope: S.scope, key, delta }); return [j.value]; });
        case 'RemoveAsync': return G(function* (_, key) { dsGuard(); key = dsKey(key); const j = yield* dsCall({ op: 'remove', store: S.name, scope: S.scope, key }); return [dsFromJson(j.value)]; });
        case 'UpdateAsync': return G(function* (_, key, fn) {
          dsGuard(); key = dsKey(key); if (!(fn instanceof L.LuaFunction) && typeof fn !== 'function') throw err('DataStore: UpdateAsync needs a function');
          for (let i = 0; i < 6; i++) {
            const cur = yield* dsCall({ op: 'get', store: S.name, scope: S.scope, key });
            const res = yield* L.callv(fn, [dsFromJson(cur.value)]), nv = Array.isArray(res) ? res[0] : res;
            if (nv === undefined) return [dsFromJson(cur.value)];              // nil = avbryt, inget sparas
            const j = yield* dsCall({ op: 'set', store: S.name, scope: S.scope, key, value: dsToJson(nv), rev: cur.rev });
            if (!j.conflict) return [nv];                                       // någon annan hann före -> försök igen
          }
          throw err('DataStore: UpdateAsync kept conflicting with other writes');
        });
        case 'ListKeysAsync': return G(function* (_, prefix, pageSize) { dsGuard(); const pg = new RDataPages(S, typeof prefix === 'string' ? prefix : '', Math.max(1, Math.min(100, pageSize || 50))); yield* pg.load(); return [pg]; });
        case 'GetSortedAsync': case 'GetVersionAsync': case 'ListVersionsAsync': case 'RemoveVersionAsync': return () => { throw err(`DataStore:${k} is not supported`); };
      }
      throw err(`${k} is not a valid member of DataStore`);
    }
  }
  METHODS.GetDataStore = (self, name, scope) => {
    dsGuard();
    if (typeof name !== 'string' || !name.length || name.length > 50) throw err('DataStore: the name must be 1–50 characters');
    if (scope !== undefined && (typeof scope !== 'string' || scope.length > 50)) throw err('DataStore: the scope must be a string of at most 50 characters');
    const store = new RDataStore(name, scope || 'global');
    fetch(dsURL(), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ op: 'open', store: name, scope: store.scope }) }).catch(() => { });   // skapar filen direkt
    return store;
  };

  // ---------------- HttpService (bara server-skript, kräver "Allow HTTP Requests"). Anropen går via http.php som blockerar privata adresser.
  const httpEnabled = () => !!(map.settings && map.settings.allowHttp);
  const httpGuard = () => {
    if (curCtx() !== 'server') throw err('HttpService can only be used on the server (use a Script and RemoteEvents).');
    if (!httpEnabled()) throw err('Http requests are not enabled. Open ⚙ Game Settings ▸ Security and turn on "Allow HTTP Requests".');
  };
  const httpURL = () => new URL('http.php?g=' + encodeURIComponent((window.GAME_CONFIG && window.GAME_CONFIG.gameId) || 'sandbox'), document.baseURI).href;
  const HTTP_TEXT = { 200: 'OK', 201: 'Created', 204: 'No Content', 301: 'Moved Permanently', 302: 'Found', 304: 'Not Modified', 400: 'Bad Request', 401: 'Unauthorized', 403: 'Forbidden', 404: 'Not Found', 405: 'Method Not Allowed', 408: 'Request Timeout', 429: 'Too Many Requests', 500: 'Internal Server Error', 502: 'Bad Gateway', 503: 'Service Unavailable' };
  const hdrObj = t => { const o = {}; if (t instanceof LuaTable) for (const k of t.keys()) o[String(k)] = String(t.get(k)); return o; };
  function* httpCall(req) {
    let done = false, res, fail;
    fetch(httpURL(), { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'fetch' }, body: JSON.stringify(req) })
      .then(async r => { let j = null; try { j = await r.json(); } catch (e) { } if (!j || !j.ok) throw new Error((j && j.error) || 'HTTP ' + r.status); return j; })
      .then(j => { res = j; done = true; }, e => { fail = e; done = true; });
    while (!done) yield { k: 'wait', t: 0 };
    if (fail) throw err('HttpService: ' + (fail.message || fail));
    return res;
  }
  const httpUrl = u => { if (typeof u !== 'string' || !u) throw err('HttpService: the URL must be a string'); return u; };
  const HG = fn => Object.assign(fn, { gen: true });
  METHODS.GetAsync = HG(function* (self, url, nocache, headers) {
    httpGuard(); const r = yield* httpCall({ url: httpUrl(url), method: 'GET', headers: hdrObj(headers) });
    if (r.status < 200 || r.status >= 300) throw err(`HTTP ${r.status} (${HTTP_TEXT[r.status] || 'Error'})`); return [r.body];
  });
  METHODS.PostAsync = HG(function* (self, url, data, contentType, compress, headers) {
    httpGuard(); if (typeof data !== 'string') throw err('HttpService:PostAsync needs the data as a string (use JSONEncode)');
    const h = hdrObj(headers); h['Content-Type'] = typeof contentType === 'string' ? contentType : 'application/json';
    const r = yield* httpCall({ url: httpUrl(url), method: 'POST', headers: h, body: data });
    if (r.status < 200 || r.status >= 300) throw err(`HTTP ${r.status} (${HTTP_TEXT[r.status] || 'Error'})`); return [r.body];
  });
  METHODS.RequestAsync = HG(function* (self, opt) {
    httpGuard(); if (!(opt instanceof LuaTable)) throw err('HttpService:RequestAsync needs a table with Url, Method, Headers and Body');
    const r = yield* httpCall({ url: httpUrl(opt.get('Url')), method: String(opt.get('Method') || 'GET').toUpperCase(), headers: hdrObj(opt.get('Headers')), body: typeof opt.get('Body') === 'string' ? opt.get('Body') : undefined });
    const t = new LuaTable(); t.set('Success', r.status >= 200 && r.status < 300); t.set('StatusCode', r.status); t.set('StatusMessage', HTTP_TEXT[r.status] || ''); t.set('Headers', jsToLua(r.headers || {})); t.set('Body', r.body);
    return [t];
  });
  METHODS.UrlEncode = (self, s) => encodeURIComponent(String(s)).replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase());
  METHOD_CLASS.GetAsync = ['HttpService']; METHOD_CLASS.PostAsync = ['HttpService']; METHOD_CLASS.RequestAsync = ['HttpService']; METHOD_CLASS.UrlEncode = ['HttpService'];
  METHODS.GetOrderedDataStore = () => { throw err('OrderedDataStore is not supported'); };
  METHOD_CLASS.GetDataStore = ['DataStoreService']; METHOD_CLASS.GetOrderedDataStore = ['DataStoreService'];
  // Players:GetUserThumbnailAsync(userId, thumbnailType, thumbnailSize) -> content, isReady (renderar ett riktigt portraett av spelarens avatar med kladoerna)
  METHODS.GetUserThumbnailAsync = HG(function* (self, userId, thumbType, thumbSize) {
    const uid = Math.floor(num(userId, 1, 'GetUserThumbnailAsync')) || 0;
    const tn = t => (t && t.name) || 'HeadShot';
    let url = null, fail = null, done = false;
    Promise.resolve(ctx.hooks.thumbnail ? ctx.hooks.thumbnail(uid, tn(thumbType), tn(thumbSize)) : Promise.reject(new Error('thumbnails are not available here')))
      .then(u => { url = u; done = true; }, e => { fail = e; done = true; });
    while (!done) yield { k: 'wait', t: 0 };
    if (fail) throw err('Players: ' + ((fail && fail.message) || fail));
    return [url, true];
  });
  METHOD_CLASS.GetUserThumbnailAsync = ['Players'];
  const isMethodFor = (n, k) => { const cl = METHOD_CLASS[k]; if (!cl) return true; return cl.some(c => n.cls === c || isA(n, c)); };

  // ---- Raycast / kamera
  function allBoxes(filter) {
    const out = []; walk(map.workspace, n => { if (isPartCls(n.cls) && !(filter && filter(n))) { const cf = n.cls === 'WedgePart' || n.cls === 'CornerWedgePart'; const odd = cf && (n.rotq % 2); const sx = odd ? n.sz : n.sx, sz = odd ? n.sx : n.sz; out.push({ n, mn: [n.x - sx / 2, n.y - n.sy / 2, n.z - sz / 2], mx: [n.x + sx / 2, n.y + n.sy / 2, n.z + sz / 2] }); } });
    return out;
  }
  function rayAABB(o, d, mn, mx) {
    let t0 = 0, t1 = Infinity, axis = -1, sgn = 0;
    for (let i = 0; i < 3; i++) {
      if (Math.abs(d[i]) < 1e-9) { if (o[i] < mn[i] || o[i] > mx[i]) return null; continue; }
      let a = (mn[i] - o[i]) / d[i], b = (mx[i] - o[i]) / d[i], s = -1; if (a > b) { [a, b] = [b, a]; s = 1; }
      if (a > t0) { t0 = a; axis = i; sgn = s; } t1 = Math.min(t1, b); if (t0 > t1) return null;
    }
    return { t: t0, axis, sgn };
  }
  function raycast(o, d, params) {
    const org = [o.x, o.y, o.z], len = Math.hypot(d.x, d.y, d.z); if (!len) return undefined; const dir = [d.x / len, d.y / len, d.z / len];
    let list = null, include = false;
    if (params instanceof RaycastParams) { list = params.filter; include = params.include; }
    const ban = n => { if (!list) return false; const inList = list.some(x => x === n || isDesc(x, n)); return include ? !inList : inList; };
    let best = null;
    for (const b of allBoxes(ban)) { if (!b.n.p.CanCollide && params instanceof RaycastParams && !params.ignoreWater && false) continue; const h = rayAABB(org, dir, b.mn, b.mx); if (h && h.t <= len && (!best || h.t < best.t)) best = { ...h, n: b.n }; }
    if (!best) return undefined;
    const nrm = [0, 0, 0]; if (best.axis >= 0) nrm[best.axis] = best.sgn;
    return new RaycastResult(wrap(best.n), new Vector3(org[0] + dir[0] * best.t, org[1] + dir[1] * best.t, org[2] + dir[2] * best.t), new Vector3(...nrm), best.t);
  }
  class RaycastResult extends RData { constructor(i, p, n, d) { super(); this.i = i; this.p = p; this.nm = n; this.d = d; } lget(k) { const m = { Instance: this.i, Position: this.p, Normal: this.nm, Distance: this.d, Material: enumItem('Material', this.i.n.p.Material || 'Plastic') }; if (k in m) return m[k]; throw err(`${k} is not a valid member of RaycastResult`); } }
  RaycastResult.tname = 'RaycastResult';
  class RaycastParams extends RData {
    constructor() { super(); this.filter = []; this.include = false; this.ignoreWater = false; }
    lget(k) { if (k === 'FilterDescendantsInstances') return LuaTable.from(this.filter.map(wrap)); if (k === 'FilterType') return enumItem('RaycastFilterType', this.include ? 'Include' : 'Exclude'); if (k === 'IgnoreWater') return this.ignoreWater; if (k === 'CollisionGroup') return 'Default'; if (k === 'RespectCanCollide') return false; throw err(`${k} is not a valid member of RaycastParams`); }
    lset(k, v) { if (k === 'FilterDescendantsInstances') this.filter = v instanceof LuaTable ? v.arr.filter(x => x instanceof RInst).map(x => x.n) : []; else if (k === 'FilterType') this.include = v.name === 'Include' || v.name === 'Whitelist'; else if (k === 'IgnoreWater') this.ignoreWater = !!v; }
  }
  RaycastParams.tname = 'RaycastParams';
  function touchingParts(n) { const b = n.p; const out = []; for (const q of allBoxes(x => x === n)) if (q.mn[0] < b.Position[0] + b.Size[0] / 2 && q.mx[0] > b.Position[0] - b.Size[0] / 2 && q.mn[1] < b.Position[1] + b.Size[1] / 2 && q.mx[1] > b.Position[1] - b.Size[1] / 2 && q.mn[2] < b.Position[2] + b.Size[2] / 2 && q.mx[2] > b.Position[2] - b.Size[2] / 2) out.push(q.n); return out; }
  const vsize = () => ({ w: ctx.canvas.clientWidth || innerWidth, h: ctx.canvas.clientHeight || innerHeight });
  function screenRay(x, y) { const { w, h } = vsize(), r = rayFromScreen(ctx.cameraInfo(), x, y, w, h); return new Ray(r.o, r.d.map(q => q * 1000)); }
  function w2s(v) { const { w, h } = vsize(), p = project(ctx.cameraInfo(), [v.x, v.y, v.z], w, h); if (!p) return [new Vector3(0, 0, -1), false]; return [new Vector3(p.x, p.y, p.z), p.x >= 0 && p.y >= 0 && p.x <= w && p.y <= h]; }
  function pickWorld(x, y) { const { w, h } = vsize(), r = rayFromScreen(ctx.cameraInfo(), x, y, w, h); let best = null; for (const b of allBoxes(null)) { const t = rayBox(r.o, r.d, b.mn, b.mx); if (t !== null && (!best || t < best.t)) best = { t, n: b.n }; } return best ? { n: best.n, t: best.t, ray: r } : null; }

  // ---- JSON-hjälp
  function luaToJs(v) { if (v instanceof LuaTable) { if (v.arr.length && !v.hash.size) return v.arr.map(luaToJs); const o = {}; for (const k of v.keys()) o[tostr(k)] = luaToJs(v.get(k)); return o; } if (v instanceof RData) return v.ltostr ? v.ltostr() : null; return v === undefined ? null : v; }
  function jsToLua(v) { if (Array.isArray(v)) return LuaTable.from(v.map(jsToLua)); if (v && typeof v === 'object') { const t = new LuaTable(); for (const k in v) t.set(k, jsToLua(v[k])); return t; } return v === null ? undefined : v; }

  // ---- Tween
  class Tween extends RData {
    constructor(n, info, goals) { super(); this.n = n; this.info = info; this.goals = goals; this.state = 'Begin'; this.t = 0; this.from = null; }
    get ltypeof() { return 'Tween'; }
    lget(k) {
      const self = this;
      switch (k) {
        case 'Play': return () => { if (self.state === 'Paused') { self.state = 'Playing'; return; } self.begin(); }; case 'Pause': return () => { if (self.state === 'Playing') self.state = 'Paused'; };
        case 'Cancel': return () => { if (self.state === 'Playing' || self.state === 'Paused') { self.state = 'Cancelled'; tweens.delete(self); self.fire(); } };
        case 'Completed': return (this.sCompleted = this.sCompleted || new Signal(rbx, 'Completed')); case 'PlaybackState': return enumItem('PlaybackState', this.state === 'Playing' && this.t < this.info.delay ? 'Delayed' : this.state);
        case 'Instance': return wrap(this.n); case 'TweenInfo': return this.info; case 'Destroy': return () => { tweens.delete(self); };
      }
      throw err(`${k} is not a valid member of Tween`);
    }
    fire() { if (this.sCompleted) this.sCompleted.fire(enumItem('PlaybackState', this.state)); }
    begin() { this.from = this.goals.map(([k]) => getProp(this.n, k)); this.t = 0; this.state = 'Playing'; tweens.add(this); if (this.info.time <= 0 && this.info.delay <= 0) this.step(0); }
    step(dt) {
      if (this.state !== 'Playing') return; this.t += dt; const I = this.info; let tt = this.t - I.delay; if (tt < 0) return;
      const cyc = Math.max(1e-6, I.time) * (I.rev ? 2 : 1), total = I.rep < 0 ? Infinity : cyc * (I.rep + 1), done = tt >= total;
      let a; if (done) a = I.rev ? 0 : 1; else { const tc = tt % cyc, ph = tc / Math.max(1e-6, I.time); a = ph <= 1 ? ph : 2 - ph; }
      const e = ease(I.style, I.dir, a);
      this.goals.forEach(([k, to], i) => { try { setProp(this.n, k, lerpValue(this.from[i], to, e), true); } catch (er) { } });
      if (done) { this.state = 'Completed'; tweens.delete(this); this.fire(); }
    }
  }
  const tweens = new Set();
  function makeTween(inst, info, goals) {
    if (!(inst instanceof RInst)) throw err('Argument 1 missing or nil');
    if (!(info instanceof TweenInfo)) throw err('Argument 2 missing or nil'); if (!(goals instanceof LuaTable)) throw err('Argument 3 missing or nil');
    const list = []; for (const k of goals.keys()) { const to = goals.get(k); const cur = getProp(inst.n, k); if (cur === NOPROP) throw err(`${k} is not a valid property name.`); if (cur === undefined || !(typeof cur === 'number' || cur instanceof RData)) throw err(`The property ${k} cannot be tweened`); list.push([k, to]); }
    return new Tween(inst.n, info, list);
  }

  // ---- input
  const keysDown = new Set(), mouseDown = new Set(); const mouse = { x: 0, y: 0, dx: 0, dy: 0 };
  const actions = new Map(), renderSteps = new Map();
  let renderSorted = null, renderSortedN = -1;
  class InputObject extends RData {
    constructor(type, key, state, x, y, dx = 0, dy = 0, z = 0) { super(); Object.assign(this, { type, key, state, x, y, dx, dy, z }); }
    get ltypeof() { return 'InputObject'; }
    lget(k) { const m = { UserInputType: enumItem('UserInputType', this.type), KeyCode: enumItem('KeyCode', this.key || 'Unknown'), UserInputState: enumItem('UserInputState', this.state), Position: new Vector3(this.x, this.y, this.z), Delta: new Vector3(this.dx, this.dy, 0) }; if (k in m) return m[k]; throw err(`${k} is not a valid member of InputObject`); }
  }
  const mouseObj = new (class extends RData {
    get ltypeof() { return 'Instance'; }
    sig(k) { return (this.s = this.s || {})[k] || (this.s[k] = new Signal(rbx, k)); }
    lget(k) {
      if (EVENTS.Mouse.includes(k)) return this.sig(k);
      if (k === 'X') return mouse.x; if (k === 'Y') return mouse.y; if (k === 'ViewSizeX') return innerWidth; if (k === 'ViewSizeY') return innerHeight; if (k === 'Icon') return ''; if (k === 'UnitRay') return screenRay(mouse.x, mouse.y);
      if (k === 'Hit' || k === 'Target' || k === 'TargetFilter') { const h = pickWorld(mouse.x, mouse.y); if (k === 'Target') return h ? wrap(h.n) : undefined; if (k === 'TargetFilter') return undefined; if (!h) { const r = rayFromScreen(ctx.cameraInfo(), mouse.x, mouse.y, vsize().w, vsize().h); return new CFrame(V.add(r.o, V.mul(r.d, 500))); } return new CFrame(V.add(h.ray.o, V.mul(h.ray.d, h.t))); }
      throw err(`${k} is not a valid member of Mouse`);
    }
    lset() { }
  })();

  const rsSig = k => services.RunService.__w ? wrap(services.RunService).sig(k) : wrap(services.RunService).sig(k);
  const uisW = () => wrap(services.UserInputService);
  function fireInput(sigName, input, processed) { uisW().sig(sigName).fire(input, processed); }
  function mouseTypeOf(b) { return b === 0 ? 'MouseButton1' : b === 2 ? 'MouseButton2' : 'MouseButton3'; }
  function installInput() {
    const typing = () => /^(INPUT|TEXTAREA)$/.test((document.activeElement || {}).tagName || '');
    addEventListener('keydown', e => {
      if (e.repeat) return; const name = keyName(e.code); keysDown.add(name); const proc = typing();
      fireInput('InputBegan', new InputObject('Keyboard', name, 'Begin', mouse.x, mouse.y), proc);
      if (!proc) for (const a of actions.values()) if (a.keys.includes(name)) sched.spawn(a.fn, [a.name || '', enumItem('UserInputState', 'Begin'), new InputObject('Keyboard', name, 'Begin', mouse.x, mouse.y)]);
    }, true);
    addEventListener('keyup', e => { const name = keyName(e.code); keysDown.delete(name); const proc = typing(); fireInput('InputEnded', new InputObject('Keyboard', name, 'End', mouse.x, mouse.y), proc);
      if (!proc) for (const a of actions.values()) if (a.keys.includes(name)) sched.spawn(a.fn, [a.name || '', enumItem('UserInputState', 'End'), new InputObject('Keyboard', name, 'End', mouse.x, mouse.y)]); }, true);
    addEventListener('blur', () => keysDown.clear());
    // Optimerat: musroerelser (upp till 1000+ events/s) skapar bara InputObject naer naagon lyssnar pa InputChanged
    addEventListener('mousemove', e => { mouse.dx = e.movementX || 0; mouse.dy = e.movementY || 0; mouse.x = e.clientX; mouse.y = e.clientY; const w = mouseObj.s && mouseObj.s.Move; if (w) w.fire(); const sg = uisW().sig('InputChanged'); if (sg.active) sg.fire(new InputObject('MouseMovement', null, 'Change', e.clientX, e.clientY, mouse.dx, mouse.dy), e.target !== ctx.canvas); }, true);
    addEventListener('mousedown', e => {
      const t = mouseTypeOf(e.button); mouseDown.add(t); mouse.x = e.clientX; mouse.y = e.clientY; const proc = e.target !== ctx.canvas;
      fireInput('InputBegan', new InputObject(t, null, 'Begin', e.clientX, e.clientY), proc);
      const s = mouseObj.s && mouseObj.s[e.button === 0 ? 'Button1Down' : 'Button2Down']; if (s) s.fire();
      if (e.button === 0 && !proc) clickWorld(e.clientX, e.clientY);
    }, true);
    addEventListener('mouseup', e => { const t = mouseTypeOf(e.button); mouseDown.delete(t); fireInput('InputEnded', new InputObject(t, null, 'End', e.clientX, e.clientY), e.target !== ctx.canvas); const s = mouseObj.s && mouseObj.s[e.button === 0 ? 'Button1Up' : 'Button2Up']; if (s) s.fire(); }, true);
    addEventListener('wheel', e => { const s = mouseObj.s && mouseObj.s[e.deltaY < 0 ? 'WheelForward' : 'WheelBackward']; if (s) s.fire(); fireInput('InputChanged', new InputObject('MouseWheel', null, 'Change', e.clientX, e.clientY, 0, 0, e.deltaY < 0 ? 1 : -1), e.target !== ctx.canvas); }, { passive: true, capture: true });
  }
  function clickWorld(x, y) {
    const h = pickWorld(x, y); if (!h) return;
    for (let n = h.n; n && n !== wsN; n = n.__par) { const cd = n.c.find(c => c.cls === 'ClickDetector'); if (cd) { const d = Math.hypot(...V.sub([h.n.p.Position[0], h.n.p.Position[1], h.n.p.Position[2]], [ctx.body.x, ctx.body.y, ctx.body.z])); if (d <= cd.p.MaxActivationDistance + h.n.p.Size[0]) { const s = cd.__w && cd.__w.sigs.get('MouseClick'); if (s) s.fire(wrap(playerNode)); } return; } }
  }

  // ---- GUI-events från DOM
  rbx.onGuiEvent = (n, type, e) => {
    const w = n.__w; if (!w) return; const sg = name => w.sigs.get(name);
    const x = e ? e.clientX : 0, y = e ? e.clientY : 0, btn = n.cls === 'TextButton' || n.cls === 'ImageButton';
    switch (type) {
      case 'click': if (btn) { const a = sg('Activated'); if (a) a.fire(new InputObject('MouseButton1', null, 'End', x, y)); const c = sg('MouseButton1Click'); if (c) c.fire(); } break;
      case 'rclick': { const c = sg('MouseButton2Click'); if (c) c.fire(); break; }
      case 'down': { if (btn) { const d = sg('MouseButton1Down'); if (d) d.fire(x, y); } const ib = sg('InputBegan'); if (ib) ib.fire(new InputObject(mouseTypeOf(e.button), null, 'Begin', x, y), false); break; }
      case 'up': { if (btn) { const d = sg('MouseButton1Up'); if (d) d.fire(x, y); } const ie = sg('InputEnded'); if (ie) ie.fire(new InputObject(mouseTypeOf(e.button), null, 'End', x, y), false); break; }
      case 'enter': { const s = sg('MouseEnter'); if (s) s.fire(x, y); break; } case 'leave': { const s = sg('MouseLeave'); if (s) s.fire(x, y); break; } case 'move': { const s = sg('MouseMoved'); if (s) s.fire(x, y); break; }
      case 'text': { fireChanged(n, 'Text'); break; } case 'focus': { const s = sg('Focused'); if (s) s.fire(); break; } case 'focuslost': { const s = sg('FocusLost'); if (s) s.fire(!!e, undefined); break; }
    }
  };

  // ---- Touched (spelarkroppen mot delar)
  // Optimerat: flata listan av delar cachas (byggs om naer traet aendras via treeChanged/rescan)
  // istaellet foer att rekursivt ga igenom hela Workspace varje frame.
  const touching = new Set();
  let touchCache = null, touchActive = null, touchSigDirty = true;
  const touchList = () => { if (!touchCache) { touchCache = []; walk(map.workspace, n => { if (isPartCls(n.cls)) touchCache.push(n); }); } return touchCache; };
  // bara delar med touch-intresse (Touched/TouchEnded-signal skapad eller redan vidrörda) testas per frame –
  // en karta med 1500 delar utan touch-skript => ~0 iterationer istället för 1500.
  const touchActiveList = () => {
    if (!touchActive || touchSigDirty) {
      touchActive = []; const list = touchList();
      for (let i = 0; i < list.length; i++) { const n = list[i]; if (n._tsig || touching.has(n)) touchActive.push(n); }
      touchSigDirty = false;
    }
    return touchActive;
  };
  function touchCheck() {
    const b = ctx.body, R = ctx.R, H = ctx.H; const hrp = wrap(hrpNode);
    const test = n => { if (!n.__w) return; if (!n._tsig && !touching.has(n)) return;   // flagga satt nar Touched/TouchEnded-signal skapats => 1500 delar utan touch-skript hoppar over pa en jamforelse
      const ts = n.__w.sigs.get('Touched'), te = n.__w.sigs.get('TouchEnded'); if (!(ts && ts.active) && !(te && te.active) && !touching.has(n)) return; if (n.p.CanTouch === false) return; const P = n.p.Position, S = n.p.Size;
      const hit = b.x + R > P[0] - S[0] / 2 && b.x - R < P[0] + S[0] / 2 && b.z + R > P[2] - S[2] / 2 && b.z - R < P[2] + S[2] / 2 && b.y + H > P[1] - S[1] / 2 - 0.02 && b.y < P[1] + S[1] / 2 + 0.05;
      if (hit && !touching.has(n)) { touching.add(n); if (ts) ts.fire(hrp); } else if (!hit && touching.has(n)) { touching.delete(n); if (te) te.fire(hrp); } };
    const list = touchActiveList();
    for (let i = 0; i < list.length; i++) test(list[i]);
  }

  // ---- globals i Lua
  function def(t, k, f, gen) { if (gen) f.gen = true; t.set(k, f); }
  const mk = o => LuaTable.obj(o);
  const ctor = (cls, fn) => { const t = new LuaTable(); return t; };
  const V3t = mk({ zero: new Vector3(0, 0, 0), one: new Vector3(1, 1, 1), xAxis: new Vector3(1, 0, 0), yAxis: new Vector3(0, 1, 0), zAxis: new Vector3(0, 0, 1) });
  def(V3t, 'new', (x = 0, y = 0, z = 0) => new Vector3(num(x, 1, 'new'), num(y, 2, 'new'), num(z, 3, 'new'))); GL.set('Vector3', V3t);
  const V2t = mk({ zero: new Vector2(), one: new Vector2(1, 1), xAxis: new Vector2(1, 0), yAxis: new Vector2(0, 1) }); def(V2t, 'new', (x = 0, y = 0) => new Vector2(x, y)); GL.set('Vector2', V2t);
  const C3 = new LuaTable(); GL.set('Color3', C3);
  def(C3, 'new', (r = 0, g = 0, b = 0) => new Color3(clamp(r, 0, 1), clamp(g, 0, 1), clamp(b, 0, 1))); def(C3, 'fromRGB', (r = 0, g = 0, b = 0) => new Color3(clamp(r, 0, 255) / 255, clamp(g, 0, 255) / 255, clamp(b, 0, 255) / 255));
  def(C3, 'fromHSV', (h, s, v) => new Color3(...hsv2rgb(h, s, v))); def(C3, 'fromHex', h => Color3.fromHex('#' + String(h).replace('#', ''))); def(C3, 'toHSV', c => Color3.methods.ToHSV(c));
  const UD = new LuaTable(); def(UD, 'new', (s = 0, o = 0) => new UDim(s, o)); GL.set('UDim', UD);
  const UD2 = new LuaTable(); GL.set('UDim2', UD2);
  def(UD2, 'new', (a = 0, b = 0, c, d) => a instanceof UDim ? new UDim2(a.s, a.o, b.s, b.o) : new UDim2(a, b, c || 0, d || 0)); def(UD2, 'fromScale', (x = 0, y = 0) => new UDim2(x, 0, y, 0)); def(UD2, 'fromOffset', (x = 0, y = 0) => new UDim2(0, x, 0, y));
  const CF = mk({ identity: new CFrame() }); GL.set('CFrame', CF);
  def(CF, 'new', (a, b, c, ...rest) => { if (a === undefined) return new CFrame(); if (a instanceof Vector3) { if (b instanceof Vector3) return cfLookAt([a.x, a.y, a.z], [b.x, b.y, b.z]); return new CFrame([a.x, a.y, a.z]); } if (rest.length >= 9) return new CFrame([a, b, c], rest.slice(0, 9)); return new CFrame([a, b, c]); });
  def(CF, 'Angles', (rx = 0, ry = 0, rz = 0) => new CFrame([0, 0, 0], mulM(mulM(RX(rx), RY(ry)), RZ(rz)))); CF.set('fromEulerAnglesXYZ', CF.get('Angles'));
  def(CF, 'fromOrientation', (rx = 0, ry = 0, rz = 0) => new CFrame([0, 0, 0], mulM(mulM(RY(ry), RX(rx)), RZ(rz)))); def(CF, 'fromEulerAnglesYXZ', (rx = 0, ry = 0, rz = 0) => new CFrame([0, 0, 0], mulM(mulM(RY(ry), RX(rx)), RZ(rz))));
  def(CF, 'lookAt', (at, to, up) => cfLookAt([at.x, at.y, at.z], [to.x, to.y, to.z], up ? [up.x, up.y, up.z] : undefined)); def(CF, 'fromAxisAngle', (ax, a) => { const l = Math.hypot(ax.x, ax.y, ax.z) || 1, x = ax.x / l, y = ax.y / l, z = ax.z / l, c = Math.cos(a), s = Math.sin(a), t = 1 - c; return new CFrame([0, 0, 0], [t * x * x + c, t * x * y - s * z, t * x * z + s * y, t * x * y + s * z, t * y * y + c, t * y * z - s * x, t * x * z - s * y, t * y * z + s * x, t * z * z + c]); });
  const TI = new LuaTable(); GL.set('TweenInfo', TI);
  def(TI, 'new', (t = 1, st, dir, rep = 0, rev = false, delay = 0) => new TweenInfo(t, st ? st.name : 'Quad', dir ? dir.name : 'Out', rep, !!rev, delay));
  const NR = new LuaTable(); def(NR, 'new', (a, b) => new NumberRange(a, b === undefined ? a : b)); GL.set('NumberRange', NR);
  const mkSeq = kind => { const t = new LuaTable(); def(t, 'new', (a, b) => { if (a instanceof LuaTable) return new Seq(kind, a.arr.map(k => [k.t, k.v])); return new Seq(kind, [[0, a], [1, b === undefined ? a : b]]); }); return t; };
  GL.set('ColorSequence', mkSeq('ColorSequence')); GL.set('NumberSequence', mkSeq('NumberSequence'));
  const kp = kind => { const t = new LuaTable(); def(t, 'new', (a, b) => new Keypoint(kind, a, b)); return t; }; GL.set('ColorSequenceKeypoint', kp('ColorSequenceKeypoint')); GL.set('NumberSequenceKeypoint', kp('NumberSequenceKeypoint'));
  const RN = new LuaTable(); def(RN, 'new', seed => new RandomGen(seed, host)); GL.set('Random', RN);
  const RP = new LuaTable(); def(RP, 'new', () => new RaycastParams()); GL.set('RaycastParams', RP);
  const RY_ = new LuaTable(); def(RY_, 'new', (o, d) => new Ray([o.x, o.y, o.z], [d.x, d.y, d.z])); GL.set('Ray', RY_);
  const InstT = new LuaTable(); def(InstT, 'new', (cls, parent) => newInstance(L.argStr(cls, 1, 'new'), parent)); GL.set('Instance', InstT);
  GL.set('Enum', new (class extends RData { get ltypeof() { return 'Enums'; } lget(k) { const e = ENUMS.get(k); if (!e) throw err(`${k} is not a valid Enum`); return e; } })());
  GL.set('game', wrap(gameN)); GL.set('Game', wrap(gameN)); GL.set('workspace', wrap(wsN)); GL.set('Workspace', wrap(wsN));
  def(GL, 'settings', () => new LuaTable()); def(GL, 'UserSettings', () => new LuaTable()); def(GL, 'version', () => '0.1'); def(GL, 'printidentity', () => { });
  const BC = new LuaTable(); def(BC, 'new', n => { const m = { 'Bright red': '#c4281c', 'Bright blue': '#0d69ac', 'Bright green': '#4b974b', 'White': '#f2f3f3', 'Black': '#1b2a35', 'Bright yellow': '#f5cd30', 'Medium stone grey': '#a3a2a5', 'Really red': '#ff0000', 'Really blue': '#0000ff', 'Lime green': '#00ff00' }; const c = Color3.fromHex(m[n] || '#a3a2a5'); const o = new RData(); o.lget = k => k === 'Color' ? c : k === 'Name' ? n : undefined; return o; }); GL.set('BrickColor', BC);

  // ---- skriptstart
  const scripts = [];
  const under = (n, root) => { for (let a = n.__par; a; a = a.__par) if (a === root) return true; return false; };
  function scriptCtx(n) {          // var körs skriptet? 'server' | 'client' | null (körs inte)
    if (n.cls === 'LocalScript') return (under(n, wsN) || under(n, sgN)) ? 'client' : null;
    if (n.cls === 'Script') {
      if (n.clientOnly) return null;          // Script skapat på klienten syns inte för servern -> körs aldrig
      if (n.p.RunContext === 'Client') return (under(n, wsN) || under(n, rsN) || under(n, sgN)) ? 'client' : null;
      return (under(n, wsN) || under(n, sssN)) ? 'server' : null;
    }
    return null;
  }
  const modCache = { server: new Map(), client: new Map() };
  function makeRequire(ctxName) {
    const cache = modCache[ctxName];
    const req = function* (m) {
      if (!(m instanceof RInst) || m.n.cls !== 'ModuleScript') throw err('Attempted to call require with invalid argument(s).');
      const node = m.n; let ent = cache.get(node);
      if (ent) {
        while (ent.state === 'loading') { if (ent.owner === host.curTh) throw err('Requested module was required recursively'); yield { k: 'wait', t: 0 }; }
        if (ent.state === 'error') throw ent.err; return [ent.val];
      }
      ent = { state: 'loading', owner: host.curTh }; cache.set(node, ent);
      try {
        const fn = L.runSource(host, node.p.Source || '', fullNameForScript(node), { script: m, require: req }, ctxName);
        const res = yield* L.callv(fn, []), arr = Array.isArray(res) ? res : [res];
        if (arr.length !== 1) throw err('Module code did not return exactly one value');
        ent.val = arr[0]; ent.state = 'done'; return [ent.val];
      } catch (e) { ent.state = 'error'; ent.err = e; throw e; }
    };
    req.gen = true; return req;
  }
  // Studio-testläge: trädet har ändrats utifrån (Explorer/Properties). Länka om, avsluta borttagna noder, starta nya skript.
  let known = new Set();
  const allNodes = () => { const s = new Set(); for (const k of ROOT_KEYS) walk(map[k], x => s.add(x)); return s; };
  rbx.rescan = () => {
    touchCache = touchActive = null;
    linkTree(map.workspace, wsN); linkTree(map.startergui, sgN); linkTree(map.serverscriptservice, sssN); linkTree(map.replicatedstorage, rsN); linkTree(map.serverstorage, ssN);
    const now = allNodes();
    for (const n of known) if (!now.has(n)) { n.destroyed = true; if (n.threads) for (const t of n.threads) t.status = 'dead'; if (n.audio) n.audio.pause(); }
    known = now; dirty.tree = true;
    return startScriptsIn([sssN, wsN, sgN, rsN]);
  };
  setTimeout(() => { known = allNodes(); }, 0);
  rbx.reloadModules = () => { modCache.server.clear(); modCache.client.clear(); };
  function startScriptsIn(list) {
    const out = [];
    for (const root of list) (function go(n) { if ((n.cls === 'LocalScript' || n.cls === 'Script') && !n.p.Disabled && !n.started && scriptCtx(n)) out.push(n); for (const c of n.c) go(c); })(root);
    out.sort((a, b) => (scriptCtx(a) === 'server' ? 0 : 1) - (scriptCtx(b) === 'server' ? 0 : 1));      // serverskript först
    for (const n of out) {
      n.started = true; const name = fullNameForScript(n), cx = scriptCtx(n);
      try {
        const fn = L.runSource(host, n.p.Source, name, { script: wrap(n), require: makeRequire(cx) }, cx);
        const th = sched.spawn(fn, [], false, name); (n.threads = n.threads || []).push(th);
      } catch (e) { log(e instanceof LuaError ? e.value : String(e && e.message || e), 'error'); }
    }
    return out.length;
  }
  const fullNameForScript = n => { const p = fullName(n); return p.length > 60 ? n.name : p; };
  rbx.start = () => {
    installInput(); const n = startScriptsIn([sssN, wsN, sgN, rsN]);
    if (n) { let sv = 0; for (const k of ROOT_KEYS) walk(map[k], x => { if (x.started) sv += x.cls === 'Script' ? 1 : 0; }); log(`Started ${n} script${n === 1 ? '' : 's'} (${sv} server Script${sv === 1 ? '' : 's'}, ${n - sv} LocalScript${n - sv === 1 ? '' : 's'})`, 'info'); }
    // spelaren ansluter efter att serverskripten hunnit koppla sig: PlayerAdded -> CharacterAdded (bara till serverskript; klienten har redan sin karaktär)
    later(() => { joined = true; const ps = services.Players.__w && services.Players.__w.sigs.get('PlayerAdded'); fireCtx(ps, 'server', wrap(playerNode)); later(() => fireCtx(playerNode.__w && playerNode.__w.sigs.get('CharacterAdded'), 'server', wrap(charNode))); });
    return n;
  };
  rbx.hasScripts = () => { let f = false; for (const k of ROOT_KEYS) walk(map[k], n => { if ((n.cls === 'LocalScript' || n.cls === 'Script') && !n.p.Disabled) f = true; }); return f; };
  // Kommandorad i utvecklar-konsolen: kör Lua i klientkontext så att game.Players.LocalPlayer finns (som Client-vyn i Roblox Developer Console)
  rbx.eval = src => {
    try {
      const fn = L.runSource(host, String(src), 'commandbar', { require: makeRequire('client') }, 'client');
      sched.spawn(fn, [], false, 'commandbar');
      return null;
    } catch (e) { return e instanceof LuaError ? e.value : String(e && e.message || e); }
  };

  // ---- per-frame
  rbx.tick = dt => {
    syncChar();
    const hb = services.RunService.__w; const rsw = wrap(services.RunService);
    const rs = rsw.sigs.get('RenderStepped'); if (rs && rs.active) rs.fire(dt);
    const pr = rsw.sigs.get('PreRender'); if (pr && pr.active) pr.fire(dt);
    if (renderSteps.size) {                                  // sorterad lista cachas (byggs bara naer uppsaettningen aendras)
      if (!renderSorted || renderSortedN !== renderSteps.size) { renderSorted = [...renderSteps.values()].sort((a, b) => a.prio - b.prio); renderSortedN = renderSteps.size; }
      for (const s of renderSorted) sched.spawn(s.fn, [dt]);
    } else renderSorted = null;
    const st = rsw.sigs.get('Stepped'); if (st && st.active) st.fire(sched.time, dt);
    if (tweens.size) for (const t of [...tweens]) t.step(dt);
    touchCheck();
    const h = rsw.sigs.get('Heartbeat'); if (h && h.active) h.fire(dt);
    const ps = rsw.sigs.get('PostSimulation'); if (ps && ps.active) ps.fire(dt); const pre = rsw.sigs.get('PreSimulation'); if (pre && pre.active) pre.fire(dt);
    sched.tick(dt);
  };
  rbx.seatLast = null;
  rbx.seated = (seatNode, active) => {
    const prev = rbx.seatLast; rbx.seatLast = seatNode || null;
    const s = humNode.__w && humNode.__w.sigs.get('Seated'); if (s) s.fire(active, seatNode ? wrap(seatNode) : undefined);
    for (const sn of [prev, seatNode]) if (sn) { fireChanged(sn, 'Occupant'); }
    const ss = humNode.__w && humNode.__w.sigs.get('StateChanged'); void ss;
    fireChanged(humNode, 'Sit'); fireChanged(humNode, 'SeatPart');
  };
  rbx.jumped = () => { const s = humNode.__w && humNode.__w.sigs.get('Jumping'); if (s) s.fire(true); };
  rbx.wrap = wrap; rbx.nodes = { sss: sssN, player: playerNode, ws: wsN, sg: sgN, char: charNode, hrp: hrpNode, hum: humNode };
  rbx.services = services; rbx.camNode = camN;
  rbx.damage = d => ctx.hum.takeDamage(d);
  return rbx;
}
export const checkSyntax = L.checkSyntax;
