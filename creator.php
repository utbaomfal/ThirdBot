<?php
// Item Studio - Roblox Studio-like editor for avatar items (t-shirts, hats, hair, glasses, accessories ...).
// Item creator on the web (homepage). New items: only the creator account (uid 1000000001).
// Published items: only the item's creator can edit or delete them (ownership is enforced in the API).
// (a small Roblox Model), previewed live on a test rig, then published to the catalog so every
// player can equip it and all clients render it identically.
require __DIR__ . '/site_ui.php';
require_once __DIR__ . '/avatar_items_lib.php';
$cfg = require __DIR__ . '/config.php';
$me = auth_user();
$canCreate = avi_is_creator($me);          // nya artiklar: bara skaparkontot (uid 1000000001). Redigera: bara artikelns skapare.
if (!$me) {
    http_response_code(401); site_head('Creator', $me);
    echo '<div class="wrap"><div class="empty"><h1>Creator</h1><p>Log in to edit published avatar items.</p><a class="btn" href="login.php?next=creator.php">Log In</a> <a class="btn" href="./">Back to Home</a></div></div>';
    site_foot(); exit;
}
$ver = max(array_map('filemtime', glob(__DIR__ . '/js/*.js')));
$three = '<script src="https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"></script>';
$orbit = '<script src="js/vendor/OrbitControls.js?v=' . $ver . '"></script>';
$trans = '<script src="js/vendor/TransformControls.js?v=' . $ver . '"></script>';
site_head('Creator', $me, '<style>
.stb{display:flex;gap:10px;flex-wrap:wrap;align-items:center;background:var(--card);border-radius:10px;padding:10px 14px;margin-top:14px}
.stb label{font-size:12px;color:var(--sub);font-weight:700;display:flex;gap:6px;align-items:center}
.stb input[type=text]{height:32px;border-radius:6px;border:1px solid var(--line);background:#232527;color:#fff;padding:0 8px;font:600 13px Montserrat,Arial,sans-serif;width:200px}
.stb select{height:32px;border-radius:6px;border:1px solid var(--line);background:#232527;color:#fff;padding:0 8px;font:600 13px Montserrat,Arial,sans-serif}
.imglbl #imgprev{width:30px;height:30px;border-radius:6px;object-fit:cover;border:1px solid var(--line)}
.cols{display:grid;grid-template-columns:215px 1fr 255px;gap:14px;align-items:stretch;margin-top:14px}
.stage{position:relative;min-height:620px;border-radius:12px;background:radial-gradient(circle at 50% 35%,#4a4d52,#2b2d30 70%);overflow:hidden;touch-action:none}
.stage .hint{position:absolute;left:10px;bottom:8px;color:#bdbebe;font-size:11px;pointer-events:none}
.stage .jt{position:absolute;left:10px;top:8px;color:#9fd0ff;font-size:11px;font-weight:700;pointer-events:none}
.exp,.props{background:var(--card);border-radius:10px;padding:12px;display:flex;flex-direction:column;gap:8px;min-height:200px}
.exp h3,.props h3{margin:0;font-size:12px;text-transform:uppercase;letter-spacing:.05em;color:var(--sub);display:flex;align-items:center;gap:8px}
#parts{display:flex;flex-direction:column;gap:2px;overflow-y:auto;max-height:330px}
.pr{display:flex;align-items:center;gap:8px;padding:6px 8px;border-radius:6px;cursor:pointer;font-size:12px;color:#fff;font-weight:600}
.pr:hover{background:#2e3134}
.pr.on{background:#335fff}
.pr em{margin-left:auto;color:#bdbebe;font-style:normal;font-size:11px;font-weight:400}
.pr.on em{color:#dfe4ff}
.dot{width:10px;height:10px;border-radius:3px;display:inline-block;flex:none}
.addrow{display:flex;gap:6px;flex-wrap:wrap;margin-top:auto;padding-top:8px;border-top:1px solid var(--line)}
.frow{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.frow label{font-size:12px;color:var(--sub);font-weight:700}
.frow select{height:30px;border-radius:6px;border:1px solid var(--line);background:#232527;color:#fff;padding:0 8px;font:600 13px Montserrat,Arial,sans-serif}
.frow input[type=color]{width:44px;height:30px;border:1px solid var(--line);border-radius:6px;background:#232527;padding:2px;cursor:pointer}
.pl{font-size:11px;color:var(--sub);font-weight:700;text-transform:uppercase;letter-spacing:.05em;margin-top:4px}
.prow{display:grid;grid-template-columns:14px 1fr 1fr 1fr;gap:6px;align-items:center;font-size:11px;color:var(--sub);font-weight:700}
.prow input{width:100%;height:27px;border:1px solid var(--line);border-radius:5px;background:#232527;color:#fff;padding:0 6px;font-size:12px;font-variant-numeric:tabular-nums}
.items{display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:10px}
.it{background:var(--card);border-radius:8px;padding:10px;display:flex;flex-direction:column;gap:6px}
.it .sw{width:100%;height:8px;border-radius:4px}
.it b{font-size:13px}.it span{font-size:11px;color:var(--sub)}
.it .ops{display:flex;gap:6px;margin-top:4px}
#msg{min-height:18px;font-size:12px;font-weight:700}
@media(max-width:1000px){.cols{grid-template-columns:1fr}.stage{min-height:420px}}
</style>' . $three . $orbit . $trans);
?>
<div class="wrap">
  <h1>Item Studio <span class="pill">Creator</span></h1>
  <p class="sub">Build items from parts like in Roblox Studio: add parts in the Explorer, edit them in Properties, click them in the viewport. Publish and every player can wear the item.</p>
  <div class="stb">
    <label>Name <input type="text" id="name" maxlength="40" placeholder="Item name"></label>
    <label>Category <select id="cat"></select></label>
    <label>Attach to <select id="joint"></select></label>
    <label class="imglbl">Image <input type="file" id="imgfile" accept="image/png,image/jpeg,image/webp" hidden><span class="btn gr sm" id="imgbtn" title="Put an image texture on the item (fancy clothes)">🖼 Upload image</span><img id="imgprev" alt="" hidden><button class="btn gr sm" id="imgdel" hidden>✕</button></label>
    <button class="btn gr sm" id="new" <?= $canCreate ? '' : 'hidden' ?>>New</button>
    <button class="btn gr sm" id="dup">Duplicate part</button>
    <button class="btn gr sm" id="del">Delete part</button>
    <button class="btn g" id="pub">Publish</button>
    <span class="pill" style="cursor:pointer" data-tc="translate">Move</span>
    <span class="pill" style="cursor:pointer" data-tc="rotate">Rotate</span>
    <span class="pill" style="cursor:pointer" data-tc="scale">Scale</span>
    <span id="msg"></span>
  </div>
  <div class="cols">
    <div class="exp">
      <h3>Explorer <span class="pill" id="pcount">0</span></h3>
      <div id="parts"></div>
      <div class="addrow">
        <button class="btn gr sm" data-add="box">+ Box</button>
        <button class="btn gr sm" data-add="cylinder">+ Cylinder</button>
        <button class="btn gr sm" data-add="ball">+ Ball</button>
        <button class="btn gr sm" data-add="wedge">+ Wedge</button>
      </div>
      <div class="addrow">
        <button class="btn g sm" data-add="fire">+ Fire</button>
        <button class="btn g sm" data-add="sparkle">+ Sparkles</button>
        <button class="btn g sm" data-add="smoke">+ Smoke</button>
      </div>
      <div class="addrow">
        <span class="pl" style="margin:0">Auto-fit:</span>
        <button class="btn g sm" data-tpl="tshirt">T-Shirt</button>
        <button class="btn g sm" data-tpl="shirt">Shirt</button>
        <button class="btn g sm" data-tpl="pants">Pants</button>
      </div>
    </div>
    <div class="stage" id="stage">
      <div class="jt" id="jointtag"></div>
      <div class="hint">Click a part to select &middot; drag to orbit &middot; scroll to zoom</div>
    </div>
    <div class="props">
      <h3>Properties <span class="pill" id="selname">Part1</span></h3>
      <div class="frow"><label>Shape</label><select id="pshape"></select><input type="color" id="pcolor" value="#ffffff"></div>
      <div class="frow"><label>Attach to</label><select id="pjoint"></select></div>
      <span class="pl">Position</span>
      <div class="prow"><span></span><span>X</span><span>Y</span><span>Z</span></div>
      <div class="prow"><span></span><input id="px" type="number" step="0.05"><input id="py" type="number" step="0.05"><input id="pz" type="number" step="0.05"></div>
      <span class="pl">Rotation</span>
      <div class="prow"><span></span><input id="rx" type="number" step="1"><input id="ry" type="number" step="1"><input id="rz" type="number" step="1"></div>
      <span class="pl">Size</span>
      <div class="prow"><span></span><input id="sx" type="number" step="0.05"><input id="sy" type="number" step="0.05"><input id="sz" type="number" step="0.05"></div>
    </div>
  </div>
  <div class="grp" style="margin-top:14px">
    <h3>Published items <span class="pill" id="cnt">0</span></h3>
    <div class="items" id="items"></div>
  </div>
</div>
<script type="module">
const CFG = <?= json_encode(['character' => $cfg['character'], 'animation' => $cfg['animation']]) ?>;
const CAN_CREATE = <?= $canCreate ? 'true' : 'false' ?>;   // nya artiklar: bara skaparkontot
const MY_ID = <?= $me ? (int)$me['id'] : 0 ?>;              // bara artikelns skapare får redigera den
const $ = i => document.getElementById(i);
const THREE = window.THREE;
const { SHAPES, JOINTS, JOINT_PIV, catLabel, itemMesh, disposeItem, syncPartFromMesh, loadCatalog, withCatalog } = await import('./js/avataritems.js?v=<?= $ver ?>');
const { createCharacters } = await import('./js/character.js?v=<?= $ver ?>');
const { RIG } = await import('./js/rig.js?v=<?= $ver ?>');

for (const v of ['tshirt', 'shirt', 'pants', 'hat', 'hair', 'glasses', 'accessory']) $('cat').add(new Option(catLabel(v), v));
$('cat').value = 'hat';
for (const v of JOINTS) $('joint').add(new Option(v, v));
$('joint').value = 'head';
for (const v of SHAPES) $('pshape').add(new Option(v, v));
for (const v of JOINTS) $('pjoint').add(new Option(v, v));

// ---------- 3D viewport: test rig + camera controls ----------
const stage = $('stage'), W = stage.clientWidth || 640, H = stage.clientHeight || 620;
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); renderer.setSize(W, H);
stage.prepend(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(30, W / H, 0.1, 200);
scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8f99, 0.95));
const sun = new THREE.DirectionalLight(0xffffff, 0.75); sun.position.set(4, 8, 6); scene.add(sun);
const disc = new THREE.Mesh(new THREE.CylinderGeometry(7, 7, 0.3, 40), new THREE.MeshLambertMaterial({ color: '#3a3d41' }));
disc.position.y = -0.15; scene.add(disc);
const chars = createCharacters(scene, { character: { ...CFG.character, nameTag: false }, animation: CFG.animation }, RIG);
const rig = chars.makeAvatar(1, '');
scene.add(rig);
const bb = new THREE.Box3().setFromObject(rig), ctr = bb.getCenter(new THREE.Vector3());
const target = new THREE.Vector3(ctr.x, ctr.y - 1, ctr.z);
camera.position.set(ctr.x + 6, ctr.y + 2.5, ctr.z + 16);
let controls = null;
if (THREE.OrbitControls) {
  controls = new THREE.OrbitControls(camera, renderer.domElement);
  controls.target.copy(target);
  controls.enableDamping = true; controls.dampingFactor = 0.12;
  controls.minDistance = 4; controls.maxDistance = 40;
} else {
  let drag = false, lx = 0, ly = 0;
  let rad = camera.position.distanceTo(target);
  let theta = Math.atan2(camera.position.x - target.x, camera.position.z - target.z);
  let phi = Math.acos(Math.max(-1, Math.min(1, (camera.position.y - target.y) / rad)));
  const apply = () => { camera.position.set(target.x + rad * Math.sin(phi) * Math.sin(theta), target.y + rad * Math.cos(phi), target.z + rad * Math.sin(phi) * Math.cos(theta)); camera.lookAt(target); };
  stage.addEventListener('pointerdown', e => { drag = true; lx = e.clientX; ly = e.clientY; stage.setPointerCapture(e.pointerId); });
  stage.addEventListener('pointermove', e => { if (!drag) return; theta -= (e.clientX - lx) * 0.006; phi = Math.max(0.15, Math.min(1.5, phi - (e.clientY - ly) * 0.006)); lx = e.clientX; ly = e.clientY; apply(); });
  addEventListener('pointerup', () => { drag = false; });
  stage.addEventListener('wheel', e => { e.preventDefault(); rad = Math.max(4, Math.min(40, rad + e.deltaY * 0.02)); apply(); }, { passive: false });
  apply();
}
// ---------- editor state ----------
// Kläd-mallar: färdiganpassade lager som täcker kroppsdelarna (som Roblox classic clothing).
// Dimensionsmatchade mot riggen: torso 2x2x1 (y 2..4), armar/ben 1x2x1 (led-pivot i toppen).
const CLOTH_TPL = {
  tshirt: [['torso', [0, 3, 0], [2.12, 2.12, 1.12]], ['armL', [0, -0.55, 0], [1.12, 1.1, 1.12]], ['armR', [0, -0.55, 0], [1.12, 1.1, 1.12]]],
  shirt: [['torso', [0, 3, 0], [2.12, 2.12, 1.12]], ['armL', [0, -1, 0], [1.12, 2.12, 1.12]], ['armR', [0, -1, 0], [1.12, 2.12, 1.12]]],
  pants: [['torso', [0, 2.3, 0], [2.12, 0.66, 1.12]], ['legL', [0, -1, 0], [1.12, 2.12, 1.12]], ['legR', [0, -1, 0], [1.12, 2.12, 1.12]]],
};
const TPL_COLOR = { tshirt: '#e8e8e8', shirt: '#2a5fd0', pants: '#3a3f45' };
const DEF_POS = { head: [0, 5.6, 0], torso: [0, 3, 1.2], armL: [0, -1, 0], armR: [0, -1, 0], legL: [0, -1, 0], legR: [0, -1, 0] };
const FIELDS = [
  ['px', 'pos', 0, -12, 12], ['py', 'pos', 1, -10, 16], ['pz', 'pos', 2, -12, 12],
  ['rx', 'rot', 0, -180, 180], ['ry', 'rot', 1, -180, 180], ['rz', 'rot', 2, -180, 180],
  ['sx', 'size', 0, 0.05, 6], ['sy', 'size', 1, 0.05, 6], ['sz', 'size', 2, 0.05, 6],
];
let cur = null, sel = 0;
const P0 = () => cur.parts[sel];
const newPart = (shape, joint) => ({ shape, color: '#ffffff', pos: (DEF_POS[joint || (cur && cur.joint) || 'head']).slice(), rot: [0, 0, 0], size: [1, 1, 1] });

// selection highlight (world-space box around the selected part)
const selBox = new THREE.Box3(new THREE.Vector3(), new THREE.Vector3(0.01, 0.01, 0.01));
const selHl = new THREE.Box3Helper(selBox, 0xffd400); selHl.visible = false; scene.add(selHl);
// attach-point marker: outline of the body part the item is attached to
const anchorBox = new THREE.Box3(new THREE.Vector3(), new THREE.Vector3(0.01, 0.01, 0.01));
const anchor = new THREE.Box3Helper(anchorBox, 0x39c2ff); scene.add(anchor);
const bodyOf = j => j === 'torso' ? rig.children[0] : j === 'head' ? rig.children[1] : (rig.userData[j] ? rig.userData[j].children[0] : null);
const partJ = p => (p && JOINTS.includes(p.joint) ? p.joint : cur.joint);
function updateAnchor() {
  rig.updateMatrixWorld(true);
  const j = P0() ? partJ(P0()) : cur.joint;
  const m = bodyOf(j);
  if (m) anchorBox.setFromObject(m);
  $('jointtag').textContent = 'Attach: ' + j;
}

let itemGroups = [];      // { g, host } – en grupp per joint (kläder spänner över flera kroppsdelar)
let meshByPart = [];      // part-index -> mesh (raycast, gizmo, highlight)
function refreshMeshes() {
  for (const { g } of itemGroups) disposeItem(g);
  itemGroups = []; meshByPart = [];
  const byJ = new Map();
  cur.parts.forEach((p, i) => {
    const j = partJ(p);
    if (!byJ.has(j)) byJ.set(j, []);
    byJ.get(j).push([p, i]);
  });
  for (const [j, list] of byJ) {
    const host = rig.userData[j] || rig;
    const g = new THREE.Group();
    for (const [p, i] of list) { const m = itemMesh(p); m.userData.partIdx = i; g.add(m); meshByPart[i] = m; }
    host.add(g);
    itemGroups.push({ g, host });
  }
}
function renderExplorer() {
  $('pcount').textContent = cur.parts.length + '/24';
  $('parts').innerHTML = cur.parts.map((p, i) =>
    `<div class="pr ${i === sel ? 'on' : ''}" data-i="${i}"><span class="dot" style="background:${p.color}"></span>Part${i + 1}<em>${p.shape} · ${partJ(p)}</em></div>`).join('');
  $('parts').querySelectorAll('.pr').forEach(el => el.onclick = () => { sel = +el.dataset.i; renderExplorer(); renderProps(); });
}
function renderProps() {
  const p = P0(); if (!p) return;
  $('selname').textContent = 'Part' + (sel + 1);
  $('pshape').value = p.shape; $('pcolor').value = p.color;
  $('pjoint').value = partJ(p);
  for (const [id, key, idx] of FIELDS) $(id).value = p[key][idx];
}
function rebuild() { refreshMeshes(); updateAnchor(); if (sel >= cur.parts.length) sel = cur.parts.length - 1; renderExplorer(); renderProps(); updateGizmo(); }

// ---------- properties inputs ----------
$('pshape').onchange = () => { P0().shape = $('pshape').value; rebuild(); };
$('pcolor').oninput = () => { P0().color = $('pcolor').value; refreshMeshes(); renderExplorer(); };
$('pjoint').onchange = () => { P0().joint = $('pjoint').value; rebuild(); };
for (const [id, key, idx, lo, hi] of FIELDS) {
  const el = $(id);
  el.oninput = () => { const v = parseFloat(el.value); if (!isFinite(v)) return; P0()[key][idx] = Math.max(lo, Math.min(hi, v)); refreshMeshes(); };
}

// ---------- explorer buttons ----------
document.querySelectorAll('[data-add]').forEach(b => b.onclick = () => {
  if (cur.parts.length >= 24) { msg('Max 24 parts per item.', true); return; }
  cur.parts.push(newPart(b.dataset.add));
  sel = cur.parts.length - 1; rebuild();
});
$('new').onclick = () => resetItem();
$('dup').onclick = () => {
  if (cur.parts.length >= 24) { msg('Max 24 parts per item.', true); return; }
  cur.parts.push(JSON.parse(JSON.stringify(P0())));
  sel = cur.parts.length - 1; rebuild();
};
$('del').onclick = () => {
  if (cur.parts.length <= 1) { msg('The item needs at least one part.', true); return; }
  cur.parts.splice(sel, 1); sel = 0; rebuild();
};
$('cat').onchange = () => {
  cur.cat = $('cat').value;
  if (CLOTH_TPL[cur.cat]) {
    if (!cur.id) applyClothing(cur.cat);                       // ny artikel: klädmall direkt
    else msg('Use the Auto-fit ' + catLabel(cur.cat) + ' button to replace the parts with a fitted template.');
  }
};
$('joint').onchange = () => { cur.joint = $('joint').value; refreshMeshes(); updateAnchor(); };

// ---------- click-select in the viewport (raycast) ----------
const ray = new THREE.Raycaster(), ptr = new THREE.Vector2();
let downXY = null;
renderer.domElement.addEventListener('pointerdown', e => { downXY = [e.clientX, e.clientY]; });
renderer.domElement.addEventListener('pointerup', e => {
  if (!downXY || Math.hypot(e.clientX - downXY[0], e.clientY - downXY[1]) > 5) { downXY = null; return; }
  downXY = null;
  const r = renderer.domElement.getBoundingClientRect();
  ptr.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ptr, camera);
  if (!meshByPart.length || (tc && (tc.dragging || tc.axis))) return;
  const hits = ray.intersectObjects(meshByPart.filter(Boolean), false);
  if (hits.length) { sel = hits[0].object.userData.partIdx || 0; renderExplorer(); renderProps(); }
});

// ---------- klädmallar: auto-anpassade delar som täcker kroppen (T-Shirt / Shirt / Pants) ----------
function applyClothing(kind) {
  const tpl = CLOTH_TPL[kind]; if (!tpl || !cur) return;
  cur.cat = kind; cur.joint = 'torso'; $('cat').value = kind;
  cur.parts = tpl.map(([j, pos, size]) => ({ shape: 'box', color: TPL_COLOR[kind], joint: j, pos: pos.slice(), rot: [0, 0, 0], size: size.slice() }));
  sel = 0; rebuild();
  msg(catLabel(kind) + ' template applied - pick a color per part and publish.');
}
document.querySelectorAll('[data-tpl]').forEach(b => b.onclick = () => applyClothing(b.dataset.tpl));

// ---------- publish / list ----------
function msg(t, err) { const m = $('msg'); m.textContent = t; m.style.color = err ? '#e5636b' : '#4cc38a'; }
function resetItem() {
  const c = $('cat').value;
  cur = { id: 0, name: '', cat: c, joint: CLOTH_TPL[c] ? 'torso' : $('joint').value, parts: [] };
  if (CLOTH_TPL[c]) cur.parts = CLOTH_TPL[c].map(([j, pos, size]) => ({ shape: 'box', color: TPL_COLOR[c], joint: j, pos: pos.slice(), rot: [0, 0, 0], size: size.slice() }));
  else cur.parts = [newPart('box')];
  sel = 0; $('name').value = ''; $('pub').textContent = 'Publish'; msg('');
  setImg('');
  rebuild();
}
// ---------- bild (texture) pa kladerna: las in, skala till max 256 px, lagra som dataURL ----------
function setImg(url) {
  cur.img = url || '';
  const pv = $('imgprev'), dl = $('imgdel');
  if (url) { pv.src = url; pv.hidden = false; dl.hidden = false; $('imgbtn').textContent = '🖼 Change image'; }
  else { pv.hidden = true; dl.hidden = true; $('imgbtn').textContent = '🖼 Upload image'; }
}
$('imgbtn').onclick = () => $('imgfile').click();
$('imgfile').onchange = () => {
  const f = $('imgfile').files && $('imgfile').files[0]; $('imgfile').value = '';
  if (!f) return;
  const rd = new FileReader();
  rd.onload = () => {
    const im = new Image();
    im.onload = () => {
      const k = Math.min(1, 256 / Math.max(im.width, im.height));
      const cv = document.createElement('canvas');
      cv.width = Math.max(1, Math.round(im.width * k)); cv.height = Math.max(1, Math.round(im.height * k));
      cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height);
      let url = cv.toDataURL('image/png');
      if (url.length > 140000) url = cv.toDataURL('image/jpeg', 0.82);   // for stor png => jpeg (tan transparent)
      if (url.length > 145000) { msg('The image is too large - use a smaller one.', true); return; }
      setImg(url); msg('Image added - it will appear on the item for everyone when you publish.');
      rebuild();
    };
    im.onerror = () => msg('Could not read that image.', true);
    im.src = rd.result;
  };
  rd.readAsDataURL(f);
};
$('imgdel').onclick = () => { setImg(''); rebuild(); };
async function post(a, body) {
  const r = await fetch('api.php?action=' + a, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'fetch' }, body: JSON.stringify(body) });
  return r.json().catch(() => ({}));
}
$('pub').onclick = async () => {
  cur.name = $('name').value.trim();
  if (!cur.name) { msg('Give the item a name.', true); return; }
  $('pub').disabled = true;
  const j = await post('avatar_item_save', { item: { id: cur.id, name: cur.name, cat: cur.cat, joint: cur.joint, parts: cur.parts, img: cur.img || '' } });
  $('pub').disabled = false;
  if (j.error) { msg(j.error, true); return; }
  cur.id = j.item.id; msg('Published as #' + j.item.id + ' - all players can wear it now.');
  renderList();
};
function renderList() {
  withCatalog(cat => {
    const mine = [...cat.values()].sort((a, b) => b.id - a.id);   // alla artiklar listas, men bara egna går att redigera
    $('cnt').textContent = mine.length;
    $('items').innerHTML = mine.map(it => {
      const np = it.parts && it.parts.length ? it.parts.length : 1;
      const owned = +it.creator === MY_ID;
      return `<div class="it"><b>${it.name.replace(/[<>&]/g, '')}</b><span>#${it.id} · ${catLabel(it.cat)} · ${np} part${np > 1 ? 's' : ''} &rarr; ${it.joint}${it.img ? ' · 🖼' : ''}${owned ? '' : ' · by creator'}</span><span class="sw" style="background:${(it.parts && it.parts[0] ? it.parts[0] : it).color}"></span>
      <div class="ops">${owned ? `<button class="btn sm gr" data-edit="${it.id}">&#9998; Edit</button>` : ''}${CAN_CREATE && owned ? `<button class="btn sm gr" data-del="${it.id}">Delete</button>` : ''}</div></div>`;
    }).join('') || '<span class="sub">No items yet.</span>';
    $('items').querySelectorAll('[data-edit]').forEach(b => b.onclick = () => {
      const it = cat.get(+b.dataset.edit); if (!it) return;
      const parts = it.parts && it.parts.length ? it.parts : [{ shape: it.shape, color: it.color, pos: it.pos, rot: it.rot, size: it.size }];
      cur = { id: it.id, name: it.name, cat: it.cat, joint: it.joint, parts: JSON.parse(JSON.stringify(parts)), img: it.img || '' };
      sel = 0; $('name').value = it.name; $('cat').value = it.cat; $('joint').value = it.joint;
      setImg(it.img || '');
      $('pub').textContent = 'Update'; msg('Editing #' + it.id); scrollTo(0, 0);
      rebuild();
    });
    $('items').querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
      if (!confirm('Delete item #' + b.dataset.del + ' permanently?')) return;
      await post('avatar_item_delete', { id: +b.dataset.del }); renderList();
    });
  });
}
// transform-gizmo: Move/Rotate/Scale-pilar på den valda parten (som Roblox Studio)
let tc = null;
if (THREE.TransformControls) {
  tc = new THREE.TransformControls(camera, renderer.domElement);
  tc.setSize(0.8); tc.setSpace('local'); scene.add(tc);
  tc.addEventListener('dragging-changed', e => { if (controls) controls.enabled = !e.value; });
  tc.addEventListener('objectChange', () => {
    const m = meshByPart[sel];
    if (m) { syncPartFromMesh(P0(), m); renderProps(); }
  });
  document.querySelectorAll('[data-tc]').forEach(b => b.onclick = () => {
    tc.setMode(b.dataset.tc);
    document.querySelectorAll('[data-tc]').forEach(x => x.style.background = x === b ? '#335fff' : '');
  });
}
function updateGizmo() {
  const m = meshByPart[sel];
  if (tc) { if (m) tc.attach(m); else tc.detach(); }
}
(function loop() {
  requestAnimationFrame(loop);
  if (document.hidden) return;
  if (controls) controls.update();
  const m = meshByPart[sel];
  if (m) { selBox.setFromObject(m); selHl.visible = true; } else selHl.visible = false;
  renderer.render(scene, camera);
})();
loadCatalog();
renderList();
resetItem();
</script>
<?php site_foot();
