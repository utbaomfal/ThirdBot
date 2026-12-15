// Avatar på profilsidan: samma figur som i spelet. 2D = stillbild framifrån, 3D = dra för att snurra. Renderar bara när 3D-vyn syns.
export async function createAvatarView(box, seed, cfg, eq = []) {
  const Q = new URL(import.meta.url).search;
  const [{ createCharacters }, { RIG }, { applyEquipped, loadCatalog }] = await Promise.all([import('./character.js' + Q), import('./rig.js' + Q), import('./avataritems.js' + Q)]);
  const THREE = window.THREE, W = box.clientWidth || 300, H = box.clientHeight || 380;
  const c2 = { character: { ...cfg.character, nameTag: false }, animation: cfg.animation };
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2)); renderer.setSize(W, H);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(28, W / H, 0.1, 200);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8f99, 0.95));
  const sun = new THREE.DirectionalLight(0xffffff, 0.75); sun.position.set(4, 8, 6); scene.add(sun);
  const chars = createCharacters(scene, c2, RIG), av = chars.makeAvatar(seed, '');
  av.rotation.y = 0;                                        // ansiktet pekar mot +Z, där kameran står
  const img = document.createElement('img'); img.alt = 'Avatar'; img.draggable = false; img.style.cssText = 'width:100%;height:100%;object-fit:contain;display:none';
  const cv = renderer.domElement; cv.style.cssText = 'width:100%;height:100%;display:none;touch-action:none;cursor:grab';
  box.append(img, cv);
  // BUGFIX: katalogen (kläderna) laddas asynkront – den gamla koden tog 2D-bilden INNAN
  // utrustningen fästes, så kläder/hattar syntes aldrig på profilens 2D-avatar.
  try { await loadCatalog(); } catch (e) { }
  if (Array.isArray(eq) && eq.length) applyEquipped(av, eq, true);
  av.updateMatrixWorld(true);
  // kameran räknas EFTER utrustningen (t.ex. en hög hatt ska inte klippas)
  const reframe = () => {
    av.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(av), size = bb.getSize(new THREE.Vector3()), ctr = bb.getCenter(new THREE.Vector3());
    const dist = (size.y / 2) / Math.tan(THREE.MathUtils.degToRad(14)) * 1.34;
    camera.position.set(ctr.x, ctr.y - size.y * 0.02, ctr.z + dist); camera.lookAt(ctr);
  };
  reframe();
  const snap2d = () => { av.rotation.y = 0; renderer.render(scene, camera); img.src = cv.toDataURL('image/png'); };
  snap2d();
  setTimeout(snap2d, 900);          // texturer (klädbilder) laddas asynkront – ta om bilden när de landat
  let mode = '2d', drag = false, lastX = 0, vel = 0.012, raf = 0;
  function loop() {
    raf = 0; if (mode !== '3d' || document.hidden) return;
    if (!drag) av.rotation.y += vel; renderer.render(scene, camera); raf = requestAnimationFrame(loop);
  }
  cv.addEventListener('pointerdown', e => { drag = true; lastX = e.clientX; cv.setPointerCapture(e.pointerId); cv.style.cursor = 'grabbing'; });
  cv.addEventListener('pointermove', e => { if (!drag) return; av.rotation.y += (e.clientX - lastX) * 0.012; lastX = e.clientX; });
  const end = () => { drag = false; cv.style.cursor = 'grab'; }; cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && mode === '3d' && !raf) raf = requestAnimationFrame(loop); });
  function show(m) {
    mode = m; img.style.display = m === '2d' ? 'block' : 'none'; cv.style.display = m === '3d' ? 'block' : 'none';
    if (m === '2d') { av.rotation.y = 0; } else if (!raf) raf = requestAnimationFrame(loop);
  }
  show('2d');
  function setItems(ids) {                 // garderoben ropar på detta: ny utrustning + ny 2D-bild
    applyEquipped(av, Array.isArray(ids) ? ids : [], true);
    reframe(); snap2d(); setTimeout(snap2d, 900);
  }
  return { show, setItems };
}

// Liten porträttbild (data-URL) av en avatar – används i Esc-menyns Players-flik, Friends-sidan och
// Active players. Delad renderare, cachad per seed+utrustning. eq = artikel-id:n (kläderna syns!).
let _studio = null; const _cache = new Map();
let _itemsMod = null;
const itemsMod = () => _itemsMod || (_itemsMod = import('./avataritems.js' + new URL(import.meta.url).search));
async function studio(cfg) {
  if (_studio) return _studio;
  const Q = new URL(import.meta.url).search;
  const [{ createCharacters }, { RIG }] = await Promise.all([import('./character.js' + Q), import('./rig.js' + Q)]);
  const THREE = window.THREE, S = 112;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); renderer.setPixelRatio(1); renderer.setSize(S, S);
  const scene = new THREE.Scene(); scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8f99, 1)); const sun = new THREE.DirectionalLight(0xffffff, 0.7); sun.position.set(3, 6, 6); scene.add(sun);
  const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 100);
  const chars = createCharacters(scene, { character: { ...cfg.character, nameTag: false }, animation: cfg.animation }, RIG);
  return _studio = { THREE, renderer, scene, camera, chars };
}
export function avatarImage(seed, cfg, eq = [], kind = 'AvatarBust') {
  const key = seed + '|' + (Array.isArray(eq) ? eq.join(',') : '') + '|' + kind;
  if (_cache.has(key)) return _cache.get(key);
  const p = (async () => {
    const { THREE, renderer, scene, camera, chars } = await studio(cfg);
    const im = await itemsMod();
    try { await im.loadCatalog(); } catch (e) { }        // kläderna behöver katalogen
    const av = chars.makeAvatar(seed, '');
    if (Array.isArray(eq) && eq.length) im.applyEquipped(av, eq, true);
    av.rotation.y = 0; av.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(av), size = bb.getSize(new THREE.Vector3()), cx = (bb.min.x + bb.max.x) / 2, cz = (bb.min.z + bb.max.z) / 2;
    // Inkolning per ThumbnailType (som Roblox): HeadShot = bara huvudet, AvatarBust = huvud + torso, AvatarThumbnail = hela kroppen
    const full = kind === 'AvatarThumbnail';
    const frame = size.y * (full ? 1.12 : kind === 'AvatarBust' ? 0.52 : 0.26);
    const ty = full ? (bb.min.y + bb.max.y) / 2 : bb.max.y - size.y * (kind === 'AvatarBust' ? 0.26 : 0.14);
    const tan = Math.tan(THREE.MathUtils.degToRad(13));
    const dist = (full ? Math.max(frame / 2, Math.max(size.x, size.z) / 2 + 0.4) : frame / 2 + 0.15) / tan;   // helkropp: även bredden (armarna) ska passa
    camera.position.set(cx, ty, cz + dist); camera.lookAt(cx, ty, cz); renderer.render(scene, camera);
    const url = renderer.domElement.toDataURL('image/png'); chars.removeAvatar(av); return url;
  })();
  _cache.set(key, p); p.catch(() => _cache.delete(key)); return p;
}
// Utrustning för en lista av användare: { "1000000001": [id, ...], ... } (offentlig info, som Roblox)
export async function equipOf(ids) {
  const q = (ids || []).filter(x => +x > 0).slice(0, 40).join(',');
  if (!q) return {};
  try { const j = await fetch('api.php?action=equipped&ids=' + q, { cache: 'no-store' }).then(r => r.json()); return j && j.ok ? (j.eq || {}) : {}; } catch (e) { return {}; }
}
