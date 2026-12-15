// Luau-tolkare i JavaScript (ingen DOM, ingen three.js). Stöder det mesta av språket: continue, +=, ``-strängar, if-uttryck,
// typ-annoteringar (ignoreras), metatabeller, coroutines, closures, Lua-mönster, string/table/math/os/bit32-biblioteken.
// Skript körs som generatorer så att task.wait()/events kan pausa dem utan att blockera webbläsaren.

export class LuaError { constructor(v, pos) { this.value = v; this.pos = !!pos; } }
const STEP_LIMIT = 4e6;
export const interp = { steps: 0, line: 0, chunk: 'LocalScript', depth: 0 };
let uid = 0;
const addr = o => o.__id || (Object.defineProperty(o, '__id', { value: '0x' + (0x1000 + (++uid) * 24).toString(16).padStart(8, '0') }), o.__id);

// ---------------------------------------------------------------- värden
export class LuaTable {
  constructor() { this.arr = []; this.hash = new Map(); this.meta = null; this.frozen = false; }
  get(k) {
    if (typeof k === 'number' && k >= 1 && k <= this.arr.length && Number.isInteger(k)) return this.arr[k - 1];
    return this.hash.get(k);
  }
  set(k, v) {
    if (typeof k === 'number') {
      if (k !== k) throw new LuaError('table index is NaN');
      if (Number.isInteger(k)) {
        const n = this.arr.length;
        if (k >= 1 && k <= n) { this.arr[k - 1] = v; if (v === undefined && k === n) { this.arr.pop(); while (this.arr.length && this.arr[this.arr.length - 1] === undefined) this.arr.pop(); } return; }
        if (k === n + 1) { if (v === undefined) { this.hash.delete(k); return; } this.arr.push(v); this.hash.delete(k); while (this.hash.has(this.arr.length + 1)) { const nk = this.arr.length + 1; this.arr.push(this.hash.get(nk)); this.hash.delete(nk); } return; }
      }
    }
    if (k === undefined) throw new LuaError('table index is nil');
    if (v === undefined) this.hash.delete(k); else this.hash.set(k, v);
  }
  length() { return this.arr.length; }
  keys() { const o = []; for (let i = 0; i < this.arr.length; i++) if (this.arr[i] !== undefined) o.push(i + 1); for (const k of this.hash.keys()) o.push(k); return o; }
  static from(list) { const t = new LuaTable(); for (let i = 0; i < list.length; i++) t.set(i + 1, list[i]); return t; }
  static obj(o) { const t = new LuaTable(); for (const k in o) t.set(k, o[k]); return t; }
}
export class LuaFunction { constructor(node, env, name) { this.node = node; this.env = env; this.name = name; } }
export class LuaThread { constructor(gen, fn) { this.gen = gen; this.fn = fn; this.status = 'suspended'; this.wake = 0; } }
export function fnCtx(f) { let s = f && f.env; while (s && s.p) s = s.p; return (s && s.g && s.g.ctx) || null; }   // 'server' | 'client' | null (vilket script funktionen kommer från)
class Scope { constructor(p) { this.v = new Map(); this.p = p; this.va = null; } }
class ReturnSig { constructor(v) { this.v = v; } }
const BREAK = { b: 1 }, CONTINUE = { c: 1 };

export function typeOf(v) {
  if (v === undefined || v === null) return 'nil';
  switch (typeof v) { case 'boolean': return 'boolean'; case 'number': return 'number'; case 'string': return 'string'; case 'function': return 'function'; }
  if (v instanceof LuaTable) return 'table'; if (v instanceof LuaFunction) return 'function'; if (v instanceof LuaThread) return 'thread';
  return 'userdata';
}
export const typeofRbx = v => { const t = typeOf(v); return t === 'userdata' ? (v.ltypeof || 'userdata') : t; };
export function numStr(n) {
  if (n !== n) return 'nan';
  if (n === Infinity) return 'inf'; if (n === -Infinity) return '-inf';
  if (Number.isInteger(n) && Math.abs(n) < 1e15) return String(n);
  let s = n.toPrecision(14);
  if (s.includes('e')) { let [m, e] = s.split('e'); if (m.includes('.')) m = m.replace(/0+$/, '').replace(/\.$/, ''); const ev = parseInt(e); return m + 'e' + (ev < 0 ? '-' : '+') + String(Math.abs(ev)).padStart(2, '0'); }
  if (s.includes('.')) s = s.replace(/0+$/, '').replace(/\.$/, '');
  return s;
}
export function tostr(v) {
  switch (typeof v) {
    case 'undefined': return 'nil'; case 'boolean': return v ? 'true' : 'false'; case 'number': return numStr(v); case 'string': return v;
    case 'function': return 'function: builtin: ' + addr(v);
  }
  if (v === null) return 'nil';
  if (v instanceof LuaTable) {
    const mt = mmeta(v, '__tostring'); if (mt !== undefined) { const r = callSync(mt, [v]); if (typeof r[0] !== 'string') throw new LuaError("'__tostring' must return a string"); return r[0]; }
    return 'table: ' + addr(v);
  }
  if (v instanceof LuaFunction) return 'function: ' + addr(v);
  if (v instanceof LuaThread) return 'thread: ' + addr(v);
  return v.ltostr ? v.ltostr() : 'userdata: ' + addr(v);
}
const mmeta = (t, n) => t.meta ? t.meta.get(n) : undefined;
const truthy = v => v !== undefined && v !== false && v !== null;

// ---------------------------------------------------------------- fel
export function rtErr(msg, line) { return new LuaError(`${interp.chunk}:${line || interp.line}: ${msg}`, true); }
function describe(v) { const t = typeofRbx(v); return t; }

// ---------------------------------------------------------------- lexer
const KW = new Set(['and', 'break', 'do', 'else', 'elseif', 'end', 'false', 'for', 'function', 'if', 'in', 'local', 'nil', 'not', 'or', 'repeat', 'return', 'then', 'true', 'until', 'while']);
class SyntaxErr { constructor(msg, line) { this.msg = msg; this.line = line; } }
function lex(src, line0 = 1) {
  const T = []; let i = 0, line = line0; const n = src.length;
  const push = (t, v, extra) => T.push({ t, v, line, ...extra });
  const longBracket = () => { // vid [ eller --[ : returnerar [text, nytt i] eller null
    let j = i; if (src[j] !== '[') return null; j++; let lvl = 0; while (src[j] === '=') { lvl++; j++; } if (src[j] !== '[') return null; j++;
    const close = ']' + '='.repeat(lvl) + ']', e = src.indexOf(close, j); if (e < 0) throw new SyntaxErr('unfinished long string', line);
    let text = src.slice(j, e); if (text[0] === '\n') text = text.slice(1); for (const c of src.slice(i, e + close.length)) if (c === '\n') line++;
    i = e + close.length; return text;
  };
  while (i < n) {
    const c = src[i];
    if (c === '\n') { line++; i++; continue; }
    if (c === ' ' || c === '\t' || c === '\r') { i++; continue; }
    if (c === '-' && src[i + 1] === '-') {
      i += 2; if (src[i] === '[') { const save = i, sl = line; const t = longBracket(); if (t !== null) continue; i = save; line = sl; }
      while (i < n && src[i] !== '\n') i++; continue;
    }
    if (/[A-Za-z_]/.test(c)) { let j = i + 1; while (j < n && /[A-Za-z0-9_]/.test(src[j])) j++; const w = src.slice(i, j); i = j; push(KW.has(w) ? 'kw' : 'name', w); continue; }
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(src[i + 1] || ''))) {
      let j = i, v;
      if (c === '0' && /[xX]/.test(src[i + 1] || '')) { j += 2; while (/[0-9a-fA-F_]/.test(src[j] || '')) j++; v = parseInt(src.slice(i + 2, j).replace(/_/g, ''), 16); }
      else if (c === '0' && /[bB]/.test(src[i + 1] || '')) { j += 2; while (/[01_]/.test(src[j] || '')) j++; v = parseInt(src.slice(i + 2, j).replace(/_/g, ''), 2); }
      else { while (/[0-9_]/.test(src[j] || '')) j++; if (src[j] === '.') { j++; while (/[0-9_]/.test(src[j] || '')) j++; } if (/[eE]/.test(src[j] || '')) { j++; if (/[+-]/.test(src[j] || '')) j++; while (/[0-9]/.test(src[j] || '')) j++; } v = parseFloat(src.slice(i, j).replace(/_/g, '')); }
      if (/[A-Za-z_]/.test(src[j] || '')) throw new SyntaxErr('malformed number', line);
      i = j; push('num', v); continue;
    }
    if (c === '"' || c === "'") {
      let j = i + 1, out = '';
      while (true) {
        if (j >= n || src[j] === '\n') throw new SyntaxErr('unfinished string', line);
        const d = src[j];
        if (d === c) { j++; break; }
        if (d === '\\') {
          j++; const e = src[j];
          const map = { n: '\n', t: '\t', r: '\r', a: '\x07', b: '\b', f: '\f', v: '\v', '\\': '\\', '"': '"', "'": "'", '\n': '\n' };
          if (e in map) { out += map[e]; if (e === '\n') line++; j++; }
          else if (e === 'x') { out += String.fromCharCode(parseInt(src.substr(j + 1, 2), 16)); j += 3; }
          else if (e === 'z') { j++; while (/\s/.test(src[j] || '')) { if (src[j] === '\n') line++; j++; } }
          else if (e === 'u') { const m = /^\{([0-9a-fA-F]+)\}/.exec(src.slice(j + 1)); if (!m) throw new SyntaxErr('invalid unicode escape', line); out += String.fromCodePoint(parseInt(m[1], 16)); j += 1 + m[0].length; }
          else if (/[0-9]/.test(e)) { let k = j; while (k < j + 3 && /[0-9]/.test(src[k])) k++; out += String.fromCharCode(parseInt(src.slice(j, k), 10)); j = k; }
          else throw new SyntaxErr('invalid escape sequence', line);
        } else { out += d; j++; }
      }
      i = j; push('str', out); continue;
    }
    if (c === '`') {
      let j = i + 1, cur = ''; const parts = [], l0 = line;
      while (true) {
        if (j >= n) throw new SyntaxErr('unfinished string', line);
        const d = src[j];
        if (d === '`') { j++; break; }
        if (d === '\\') { const e = src[j + 1]; const map = { n: '\n', t: '\t', '\\': '\\', '`': '`', '{': '{', '"': '"', "'": "'" }; cur += e in map ? map[e] : e; j += 2; continue; }
        if (d === '{') {
          let depth = 1, k = j + 1; while (k < n && depth) { if (src[k] === '{') depth++; else if (src[k] === '}') depth--; k++; }
          if (depth) throw new SyntaxErr('unfinished interpolation', line);
          parts.push(cur); cur = ''; parts.push({ src: src.slice(j + 1, k - 1), line }); j = k; continue;
        }
        if (d === '\n') line++;
        cur += d; j++;
      }
      parts.push(cur); i = j; T.push({ t: 'interp', v: parts, line: l0 }); continue;
    }
    if (c === '[') { const save = i, sl = line; const t = longBracket(); if (t !== null) { T.push({ t: 'str', v: t, line: sl }); continue; } i = save; line = sl; }
    const three = src.substr(i, 3), two = src.substr(i, 2);
    if (three === '...') { push('op', '...'); i += 3; continue; }
    if (three === '//=' || three === '..=') { push('op', three); i += 3; continue; }
    if (['==', '~=', '<=', '>=', '..', '//', '+=', '-=', '*=', '/=', '%=', '^=', '::', '->'].includes(two)) { push('op', two); i += 2; continue; }
    if ('+-*/%^#<>=(){}[];:,.|&?~'.includes(c)) { push('op', c); i++; continue; }
    throw new SyntaxErr(`unexpected symbol '${c}'`, line);
  }
  T.push({ t: 'eof', v: '<eof>', line });
  return T;
}

