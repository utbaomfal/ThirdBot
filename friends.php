<?php
// Friends-sida (som Roblox): ALLA vanner listas - i spel (gront + spelnamn + Join), online (blatt) och
// offline (gratt). Vanneragsforfragan, Unfriend och spelsokning for att adda nya vanner.
require __DIR__ . '/site_ui.php';
$cfg = require __DIR__ . '/config.php';
$me = auth_user();
if (!$me) {
    http_response_code(401); site_head('Friends', $me);
    echo '<div class="wrap"><div class="empty"><h1>Friends</h1><p>Log in to see your friends.</p><a class="btn" href="login.php?next=friends.php">Log In</a> <a class="btn o" href="./">Back to Home</a></div></div>';
    site_foot(); exit;
}
site_head('Friends', $me, '<style>
.fq{display:flex;align-items:center;gap:10px;background:var(--card);border:1px solid var(--line);border-radius:10px;padding:8px 12px;margin-bottom:8px;max-width:560px}.fq b{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis}.fq .btn{height:28px;padding:0 12px;font-size:12px;flex:0 0 auto}
.fgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:14px;margin-top:12px}
.fc{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:16px 12px;text-align:center}
.fc .av{position:relative;width:74px;height:74px;margin:0 auto 8px;border-radius:50%;color:#fff;font-weight:800;font-size:28px;line-height:74px;text-decoration:none;box-shadow:0 2px 8px rgba(25,27,29,.15);display:block}
.fc .dot{position:absolute;right:0;bottom:2px;width:18px;height:18px;border-radius:50%;border:3px solid var(--card);background:#9a9c9e}.fc .dot.on{background:#00A2FF}.fc .dot.ig{background:#02B757}
.fc .n{font-weight:800;font-size:14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.fc .u{color:var(--sub);font-size:12px;font-weight:600;margin-bottom:6px}
.fc .st{font-size:12px;font-weight:700;min-height:17px;margin-bottom:8px}.fc .st.ig{color:var(--green)}.fc .st.on{color:#00A2FF}.fc .st.off{color:var(--sub)}
.fc .row{display:flex;gap:6px;justify-content:center;flex-wrap:wrap}.fc .btn{height:26px;padding:0 10px;font-size:11px}
.srch{display:flex;gap:8px;margin:14px 0 6px;max-width:520px}.srch input{flex:1;height:38px;border-radius:8px;border:1px solid var(--line);background:var(--card);color:var(--text);padding:0 12px;font:600 14px Montserrat,Arial,sans-serif}
.ures{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:10px;margin-top:10px}
.ur{display:flex;align-items:center;gap:10px;background:var(--card);border:1px solid var(--line);border-radius:10px;padding:8px 10px}.ur .av{width:40px;height:40px;border-radius:50%;color:#fff;font-weight:800;line-height:40px;text-align:center;flex:0 0 auto;text-decoration:none;font-size:18px}
.ur .nm{flex:1;min-width:0}.ur .nm b{display:block;font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.ur .nm span{font-size:11px;color:var(--sub)}
.ur .btn{height:28px;padding:0 12px;font-size:12px;flex:0 0 auto}
</style>');
?>
<div class="wrap">
  <div class="head" style="margin-bottom:6px"><h1>Friends</h1><span class="sub" id="cnt" style="font-weight:700"></span></div>
  <div id="freq"></div>
  <div class="srch">
    <input id="q" type="text" placeholder="Search players to add as friends" maxlength="40" autocomplete="off">
    <button class="btn" id="go">Search</button>
  </div>
  <p class="sub" id="snote" style="display:none;margin:2px 0 0">Start typing to find players.</p>
  <div class="ures" id="ures"></div>
  <h2 style="margin-top:22px">All friends</h2>
  <div class="fgrid" id="fgrid"></div>
  <p class="sub" id="none" style="display:none;padding:6px 2px 16px">You have no friends yet. Search for players above and send a friend request!</p>
</div>
<script>
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
async function social(a, body) { const r = await fetch('social.php?action=' + a, body ? { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'fetch' }, body: JSON.stringify(body) } : { cache: 'no-store' }); return r.json().catch(() => ({})); }
const hueOf = id => (id * 47) % 360;
// klisterlapp: statusprickar ritas inuti avatar-cirkeln (position absolute i .av)
function avWithDot(p, dotCls, size) {
  const fs = size === 'lg' ? 28 : 18, lh = size === 'lg' ? 74 : 40, w = size === 'lg' ? 74 : 40;
  return `<a class="av" data-uid="${p.id}" href="profile.php?u=${encodeURIComponent(p.username)}" style="background:hsl(${hueOf(p.id)},45%,42%);width:${w}px;height:${w}px;line-height:${lh}px;font-size:${fs}px${size === 'lg' ? '' : ';margin:0'}" title="${esc(p.display)}">${esc((p.display || '?')[0].toUpperCase())}${dotCls !== undefined ? `<span class="dot ${dotCls}"></span>` : ''}</a>`;
}

async function loadFriends() {
  const j = await social('friends&all=1'); if (!j.ok) return;
  document.getElementById('cnt').textContent = j.total ? j.total + ' friend' + (j.total === 1 ? '' : 's') : '';
  const req = document.getElementById('freq');
  req.innerHTML = j.requests.map(r => `<div class="fq"><b><a href="profile.php?u=${encodeURIComponent(r.username)}" style="color:inherit">${esc(r.display)}</a> <span style="color:#bdbebe;font-weight:500">sent you a friend request</span></b><button class="btn sm" data-op="accept" data-id="${r.id}">Accept</button><button class="btn gr sm" data-op="decline" data-id="${r.id}">Decline</button></div>`).join('');
  req.querySelectorAll('button').forEach(b => { b.onclick = async () => { b.disabled = true; await social('friend', { op: b.dataset.op, id: +b.dataset.id }); loadFriends(); }; });
  const grid = document.getElementById('fgrid');
  grid.innerHTML = j.friends.map(f => {
    const ig = f.status === 'ingame', on = f.status === 'online';
    const st = ig ? (f.game ? 'Playing ' + esc(f.game.name) : 'In a private game') : on ? 'Online' : 'Offline';
    const stc = ig ? 'ig' : on ? 'on' : 'off';
    return `<div class="fc">${avWithDot(f, ig ? 'ig' : on ? 'on' : '', 'lg')}<div class="n">${esc(f.display)}</div><div class="u">@${esc(f.username)}</div><div class="st ${stc}">${st}</div><div class="row">${ig && f.canJoin ? `<a class="btn g sm join" href="play.php?g=${encodeURIComponent(f.game.id)}">▶ Join</a>` : ''}<button class="btn gr sm" data-un="${f.id}">Unfriend</button></div></div>`;
  }).join('');
  document.getElementById('none').style.display = j.friends.length ? 'none' : '';
  grid.querySelectorAll('[data-un]').forEach(b => { b.onclick = async () => { if (!confirm('Remove this friend?')) return; b.disabled = true; await social('friend', { op: 'unfriend', id: +b.dataset.un }); loadFriends(); }; });
  if (window.paintAvatars) window.paintAvatars();          // riktiga avatarportratt med klader (modulen nedan)
}

// spelarsokning -> skicka vennagsforfragan (relationen hamtas via social.php?action=status)
const ures = document.getElementById('ures'), snote = document.getElementById('snote');
let rels = {}, lastList = [];
function paintResults() {
  ures.innerHTML = lastList.map(u => {
    const s = rels[u.id] || 'none';
    const btn = s === 'none' ? `<button class="btn g sm" data-add="${u.id}">＋ Add Friend</button>`
      : s === 'out' ? '<button class="btn gr sm" disabled>Pending…</button>'
      : s === 'in' ? `<button class="btn sm" data-acc="${u.id}">✓ Accept</button>`
      : s === 'friend' ? '<button class="btn gr sm" disabled>✓ Friends</button>' : '';
    return `<div class="ur">${avWithDot(u, undefined)}<div class="nm"><b>${esc(u.display)}</b><span>@${esc(u.username)}</span></div>${btn}</div>`;
  }).join('');
  ures.querySelectorAll('[data-add]').forEach(b => { b.onclick = async () => { b.disabled = true; const j = await social('friend', { op: 'request', id: +b.dataset.add }); if (j.ok) { rels[+b.dataset.add] = j.state; paintResults(); } else { b.disabled = false; alert(j.error || 'Could not send request.'); } }; });
  ures.querySelectorAll('[data-acc]').forEach(b => { b.onclick = async () => { b.disabled = true; const j = await social('friend', { op: 'accept', id: +b.dataset.acc }); if (j.ok) { rels[+b.dataset.acc] = j.state; paintResults(); loadFriends(); } }; });
}
let searchT = 0;
async function doSearch() {
  const q = document.getElementById('q').value.trim();
  if (!q) { ures.innerHTML = ''; snote.style.display = ''; return; }
  const j = await fetch('api.php?action=users&q=' + encodeURIComponent(q), { cache: 'no-store' }).then(r => r.json()).catch(() => ({}));
  if (!Array.isArray(j.users)) { ures.innerHTML = ''; return; }
  if (!j.users.length) { lastList = []; ures.innerHTML = '<p class="sub" style="padding:4px 2px">No players matched.</p>'; return; }
  lastList = j.users.slice(0, 12);
  const sres = await fetch('social.php?action=status&ids=' + lastList.map(u => u.id).join(','), { cache: 'no-store' }).then(r => r.json()).catch(() => ({}));
  rels = (sres && sres.states) || {};
  paintResults();
}
document.getElementById('go').onclick = doSearch;
document.getElementById('q').addEventListener('keydown', e => { if (e.key === 'Enter') doSearch(); });
document.getElementById('q').addEventListener('input', () => { clearTimeout(searchT); searchT = setTimeout(doSearch, 350); });

const beat = () => { if (!document.hidden) fetch('social.php?action=presence', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'fetch' }, body: '{}' }).catch(() => { }); };
beat(); loadFriends(); doSearch();
setInterval(beat, 45000); setInterval(() => { if (!document.hidden) loadFriends(); }, 30000);
</script>
<script src="https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"></script>
<script type="module">
// Portratt med klador/hattar: varje avatar-cirkel renderas som en liten 3D-bild av spelarens
// riktiga avatar (samma rigg + utrustning som i spelet).
const CFG = <?= json_encode(['character' => $cfg['character'], 'animation' => $cfg['animation']]) ?>;
window.paintAvatars = async () => {
  try {
    const { avatarImage, equipOf } = await import('./js/avatarview.js?v=<?= (int)max(array_map('filemtime', glob(__DIR__ . '/js/*.js'))) ?>');
    const sel = '.fc .av[data-uid], .ur .av[data-uid]';
    if (![...document.querySelectorAll(sel)].some(a => a.isConnected && !a.style.backgroundImage)) return;
    // Haemat utrustning foerst, SEN ny query: listan kan ha renderats om medan vi vaentade
    const eq = await equipOf([...new Set([...document.querySelectorAll(sel)].map(a => +a.dataset.uid))]);
    for (const a of document.querySelectorAll(sel)) {
      if (!a.isConnected || a.style.backgroundImage) continue;
      const uid = +a.dataset.uid;
      const d = a.querySelector('.dot'); const dot = d ? d.className.split(/\s+/).filter(c => c !== 'dot').join(' ') : null;
      avatarImage(uid, CFG, eq[uid] || [], 'HeadShot').then(src => {
        if (!a.isConnected) return;
        a.style.backgroundImage = `url(${src})`; a.style.backgroundSize = 'cover'; a.style.backgroundPosition = 'center';
        a.innerHTML = dot !== null ? `<span class="dot ${dot}"></span>` : '';
      }).catch(e => console.warn('[vortex] avatar-portraett misslyckades:', e));
    }
  } catch (e) { console.warn('[vortex] avatar-portraett misslyckades:', e); }
};
window.paintAvatars();
// Rita om automatiskt naer listan renderats om (30 s-uppdateringen, sokresultat osv.)
new MutationObserver(() => window.paintAvatars()).observe(document.body, { childList: true, subtree: true });
</script>
<?php site_foot();
