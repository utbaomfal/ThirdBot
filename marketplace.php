<?php
// Marketplace: alla publicerade avatar-artiklar, allt gratis. Klicka for att ta pa/ta av (samma
// utrustning som Roblox Avatar Editor) - sparas pa kontot och renderas identiskt for alla klienter.
require __DIR__ . '/site_ui.php';
require_once __DIR__ . '/avatar_items_lib.php';
$cfg = require __DIR__ . '/config.php';
$me = auth_user();
$ver = max(array_map('filemtime', glob(__DIR__ . '/js/*.js')));
$eq = [];
if ($me) { $rec = acc_load($me['id']); $eq = is_array($rec['equipped'] ?? null) ? avi_existing_ids($rec['equipped']) : []; }
$three = '<script src="https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"></script>';
site_head('Marketplace', $me, '<style>
.mgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:12px;margin-top:14px}
.mi{background:var(--card);border-radius:10px;padding:12px;display:flex;flex-direction:column;gap:6px;cursor:pointer}
.mi:hover{background:var(--card2)}
.mi .pv{width:100%;height:110px;border-radius:8px;background:radial-gradient(circle at 50% 35%,#4a4d52,#2b2d30 70%);display:flex;align-items:center;justify-content:center}
.mi .sw{width:38px;height:38px;border-radius:8px;box-shadow:0 2px 8px rgba(0,0,0,.4)}
.mi b{font-size:13px}
.mi span{font-size:11px;color:var(--sub)}
.mi .row2{display:flex;gap:6px;align-items:center;margin-top:4px}
.price{font-weight:800;color:var(--green);font-size:12px}
#mpv{position:fixed;inset:0;background:rgba(0,0,0,.7);z-index:50;display:none;align-items:center;justify-content:center}
#mpv.open{display:flex}
#mpv .box{background:#1e2023;border:1px solid var(--line);border-radius:12px;padding:16px;width:min(560px,92vw)}
#mpv .mh{display:flex;align-items:center;gap:10px;margin-bottom:10px}
#mpv .mh b{font-size:15px}
#mpv .mh .x{margin-left:auto;background:none;border:none;color:#bdbebe;font-size:18px;cursor:pointer}
#mpv .stage{position:relative;height:360px;border-radius:10px;background:radial-gradient(circle at 50% 35%,#4a4d52,#2b2d30 70%);overflow:hidden;touch-action:none}
</style>' . $three);
?>
<div class="wrap">
  <h1>Marketplace <span class="pill" style="color:var(--green)">Everything is FREE</span></h1>
  <p class="sub">Click an item to preview it in 3D. Wear it and your avatar shows it to every player in every game.</p>
  <div class="mgrid" id="grid"><span class="sub">Loading catalog ...</span></div>
</div>
<div id="mpv"><div class="box">
  <div class="mh"><b id="pvName"></b><span class="sub" id="pvMeta"></span><button class="x" id="pvClose">&#10005;</button></div>
  <div class="stage" id="pvStage"></div>
  <div style="display:flex;gap:8px;margin-top:10px;align-items:center">
    <button class="btn g" id="pvWear">Wear</button><span class="sub" id="pvMsg"></span>
  </div>
</div></div>
<script type="module">
const THREE = window.THREE;
const $ = i => document.getElementById(i);
const CFG = <?= json_encode(['character' => $cfg['character'], 'animation' => $cfg['animation']]) ?>;
const LOGGED_IN = <?= $me ? 'true' : 'false' ?>;
let EQ = <?= json_encode(array_values($eq)) ?>;
const VER = <?= $ver ?>;

const { CATS, JOINTS, catLabel, itemGroup, disposeItem, loadCatalog, withCatalog } = await import('./js/avataritems.js?v=' + VER);
const { createCharacters } = await import('./js/character.js?v=' + VER);
const { RIG } = await import('./js/rig.js?v=' + VER);

async function post(a, body) {
  const r = await fetch('api.php?action=' + a, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'fetch' }, body: JSON.stringify(body) });
  return r.json().catch(() => ({}));
}
const wearing = id => EQ.includes(id);
function wearLabel(id) { return wearing(id) ? '\u2713 Worn' : 'Wear'; }