// ---------------------------------------------------------------- parser
const BIN = { or: [1, 1], and: [2, 2], '<': [3, 3], '>': [3, 3], '<=': [3, 3], '>=': [3, 3], '~=': [3, 3], '==': [3, 3], '..': [5, 4], '+': [6, 6], '-': [6, 6], '*': [7, 7], '/': [7, 7], '//': [7, 7], '%': [7, 7], '^': [10, 9] };
const UNP = 8;
function parse(src, line0 = 1, exprMode = false) {
  const T = lex(src, line0); let p = 0;
  const cur = () => T[p], nx = k => T[p + k] || T[T.length - 1];
  const err = (m, t = cur()) => { throw new SyntaxErr(m, t.line); };
  const isOp = v => cur().t === 'op' && cur().v === v, isKw = v => cur().t === 'kw' && cur().v === v;
  const acceptOp = v => isOp(v) ? (p++, true) : false, acceptKw = v => isKw(v) ? (p++, true) : false;
  const expectOp = v => { if (!acceptOp(v)) err(`expected '${v}' near '${cur().v}'`); };
  const expectKw = v => { if (!acceptKw(v)) err(`expected '${v}' near '${cur().v}'`); };
  const name = () => { if (cur().t !== 'name') err(`expected identifier near '${cur().v}'`); return T[p++].v; };
  function skipType() {
    const simple = () => {
      while (acceptOp('?')) { }
      const t = cur();
      if (t.t === 'str') { p++; }
      else if (t.t === 'kw' && (t.v === 'nil' || t.v === 'true' || t.v === 'false')) p++;
      else if (t.t === 'name' && t.v === 'typeof' && nx(1).v === '(') { p++; balanced('(', ')'); }
      else if (t.t === 'name') { p++; while (isOp('.') && nx(1).t === 'name') { p += 2; } if (isOp('<')) { p++; let d = 1; while (d && cur().t !== 'eof') { if (isOp('<')) d++; else if (isOp('>')) d--; p++; } } }
      else if (isOp('{')) balanced('{', '}');
      else if (isOp('(')) { balanced('(', ')'); if (acceptOp('->')) skipType(); }
      else if (isOp('...')) { p++; skipType(); }
      else err(`unexpected type near '${t.v}'`);
      while (acceptOp('?')) { }
    };
    simple(); while (isOp('|') || isOp('&')) { p++; simple(); }
  }
  function balanced(o, c) { let d = 0; do { if (isOp(o)) d++; else if (isOp(c)) d--; if (cur().t === 'eof') err('unbalanced'); p++; } while (d > 0); }
  function skipGenerics() { if (isOp('<')) { p++; let d = 1; while (d && cur().t !== 'eof') { if (isOp('<')) d++; else if (isOp('>')) d--; p++; } } }

  function block(...ends) {
    const body = [];
    while (true) {
      const t = cur();
      if (t.t === 'eof' || (t.t === 'kw' && ends.includes(t.v))) break;
      if (acceptOp(';')) continue;
      const s = statement(); body.push(s);
      if (s.t === 'Return' || s.t === 'Break') { acceptOp(';'); if (cur().t !== 'eof' && !(cur().t === 'kw' && ends.includes(cur().v))) err(`'${cur().v}' unexpected after ${s.t.toLowerCase()}`); break; }
      if (s.t === 'Continue') { acceptOp(';'); }
    }
    return body;
  }
  function funcBody(line, isMethod) {
    skipGenerics(); expectOp('('); const params = isMethod ? ['self'] : []; let vararg = false;
    if (!isOp(')')) do { if (acceptOp('...')) { vararg = true; if (acceptOp(':')) skipType(); break; } params.push(name()); if (acceptOp(':')) skipType(); } while (acceptOp(','));
    expectOp(')'); if (acceptOp(':')) skipType();
    const body = block('end'); expectKw('end'); return { t: 'Function', params, vararg, body, line };
  }
  function statement() {
    const t = cur(), line = t.line;
    if (t.t === 'kw') {
      switch (t.v) {
        case 'if': { p++; const clauses = []; let els = null; let c = expr(); expectKw('then'); clauses.push([c, block('elseif', 'else', 'end')]);
          while (true) { if (acceptKw('elseif')) { c = expr(); expectKw('then'); clauses.push([c, block('elseif', 'else', 'end')]); } else if (acceptKw('else')) { els = block('end'); expectKw('end'); break; } else { expectKw('end'); break; } }
          return { t: 'If', clauses, els, line }; }
        case 'while': { p++; const c = expr(); expectKw('do'); const b = block('end'); expectKw('end'); return { t: 'While', c, b, line }; }
        case 'do': { p++; const b = block('end'); expectKw('end'); return { t: 'Do', b, line }; }
        case 'for': {
          p++; const n1 = name();
          if (isOp('=')) { p++; const a = expr(); expectOp(','); const b = expr(); const c = acceptOp(',') ? expr() : null; expectKw('do'); const body = block('end'); expectKw('end'); return { t: 'NumFor', v: n1, a, b, c, body, line }; }
          const names = [n1]; if (acceptOp(':')) skipType(); while (acceptOp(',')) { names.push(name()); if (acceptOp(':')) skipType(); }
          expectKw('in'); const exps = [expr()]; while (acceptOp(',')) exps.push(expr()); expectKw('do'); const body = block('end'); expectKw('end');
          return { t: 'GenFor', names, exps, body, line }; }
        case 'repeat': { p++; const b = block('until'); expectKw('until'); const c = expr(); return { t: 'Repeat', b, c, line }; }
        case 'function': {
          p++; let target = { t: 'Name', v: name(), line }; let isMethod = false; let fname = target.v;
          while (isOp('.') || isOp(':')) { const colon = isOp(':'); p++; const k = name(); fname += (colon ? ':' : '.') + k; target = { t: 'Index', o: target, k: { t: 'String', v: k }, line }; if (colon) { isMethod = true; break; } }
          const f = funcBody(line, isMethod); f.name = fname; return { t: 'Assign', targets: [target], exps: [f], line }; }
        case 'local': {
          p++;
          if (acceptKw('function')) { const nm = name(); const f = funcBody(line, false); f.name = nm; return { t: 'LocalFunction', name: nm, f, line }; }
          const names = []; do { names.push(name()); if (acceptOp(':')) skipType(); } while (acceptOp(','));
          const exps = []; if (acceptOp('=')) { do exps.push(expr()); while (acceptOp(',')); }
          return { t: 'Local', names, exps, line }; }
        case 'return': { p++; const exps = []; if (!(cur().t === 'eof' || isOp(';') || (cur().t === 'kw' && ['end', 'else', 'elseif', 'until'].includes(cur().v)))) { do exps.push(expr()); while (acceptOp(',')); } return { t: 'Return', exps, line }; }
        case 'break': p++; return { t: 'Break', line };
      }
    }
    if (t.t === 'name') {
      if (t.v === 'continue' && !(nx(1).t === 'op' && ['=', '.', ':', '(', '[', ',', '+=', '-=', '*=', '/=', '..='].includes(nx(1).v))) { p++; return { t: 'Continue', line }; }
      if (t.v === 'type' && nx(1).t === 'name' && (nx(2).v === '=' || nx(2).v === '<')) { p++; p++; skipGenerics(); expectOp('='); skipType(); return { t: 'Do', b: [], line }; }
      if (t.v === 'export' && nx(1).v === 'type') { p += 2; name(); skipGenerics(); expectOp('='); skipType(); return { t: 'Do', b: [], line }; }
    }
    const e = suffixed();
    if (isOp('=') || isOp(',')) {
      const targets = [e]; while (acceptOp(',')) targets.push(suffixed()); expectOp('=');
      for (const x of targets) if (x.t !== 'Name' && x.t !== 'Index') err('cannot assign to this expression', t);
      const exps = [expr()]; while (acceptOp(',')) exps.push(expr()); return { t: 'Assign', targets, exps, line };
    }
    const cop = cur().t === 'op' && ['+=', '-=', '*=', '/=', '//=', '%=', '^=', '..='].includes(cur().v) ? cur().v : null;
    if (cop) { p++; if (e.t !== 'Name' && e.t !== 'Index') err('cannot assign to this expression', t); return { t: 'CompoundAssign', op: cop.slice(0, -1), target: e, e: expr(), line }; }
    if (e.t !== 'Call' && e.t !== 'Method') err('syntax error near \'' + cur().v + '\'', t);
    return { t: 'CallStat', e, line };
  }
  function primary() {
    const t = cur(), line = t.line;
    if (t.t === 'name') { p++; return { t: 'Name', v: t.v, line }; }
    if (isOp('(')) { p++; const e = expr(); expectOp(')'); return { t: 'Paren', e, line }; }
    return err(`unexpected symbol near '${t.v}'`);
  }
  function callArgs() {
    const t = cur();
    if (t.t === 'str') { p++; return [{ t: 'String', v: t.v }]; }
    if (t.t === 'interp') return [simple()];
    if (isOp('{')) return [tableCons()];
    expectOp('('); const a = []; if (!isOp(')')) do a.push(expr()); while (acceptOp(',')); expectOp(')'); return a;
  }
  function suffixed() {
    let e = primary();
    while (true) {
      const t = cur(), line = t.line;
      if (isOp('.')) { p++; e = { t: 'Index', o: e, k: { t: 'String', v: name() }, line }; }
      else if (isOp('[')) { p++; const k = expr(); expectOp(']'); e = { t: 'Index', o: e, k, line }; }
      else if (isOp(':')) { p++; const m = name(); e = { t: 'Method', o: e, m, args: callArgs(), line }; }
      else if (isOp('(') || isOp('{') || t.t === 'str' || t.t === 'interp') { if (isOp('(') && t.line > T[p - 1].line + 0 && false) err('ambiguous syntax'); e = { t: 'Call', f: e, args: callArgs(), line }; }
      else break;
    }
    return e;
  }
  function tableCons() {
    const line = cur().line; expectOp('{'); const arr = [], hash = []; const items = [];
    while (!isOp('}')) {
      if (isOp('[')) { p++; const k = expr(); expectOp(']'); expectOp('='); items.push({ k, v: expr() }); }
      else if (cur().t === 'name' && nx(1).t === 'op' && nx(1).v === '=') { const k = { t: 'String', v: name() }; p++; items.push({ k, v: expr() }); }
      else items.push({ v: expr() });
      if (!acceptOp(',') && !acceptOp(';')) break;
    }
    expectOp('}'); return { t: 'Table', items, line };
  }
  function simple() {
    const t = cur(), line = t.line;
    switch (t.t) {
      case 'num': p++; return { t: 'Number', v: t.v };
      case 'str': p++; return { t: 'String', v: t.v };
      case 'interp': { p++; const parts = t.v.map(x => typeof x === 'string' ? x : (() => { return parse(x.src, x.line, true).expr; })()); return { t: 'Interp', parts, line }; }
      case 'kw':
        if (t.v === 'nil') { p++; return { t: 'Nil' }; } if (t.v === 'true') { p++; return { t: 'True' }; } if (t.v === 'false') { p++; return { t: 'False' }; }
        if (t.v === 'function') { p++; return funcBody(line, false); }
        if (t.v === 'if') { p++; const c = expr(); expectKw('then'); const a = expr(); const clauses = [[c, a]]; let els; while (true) { if (acceptKw('elseif')) { const c2 = expr(); expectKw('then'); clauses.push([c2, expr()]); } else { expectKw('else'); els = expr(); break; } } return { t: 'IfExp', clauses, els, line }; }
        break;
      case 'op': if (t.v === '...') { p++; return { t: 'Vararg', line }; } if (t.v === '{') return tableCons(); break;
    }
    return suffixed();
  }
  function expr(limit = 0) {
    let l, t = cur();
    if (t.t === 'kw' && t.v === 'not') { p++; l = { t: 'Unop', op: 'not', e: expr(UNP), line: t.line }; }
    else if (t.t === 'op' && (t.v === '-' || t.v === '#')) { p++; l = { t: 'Unop', op: t.v, e: expr(UNP), line: t.line }; }
    else l = simple();
    while (acceptOp('::')) skipType();
    while (true) {
      const o = cur(); const op = (o.t === 'op' || o.t === 'kw') ? o.v : null; const pr = op && BIN[op];
      if (!pr || pr[0] <= limit) break;
      p++; const r = expr(pr[1]); l = { t: op === 'and' ? 'And' : op === 'or' ? 'Or' : 'Bin', op, a: l, b: r, line: o.line };
      while (acceptOp('::')) skipType();
    }
    return l;
  }
  // delparser för ``-uttryck: parse() anropas rekursivt och returnerar .expr
  const out = { body: null, expr: null };
  if (exprMode) { out.expr = expr(); if (cur().t !== 'eof') err(`unexpected '${cur().v}' in interpolation`); return out; }
  out.body = block(); if (cur().t !== 'eof') err(`unexpected '${cur().v}'`);
  return out;
}
export function compile(src, chunk = 'LocalScript') {
  try { return parse(src, 1).body; } catch (e) { if (e instanceof SyntaxErr) throw new LuaError(`${chunk}:${e.line}: ${e.msg}`, true); throw e; }
}

