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
.mpbar{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin:10px 0 4px}
.chips{display:flex;gap:6px;flex-wrap:wrap}
.chip{border:1px solid var(--line);background:var(--card);border-radius:999px;padding:6px 14px;font:700 12px Montserrat,Arial,sans-serif;color:var(--sub);cursor:pointer;transition:background .15s,color .15s,border-color .15s}
.chip:hover{background:var(--hover)}
.chip.on{background:var(--blue);border-color:var(--blue);color:#fff}
#mpq{height:36px;border-radius:8px;border:1px solid var(--line);background:var(--card);color:var(--text);padding:0 12px;font:600 13px Montserrat,Arial,sans-serif;width:220px;margin-left:auto}
#mpq:focus{outline:none;border-color:var(--blue)}
.mgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:12px;margin-top:14px}
.mi{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:12px;display:flex;flex-direction:column;gap:6px;cursor:pointer;transition:transform .15s,box-shadow .15s}
.mi:hover{transform:translateY(-3px);box-shadow:0 6px 16px rgba(25,27,29,.08)}
.mi .pv{width:100%;height:110px;border-radius:8px;background:radial-gradient(circle at 50% 35%,#EDF0F5,#D6DCE5 70%);display:flex;align-items:center;justify-content:center}
.mi .sw{width:38px;height:38px;border-radius:8px;box-shadow:0 1px 4px rgba(25,27,29,.25)}
.mi b{font-size:13px}
.mi span{font-size:11px;color:var(--sub)}
.mi .row2{display:flex;gap:6px;align-items:center;margin-top:4px}
.price{font-weight:800;color:var(--green);font-size:12px}
#mpv{position:fixed;inset:0;background:rgba(25,27,29,.45);z-index:50;display:none;align-items:center;justify-content:center}
#mpv.open{display:flex}
#mpv .box{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:16px;width:min(560px,92vw);animation:mpvIn .18s ease}
@keyframes mpvIn{from{opacity:0;transform:scale(.98)}to{opacity:1;transform:scale(1)}}
#mpv .mh{display:flex;align-items:center;gap:10px;margin-bottom:10px}
#mpv .mh b{font-size:15px}
#mpv .mh .x{margin-left:auto;background:none;border:none;color:var(--sub);font-size:18px;cursor:pointer}
#mpv .stage{position:relative;height:360px;border-radius:10px;background:radial-gradient(circle at 50% 35%,#EDF0F5,#D6DCE5 70%);overflow:hidden;touch-action:none}
</style>' . $three);
?>
<div class="wrap">
  <h1>Marketplace <span class="pill" style="color:var(--green)">Everything is FREE</span></h1>
  <p class="sub">Click an item to preview it in 3D. Wear it and your avatar shows it to every player in every game.</p>
  <div class="mpbar">
    <div class="chips" id="mptabs"></div>
    <input id="mpq" type="search" placeholder="Search items" autocomplete="off">
  </div>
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
const TABDEF = { all: null, clothing: ['tshirt', 'shirt', 'pants', 'hat', 'hair', 'glasses'], accessories: ['accessory'] };
const TABS = [['all', 'All'], ['clothing', 'Clothing'], ['accessories', 'Accessories']];
let TAB = 'all', Q = '';
function renderTabs() {
  $('mptabs').innerHTML = TABS.map(([k, l]) => `<button class="chip ${TAB === k ? 'on' : ''}" data-tab="${k}">${l}</button>`).join('');
  $('mptabs').querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { TAB = b.dataset.tab; renderTabs(); renderItems(); });
}
let QTIMER = 0;
$('mpq').addEventListener('input', () => { clearTimeout(QTIMER); QTIMER = setTimeout(() => { Q = $('mpq').value.trim().toLowerCase(); renderItems(); }, 180); });
renderTabs();
let ALL = null;
function renderItems() {
  if (!ALL) return;
  const tf = TABDEF[TAB];
  const items = ALL.filter(it => (!tf || tf.includes(it.cat)) && (!Q || it.name.toLowerCase().includes(Q)));
  $('grid').innerHTML = items.length ? items.map(it => {
    const p0 = (it.parts && it.parts[0]) || it;
    return `<div class="mi" data-id="${it.id}">
      <div class="pv"><span class="sw" style="background:${p0.color}"></span></div>
      <b>${it.name.replace(/[<>&]/g, '')}</b>
      <span>#${it.id} &middot; ${catLabel(it.cat)} &middot; ${(it.parts && it.parts.length) || 1} part${(it.parts && it.parts.length) > 1 ? 's' : ''}</span>
      <div class="row2"><span class="price">FREE</span><button class="btn sm g" data-wear="${it.id}">${wearLabel(it.id)}</button></div>
    </div>`;
  }).join('') : `<span class="sub">${ALL.length ? 'No items match.' : 'No items published yet.'}</span>`;
  $('grid').querySelectorAll('.mi').forEach(card => card.onclick = e => {
    if (e.target.closest('[data-wear]')) return;
    openPreview(+card.dataset.id);
  });
  $('grid').querySelectorAll('[data-wear]').forEach(b => b.onclick = e => {
    e.stopPropagation();
    toggleWear(+b.dataset.wear, [b]);
  });
}
await loadCatalog();
withCatalog(cat => { ALL = [...cat.values()]; renderItems(); });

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
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(5, 5, 0.3, 40), new THREE.MeshLambertMaterial({ color: '#c8ccd2' }));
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
