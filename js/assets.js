// Roblox-assets: MeshId / TextureID / SoundId / Image. Samma format som i Roblox Studio:
//   rbxassetid://123456   123456   http://www.roblox.com/asset/?id=123456   https://…
// Roblox-assets hämtas via asset.php (servern hämtar + cachar), övriga https-länkar används direkt.
const THREE = typeof window !== 'undefined' ? window.THREE : null;

export function assetId(s) {
  if (typeof s === 'number' && Number.isFinite(s) && s > 0) return String(Math.floor(s));
  if (typeof s !== 'string') return null;
  s = s.trim();
  let m;
  if (/^\d{1,15}$/.test(s)) return s;
  if ((m = /^rbxassetid:\/\/(\d{1,15})$/i.exec(s))) return m[1];
  if ((m = /^https?:\/\/(?:www\.|assetdelivery\.)?roblox\.com\/(?:v1\/)?asset\/?\?(?:[^#]*&)?id=(\d{1,15})/i.exec(s))) return m[1];
  return null;
}
export function cleanAsset(v) {          // normaliserar det man skriver i en MeshId/SoundId/Image-ruta
  if (typeof v !== 'string') return '';
  v = v.trim();
  const id = assetId(v); if (id) return 'rbxassetid://' + id;
  if (/^data:image\//i.test(v)) return v;   // inline-bilder (t.ex. Players:GetUserThumbnailAsync)
  return /^https:\/\/[^\s<>"']{1,290}$/.test(v) ? v : '';
}
const base = (typeof document !== 'undefined' && document.baseURI) || (typeof location !== 'undefined' ? location.href : 'http://localhost/');
export function assetSrc(s) {            // -> URL som <img>/<audio>/fetch kan använda, eller ''
  const id = assetId(s);
  if (id) return new URL('asset.php?id=' + id, base).href;
  if (typeof s === 'string' && /^data:image\//i.test(s)) return s;
  return (typeof s === 'string' && /^https:\/\//.test(s)) ? s : '';
}

// ---------------- Mesh-format (version 1.00 – 5.00) ----------------
export function parseMesh(buf) {
  const u8 = new Uint8Array(buf), head = new TextDecoder().decode(u8.subarray(0, 16));
  const m = /^version (\d)\.(\d\d)/.exec(head);
  if (!m) throw new Error('Not a Roblox mesh (missing "version" header)');
  const major = +m[1];
  let pos, nrm, uv, idx;
  if (major === 1) {                                               // textformat
    const text = new TextDecoder().decode(u8), lines = text.split(/\r?\n/);
    const nf = parseInt(lines[1], 10), nums = (lines.slice(2).join(' ').match(/-?\d+(?:\.\d+)?(?:e[-+]?\d+)?/gi) || []).map(Number);
    const sc = m[2] === '00' ? 0.5 : 1, nv = nf * 3;
    if (nums.length < nv * 9) throw new Error('Corrupt version 1 mesh');
    pos = new Float32Array(nv * 3); nrm = new Float32Array(nv * 3); uv = new Float32Array(nv * 2); idx = new Uint32Array(nv);
    for (let i = 0; i < nv; i++) {
      const o = i * 9;
      pos.set([nums[o] * sc, nums[o + 1] * sc, nums[o + 2] * sc], i * 3); nrm.set([nums[o + 3], nums[o + 4], nums[o + 5]], i * 3); uv.set([nums[o + 6], 1 - nums[o + 7]], i * 2); idx[i] = i;
    }
    return { pos, nrm, uv, idx };
  }
  const dv = new DataView(buf), nl = u8.indexOf(10), start = nl + 1;
  let vStride, nVerts, nFaces, off, lods = null, nBones = 0, faceStart;
  if (major === 2) {
    const hs = dv.getUint16(start, true); vStride = dv.getUint8(start + 2); nVerts = dv.getUint32(start + 4, true); nFaces = dv.getUint32(start + 8, true); off = start + hs;
  } else if (major === 3) {
    const hs = dv.getUint16(start, true); vStride = dv.getUint8(start + 2); const nl2 = dv.getUint16(start + 6, true); nVerts = dv.getUint32(start + 8, true); nFaces = dv.getUint32(start + 12, true); off = start + hs; lods = nl2;
  } else if (major === 4 || major === 5) {
    const hs = dv.getUint16(start, true); nVerts = dv.getUint32(start + 4, true); nFaces = dv.getUint32(start + 8, true); lods = dv.getUint16(start + 12, true); nBones = dv.getUint16(start + 14, true); vStride = 40; off = start + hs;
  } else throw new Error('Unsupported mesh version ' + m[1] + '.' + m[2]);
  if (nVerts <= 0 || nFaces <= 0 || nVerts > 2e6 || nFaces > 4e6) throw new Error('Mesh has an unreasonable size');
  pos = new Float32Array(nVerts * 3); nrm = new Float32Array(nVerts * 3); uv = new Float32Array(nVerts * 2);
  if (off + nVerts * vStride > buf.byteLength) throw new Error('Mesh data is truncated');
  for (let i = 0; i < nVerts; i++) {
    const o = off + i * vStride;
    for (let k = 0; k < 3; k++) { pos[i * 3 + k] = dv.getFloat32(o + k * 4, true); nrm[i * 3 + k] = dv.getFloat32(o + 12 + k * 4, true); }
    uv[i * 2] = dv.getFloat32(o + 24, true); uv[i * 2 + 1] = 1 - dv.getFloat32(o + 28, true);
  }
  faceStart = off + nVerts * vStride + (nBones > 0 ? nVerts * 8 : 0);
  if (faceStart + nFaces * 12 > buf.byteLength) throw new Error('Mesh faces are truncated');
  let useFaces = nFaces;
  if (lods && lods > 1) {                                          // LOD 0 = fasterna före andra LOD-gränsen
    const lo = faceStart + nFaces * 12;
    if (lo + lods * 4 <= buf.byteLength) { const l1 = dv.getUint32(lo + 4, true); if (l1 > 0 && l1 <= nFaces) useFaces = l1; }
  }
  idx = new Uint32Array(useFaces * 3);
  for (let i = 0; i < idx.length; i++) { const v = dv.getUint32(faceStart + i * 4, true); idx[i] = v < nVerts ? v : 0; }
  return { pos, nrm, uv, idx };
}

// Normaliserar meshen till en enhetskub (centrerad), så att part.Size skalar den precis som i Roblox. native = meshens ursprungliga storlek i studs.
export function normalizeMesh(d) {
  const p = d.pos, mn = [1e30, 1e30, 1e30], mx = [-1e30, -1e30, -1e30];
  for (let i = 0; i < p.length; i += 3) for (let k = 0; k < 3; k++) { const v = p[i + k]; if (v < mn[k]) mn[k] = v; if (v > mx[k]) mx[k] = v; }
  const native = [0, 1, 2].map(k => Math.max(1e-4, mx[k] - mn[k])), ctr = [0, 1, 2].map(k => (mx[k] + mn[k]) / 2);
  const pos = new Float32Array(p.length), nrm = new Float32Array(p.length);
  for (let i = 0; i < p.length; i += 3) {
    for (let k = 0; k < 3; k++) pos[i + k] = (p[i + k] - ctr[k]) / native[k];
    const nx = d.nrm[i] * native[0], ny = d.nrm[i + 1] * native[1], nz = d.nrm[i + 2] * native[2], l = Math.hypot(nx, ny, nz) || 1;
    nrm[i] = nx / l; nrm[i + 1] = ny / l; nrm[i + 2] = nz / l;
  }
  // Rätt lindning: jämför ytnormalen från triangeln med normalerna i filen
  const idx = d.idx.slice(); let agree = 0, total = 0;
  for (let t = 0; t < idx.length && total < 600; t += 3 * Math.max(1, Math.floor(idx.length / 3 / 600)), total++) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx;
    agree += (fx * (nrm[a] + nrm[b] + nrm[c]) + fy * (nrm[a + 1] + nrm[b + 1] + nrm[c + 1]) + fz * (nrm[a + 2] + nrm[b + 2] + nrm[c + 2])) >= 0 ? 1 : -1;
  }
  if (agree < 0) for (let t = 0; t < idx.length; t += 3) { const x = idx[t + 1]; idx[t + 1] = idx[t + 2]; idx[t + 2] = x; }
  return { pos, nrm, uv: d.uv, idx, native };
}

// ---------------- Laddare med cache ----------------
const meshCache = new Map(), texCache = new Map(), meshFail = new Map();   // meshFail: misslyckade hämtningar väntar 30 s innan nytt försök
export function loadMesh(src) {        // -> Promise<{geometry, native}>
  const url = assetSrc(src); if (!url) return Promise.reject(new Error('Bad MeshId'));
  if (meshCache.has(url)) return meshCache.get(url);
  const f = meshFail.get(url); if (f && Date.now() - f.t < 30000) return Promise.reject(new Error(f.msg));
  const pr = fetch(url).then(async r => { if (!r.ok) throw new Error((await r.text().catch(() => '')) || 'HTTP ' + r.status); return r.arrayBuffer(); })
    .then(buf => {
      const n = normalizeMesh(parseMesh(buf)), g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(n.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(n.nrm, 3)); g.setAttribute('uv', new THREE.BufferAttribute(n.uv, 2));
      g.setIndex(new THREE.BufferAttribute(n.idx, 1)); g.computeBoundingSphere();
      return { geometry: g, native: n.native };
    });
  meshCache.set(url, pr); pr.catch(e => { meshCache.delete(url); meshFail.set(url, { t: Date.now(), msg: String(e && e.message || e) }); });
  return pr;
}
export function loadTexture(src) {     // -> THREE.Texture (fylls när bilden är hämtad), eller null
  const url = assetSrc(src); if (!url || !THREE) return null;
  let t = texCache.get(url);
  if (!t) {
    t = new THREE.Texture(); t.anisotropy = 4; t.wrapS = t.wrapT = THREE.RepeatWrapping;
    const im = new Image(); im.crossOrigin = 'anonymous';
    im.onload = () => { t.image = im; t.needsUpdate = true; if (t.onReady) t.onReady.forEach(f => f()); };
    im.onerror = () => { t.failed = true; };
    im.src = url; texCache.set(url, t);
  }
  return t;
}