// ---------------------------------------------------------------- evaluering
function arith(op, a, b, line) {
  if (typeof a === 'number' && typeof b === 'number') {
    switch (op) { case '+': return a + b; case '-': return a - b; case '*': return a * b; case '/': return a / b; case '//': return Math.floor(a / b); case '%': return b === 0 ? NaN : a - Math.floor(a / b) * b; case '^': return Math.pow(a, b); }
  }
  const mm = { '+': '__add', '-': '__sub', '*': '__mul', '/': '__div', '//': '__idiv', '%': '__mod', '^': '__pow' }[op];
  for (const x of [a, b]) {
    if (x instanceof LuaTable && x.meta) { const h = x.meta.get(mm); if (h !== undefined) return callSync(h, [a, b])[0]; }
    else if (x && typeof x === 'object' && x.larith) { const r = x.larith(op, a, b); if (r !== undefined) return r; }
  }
  const na = typeof a === 'string' ? Number(a) : a, nb = typeof b === 'string' ? Number(b) : b;
  if (typeof na === 'number' && typeof nb === 'number' && na === na && nb === nb && (typeof a === 'string' || typeof b === 'string') && (a !== '' && b !== '')) return arith(op, na, nb, line);
  throw rtErr(`attempt to perform arithmetic (${{ '+': 'add', '-': 'sub', '*': 'mul', '/': 'div', '//': 'idiv', '%': 'mod', '^': 'pow' }[op]}) on ${describe(a)} and ${describe(b)}`, line);
}
function eq(a, b) {
  if (a === b) return true;
  if (a == null && b == null) return true;
  if (a instanceof LuaTable && b instanceof LuaTable) { const h = (mmeta(a, '__eq')) || (mmeta(b, '__eq')); if (h !== undefined) return truthy(callSync(h, [a, b])[0]); return false; }
  if (a && b && typeof a === 'object' && typeof b === 'object' && a.leq) return a.leq(b);
  return false;
}
function lessThan(a, b, line, orEq) {
  if (typeof a === 'number' && typeof b === 'number') return orEq ? a <= b : a < b;
  if (typeof a === 'string' && typeof b === 'string') return orEq ? a <= b : a < b;
  const mm = orEq ? '__le' : '__lt';
  for (const x of [a, b]) {
    if (x instanceof LuaTable && x.meta) { const h = x.meta.get(mm); if (h !== undefined) return truthy(callSync(h, [a, b])[0]); }
    else if (x && typeof x === 'object' && x.lcmp) { const r = x.lcmp(a, b, orEq); if (r !== undefined) return r; }
  }
  throw rtErr(`attempt to compare ${describe(a)} ${orEq ? '<=' : '<'} ${describe(b)}`, line);
}
export const STRLIB = new LuaTable();
export function index(o, k, line) {
  if (o instanceof LuaTable) {
    const v = o.get(k); if (v !== undefined) return v;
    const mt = o.meta; if (!mt) return undefined; const h = mt.get('__index'); if (h === undefined) return undefined;
    if (h instanceof LuaTable) return index(h, k, line);
    return callSync(h, [o, k])[0];
  }
  if (typeof o === 'string') return STRLIB.get(k);
  if (o && typeof o === 'object' && o.lget) { interp.line = line || interp.line; return o.lget(k); }
  throw rtErr(`attempt to index ${describe(o)} with '${tostr(k)}'`, line);
}
export function setIndex(o, k, v, line) {
  if (o instanceof LuaTable) {
    if (o.frozen) throw rtErr('attempt to modify a readonly table', line);
    const mt = o.meta;
    if (mt && o.get(k) === undefined) { const h = mt.get('__newindex'); if (h !== undefined) { if (h instanceof LuaTable) return setIndex(h, k, v, line); callSync(h, [o, k, v]); return; } }
    if (k === undefined) throw rtErr('table index is nil', line); if (k !== k) throw rtErr('table index is NaN', line);
    o.set(k, v); return;
  }
  if (o && typeof o === 'object' && o.lset) { interp.line = line || interp.line; o.lset(k, v); return; }
  throw rtErr(`attempt to index ${describe(o)} with '${tostr(k)}'`, line);
}
function len(v, line) {
  if (typeof v === 'string') return v.length;
  if (v instanceof LuaTable) { const h = mmeta(v, '__len'); if (h !== undefined) return callSync(h, [v])[0]; return v.length(); }
  throw rtErr(`attempt to get length of ${describe(v)} value`, line);
}
function concat(a, b, line) {
  const ok = x => typeof x === 'string' || typeof x === 'number';
  if (ok(a) && ok(b)) return tostr(a) + tostr(b);
  for (const x of [a, b]) if (x instanceof LuaTable && x.meta) { const h = x.meta.get('__concat'); if (h !== undefined) return callSync(h, [a, b])[0]; }
  throw rtErr(`attempt to concatenate ${describe(ok(a) ? b : a)} value`, line);
}

