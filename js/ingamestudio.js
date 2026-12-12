// In-game Item Studio: bygg flerdelade artiklar på din egen karaktär mitt i spelet.
// Visas bara för skaparkontot (uid 1000000001). Publicerar till samma katalog som webb-studion,
// och previewen sitter på den verkliga avataren så att man ser den i spelvärlden medan man redigerar.
const V = new URL(import.meta.url).search;
const AVI = await import('./avataritems.js' + V);
const THREE = window.THREE;

const DEF_POS = { head: [0, 5.6, 0], torso: [0, 3, 1.2], armL: [0, -1, 0], armR: [0, -1, 0], legL: [0, -1, 0], legR: [0, -1, 0] };
const FIELDS = [
  ['isPx', 'pos', 0, -12, 12], ['isPy', 'pos', 1, -10, 16], ['isPz', 'pos', 2, -12, 12],
  ['isRx', 'rot', 0, -180, 180], ['isRy', 'rot', 1, -180, 180], ['isRz', 'rot', 2, -180, 180],
  ['isSx', 'size', 0, 0.05, 6], ['isSy', 'size', 1, 0.05, 6], ['isSz', 'size', 2, 0.05, 6],
];

const CSS = `
#isBtn{position:fixed;top:10px;right:10px;z-index:9000;background:#335fff;color:#fff;border:none;border-radius:8px;padding:8px 14px;font:700 13px Montserrat,Arial,sans-serif;cursor:pointer;box-shadow:0 2px 8px rgba(0,0,0,.4)}
#isBtn:hover{background:#2a4fd6}
#isPanel{position:fixed;top:46px;right:10px;z-index:9000;width:310px;max-height:calc(100vh - 60px);overflow-y:auto;background:#1e2023;border:1px solid #3a3d41;border-radius:10px;padding:12px;color:#fff;font:600 12px Montserrat,Arial,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.5);display:none}
#isPanel.open{display:block}
#isPanel .ish{display:flex;align-items:center;gap:8px;margin-bottom:8px}
#isPanel .ish b{font-size:13px;letter-spacing:.05em}
#isPanel .ish .x{margin-left:auto;background:none;border:none;color:#bdbebe;font-size:16px;cursor:pointer}
#isPanel .ismsg{min-height:14px;font-size:11px;font-weight:700;color:#4cc38a}
#isPanel .isrow{display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin:6px 0}
#isPanel .isrow label{color:#bdbebe;font-size:11px}
#isPanel input[type=text],#isPanel select,#isPanel input[type=number]{height:26px;border:1px solid #3a3d41;border-radius:5px;background:#232527;color:#fff;padding:0 6px;font:600 12px Montserrat,Arial,sans-serif}
#isPanel input[type=number]{width:100%}
#isPanel input[type=text]{flex:1;min-width:90px}
#isPanel input[type=color]{width:38px;height:26px;border:1px solid #3a3d41;border-radius:5px;background:#232527;padding:1px;cursor:pointer}
#isPanel .issec{margin:10px 0 4px;font-size:11px;text-transform:uppercase;letter-spacing:.05em;color:#bdbebe;display:flex;gap:6px;align-items:center;border-top:1px solid #3a3d41;padding-top:8px}
#isPanel .issec .pill{background:#335fff;border-radius:8px;padding:1px 8px;font-size:10px;color:#fff}
#isPanel .pr{display:flex;align-items:center;gap:6px;padding:4px 6px;border-radius:5px;cursor:pointer;font-size:12px}
#isPanel .pr:hover{background:#2e3134}
#isPanel .pr.on{background:#335fff}
#isPanel .pr em{margin-left:auto;font-style:normal;color:#bdbebe;font-size:10px}
#isPanel .dot{width:9px;height:9px;border-radius:2px;display:inline-block;flex:none}
#isPanel button.isb{background:#3a3d41;color:#fff;border:none;border-radius:6px;padding:5px 9px;font:700 11px Montserrat,Arial,sans-serif;cursor:pointer}
#isPanel button.isb:hover{background:#4a4d52}
#isPanel button.isgo{background:#335fff}
#isPanel button.isgo:hover{background:#2a4fd6}
#isPanel .pgrid{display:grid;grid-template-columns:12px 1fr 1fr 1fr;gap:4px;align-items:center;color:#bdbebe;font-size:10px;margin:4px 0}
#isPanel .isi{display:flex;flex-direction:column;gap:4px;padding:5px 0;border-bottom:1px solid #2a2d30}
#isPanel .isi b{font-size:12px}
#isPanel .isi span{color:#bdbebe;font-size:10px}
#isPanel .isi .ops{display:flex;gap:6px}
#isPanel .ishint{color:#8a8f99;font-size:10px;margin-top:8px}`;