async function toggleWear(id, btns) {
  if (!LOGGED_IN) { location.href = 'login.php'; return; }
  EQ = wearing(id) ? EQ.filter(x => x !== id) : [...EQ, id].slice(0, 12);
  for (const b of btns) { b.disabled = true; b.textContent = '...'; }
  const j = await post('avatar_equip', { ids: EQ });
  if (!j.ok) { EQ = j.equipped || EQ.filter(x => x !== id); }
  else EQ = j.equipped;
  for (const b of btns) { b.disabled = false; b.textContent = wearLabel(id); }
}

// ---------- kortlistan ----------
await loadCatalog();
withCatalog(cat => {
  const items = [...cat.values()].sort((a, b) => b.id - a.id);
  $('grid').innerHTML = items.length ? items.map(it => {
    const p0 = (it.parts && it.parts[0]) || it;
    return `<div class="mi" data-id="${it.id}">
      <div class="pv"><span class="sw" style="background:${p0.color}"></span></div>
      <b>${it.name.replace(/[<>&]/g, '')}</b>
      <span>#${it.id} &middot; ${catLabel(it.cat)} &middot; ${(it.parts && it.parts.length) || 1} part${(it.parts && it.parts.length) > 1 ? 's' : ''}</span>
      <div class="row2"><span class="price">FREE</span><button class="btn sm g" data-wear="${it.id}">${wearLabel(it.id)}</button></div>
    </div>`;
  }).join('') : '<span class="sub">No items published yet.</span>';
  $('grid').querySelectorAll('.mi').forEach(card => card.onclick = e => {
    if (e.target.closest('[data-wear]')) return;
    openPreview(+card.dataset.id);
  });
  $('grid').querySelectorAll('[data-wear]').forEach(b => b.onclick = e => {
    e.stopPropagation();
    toggleWear(+b.dataset.wear, [b]);
    const id = +b.dataset.wear;
  });
});

// ---------- 3D-preview (modal) ----------
let pv = null, pvRaf = 0, pvItem = 0, pvAvatar = null;
function openPreview(id) {
  withCatalog(cat => {
    const it = cat.get(id); if (!it) return;
    pvItem = id;
    $('pvName').textContent = it.name.replace(/[<>&]/g, '');
    $('pvMeta').textContent = '#' + it.id + ' \u00b7 ' + catLabel(it.cat) + ' \u00b7 ' + it.joint;
    $('pvWear').textContent = wearLabel(id);
    $('pvMsg').textContent = '';
    $('mpv').classList.add('open');
    if (!pv) {
      const st = $('pvStage'), W = st.clientWidth || 520, H = st.clientHeight || 360;
      const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); renderer.setSize(W, H);
      st.prepend(renderer.domElement);
      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(30, W / H, 0.1, 100);
      camera.position.set(0, 4.5, 13); camera.lookAt(0, 3, 0);
      scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8f99, 0.95));
      const sun = new THREE.DirectionalLight(0xffffff, 0.75); sun.position.set(4, 8, 6); scene.add(sun);
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(5, 5, 0.3, 40), new THREE.MeshLambertMaterial({ color: '#3a3d41' }));
      disc.position.y = -0.15; scene.add(disc);
      const chars = createCharacters(scene, { character: { ...CFG.character, nameTag: false }, animation: CFG.animation }, RIG);
      pvAvatar = chars.makeAvatar(1, '');
      scene.add(pvAvatar);
      pv = { renderer, scene, camera };
      (function loop() {
        pvRaf = requestAnimationFrame(loop);
        if ($('mpv').classList.contains('open')) { pvAvatar.rotation.y += 0.008; pv.renderer.render(pv.scene, pv.camera); }
      })();
    }
    if (pv.group) { disposeItem(pv.group); pv.group = null; }
    const host = pvAvatar.userData[it.joint] || pvAvatar;
    pv.group = itemGroup(it);
    host.add(pv.group);
    pvAvatar.rotation.y = 0;
  });
}
function closePreview() { $('mpv').classList.remove('open'); if (pv && pv.group) { disposeItem(pv.group); pv.group = null; } }
$('pvClose').onclick = closePreview;
$('mpv').onclick = e => { if (e.target === $('mpv')) closePreview(); };
addEventListener('keydown', e => { if (e.key === 'Escape') closePreview(); });
$('pvWear').onclick = () => toggleWear(pvItem, [$('pvWear')]);
</script>
<?php site_foot();