function* callv(f, args, line) {
  if (++interp.steps > STEP_LIMIT) throw new LuaError(`${interp.chunk}: Script timeout: exhausted allowed execution time`, true);
  if (f instanceof LuaFunction) {
    const n = f.node, sc = new Scope(f.env), P = n.params;
    for (let i = 0; i < P.length; i++) sc.v.set(P[i], args[i]);
    if (n.vararg) sc.va = args.slice(P.length);
    if (++interp.depth > 190) { interp.depth--; throw rtErr('stack overflow', line); }
    const pc = interp.chunk; if (f.chunk) interp.chunk = f.chunk;
    try { const r = yield* execBlock(n.body, sc); return r instanceof ReturnSig ? r.v : []; }
    finally { interp.depth--; interp.chunk = pc; }
  }
  if (typeof f === 'function') {
    interp.line = line || interp.line;
    try {
      const r = f.gen ? yield* f(...args) : f(...args);
      return r === undefined ? [] : Array.isArray(r) ? r : [r];
    } catch (e) {
      if (e instanceof LuaError && !e.pos && typeof e.value === 'string') { e.value = `${interp.chunk}:${line || interp.line}: ${e.value}`; e.pos = true; }
      throw e;
    }
  }
  if (f instanceof LuaTable) { const h = mmeta(f, '__call'); if (h !== undefined) return yield* callv(h, [f, ...args], line); }
  else if (f && typeof f === 'object' && f.lcall) return yield* callv(f.lcall, args, line);
  throw rtErr(`attempt to call a ${describe(f)} value`, line);
}
export function callSync(f, args) {
  const g = callv(f, args); const r = g.next();
  if (!r.done) throw rtErr('attempt to yield across a metamethod/C-call boundary');
  return r.value;
}
const first = a => a[0];

function* evalMulti(n, sc) {
  if (n.t === 'Call') {
    const f = yield* ev(n.f, sc), args = yield* evalList(n.args, sc);
    return yield* callv(f, args, n.line);
  }
  if (n.t === 'Method') {
    const o = yield* ev(n.o, sc), f = index(o, n.m, n.line), args = yield* evalList(n.args, sc);
    if (f === undefined) throw rtErr(`${n.m} is not a valid member of ${describe(o) === 'userdata' ? (o.ltostr ? o.ltostr() : 'userdata') : describe(o)}`, n.line);
    return yield* callv(f, [o, ...args], n.line);
  }
  if (n.t === 'Vararg') { let s = sc; while (s && !s.va) s = s.p; return s ? s.va.slice() : []; }
  return [yield* ev(n, sc)];
}
function* evalList(list, sc) {
  const out = [];
  for (let i = 0; i < list.length; i++) {
    const e = list[i];
    if (i === list.length - 1 && (e.t === 'Call' || e.t === 'Method' || e.t === 'Vararg')) out.push(...(yield* evalMulti(e, sc)));
    else out.push(yield* ev(e, sc));
  }
  return out;
}
function lookup(sc, name) { for (let s = sc; s; s = s.p) { if (s.v.has(name)) return s; } return null; }
export const GLOBALS = new LuaTable();
function* ev(n, sc) {
  switch (n.t) {
    case 'Nil': return undefined; case 'True': return true; case 'False': return false;
    case 'Number': case 'String': return n.v;
    case 'Name': { let last = sc; for (let s = sc; s; s = s.p) { const v = s.v; if (v.has(n.v)) return v.get(n.v); last = s; } const g = last.g; return g ? index(g, n.v) : GLOBALS.get(n.v); }
    case 'Paren': return (yield* ev(n.e, sc));
    case 'Index': { const o = yield* ev(n.o, sc), k = yield* ev(n.k, sc); return index(o, k, n.line); }
    case 'Call': case 'Method': { const r = yield* evalMulti(n, sc); return r[0]; }
    case 'Vararg': { const r = yield* evalMulti(n, sc); return r[0]; }
    case 'Function': { const f = new LuaFunction(n, sc, n.name); f.chunk = interp.chunk; return f; }
    case 'And': { const a = yield* ev(n.a, sc); return truthy(a) ? yield* ev(n.b, sc) : a; }
    case 'Or': { const a = yield* ev(n.a, sc); return truthy(a) ? a : yield* ev(n.b, sc); }
    case 'Unop': {
      const v = yield* ev(n.e, sc);
      if (n.op === 'not') return !truthy(v);
      if (n.op === '#') return len(v, n.line);
      if (typeof v === 'number') return -v;
      if (v instanceof LuaTable && v.meta) { const h = v.meta.get('__unm'); if (h !== undefined) return callSync(h, [v, v])[0]; }
      else if (v && typeof v === 'object' && v.larith) { const r = v.larith('unm', v, v); if (r !== undefined) return r; }
      if (typeof v === 'string' && v.trim() !== '' && !isNaN(Number(v))) return -Number(v);
      throw rtErr(`attempt to perform arithmetic (unm) on ${describe(v)}`, n.line);
    }
    case 'Bin': {
      const a = yield* ev(n.a, sc), b = yield* ev(n.b, sc);
      switch (n.op) {
        case '==': return eq(a, b); case '~=': return !eq(a, b);
        case '<': return lessThan(a, b, n.line, false); case '<=': return lessThan(a, b, n.line, true);
        case '>': return lessThan(b, a, n.line, false); case '>=': return lessThan(b, a, n.line, true);
        case '..': return concat(a, b, n.line);
        default: return arith(n.op, a, b, n.line);
      }
    }
    case 'Table': {
      const t = new LuaTable(); let i = 1;
      for (let j = 0; j < n.items.length; j++) {
        const it = n.items[j];
        if (it.k) { const k = yield* ev(it.k, sc), v = yield* ev(it.v, sc); if (k === undefined) throw rtErr('table index is nil', n.line); t.set(k, v); }
        else if (j === n.items.length - 1 && (it.v.t === 'Call' || it.v.t === 'Method' || it.v.t === 'Vararg')) { const r = yield* evalMulti(it.v, sc); for (const x of r) t.set(i++, x); }
        else { const v = yield* ev(it.v, sc); if (v === undefined) i++; else t.set(i++, v); }
      }
      return t;
    }
    case 'IfExp': { for (const [c, v] of n.clauses) if (truthy(yield* ev(c, sc))) return yield* ev(v, sc); return yield* ev(n.els, sc); }
    case 'Interp': { let s = ''; for (const p of n.parts) s += typeof p === 'string' ? p : tostr(yield* ev(p, sc)); return s; }
  }
  throw new LuaError('internal: unknown expression ' + n.t);
}
function* assignTo(t, v, sc) {
  if (t.t === 'Name') { const s = lookup(sc, t.v); if (s) s.v.set(t.v, v); else { let r = sc; while (r.p) r = r.p; (r.g || GLOBALS).set(t.v, v); } }
  else { const o = yield* ev(t.o, sc), k = yield* ev(t.k, sc); setIndex(o, k, v, t.line); }
}
function* execBlock(list, parent) {
  const sc = list.some(s => s.t === 'Local' || s.t === 'LocalFunction') ? new Scope(parent) : parent;
  for (let i = 0; i < list.length; i++) { const r = yield* exec(list[i], sc); if (r !== undefined) return r; }
}
function* exec(s, sc) {
  switch (s.t) {
    case 'CallStat': yield* evalMulti(s.e, sc); return;
    case 'Local': { const vals = yield* evalList(s.exps, sc); for (let i = 0; i < s.names.length; i++) sc.v.set(s.names[i], vals[i]); return; }
    case 'LocalFunction': { sc.v.set(s.name, undefined); sc.v.set(s.name, (() => { const f = new LuaFunction(s.f, sc, s.name); f.chunk = interp.chunk; return f; })()); return; }
    case 'Assign': {
      if (s.targets.length === 1 && s.exps.length === 1) {
        const t = s.targets[0];
        if (t.t === 'Index') { const o = yield* ev(t.o, sc), k = yield* ev(t.k, sc), v = yield* ev(s.exps[0], sc); setIndex(o, k, v, t.line); }
        else yield* assignTo(t, yield* ev(s.exps[0], sc), sc);
        return;
      }
      const vals = yield* evalList(s.exps, sc); for (let i = 0; i < s.targets.length; i++) yield* assignTo(s.targets[i], vals[i], sc); return;
    }
    case 'CompoundAssign': {
      const t = s.target;
      if (t.t === 'Name') { const cur = yield* ev(t, sc), r = yield* ev(s.e, sc); yield* assignTo(t, s.op === '..' ? concat(cur, r, s.line) : arith(s.op, cur, r, s.line), sc); }
      else { const o = yield* ev(t.o, sc), k = yield* ev(t.k, sc), cur = index(o, k, s.line), r = yield* ev(s.e, sc); setIndex(o, k, s.op === '..' ? concat(cur, r, s.line) : arith(s.op, cur, r, s.line), s.line); }
      return;
    }
    case 'Do': return yield* execBlock(s.b, new Scope(sc));
    case 'If': { for (const [c, b] of s.clauses) if (truthy(yield* ev(c, sc))) return yield* execBlock(b, new Scope(sc)); if (s.els) return yield* execBlock(s.els, new Scope(sc)); return; }
    case 'While': {
      while (truthy(yield* ev(s.c, sc))) {
        if (++interp.steps > STEP_LIMIT) throw new LuaError(`${interp.chunk}:${s.line}: Script timeout: exhausted allowed execution time`, true);
        const r = yield* execBlock(s.b, new Scope(sc)); if (r === BREAK) break; if (r === CONTINUE) continue; if (r !== undefined) return r;
      } return;
    }
    case 'Repeat': {
      while (true) {
        if (++interp.steps > STEP_LIMIT) throw new LuaError(`${interp.chunk}:${s.line}: Script timeout: exhausted allowed execution time`, true);
        const inner = new Scope(sc); const r = yield* execBlock(s.b, inner); if (r === BREAK) break; if (r !== undefined && r !== CONTINUE) return r;
        if (truthy(yield* ev(s.c, inner))) break;
      } return;
    }
    case 'NumFor': {
      const a = yield* ev(s.a, sc), b = yield* ev(s.b, sc), c = s.c ? yield* ev(s.c, sc) : 1;
      if (typeof a !== 'number' || typeof b !== 'number' || typeof c !== 'number') throw rtErr("'for' initial value must be a number", s.line);
      if (c === 0) throw rtErr("'for' step is zero", s.line);
      for (let i = a; c > 0 ? i <= b : i >= b; i += c) {
        if (++interp.steps > STEP_LIMIT) throw new LuaError(`${interp.chunk}:${s.line}: Script timeout: exhausted allowed execution time`, true);
        const inner = new Scope(sc); inner.v.set(s.v, i);
        const r = yield* execBlock(s.body, inner); if (r === BREAK) break; if (r === CONTINUE) continue; if (r !== undefined) return r;
      } return;
    }
    case 'GenFor': {
      let [f, st, ctl] = yield* evalList(s.exps, sc);
      const bodyRun = function* (vals) {
        if (++interp.steps > STEP_LIMIT) throw new LuaError(`${interp.chunk}:${s.line}: Script timeout: exhausted allowed execution time`, true);
        const inner = new Scope(sc); for (let i = 0; i < s.names.length; i++) inner.v.set(s.names[i], vals[i]); return yield* execBlock(s.body, inner);
      };
      if (f instanceof LuaTable && !(f.meta && (f.meta.get('__call') || f.meta.get('__iter')))) { st = f; f = NEXT; ctl = undefined; }
      if (f === NEXT && st instanceof LuaTable) {
        const keys = st.keys();
        for (const k of keys) { const v = st.get(k); if (v === undefined) continue; const r = yield* bodyRun([k, v]); if (r === BREAK) break; if (r === CONTINUE) continue; if (r !== undefined) return r; }
        return;
      }
      if (f === IPAIRS_ITER && st instanceof LuaTable) {
        for (let i = 1; ; i++) { const v = st.get(i); if (v === undefined) break; const r = yield* bodyRun([i, v]); if (r === BREAK) break; if (r === CONTINUE) continue; if (r !== undefined) return r; }
        return;
      }
      while (true) {
        const rs = yield* callv(f, [st, ctl], s.line); if (rs[0] === undefined) break; ctl = rs[0];
        const r = yield* bodyRun(rs); if (r === BREAK) break; if (r === CONTINUE) continue; if (r !== undefined) return r;
      } return;
    }
    case 'Return': {
      if (s.exps.length === 1 && s.exps[0].t === 'Call') return new ReturnSig(yield* evalMulti(s.exps[0], sc));
      return new ReturnSig(yield* evalList(s.exps, sc));
    }
    case 'Break': return BREAK;
    case 'Continue': return CONTINUE;
  }
  throw new LuaError('internal: unknown statement ' + s.t);
}