let active = null;
// Stnger studion och stdar upp (anvnds nr t.ex. en annan mall vljs i studio.php).
export function destroyIngameStudio() {
  if (!active) return;
  const c = active; active = null; c();
}
export function createIngameStudio({ avatar, accId, camera, scene, renderer }) {
  if (!avatar || !avatar.userData || active) return;
  const $ = id => document.getElementById(id);
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  const root = document.createElement('div');
  root.innerHTML = `
  <button id="isBtn" title="Item Studio (F6)">Studio</button>
  <div id="isPanel">
    <div class="ish"><b>ITEM STUDIO</b><button class="x" id="isClose">&#10005;</button></div>
    <div class="isrow"><input type="text" id="isName" maxlength="40" placeholder="Item name"></div>
    <div class="isrow"><label>Cat</label><select id="isCat"></select><label>Joint</label><select id="isJoint"></select></div>
    <div class="ismsg" id="isMsg"></div>
    <div class="isrow">
      <button class="isb" data-tc="translate">Move</button>
      <button class="isb" data-tc="rotate">Rotate</button>
      <button class="isb" data-tc="scale">Scale</button>
    </div>
    <div class="issec">Explorer <span class="pill" id="isCount">1/24</span></div>
    <div id="isParts"></div>
    <div class="isrow">
      <button class="isb" data-add="box">+Box</button><button class="isb" data-add="cylinder">+Cyl</button>
      <button class="isb" data-add="ball">+Ball</button><button class="isb" data-add="wedge">+Wedge</button>
      <button class="isb" id="isDup">Dup</button><button class="isb" id="isDel">Del</button>
    </div>
    <div class="isrow">
      <button class="isb isgo" data-add="fire">+Fire</button>
      <button class="isb isgo" data-add="sparkle">+Sparkles</button>
      <button class="isb isgo" data-add="smoke">+Smoke</button>
    </div>
    <div class="issec">Properties <span class="pill" id="isSel">Part1</span></div>
    <div class="isrow"><label>Shape</label><select id="isShape"></select><input type="color" id="isColor" value="#ffffff"></div>
    <div class="pgrid"><span></span><span>X</span><span>Y</span><span>Z</span></div>
    <div class="pgrid"><span>P</span><input id="isPx" type="number" step="0.05"><input id="isPy" type="number" step="0.05"><input id="isPz" type="number" step="0.05"></div>
    <div class="pgrid"><span>R</span><input id="isRx" type="number" step="1"><input id="isRy" type="number" step="1"><input id="isRz" type="number" step="1"></div>
    <div class="pgrid"><span>S</span><input id="isSx" type="number" step="0.05"><input id="isSy" type="number" step="0.05"><input id="isSz" type="number" step="0.05"></div>
    <div class="isrow">
      <button class="isb isgo" id="isPub">Publish</button>
      <button class="isb" id="isNew">New</button>
    </div>
    <div class="issec">My items <span class="pill" id="isCnt">0</span></div>
    <div id="isList"></div>
    <div class="ishint">F6 öppnar/stänger. Previewen sitter på din karaktär &ndash; gå runt och se den i världen. Tryck Esc för att frigöra musen och klicka här.</div>
  </div>`;
  document.body.appendChild(root);

  let cur = null, sel = 0, itemObj = null;
  const P0 = () => cur.parts[sel];
  // transform-gizmo: Move/Rotate/Scale-pilar på vald part (Roblox Studio-verktyg i spelet)
  let tc = null;
  if (THREE.TransformControls && camera && scene && renderer) {
    tc = new THREE.TransformControls(camera, renderer.domElement);
    tc.setSize(0.8); tc.setSpace('local'); scene.add(tc);
    tc.addEventListener('objectChange', () => {
      const m = itemObj && itemObj.children[sel];
      if (m) { AVI.syncPartFromMesh(P0(), m); renderProps(); }
    });
    document.querySelectorAll('#isPanel [data-tc]').forEach(b => b.onclick = () => {
      tc.setMode(b.dataset.tc);
      document.querySelectorAll('#isPanel [data-tc]').forEach(x => x.style.background = x === b ? '#335fff' : '');
    });
  }
  function updateGizmo() {
    if (!tc) return;
    const m = itemObj && itemObj.children[sel];
    if (m && $('isPanel').classList.contains('open')) tc.attach(m); else tc.detach();
  }
  const newPart = shape => ({ shape, color: '#ffffff', pos: (DEF_POS[cur ? cur.joint : 'head']).slice(), rot: [0, 0, 0], size: [1, 1, 1] });
  for (const c of AVI.CATS) $('isCat').add(new Option(AVI.catLabel(c), c));
  $('isCat').value = 'hat';
  for (const j of AVI.JOINTS) $('isJoint').add(new Option(j, j));
  $('isJoint').value = 'head';
  for (const s of AVI.SHAPES) $('isShape').add(new Option(s, s));

  function msg(t, err) { const m = $('isMsg'); m.textContent = t; m.style.color = err ? '#e5636b' : '#4cc38a'; }
  function refreshMeshes() {
    if (itemObj) AVI.disposeItem(itemObj);
    const host = avatar.userData[cur.joint] || avatar;
    itemObj = new THREE.Group();
    cur.parts.forEach((p, i) => { const m = AVI.itemMesh(p); m.userData.partIdx = i; itemObj.add(m); });
    host.add(itemObj);
  }
  function renderExplorer() {
    $('isCount').textContent = cur.parts.length + '/24';
    $('isParts').innerHTML = cur.parts.map((p, i) =>
      `<div class="pr ${i === sel ? 'on' : ''}" data-i="${i}"><span class="dot" style="background:${p.color}"></span>Part${i + 1}<em>${p.shape}</em></div>`).join('');
    $('isParts').querySelectorAll('.pr').forEach(el => el.onclick = () => { sel = +el.dataset.i; renderExplorer(); renderProps(); });
  }
  function renderProps() {
    const p = P0(); if (!p) return;
    $('isSel').textContent = 'Part' + (sel + 1);
    $('isShape').value = p.shape; $('isColor').value = p.color;
    for (const [id, key, idx] of FIELDS) $(id).value = p[key][idx];
  }
  function rebuild() {
    refreshMeshes();
    if (sel >= cur.parts.length) sel = cur.parts.length - 1;
    renderExplorer(); renderProps(); updateGizmo();
  }
  function resetItem() {
    cur = { id: 0, name: '', cat: $('isCat').value, joint: $('isJoint').value, parts: [newPart('box')] };
    sel = 0; $('isName').value = ''; msg(''); rebuild();
  }
  function openList() {
    AVI.withCatalog(cat => {
      const mine = [...cat.values()].filter(i => i.creator === accId).sort((a, b) => b.id - a.id);
      $('isCnt').textContent = mine.length;
      $('isList').innerHTML = mine.map(it => {
        const np = it.parts && it.parts.length ? it.parts.length : 1;
        return `<div class="isi"><b>${it.name.replace(/[<>&]/g, '')}</b><span>#${it.id} &middot; ${AVI.catLabel(it.cat)} &middot; ${np} part${np > 1 ? 's' : ''}</span>
        <div class="ops"><button class="isb" data-edit="${it.id}">Edit</button><button class="isb" data-del="${it.id}">Del</button></div></div>`;
      }).join('') || '<div class="isi"><span>No items yet.</span></div>';
      $('isList').querySelectorAll('[data-edit]').forEach(b => b.onclick = () => {
        const it = cat.get(+b.dataset.edit); if (!it) return;
        const parts = it.parts && it.parts.length ? it.parts : [{ shape: it.shape, color: it.color, pos: it.pos, rot: it.rot, size: it.size }];
        cur = { id: it.id, name: it.name, cat: it.cat, joint: it.joint, parts: JSON.parse(JSON.stringify(parts)) };
        sel = 0; $('isName').value = it.name; $('isCat').value = it.cat; $('isJoint').value = it.joint;
        msg('Editing #' + it.id); rebuild();
      });
      $('isList').querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
        if (!confirm('Delete item #' + b.dataset.del + ' permanently?')) return;
        await post('avatar_item_delete', { id: +b.dataset.del }); openList();
      });
    });
  }
  async function post(a, body) {
    const r = await fetch('api.php?action=' + a, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'fetch' }, body: JSON.stringify(body) });
    return r.json().catch(() => ({}));
  }
  function toggle(force) {
    const p = $('isPanel');
    const willOpen = force !== undefined ? force : !p.classList.contains('open');
    p.classList.toggle('open', willOpen);
    window.__isStudioOpen = willOpen;
    if (willOpen) {
      if (document.pointerLockElement) document.exitPointerLock();
      openList(); updateGizmo();
    } else if (tc) tc.detach();
  }
  $('isBtn').onclick = () => toggle();
  $('isClose').onclick = () => toggle(false);
  const onKeyDown = e => { if (e.code === 'F6' && !e.repeat) { e.preventDefault(); toggle(); } };
  addEventListener('keydown', onKeyDown);
  active = () => {
    removeEventListener('keydown', onKeyDown);
    window.__isStudioOpen = false;
    if (tc) { try { tc.detach(); } catch (e) { } if (tc.parent) tc.parent.remove(tc); try { tc.dispose(); } catch (e) { } }
    if (itemObj) { AVI.disposeItem(itemObj); itemObj = null; }
    root.remove();
  };

  $('isCat').onchange = () => { cur.cat = $('isCat').value; };
  $('isJoint').onchange = () => { cur.joint = $('isJoint').value; refreshMeshes(); };
  $('isShape').onchange = () => { P0().shape = $('isShape').value; rebuild(); };
  $('isColor').oninput = () => { P0().color = $('isColor').value; refreshMeshes(); renderExplorer(); };
  for (const [id, key, idx, lo, hi] of FIELDS) {
    const el = $(id);
    el.oninput = () => { const v = parseFloat(el.value); if (!isFinite(v)) return; P0()[key][idx] = Math.max(lo, Math.min(hi, v)); refreshMeshes(); };
  }
  document.querySelectorAll('[data-add]').forEach(b => b.onclick = () => {
    if (cur.parts.length >= 24) { msg('Max 24 parts.', true); return; }
    cur.parts.push(newPart(b.dataset.add));
    sel = cur.parts.length - 1; rebuild();
  });
  $('isDup').onclick = () => {
    if (cur.parts.length >= 24) { msg('Max 24 parts.', true); return; }
    cur.parts.push(JSON.parse(JSON.stringify(P0())));
    sel = cur.parts.length - 1; rebuild();
  };
  $('isDel').onclick = () => {
    if (cur.parts.length <= 1) { msg('At least one part is required.', true); return; }
    cur.parts.splice(sel, 1); sel = 0; rebuild();
  };
  $('isNew').onclick = () => resetItem();
  $('isPub').onclick = async () => {
    cur.name = $('isName').value.trim();
    if (!cur.name) { msg('Name required.', true); return; }
    $('isPub').disabled = true;
    const j = await post('avatar_item_save', { item: { id: cur.id, name: cur.name, cat: cur.cat, joint: cur.joint, parts: cur.parts } });
    $('isPub').disabled = false;
    if (j.error) { msg(j.error, true); return; }
    cur.id = j.item.id; msg('Published #' + j.item.id);
    openList();
  };

  AVI.loadCatalog();
  resetItem();
}
