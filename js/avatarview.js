// Avatar på profilsidan: samma figur som i spelet. 2D = stillbild framifrån, 3D = dra för att snurra. Renderar bara när 3D-vyn syns.
export async function createAvatarView(box, seed, cfg, eq = []) {
  const Q = new URL(import.meta.url).search;
  const [{ createCharacters }, { RIG }, { applyEquipped }] = await Promise.all([import('./character.js' + Q), import('./rig.js' + Q), import('./avataritems.js' + Q)]);
  const THREE = window.THREE, W = box.clientWidth || 300, H = box.clientHeight || 380;
  const c2 = { character: { ...cfg.character, nameTag: false }, animation: cfg.animation };
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2)); renderer.setSize(W, H);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(28, W / H, 0.1, 200);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8f99, 0.95));
  const sun = new THREE.DirectionalLight(0xffffff, 0.75); sun.position.set(4, 8, 6); scene.add(sun);
  const chars = createCharacters(scene, c2, RIG), av = chars.makeAvatar(seed, '');
  av.rotation.y = 0;                                        // ansiktet pekar mot +Z, där kameran står
  const bb = new THREE.Box3().setFromObject(av), size = bb.getSize(new THREE.Vector3()), ctr = bb.getCenter(new THREE.Vector3());
  const dist = (size.y / 2) / Math.tan(THREE.MathUtils.degToRad(14)) * 1.34;
  camera.position.set(ctr.x, ctr.y - size.y * 0.02, ctr.z + dist); camera.lookAt(ctr);
  const img = document.createElement('img'); img.alt = 'Avatar'; img.draggable = false; img.style.cssText = 'width:100%;height:100%;object-fit:contain;display:none';
  const cv = renderer.domElement; cv.style.cssText = 'width:100%;height:100%;display:none;touch-action:none;cursor:grab';
  box.append(img, cv);
  renderer.render(scene, camera); img.src = cv.toDataURL('image/png');          // 2D-bilden tas en gång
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
  if (Array.isArray(eq) && eq.length) applyEquipped(av, eq, true);
  function setItems(ids) {                 // garderoben ropar på detta: ny utrustning + ny 2D-bild
    applyEquipped(av, Array.isArray(ids) ? ids : [], true);
    if (mode === '2d') { av.rotation.y = 0; av.updateMatrixWorld(true); renderer.render(scene, camera); img.src = cv.toDataURL('image/png'); }
  }
  return { show, setItems };
}

// Liten porträttbild (data-URL) av en avatar – används i Esc-menyns Players-flik. Delad renderare, cachad per seed.
let _studio = null; const _cache = new Map();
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
export function avatarImage(seed, cfg) {          // porträtt (huvud + axlar)
  if (_cache.has(seed)) return _cache.get(seed);
  const p = studio(cfg).then(({ THREE, renderer, scene, camera, chars }) => {
    const av = chars.makeAvatar(seed, ''); av.rotation.y = 0; av.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(av), size = bb.getSize(new THREE.Vector3()), cx = (bb.min.x + bb.max.x) / 2, cz = (bb.min.z + bb.max.z) / 2;
    const frame = size.y * 0.6, dist = (frame / 2) / Math.tan(THREE.MathUtils.degToRad(13)), ty = bb.max.y - frame * 0.5 + size.y * 0.05;
    camera.position.set(cx, ty, cz + dist); camera.lookAt(cx, ty, cz); renderer.render(scene, camera);
    const url = renderer.domElement.toDataURL('image/png'); chars.removeAvatar(av); return url;
  });
  _cache.set(seed, p); p.catch(() => _cache.delete(seed)); return p;
}