// ---------------------------------------------------------------- standardbibliotek
const NEXT = function (t, k) {
  if (!(t instanceof LuaTable)) throw new LuaError("bad argument #1 to 'next' (table expected)");
  const keys = t.keys(); let i = k === undefined ? 0 : keys.indexOf(k) + 1; if (k !== undefined && i === 0) return undefined;
  for (; i < keys.length; i++) { const v = t.get(keys[i]); if (v !== undefined) return [keys[i], v]; }
  return undefined;
};
const IPAIRS_ITER = function (t, i) { i++; const v = index(t, i); return v === undefined ? undefined : [i, v]; };

function argErr(n, fname, msg) { return new LuaError(`bad argument #${n} to '${fname}' (${msg})`); }
const argNum = (v, n, fname, d) => { if (v === undefined && d !== undefined) return d; if (typeof v === 'number') return v; if (typeof v === 'string' && v.trim() !== '' && !isNaN(Number(v))) return Number(v); throw argErr(n, fname, `number expected, got ${v === undefined ? 'no value' : typeofRbx(v)}`); };
const argStr = (v, n, fname, d) => { if (v === undefined && d !== undefined) return d; if (typeof v === 'string') return v; if (typeof v === 'number') return numStr(v); throw argErr(n, fname, `string expected, got ${v === undefined ? 'no value' : typeofRbx(v)}`); };
const argTab = (v, n, fname) => { if (v instanceof LuaTable) return v; throw argErr(n, fname, `table expected, got ${v === undefined ? 'no value' : typeofRbx(v)}`); };

