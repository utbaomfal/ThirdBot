<?php
// Skaparsida för avatar-artiklar (t-shirts, hattar, hår, glasögon, accessoarer ...).
// Bara skaparkontot (uid 1000000001) kommer in. Testrigg i 3D + publicering till katalogen.
require __DIR__ . '/site_ui.php';
require_once __DIR__ . '/avatar_items_lib.php';
$cfg = require __DIR__ . '/config.php';
$me = auth_user();
if (!avi_is_creator($me)) {
    http_response_code(403); site_head('Creator', $me);
    echo '<div class="wrap"><div class="empty"><h1>Creator</h1><p>This page is only available to the item creator.</p><a class="btn" href="./">Back to Home</a></div></div>';
    site_foot(); exit;
}
$ver = max(array_map('filemtime', glob(__DIR__ . '/js/*.js')));
$three = '<script src="https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"></script>';
site_head('Creator', $me, '<style>
.cr{display:grid;grid-template-columns:460px 1fr;gap:20px;align-items:start}
.stage{position:relative;height:560px;border-radius:12px;background:radial-gradient(circle at 50% 35%,#4a4d52,#2b2d30 70%);overflow:hidden;touch-action:none;cursor:grab}
.stage .hint{position:absolute;left:10px;bottom:8px;color:#bdbebe;font-size:11px}
.panel{display:flex;flex-direction:column;gap:14px}
.frow{display:flex;gap:10px;flex-wrap:wrap;align-items:center}
.frow label{font-size:12px;color:var(--sub);font-weight:700;min-width:70px}
.frow input[type=text],.frow select{height:32px;border-radius:6px;border:1px solid var(--line);background:#232527;color:#fff;padding:0 8px;font:600 13px Montserrat,Arial,sans-serif}
.frow input[type=color]{width:44px;height:32px;border:1px solid var(--line);border-radius:6px;background:#232527;padding:2px;cursor:pointer}
.sl{display:grid;grid-template-columns:110px 1fr 64px;gap:8px;align-items:center;font-size:12px;color:var(--sub)}
.sl b{color:#fff;font-weight:700;text-align:right;font-variant-numeric:tabular-nums}
.sl input[type=range]{width:100%;accent-color:#335fff}
.grp{background:var(--card);border-radius:10px;padding:14px}
.grp h3{margin:0 0 10px;font-size:13px;text-transform:uppercase;letter-spacing:.05em;color:var(--sub)}
.items{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:10px}
.it{background:var(--card);border-radius:8px;padding:10px;display:flex;flex-direction:column;gap:6px}
.it .sw{width:100%;height:8px;border-radius:4px}
.it b{font-size:13px}.it span{font-size:11px;color:var(--sub)}
.it .ops{display:flex;gap:6px;margin-top:4px}
#msg{min-height:18px;font-size:12px;font-weight:700}
@media(max-width:900px){.cr{grid-template-columns:1fr}.stage{height:420px}}
</style>' . $three);
?>
<div class="wrap">
  <h1>Creator <span class="pill">Item studio</span></h1>
  <p class="sub">Skapa t-shirts, hattar, hår, glasögon och accessoarer på testriggen, publicera dem till katalogen – alla spelare kan sedan utrusta dem och alla klienter renderar dem identiskt.</p>
  <div class="cr" style="margin-top:14px">
    <div class="stage" id="stage"><div class="hint">Dra för att snurra riggen</div></div>
    <div class="panel">
      <div class="grp">
        <h3>Artikel</h3>
        <div class="frow" style="margin-bottom:10px"><label>Name</label><input type="text" id="name" maxlength="40" placeholder="Item name" style="flex:1"></div>
        <div class="frow" style="margin-bottom:10px"><label>Category</label><select id="cat"></select><label style="min-width:44px">Shape</label><select id="shape"></select><label style="min-width:40px">Color</label><input type="color" id="color" value="#ffffff"></div>
        <div class="frow"><label>Attach to</label><select id="joint"></select></div>
      </div>
      <div class="grp">
        <h3>Position / Rotation / Storlek (på riggen)</h3>
        <div id="sliders"></div>
      </div>
      <div class="frow">
        <button class="btn gr" id="new">New</button>
        <button class="btn g" id="pub">Publish</button>
        <span id="msg"></span>
      </div>
      <div class="grp">
        <h3>Publicerade artiklar <span class="pill" id="cnt">0</span></h3>
        <div class="items" id="items"></div>
      </div>
    </div>
  </div>
</div>
<script type="module">
const CFG = <?= json_encode(['character' => $cfg['character'], 'animation' => $cfg['animation']]) ?>;
const $ = i => document.getElementById(i);
const THREE = window.THREE;
const { CATS, SHAPES, JOINTS, catLabel, itemMesh, attachDefs, loadCatalog, defsFor, withCatalog } = await import('./js/avataritems.js?v=<?= $ver ?>');
const { createCharacters } = await import('./js/character.js?v=<?= $ver ?>');
const { RIG } = await import('./js/rig.js?v=<?= $ver ?>');

for (const [sel, arr] of [[$('cat'), CATS], [$('shape'), SHAPES], [$('joint'), JOINTS]]) arr.forEach(v => sel.add(new Option(sel === $('joint') ? v : catLabel(v), v)));
$('cat').value = 'hat';

// ---------- 3D: testrigg ----------
const stage = $('stage'), W = stage.clientWidth || 460, H = stage.clientHeight || 560;
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); renderer.setSize(W, H);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(30, W / H, 0.1, 200);
scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8f99, 0.95));
const sun = new THREE.DirectionalLight(0xffffff, 0.75); sun.position.set(4, 8, 6); scene.add(sun);
const disc = new THREE.Mesh(new THREE.CylinderGeometry(7, 7, 0.3, 40), new THREE.MeshLambertMaterial({ color: '#3a3d41' }));
disc.position.y = -0.15; scene.add(disc);
const chars = createCharacters(scene, { character: { ...CFG.character, nameTag: false }, animation: CFG.animation }, RIG);
const rig = chars.makeAvatar(1, '');
const bb = new THREE.Box3().setFromObject(rig), ctr = bb.getCenter(new THREE.Vector3());
camera.position.set(ctr.x + 6, ctr.y + 2.5, ctr.z + 16); camera.lookAt(ctr.x, ctr.y - 1, ctr.z);
let drag = false, lx = 0, ly = 0;
stage.addEventListener('pointerdown', e => { drag = true; lx = e.clientX; ly = e.clientY; stage.setPointerCapture(e.pointerId); stage.style.cursor = 'grabbing'; });
stage.addEventListener('pointermove', e => { if (!drag) return; rig.rotation.y += (e.clientX - lx) * 0.012; camera.position.y = Math.max(ctr.y - 6, Math.min(ctr.y + 8, camera.position.y + (e.clientY - ly) * 0.03)); lx = e.clientX; ly = e.clientY; });
addEventListener('pointerup', () => { drag = false; stage.style.cursor = 'grab'; });
(function loop() { requestAnimationFrame(loop); if (!document.hidden) renderer.render(scene, camera); })();

// ---------- redigeringsstate ----------
let cur = { id: 0, name: '', cat: 'hat', shape: 'box', color: '#ffffff', joint: 'head', pos: [0, 6, 0], rot: [0, 0, 0], size: [1, 1, 1] };
const R = [
  ['pos.x', 'pos', 0, -4, 4, 0.05], ['pos.y', 'pos', 1, -4, 4, 0.05], ['pos.z', 'pos', 2, -4, 4, 0.05],
  ['rot.x', 'rot', 0, -180, 180, 1], ['rot.y', 'rot', 1, -180, 180, 1], ['rot.z', 'rot', 2, -180, 180, 1],
  ['size.x', 'size', 0, 0.05, 6, 0.05], ['size.y', 'size', 1, 0.05, 6, 0.05], ['size.z', 'size', 2, 0.05, 6, 0.05],
];
const sl = $('sliders');
for (const [label, key, idx, lo, hi, step] of R) {
  const row = document.createElement('div'); row.className = 'sl'; row.style.marginBottom = '6px';
  row.innerHTML = `<label>${label}</label><input type="range" min="${lo}" max="${hi}" step="${step}" value="${cur[key][idx]}"><b>${cur[key][idx]}</b>`;
  const rng = row.children[1], val = row.children[2];
  rng.oninput = () => { cur[key][idx] = +rng.value; val.textContent = rng.value; preview(); };
  sl.appendChild(row);
}
function syncSliders() {
  [...sl.children].forEach((row, i) => { const [, key, idx] = R[i]; row.children[1].value = cur[key][idx]; row.children[2].textContent = cur[key][idx]; });
}
function readForm() {
  cur.name = $('name').value.trim();
  cur.cat = $('cat').value; cur.shape = $('shape').value; cur.color = $('color').value; cur.joint = $('joint').value;
}
function preview() { readForm(); attachDefs(rig, [{ ...cur, size: cur.size.slice(), pos: cur.pos.slice(), rot: cur.rot.slice() }]); }
for (const id of ['cat', 'shape', 'joint']) $(id).onchange = preview;
$('color').oninput = preview;

// ---------- publicera / lista ----------
function msg(t, err) { const m = $('msg'); m.textContent = t; m.style.color = err ? '#e5636b' : '#4cc38a'; }
$('new').onclick = () => {
  cur = { id: 0, name: '', cat: $('cat').value, shape: $('shape').value, color: '#ffffff', joint: $('joint').value, pos: [0, 6, 0], rot: [0, 0, 0], size: [1, 1, 1] };
  $('name').value = ''; syncSliders(); preview(); msg(''); $('pub').textContent = 'Publish';
};
async function post(a, body) {
  const r = await fetch('api.php?action=' + a, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'fetch' }, body: JSON.stringify(body) });
  return r.json().catch(() => ({}));
}
$('pub').onclick = async () => {
  readForm();
  if (!cur.name) { msg('Ge artikeln ett namn.', true); return; }
  $('pub').disabled = true;
  const j = await post('avatar_item_save', { item: cur });
  $('pub').disabled = false;
  if (j.error) { msg(j.error, true); return; }
  cur.id = j.item.id; msg('Publicerad som #' + j.item.id + ' – alla spelare kan utrusta den nu.');
  renderList();
};
function renderList() {
  withCatalog(cat => {
    const mine = [...cat.values()].filter(i => i.creator === <?= (int)$me['id'] ?>).sort((a, b) => b.id - a.id);
    $('cnt').textContent = mine.length;
    $('items').innerHTML = mine.map(it => `<div class="it"><b>${it.name.replace(/[<>&]/g, '')}</b><span>#${it.id} · ${catLabel(it.cat)} · ${it.shape} → ${it.joint}</span><span class="sw" style="background:${it.color}"></span>
      <div class="ops"><button class="btn sm gr" data-edit="${it.id}">✎ Edit</button><button class="btn sm gr" data-del="${it.id}">Delete</button></div></div>`).join('') || '<span class="sub">Inga artiklar ännu.</span>';
    $('items').querySelectorAll('[data-edit]').forEach(b => b.onclick = () => {
      const it = cat.get(+b.dataset.edit); if (!it) return;
      cur = { id: it.id, name: it.name, cat: it.cat, shape: it.shape, color: it.color, joint: it.joint, pos: it.pos.slice(), rot: it.rot.slice(), size: it.size.slice() };
      $('name').value = it.name; $('cat').value = it.cat; $('shape').value = it.shape; $('color').value = it.color; $('joint').value = it.joint;
      syncSliders(); preview(); $('pub').textContent = 'Update'; msg('Redigerar #' + it.id); scrollTo(0, 0);
    });
    $('items').querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
      if (!confirm('Delete item #' + b.dataset.del + ' permanently?')) return;
      await post('avatar_item_delete', { id: +b.dataset.del }); renderList();
    });
  });
}
loadCatalog();
renderList();
preview();
</script>
<?php site_foot();