// ----- Lua-mönster
const L_ESC = '%';
function classMatch(c, cl) {
  const ch = c.charCodeAt(0); let r;
  switch (cl.toLowerCase()) {
    case 'a': r = /[A-Za-z]/.test(c); break; case 'd': r = ch >= 48 && ch <= 57; break; case 'l': r = ch >= 97 && ch <= 122; break; case 's': r = c === ' ' || (ch >= 9 && ch <= 13); break;
    case 'u': r = ch >= 65 && ch <= 90; break; case 'w': r = /[A-Za-z0-9]/.test(c); break; case 'x': r = /[0-9A-Fa-f]/.test(c); break;
    case 'p': r = /[!-\/:-@\[-`{-~]/.test(c); break; case 'c': r = ch < 32 || ch === 127; break; case 'g': r = ch > 32 && ch < 127; break;
    default: return cl === c;
  }
  return cl >= 'A' && cl <= 'Z' ? !r : r;
}
function matchPattern(s, p, init, anchorOK = true) {
  // returnerar {start,end,caps} eller null. Port av lstrlib.c (förenklad).
  const caps = []; let depth = 0;
  function singleEnd(pi) { if (p[pi] === L_ESC) { if (pi + 1 >= p.length) throw new LuaError('malformed pattern (ends with \'%\')'); return pi + 2; } if (p[pi] === '[') { let j = pi + 1; if (p[j] === '^') j++; do { if (j >= p.length) throw new LuaError("malformed pattern (missing ']')"); const c = p[j++]; if (c === L_ESC) j++; } while (p[j] !== ']'); return j + 1; } return pi + 1; }
  function matchSet(c, pi, ep) {
    let neg = false; pi++; if (p[pi] === '^') { neg = true; pi++; }
    const end = ep - 1;
    while (pi < end) {
      if (p[pi] === L_ESC) { pi++; if (classMatch(c, p[pi])) return !neg; pi++; }
      else if (p[pi + 1] === '-' && pi + 2 < end) { if (p[pi] <= c && c <= p[pi + 2]) return !neg; pi += 3; }
      else { if (p[pi] === c) return !neg; pi++; }
    }
    return neg;
  }
  function single(si, pi, ep) {
    if (si >= s.length) return false; const c = s[si];
    switch (p[pi]) { case '.': return true; case L_ESC: return classMatch(c, p[pi + 1]); case '[': return matchSet(c, pi, ep); default: return p[pi] === c; }
  }
  function doMatch(si, pi) {
    if (++depth > 5000) throw new LuaError('pattern too complex');
    try {
      while (true) {
        if (pi >= p.length) return si;
        const pc = p[pi];
        if (pc === '(') { if (p[pi + 1] === ')') { caps.push({ pos: si + 1, len: -2 }); const r = doMatch(si, pi + 2); if (r === -1) caps.pop(); return r; } caps.push({ start: si, len: -1 }); const r = doMatch(si, pi + 1); if (r === -1) caps.pop(); return r; }
        if (pc === ')') { let l = -1; for (let k = caps.length - 1; k >= 0; k--) if (caps[k].len === -1) { l = k; break; } if (l < 0) throw new LuaError('invalid pattern capture'); caps[l].len = si - caps[l].start; const r = doMatch(si, pi + 1); if (r === -1) caps[l].len = -1; return r; }
        if (pc === '$' && pi + 1 === p.length) return si === s.length ? si : -1;
        if (pc === L_ESC) {
          const nc = p[pi + 1];
          if (nc === 'b') { if (pi + 3 >= p.length + 0 && pi + 3 > p.length - 0) throw new LuaError('missing arguments to \'%b\''); const o = p[pi + 2], c = p[pi + 3]; if (s[si] !== o) return -1; let cont = 1, j = si + 1; while (j < s.length) { if (s[j] === c) { if (--cont === 0) break; } else if (s[j] === o) cont++; j++; } if (j >= s.length) return -1; si = j + 1; pi += 4; continue; }
          if (nc === 'f') { pi += 2; if (p[pi] !== '[') throw new LuaError("missing '[' after '%f' in pattern"); const ep = singleEnd(pi); const prev = si === 0 ? '\0' : s[si - 1], cur = si < s.length ? s[si] : '\0'; if (!matchSet(prev, pi, ep) && matchSet(cur, pi, ep)) { pi = ep; continue; } return -1; }
          if (nc >= '0' && nc <= '9') { const k = nc.charCodeAt(0) - 49; if (k < 0 || k >= caps.length || caps[k].len === -1) throw new LuaError('invalid capture index'); const cs = s.substr(caps[k].start, caps[k].len); if (s.startsWith(cs, si)) { si += cs.length; pi += 2; continue; } return -1; }
        }
        const ep = singleEnd(pi), epc = p[ep];
        if (epc === '?') { if (single(si, pi, ep)) { const r = doMatch(si + 1, ep + 1); if (r !== -1) return r; } pi = ep + 1; continue; }
        if (epc === '+') { if (!single(si, pi, ep)) return -1; let i = 1; while (single(si + i, pi, ep)) i++; while (i >= 1) { const r = doMatch(si + i, ep + 1); if (r !== -1) return r; i--; } return -1; }
        if (epc === '*') { let i = 0; while (single(si + i, pi, ep)) i++; while (i >= 0) { const r = doMatch(si + i, ep + 1); if (r !== -1) return r; i--; } return -1; }
        if (epc === '-') { while (true) { const r = doMatch(si, ep + 1); if (r !== -1) return r; if (single(si, pi, ep)) si++; else return -1; } }
        if (!single(si, pi, ep)) return -1; si++; pi = ep;
      }
    } finally { depth--; }
  }
  const e = doMatch(init, 0); if (e === -1) return null;
  return { end: e, caps };
}
function getCaps(s, m, start, whole) {
  if (!m.caps.length) return whole ? [s.slice(start, m.end)] : [];
  return m.caps.map(c => c.len === -2 ? c.pos : s.substr(c.start, c.len));
}
function strFind(s, p, init, plain, isFind) {
  s = argStr(s, 1, isFind ? 'find' : 'match'); p = argStr(p, 2, isFind ? 'find' : 'match'); init = init === undefined ? 1 : argNum(init, 3, 'find');
  let i = init < 0 ? Math.max(0, s.length + init) : Math.max(0, init - 1); if (i > s.length) return undefined;
  if (isFind && (truthy(plain) || !/[\^$*+?.()[\]%-]/.test(p))) { const k = s.indexOf(p, i); return k < 0 ? undefined : [k + 1, k + p.length]; }
  const anchor = p[0] === '^'; const pat = anchor ? p.slice(1) : p;
  do { const m = matchPattern(s, pat, i); if (m) { return isFind ? [i + 1, m.end, ...getCaps(s, m, i, false)] : getCaps(s, m, i, true); } i++; } while (i <= s.length && !anchor);
  return undefined;
}
function fmt(f, ...args) {
  f = argStr(f, 1, 'format'); let ai = 0;
  return f.replace(/%([-+ #0]*)(\d+)?(?:\.(\d+))?([a-zA-Z%])/g, (m, flags, w, pr, c) => {
    if (c === '%') return '%';
    const a = args[ai++]; let out;
    const pad = (s, numeric) => { if (w === undefined || s.length >= +w) return s; if (flags.includes('-')) return s.padEnd(+w); if (flags.includes('0') && numeric) { const sign = /^[+-]/.test(s) ? s[0] : ''; return sign + s.slice(sign.length).padStart(+w - sign.length, '0'); } return s.padStart(+w); };
    switch (c) {
      case 'd': case 'i': { const v = argNum(a, ai, 'format'); let s = String(Math.trunc(v)); if (flags.includes('+') && v >= 0) s = '+' + s; else if (flags.includes(' ') && v >= 0) s = ' ' + s; return pad(s, true); }
      case 'u': return pad(String(Math.trunc(argNum(a, ai, 'format'))), true);
      case 'c': return pad(String.fromCharCode(argNum(a, ai, 'format')));
      case 'x': return pad((Math.trunc(argNum(a, ai, 'format')) >>> 0).toString(16), true);
      case 'X': return pad((Math.trunc(argNum(a, ai, 'format')) >>> 0).toString(16).toUpperCase(), true);
      case 'o': return pad((Math.trunc(argNum(a, ai, 'format')) >>> 0).toString(8), true);
      case 'f': case 'F': { const v = argNum(a, ai, 'format'); let s = v.toFixed(pr === undefined ? 6 : +pr); if (flags.includes('+') && v >= 0) s = '+' + s; return pad(s, true); }
      case 'e': case 'E': { const v = argNum(a, ai, 'format'); let s = v.toExponential(pr === undefined ? 6 : +pr).replace(/e([+-])(\d)$/, 'e$10$2'); if (c === 'E') s = s.toUpperCase(); return pad(s, true); }
      case 'g': case 'G': { const v = argNum(a, ai, 'format'); const P = pr === undefined ? 6 : (+pr || 1); let s = v === 0 ? '0' : (Math.abs(v) < 1e-4 || Math.abs(v) >= Math.pow(10, P)) ? v.toExponential(P - 1).replace(/\.?0+e/, 'e').replace(/e([+-])(\d)$/, 'e$10$2') : String(+v.toPrecision(P)); return pad(s, true); }
      case 's': { let s = tostr(a); if (pr !== undefined) s = s.slice(0, +pr); return pad(s); }
      case 'q': return '"' + tostr(a).replace(/[\\"]/g, '\\$&').replace(/\n/g, '\\n') + '"';
      default: throw new LuaError(`invalid conversion '%${c}' to 'format'`);
    }
  });
}
function sub(s, i, j) { s = argStr(s, 1, 'sub'); const l = s.length; i = i === undefined ? 1 : Math.trunc(argNum(i, 2, 'sub')); j = j === undefined ? -1 : Math.trunc(argNum(j, 3, 'sub')); if (i < 0) i = Math.max(l + i + 1, 1); else if (i === 0) i = 1; if (j < 0) j = l + j + 1; else if (j > l) j = l; return i > j ? '' : s.slice(i - 1, j); }

const sortCmp = f => (a, b) => (f === undefined ? (lessThan(a, b, 0, false) ? -1 : lessThan(b, a, 0, false) ? 1 : 0) : (truthy(callSync(f, [a, b])[0]) ? -1 : truthy(callSync(f, [b, a])[0]) ? 1 : 0));

function makeLib(host) {
  const G = GLOBALS, def = (t, name, fn, gen) => { if (gen) fn.gen = true; t.set(name, fn); return fn; };
  const lib = o => { const t = new LuaTable(); for (const k in o) t.set(k, o[k]); return t; };
  def(G, 'print', (...a) => { host.print(a.map(tostr).join('\t'), 'print'); });
  def(G, 'warn', (...a) => { host.print(a.map(tostr).join(' '), 'warn'); });
  def(G, 'type', v => typeOf(v));
  def(G, 'typeof', v => typeofRbx(v));
  def(G, 'tostring', v => tostr(v));
  def(G, 'tonumber', (v, base) => {
    if (typeof v === 'number') return v;
    if (typeof v !== 'string') return undefined; const s = v.trim();
    if (base !== undefined) { const b = argNum(base, 2, 'tonumber'); const digs = '0123456789abcdefghijklmnopqrstuvwxyz'.slice(0, b); let t = s.toLowerCase(), neg = false; if (t[0] === '-') { neg = true; t = t.slice(1); } if (!t || [...t].some(ch => !digs.includes(ch))) return undefined; const r = parseInt(t, b); return neg ? -r : r; }
    if (/^[-+]?0[xX][0-9a-fA-F]+$/.test(s)) return parseInt(s, 16);
    if (/^[-+]?(\d+\.?\d*([eE][-+]?\d+)?|\.\d+([eE][-+]?\d+)?)$/.test(s)) return Number(s);
    if (/^[-+]?(inf|nan)$/i.test(s)) return undefined; return undefined;
  });
  def(G, 'assert', (v, m, ...rest) => { if (!truthy(v)) throw new LuaError(m === undefined ? 'assertion failed!' : m, true); return [v, m, ...rest]; });
  def(G, 'error', (v, level) => { level = level === undefined ? 1 : level; if (typeof v === 'string' && level > 0) throw new LuaError(`${interp.chunk}:${interp.line}: ${v}`, true); throw new LuaError(v, true); });
  def(G, 'pcall', function* (f, ...args) {
    const saveDepth = interp.depth;
    try { const r = yield* callv(f, args); return [true, ...r]; }
    catch (e) { interp.depth = saveDepth; return [false, errVal(e)]; }
  }, true);
  def(G, 'xpcall', function* (f, h, ...args) {
    const saveDepth = interp.depth;
    try { const r = yield* callv(f, args); return [true, ...r]; }
    catch (e) { interp.depth = saveDepth; return [false, ...(yield* callv(h, [errVal(e)]))]; }
  }, true);
  def(G, 'select', (n, ...a) => { if (n === '#') return a.length; n = argNum(n, 1, 'select'); if (n < 0) n = a.length + n + 1; if (n < 1) throw argErr(1, 'select', 'index out of range'); return a.slice(n - 1); });
  def(G, 'rawget', (t, k) => argTab(t, 1, 'rawget').get(k)); def(G, 'rawset', (t, k, v) => { argTab(t, 1, 'rawset').set(k, v); return t; });
  def(G, 'rawequal', (a, b) => a === b); def(G, 'rawlen', t => t instanceof LuaTable ? t.length() : String(t).length);
  def(G, 'next', NEXT);
  def(G, 'pairs', t => { if (t instanceof LuaTable) { const h = mmeta(t, '__iter'); if (h !== undefined) return callSync(h, [t]); } else if (!(t && t.lget)) throw argErr(1, 'pairs', `table expected, got ${t === undefined ? 'nil' : typeofRbx(t)}`); return [NEXT, t, undefined]; });
  def(G, 'ipairs', t => { if (!(t instanceof LuaTable) && !(t && t.lget)) throw argErr(1, 'ipairs', `table expected, got ${t === undefined ? 'nil' : typeofRbx(t)}`); return [IPAIRS_ITER, t, 0]; });
  def(G, 'unpack', (t, i, j) => unpack(t, i, j));
  def(G, 'setmetatable', (t, m) => { argTab(t, 1, 'setmetatable'); if (mmeta(t, '__metatable') !== undefined) throw new LuaError('cannot change a protected metatable'); if (m !== undefined && !(m instanceof LuaTable)) throw argErr(2, 'setmetatable', 'nil or table expected'); t.meta = m || null; return t; });
  def(G, 'getmetatable', t => { if (typeof t === 'string') return lib({ __index: STRLIB }); if (!(t instanceof LuaTable) || !t.meta) return undefined; const p = t.meta.get('__metatable'); return p !== undefined ? p : t.meta; });
  def(G, 'collectgarbage', () => 0);
  def(G, 'require', () => { throw new LuaError('require is not available: only LocalScripts are supported'); });
  G.set('_G', G); G.set('_VERSION', 'Luau'); G.set('shared', new LuaTable());
  const unpack = (t, i, j) => { argTab(t, 1, 'unpack'); i = i === undefined ? 1 : i; j = j === undefined ? t.length() : j; const o = []; for (let k = i; k <= j; k++) o.push(t.get(k)); return o; };

  // string
  const S = STRLIB;
  def(S, 'len', s => argStr(s, 1, 'len').length); def(S, 'sub', sub);
  def(S, 'upper', s => argStr(s, 1, 'upper').toUpperCase()); def(S, 'lower', s => argStr(s, 1, 'lower').toLowerCase());
  def(S, 'rep', (s, n, sep) => { s = argStr(s, 1, 'rep'); n = Math.trunc(argNum(n, 2, 'rep')); if (n <= 0) return ''; if (s.length * n > 1e7) throw new LuaError('resulting string too large'); return sep === undefined ? s.repeat(n) : Array(n).fill(s).join(sep); });
  def(S, 'reverse', s => [...argStr(s, 1, 'reverse')].reverse().join(''));
  def(S, 'byte', (s, i, j) => { s = argStr(s, 1, 'byte'); i = i === undefined ? 1 : i; j = j === undefined ? i : j; const o = []; if (i < 0) i = s.length + i + 1; if (j < 0) j = s.length + j + 1; for (let k = Math.max(1, i); k <= Math.min(j, s.length); k++) o.push(s.charCodeAt(k - 1)); return o; });
  def(S, 'char', (...a) => a.map((c, i) => String.fromCharCode(argNum(c, i + 1, 'char'))).join(''));
  def(S, 'format', fmt);
  def(S, 'find', (s, p, i, plain) => strFind(s, p, i, plain, true)); def(S, 'match', (s, p, i) => strFind(s, p, i, false, false));
  def(S, 'gmatch', (s, p) => { s = argStr(s, 1, 'gmatch'); p = argStr(p, 2, 'gmatch'); let i = 0; return () => { while (i <= s.length) { const m = matchPattern(s, p, i); if (m) { const st = i; i = m.end === i ? i + 1 : m.end; return getCaps(s, m, st, true); } i++; } return undefined; }; });
  def(S, 'gsub', (s, p, r, max) => {
    s = argStr(s, 1, 'gsub'); p = argStr(p, 2, 'gsub'); const anchor = p[0] === '^'; const pat = anchor ? p.slice(1) : p;
    max = max === undefined ? Infinity : max; let out = '', i = 0, count = 0;
    while (count < max) {
      const m = matchPattern(s, pat, i);
      if (m) {
        count++; const whole = s.slice(i, m.end), caps = getCaps(s, m, i, true); let rep;
        if (typeof r === 'string' || typeof r === 'number') rep = String(r).replace(/%(.)/g, (_, c) => c === '%' ? '%' : c === '0' ? whole : (+c >= 1 && caps[c - 1] !== undefined ? tostr(caps[c - 1]) : (() => { throw new LuaError('invalid capture index %' + c + ' in replacement string'); })()));
        else if (r instanceof LuaTable) { const v = index(r, caps[0]); rep = v === undefined || v === false ? whole : tostr(v); }
        else { const v = callSync(r, caps)[0]; rep = v === undefined || v === false ? whole : tostr(v); }
        out += rep;
      }
      if (m && m.end > i) i = m.end; else { if (i < s.length) out += s[i]; i++; }
      if (i > s.length || anchor) break;
    }
    if (i < s.length) out += s.slice(i);
    return [out, count];
  });
  def(S, 'split', (s, sep) => { s = argStr(s, 1, 'split'); sep = sep === undefined ? ',' : sep; return LuaTable.from(sep === '' ? [...s] : s.split(sep)); });
  def(S, 'lenutf8', s => [...s].length);

  // table
  G.set('string', S);
  const T = new LuaTable(); G.set('table', T);
  def(T, 'insert', (t, ...r) => { argTab(t, 1, 'insert'); if (t.frozen) throw new LuaError('attempt to modify a readonly table'); const n = t.length(); if (r.length === 1) { t.set(n + 1, r[0]); return; } if (r.length !== 2) throw new LuaError("wrong number of arguments to 'insert'"); const pos = argNum(r[0], 2, 'insert'); if (pos < 1 || pos > n + 1) throw argErr(2, 'insert', 'position out of bounds'); for (let i = n; i >= pos; i--) t.set(i + 1, t.get(i)); t.set(pos, r[1]); });
  def(T, 'remove', (t, pos) => { argTab(t, 1, 'remove'); if (t.frozen) throw new LuaError('attempt to modify a readonly table'); const n = t.length(); if (pos === undefined) { if (!n) return undefined; const v = t.get(n); t.set(n, undefined); return v; } if (n === 0 && (pos === 0 || pos === n)) return t.get(pos); if (pos < 1 || pos > n + 1) throw argErr(2, 'remove', 'position out of bounds'); const v = t.get(pos); for (let i = pos; i < n; i++) t.set(i, t.get(i + 1)); t.set(n, undefined); return v; });
  def(T, 'concat', (t, sep, i, j) => { argTab(t, 1, 'concat'); sep = sep === undefined ? '' : argStr(sep, 2, 'concat'); i = i === undefined ? 1 : i; j = j === undefined ? t.length() : j; const o = []; for (let k = i; k <= j; k++) { const v = t.get(k); if (typeof v !== 'string' && typeof v !== 'number') throw new LuaError(`invalid value (at index ${k}) in table for 'concat'`); o.push(tostr(v)); } return o.join(sep); });
  def(T, 'unpack', unpack); def(T, 'pack', (...a) => { const t = LuaTable.from(a); t.set('n', a.length); return t; });
  def(T, 'sort', (t, f) => { argTab(t, 1, 'sort'); const a = t.arr.slice(); const cmp = sortCmp(f); try { a.sort(cmp); } catch (e) { throw e; } for (let i = 0; i < a.length; i++) t.arr[i] = a[i]; });
  def(T, 'find', (t, v, init) => { for (let i = init || 1; i <= t.length(); i++) if (eq(t.get(i), v)) return i; return undefined; });
  def(T, 'clear', t => { t.arr = []; t.hash.clear(); });
  def(T, 'clone', t => { const c = new LuaTable(); c.arr = t.arr.slice(); c.hash = new Map(t.hash); c.meta = t.meta; return c; });
  def(T, 'freeze', t => { t.frozen = true; return t; }); def(T, 'isfrozen', t => !!t.frozen);
  def(T, 'create', (n, v) => { const t = new LuaTable(); for (let i = 1; i <= n; i++) t.set(i, v); return t; });
  def(T, 'move', (a, f, e, t, b) => { b = b || a; if (e >= f) { if (t > f || t > e || b !== a) for (let i = 0; i <= e - f; i++) b.set(t + i, a.get(f + i)); else for (let i = e - f; i >= 0; i--) b.set(t + i, a.get(f + i)); } return b; });
  def(T, 'getn', t => t.length());

  // math
  const M = lib({ pi: Math.PI, huge: Infinity }); G.set('math', M);
  for (const k of ['abs', 'ceil', 'floor', 'sqrt', 'sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'exp', 'sinh', 'cosh', 'tanh']) def(M, k, v => Math[k](argNum(v, 1, k)));
  def(M, 'atan2', (y, x) => Math.atan2(argNum(y, 1, 'atan2'), argNum(x, 2, 'atan2'))); def(M, 'log', (x, b) => b === undefined ? Math.log(argNum(x, 1, 'log')) : Math.log(x) / Math.log(b)); def(M, 'log10', x => Math.log10(x));
  def(M, 'pow', (a, b) => Math.pow(a, b)); def(M, 'deg', x => x * 180 / Math.PI); def(M, 'rad', x => x * Math.PI / 180);
  def(M, 'max', (...a) => { if (!a.length) throw argErr(1, 'max', 'number expected, got no value'); return a.reduce((m, v, i) => Math.max(m, argNum(v, i + 1, 'max'))); }); def(M, 'min', (...a) => { if (!a.length) throw argErr(1, 'min', 'number expected, got no value'); return a.reduce((m, v, i) => Math.min(m, argNum(v, i + 1, 'min'))); });
  def(M, 'fmod', (a, b) => a % b); def(M, 'modf', x => { const i = Math.trunc(x); return [i, x - i]; }); def(M, 'sign', x => x > 0 ? 1 : x < 0 ? -1 : 0);
  def(M, 'clamp', (x, a, b) => Math.min(Math.max(x, a), b)); def(M, 'round', x => { const r = Math.round(Math.abs(x)); return x < 0 ? -r : r; }); def(M, 'lerp', (a, b, t) => a + (b - a) * t);
  def(M, 'noise', (x, y = 0, z = 0) => { const s = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453; return (s - Math.floor(s)) * 2 - 1; });
  let seed = (Date.now() ^ 0x9e3779b9) >>> 0; const rnd = () => { seed = (seed + 0x6D2B79F5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  host.rnd = rnd;
  def(M, 'random', (a, b) => { if (a === undefined) return rnd(); if (b === undefined) { b = a; a = 1; } a = Math.floor(a); b = Math.floor(b); if (a > b) throw argErr(2, 'random', 'interval is empty'); return a + Math.floor(rnd() * (b - a + 1)); });
  def(M, 'randomseed', s => { seed = (Math.floor(s) >>> 0); });

  // os
  const O = lib({}); G.set('os', O);
  def(O, 'time', t => t instanceof LuaTable ? Math.floor(new Date(t.get('year'), (t.get('month') || 1) - 1, t.get('day') || 1, t.get('hour') === undefined ? 12 : t.get('hour'), t.get('min') || 0, t.get('sec') || 0).getTime() / 1000) : Math.floor(Date.now() / 1000));
  def(O, 'clock', () => performance.now() / 1000); def(O, 'difftime', (a, b) => a - (b || 0));
  def(O, 'date', (f = '%c', t) => {
    const d = t === undefined ? new Date() : new Date(t * 1000), utc = f[0] === '!'; if (utc) f = f.slice(1);
    const g = { Y: utc ? d.getUTCFullYear() : d.getFullYear(), m: (utc ? d.getUTCMonth() : d.getMonth()) + 1, d: utc ? d.getUTCDate() : d.getDate(), H: utc ? d.getUTCHours() : d.getHours(), M: utc ? d.getUTCMinutes() : d.getMinutes(), S: utc ? d.getUTCSeconds() : d.getSeconds(), w: utc ? d.getUTCDay() : d.getDay() };
    if (f.startsWith('*t')) return lib({ year: g.Y, month: g.m, day: g.d, hour: g.H, min: g.M, sec: g.S, wday: g.w + 1, yday: 1, isdst: false });
    const p2 = n => String(n).padStart(2, '0');
    return f.replace(/%([a-zA-Z%])/g, (_, c) => ({ Y: g.Y, y: p2(g.Y % 100), m: p2(g.m), d: p2(g.d), H: p2(g.H), M: p2(g.M), S: p2(g.S), p: g.H < 12 ? 'AM' : 'PM', c: `${g.Y}-${p2(g.m)}-${p2(g.d)} ${p2(g.H)}:${p2(g.M)}:${p2(g.S)}`, x: `${p2(g.m)}/${p2(g.d)}/${p2(g.Y % 100)}`, X: `${p2(g.H)}:${p2(g.M)}:${p2(g.S)}`, '%': '%' })[c] ?? '');
  });

  // bit32
  const B = lib({}); G.set('bit32', B);
  const u32 = x => Math.trunc(x) >>> 0;
  def(B, 'band', (...a) => a.reduce((x, y) => (x & u32(y)) >>> 0, 0xFFFFFFFF)); def(B, 'bor', (...a) => a.reduce((x, y) => (x | u32(y)) >>> 0, 0)); def(B, 'bxor', (...a) => a.reduce((x, y) => (x ^ u32(y)) >>> 0, 0));
  def(B, 'bnot', x => (~u32(x)) >>> 0); def(B, 'lshift', (x, n) => n >= 32 ? 0 : (u32(x) << n) >>> 0); def(B, 'rshift', (x, n) => n >= 32 ? 0 : u32(x) >>> n); def(B, 'arshift', (x, n) => (u32(x) >> Math.min(n, 31)) >>> 0);
  def(B, 'btest', (...a) => (a.reduce((x, y) => (x & u32(y)) >>> 0, 0xFFFFFFFF)) !== 0);
  def(B, 'extract', (n, f, w = 1) => (u32(n) >>> f) & (w >= 32 ? 0xFFFFFFFF : ((1 << w) - 1)));

  // utf8
  const U = lib({ charpattern: '[\x00-\x7F\xC2-\xFD][\x80-\xBF]*' }); G.set('utf8', U);
  def(U, 'char', (...a) => String.fromCodePoint(...a)); def(U, 'len', s => [...argStr(s, 1, 'len')].length);
  def(U, 'codepoint', (s, i = 1, j = i) => { const a = [...s]; const o = []; for (let k = i; k <= j; k++) o.push(a[k - 1].codePointAt(0)); return o; });
  def(U, 'codes', s => { const a = [...s]; let pos = 0; return [(_, i) => { if (i >= a.length) return undefined; const cp = a[i].codePointAt(0); return [i + 1, cp]; }, s, 0]; });

  // coroutine
  const C = lib({}); G.set('coroutine', C);
  def(C, 'create', f => new LuaThread(callv(f, []), f));
  def(C, 'resume', function* (co, ...args) {
    if (!(co instanceof LuaThread)) throw argErr(1, 'resume', 'coroutine expected');
    if (co.status === 'dead') return [false, 'cannot resume dead coroutine'];
    if (co.status === 'running') return [false, 'cannot resume non-suspended coroutine'];
    const prev = host.currentThread; co.status = 'running'; if (prev) prev.status = 'normal'; host.currentThread = co;
    try {
      let send = co.started ? args : undefined; if (!co.started) { co.started = true; co.gen = callv(co.fn, args); }
      while (true) {
        let r;
        try { r = co.gen.next(send); } catch (e) { co.status = 'dead'; return [false, errVal(e)]; }
        if (r.done) { co.status = 'dead'; return [true, ...r.value]; }
        const y = r.value;
        if (y && y.k === 'co') { co.status = 'suspended'; return [true, ...y.vals]; }
        send = yield y;     // task.wait m.m. inuti coroutine: vidarebefordra till schemaläggaren
      }
    } finally { host.currentThread = prev; if (prev) prev.status = 'running'; }
  }, true);
  def(C, 'yield', function* (...vals) { if (!host.currentThread) throw new LuaError('attempt to yield from outside a coroutine'); return yield { k: 'co', vals }; }, true);
  def(C, 'status', co => co.status); def(C, 'isyieldable', () => !!host.currentThread);
  def(C, 'running', () => host.currentThread || host.mainThread);
  def(C, 'wrap', f => { const co = new LuaThread(null, f); const w = function* (...args) { const r = yield* C.get('resume')(co, ...args); if (r[0] === false) throw new LuaError(r[1], true); return r.slice(1); }; w.gen = true; return w; });
  def(C, 'close', co => { co.status = 'dead'; return true; });
}
function errVal(e) {
  if (e instanceof LuaError) return e.value;
  if (e instanceof RangeError) return `${interp.chunk}: stack overflow`;
  return `${interp.chunk}: internal error: ${e && e.message || e}`;
}

// ---------------------------------------------------------------- schemaläggare (task.wait, events)
export class Scheduler {
  constructor(host) { this.host = host; this.time = 0; this.sleepers = []; this.deferred = []; this.threads = new Set(); host.sched = this; }
  spawn(fn, args = [], deferred = false, name) {
    const th = new LuaThread(null, fn); th.gen = callv(fn, args); th.started = true; th.task = true; th.name = name; th.ctx = fnCtx(fn) || (this.host.curTh && this.host.curTh.ctx) || null;
    if (deferred) this.deferred.push([th, undefined]); else this.step(th, undefined);
    return th;
  }
  step(th, val) {
    if (th.status === 'dead') return;
    interp.steps = 0; interp.depth = 0; const prev = this.host.currentThread, prevTh = this.host.curTh; this.host.currentThread = null; this.host.curTh = th; th.status = 'running';
    let r;
    try { r = th.gen.next(val); }
    catch (e) { th.status = 'dead'; this.host.reportError(errVal(e)); this.host.currentThread = prev; this.host.curTh = prevTh; return; }
    this.host.currentThread = prev; this.host.curTh = prevTh;
    if (r.done) { th.status = 'dead'; return; }
    th.status = 'suspended';
    const y = r.value;
    if (y.k === 'wait') { th.wake = this.time + y.t; th.t0 = this.time; this.sleepers.push(th); }
    else if (y.k === 'sig') y.sig.waiters.push(th);
    else { th.status = 'dead'; this.host.reportError('attempt to yield across a C-call boundary'); }
  }
  tick(dt) {
    this.time += dt;
    const d = this.deferred; this.deferred = []; for (const [th, v] of d) this.step(th, v);
    if (this.sleepers.length) {
      const due = [], rest = [];
      for (const th of this.sleepers) (th.status === 'dead' ? null : th.wake <= this.time ? due.push(th) : rest.push(th));
      this.sleepers = rest; due.sort((a, b) => a.wake - b.wake);
      for (const th of due) this.step(th, [this.time - th.t0]);
    }
  }
}
export function installBase(host) {
  makeLib(host);
  const sched = host.sched, G = GLOBALS;
  const task = new LuaTable(); G.set('task', task);
  const def = (t, n, f, gen) => { if (gen) f.gen = true; t.set(n, f); };
  def(task, 'wait', function* (t) { t = t === undefined ? 0 : argNum(t, 1, 'wait'); const r = yield { k: 'wait', t: Math.max(0, t) }; return r; }, true);
  def(task, 'spawn', (f, ...args) => { if (f instanceof LuaThread) { sched.step(f, args); return f; } return sched.spawn(f, args); });
  def(task, 'defer', (f, ...args) => sched.spawn(f, args, true));
  def(task, 'delay', (t, f, ...args) => { const th = new LuaThread(null, f); th.ctx = fnCtx(f) || (host.curTh && host.curTh.ctx) || null; th.gen = (function* () { yield { k: 'wait', t: Math.max(0, t) }; return yield* callv(f, args); })(); th.started = true; sched.step(th, undefined); return th; });
  def(task, 'cancel', th => { if (th instanceof LuaThread) { th.status = 'dead'; } });
  def(task, 'synchronize', () => { }); def(task, 'desynchronize', () => { });
  def(G, 'wait', function* (t) { return yield* task.get('wait')(t); }, true);
  G.get('wait').gen = true;
  def(G, 'spawn', (f, ...a) => sched.spawn(f, a)); def(G, 'delay', (t, f) => task.get('delay')(t, f));
  def(G, 'tick', () => Date.now() / 1000); def(G, 'time', () => sched.time);
  def(G, 'elapsedTime', () => sched.time);
}

// ---------------------------------------------------------------- publikt API
// run(host, source, chunkName, env?) -> startar skriptet som en tråd i schemaläggaren
export function runSource(host, src, chunk, vars, ctxName) {
  const ast = compile(src, chunk);
  const root = new Scope(null), g = new LuaTable(); g.meta = LuaTable.obj({ __index: GLOBALS }); g.set('_G', g);
  if (vars) for (const k in vars) g.set(k, vars[k]);
  root.g = g; g.ctx = ctxName || null;
  const fn = new LuaFunction({ params: [], vararg: true, body: ast, line: 1 }, root, chunk);
  fn.chunk = chunk; return fn;
}
export function checkSyntax(src) { try { compile(src); return null; } catch (e) { return e instanceof LuaError ? e.value : String(e && e.message || e); } }
export { callv, errVal, argNum, argStr, argTab, eq, truthy, NEXT };
