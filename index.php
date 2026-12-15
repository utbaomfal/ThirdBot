<?php
// Startsidan: alla publicerade spel. Spelet ligger i play.php, editorn i studio.php, backend i api.php.
$cfg = require __DIR__ . '/config.php';
require_once __DIR__ . '/auth_lib.php';
$me = auth_user();
?><!DOCTYPE html>
<html lang="sv">
<head>
<meta charset="utf-8">
<title><?= htmlspecialchars($cfg['title']) ?> – Home</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Montserrat:wght@500;600;700;800&display=swap">
<style>
:root{--bg:#F7F7F8;--card:#FFFFFF;--card2:#F0F0F0;--line:#E3E4E5;--hover:#F0F0F0;--text:#191B1D;--sub:#606162;--blue:#335FFF;--blue-h:#2A50D8;--green:#00A65A}
*{box-sizing:border-box}
html,body{margin:0;min-height:100%;background:var(--bg);color:var(--text);font:500 14px/1.5 'Source Sans 3',Montserrat,Arial,sans-serif}
a{color:inherit;text-decoration:none}::selection{background:#D6E0FF}
nav{position:sticky;top:0;z-index:5;height:56px;background:#fff;display:flex;align-items:center;gap:4px;padding:0 20px;border-bottom:1px solid var(--line)}
.logo{font-weight:800;font-size:21px;letter-spacing:-.4px;margin-right:16px;color:var(--blue)}
nav a.l{padding:8px 14px;border-radius:8px;font-weight:700;color:var(--sub);transition:background .15s,color .15s}
nav a.l:hover,nav a.l.on{color:var(--text);background:var(--hover)}
nav a.l.on{color:var(--blue);background:#EDEFFF}
nav .sp{flex:1}
nav input{width:min(340px,38vw);height:34px;border-radius:8px;border:1px solid var(--line);background:var(--bg);color:var(--text);padding:0 12px;font:500 13px 'Source Sans 3',Montserrat,Arial,sans-serif;outline:0;transition:border-color .15s}
nav input:focus{border-color:var(--blue)}
.nav-r{display:flex;align-items:center;gap:8px;margin-left:12px}
.nav-r .who{display:flex;align-items:center;gap:8px;font-weight:700;padding:4px 12px 4px 5px;border-radius:99px;transition:background .15s}.nav-r .who:hover{background:var(--hover)}
.nav-r .av{width:30px;height:30px;border-radius:50%;background:linear-gradient(135deg,#335FFF,#7B5CFF);color:#fff;display:flex;align-items:center;justify-content:center;font-size:13px}
.btn.o{background:transparent;border:1px solid var(--line);color:var(--text)}.btn.o:hover{background:var(--hover)}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;height:36px;padding:0 16px;border:0;border-radius:8px;background:var(--blue);color:#fff;font:700 13px 'Source Sans 3',Montserrat,Arial,sans-serif;cursor:pointer;transition:background .15s,transform .1s}
.btn:hover{background:var(--blue-h)}.btn:active{transform:scale(.98)}.btn.g{background:var(--green)}.btn.g:hover{background:#00914E}.btn.gr{background:var(--card2);color:var(--text)}.btn.gr:hover{background:#E3E4E5}.btn.sm{height:28px;padding:0 10px;font-size:12px;border-radius:6px}
.shell{display:flex;align-items:flex-start;max-width:1400px;margin:0 auto}
.sb{width:200px;flex:0 0 200px;background:#fff;border-right:1px solid var(--line);position:sticky;top:56px;height:calc(100vh - 56px);overflow-y:auto;padding:16px 10px 30px}
.sb a{display:flex;align-items:center;gap:11px;padding:9px 12px;border-radius:8px;font-weight:700;color:var(--sub);transition:background .15s,color .15s;margin-bottom:2px}
.sb a:hover{background:var(--hover);color:var(--text)}
.sb a.on{color:var(--blue);background:#EDEFFF}
.sb svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;flex:0 0 auto}
.sb .sh{font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:.05em;color:#9B9DA0;padding:14px 12px 5px}
main{flex:1;min-width:0;padding:24px 22px 70px}
.head{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:18px;flex-wrap:wrap}
h1{margin:0;font-size:26px;font-weight:800}
h2{margin:26px 0 12px;font-size:18px;font-weight:800}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:16px}
.hrow{display:grid;grid-auto-flow:column;grid-auto-columns:186px;gap:14px;overflow-x:auto;padding:2px 2px 12px;scrollbar-width:thin}
.card{background:var(--card);border:1px solid var(--line);border-radius:10px;overflow:hidden;display:flex;flex-direction:column;transition:transform .15s,box-shadow .15s;position:relative}
.card:hover{transform:translateY(-3px);box-shadow:0 8px 20px rgba(25,27,29,.08)}
.thumb{aspect-ratio:16/9;background:#DCE2E8 center/cover no-repeat;position:relative;display:block}
.thumb .play{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;background:rgba(25,27,29,.25);opacity:0;transition:opacity .15s}
.card:hover .play{opacity:1}
.play i{width:46px;height:46px;border-radius:50%;background:var(--green);display:flex;align-items:center;justify-content:center}
.play i:after{content:"";border-left:14px solid #fff;border-top:9px solid transparent;border-bottom:9px solid transparent;margin-left:4px}
.info{padding:10px 12px 12px;display:flex;flex-direction:column;gap:2px;min-height:64px}
.t{font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.by{color:var(--sub);font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.own{display:flex;gap:6px;margin-top:8px}
.tag{position:absolute;top:8px;left:8px;background:rgba(25,27,29,.72);color:#fff;font-size:11px;font-weight:700;padding:3px 8px;border-radius:5px}
.empty{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:30px;text-align:center;color:var(--sub)}
.empty .btn{margin-top:12px}
.chips{display:flex;gap:8px;flex-wrap:wrap;margin:0 0 16px}
.ugrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:12px}
.ucard{display:flex;align-items:center;gap:11px;background:var(--card);border:1px solid var(--line);border-radius:10px;padding:10px 12px;transition:transform .15s,box-shadow .15s}
.ucard:hover{transform:translateY(-2px);box-shadow:0 8px 20px rgba(25,27,29,.08)}
.uav{width:38px;height:38px;border-radius:50%;background:linear-gradient(135deg,#335FFF,#7B5CFF);color:#fff;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:16px;flex:0 0 auto}
.ucard .un{font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ucard .uat{color:var(--sub);font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ucard .um{min-width:0;display:flex;flex-direction:column}
.ucard .uadd{margin-left:auto;color:var(--blue);font-weight:700;font-size:12px;flex:0 0 auto}
.chip{padding:7px 16px;border-radius:99px;border:1px solid var(--line);background:#fff;font-weight:700;font-size:13px;color:var(--sub);cursor:pointer;transition:background .15s,color .15s,border-color .15s}
.chip:hover{background:var(--hover);color:var(--text)}
.chip.on{background:var(--blue);border-color:var(--blue);color:#fff}
.fstrip{display:flex;gap:18px;overflow-x:auto;padding:4px 2px 10px}.fr{flex:0 0 auto;width:86px;text-align:center;font-size:12px}
.fr a.av2{position:relative;display:block;width:68px;height:68px;margin:0 auto 6px;border-radius:50%;color:#fff;font-weight:800;font-size:26px;line-height:68px;text-decoration:none;box-shadow:0 2px 8px rgba(25,27,29,.15)}
.fr .dot{position:absolute;right:0;bottom:2px;width:18px;height:18px;border-radius:50%;border:3px solid #fff;background:#00A2FF}.fr .dot.g{background:#02B757}
.fr .n{font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.fr .st{color:var(--sub);font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-height:15px}
.fr .join{margin-top:4px;height:24px;padding:0 12px;font-size:11px}.nof{color:var(--sub);font-size:13px;padding:6px 2px 10px}
.rq{display:flex;align-items:center;gap:10px;background:#fff;border:1px solid var(--line);border-radius:10px;padding:8px 12px;margin-bottom:8px;max-width:520px}.rq b{flex:1}.rq .btn{height:28px;padding:0 12px;font-size:12px}
@media(max-width:900px){.sb{display:none}main{padding:18px 12px 60px}}
</style>
</head>
<body>
<nav>
  <a class="logo" href="./"><?= htmlspecialchars($cfg['title']) ?></a>
  <a class="l on" href="./">Home</a>
  <a class="l" href="studio.php">Create</a>
  <a class="l" href="marketplace.php">Marketplace</a>
<?php if ($me && (int)$me['id'] === 1000000001): ?>
  <a class="l" href="creator.php">Creator</a>
<?php endif; ?>
  <span class="sp"></span>
  <input id="q" type="search" placeholder="Search games & players" autocomplete="off">
  <div class="nav-r">
<?php if ($me): ?>
    <a class="who" href="profile.php?u=<?= htmlspecialchars($me['username']) ?>" title="My profile · User ID <?= (int)$me['id'] ?>"><span class="av"><?= htmlspecialchars(strtoupper(substr($me['username'], 0, 1))) ?></span><?= htmlspecialchars($me['display']) ?></a>
    <button class="btn gr sm" id="logout">Log Out</button>
<?php else: ?>
    <a class="btn o sm" href="login.php">Log In</a>
    <a class="btn sm" href="signup.php">Sign Up</a>
<?php endif; ?>
  </div>
</nav>
<div class="shell">
<aside class="sb">
  <a class="on" href="./"><svg viewBox="0 0 24 24"><path d="M3 11.5L12 4l9 7.5"/><path d="M5.5 10v9h13v-9"/></svg>Home</a>
  <a href="#discover"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>Discover</a>
  <a href="marketplace.php"><svg viewBox="0 0 24 24"><path d="M4 8h16l-1.2 12H5.2L4 8z"/><path d="M8.5 8a3.5 3.5 0 0 1 7 0"/></svg>Marketplace</a>
  <a href="studio.php"><svg viewBox="0 0 24 24"><path d="M12 4v16M4 12h16"/></svg>Create</a>
  <div class="sh">You</div>
  <a href="profile.php<?= $me ? '?u=' . htmlspecialchars($me['username']) : '' ?>"><svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="3.5"/><path d="M5 20c0-3.6 3.1-6 7-6s7 2.4 7 6"/></svg>Avatar</a>
  <a href="profile.php<?= $me ? '?u=' . htmlspecialchars($me['username']) : '' ?>#wardrobe"><svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M12 4v16M7 9h2M15 9h2"/></svg>Inventory</a>
  <a href="friends.php"><svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M16 4.8a3.4 3.4 0 0 1 0 6.4M18.5 14.4c1.9.8 3 2.7 3 5.6"/></svg>Friends</a>
  <a href="profile.php<?= $me ? '?u=' . htmlspecialchars($me['username']) : '' ?>"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="10" r="3"/><path d="M6.5 18.4c1-2.6 3-4 5.5-4s4.5 1.4 5.5 4"/></svg>Profile</a>
</aside>
<main>
  <div class="head"><h1>Home</h1><a class="btn g" href="studio.php">＋ Create a game</a></div>
  <div id="friends-wrap" style="display:none"><h2 id="friends">Friends <span id="fcount" style="color:var(--sub);font-weight:600"></span></h2>
    <div id="freq"></div><div id="fstrip" class="fstrip"></div></div>
  <div id="mine-wrap" style="display:none"><h2>My games</h2><div class="grid" id="mine"></div></div>
  <div id="recent-wrap" style="display:none"><h2>Recently updated</h2><div class="hrow" id="recent"></div></div>
  <div id="discover"><h2>Discover</h2><div class="chips" id="chips"></div></div>
  <div id="users-wrap" style="display:none"><h2>Players</h2><div class="ugrid" id="users"></div><p class="usub" style="display:none" id="u-none">No players matched.</p></div>
  <h2 id="all-h">Games</h2>
  <div class="grid" id="grid"></div>
  <div id="msg"></div>
</main>
<script>
const $ = s => document.querySelector(s);
const lo = document.getElementById('logout');
if (lo) lo.onclick = async () => { try { await fetch('auth.php?action=logout', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'fetch' }, body: '{}' }); } catch (e) { } location.reload(); };
let games = [];
// ---------- vänner: bara online (blå) och i spel (grön + Join) visas, offline syns inte ----------
const fesc = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
async function social(a, body) { const r = await fetch('social.php?action=' + a, body ? { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'fetch' }, body: JSON.stringify(body) } : { cache: 'no-store' }); return r.json().catch(() => ({})); }
async function loadFriends() {
  const j = await social('friends'); if (!j.ok) return;
  document.getElementById('friends-wrap').style.display = (j.total || j.requests.length) ? '' : 'none';
  document.getElementById('fcount').textContent = j.total ? '(' + j.total + ')' : '';
  document.getElementById('freq').innerHTML = j.requests.map(r => `<div class="rq"><b><a href="profile.php?u=${encodeURIComponent(r.username)}" style="color:inherit">${fesc(r.display)}</a> <span style="color:#bdbebe;font-weight:500">sent you a friend request</span></b><button class="btn sm" data-op="accept" data-id="${r.id}">Accept</button><button class="btn gr sm" data-op="decline" data-id="${r.id}">Decline</button></div>`).join('');
  document.getElementById('freq').querySelectorAll('button').forEach(b => { b.onclick = async () => { b.disabled = true; await social('friend', { op: b.dataset.op, id: +b.dataset.id }); loadFriends(); }; });
  const strip = document.getElementById('fstrip');
  strip.innerHTML = j.friends.length ? j.friends.map(f => {
    const g = f.status === 'ingame', hue = (f.id * 47) % 360;
    return `<div class="fr"><a class="av2" href="profile.php?u=${encodeURIComponent(f.username)}" style="background:hsl(${hue},45%,42%)" title="${fesc(f.display)}">${fesc(f.display[0].toUpperCase())}<span class="dot ${g ? 'g' : ''}"></span></a><div class="n">${fesc(f.display)}</div><div class="st">${g ? (f.game ? fesc(f.game.name) : 'In a private game') : 'Online'}</div>${g && f.canJoin ? `<a class="btn g sm join" href="play.php?g=${encodeURIComponent(f.game.id)}">Join</a>` : ''}</div>`;
  }).join('') : '<div class="nof">None of your friends are online right now.</div>';
}
setTimeout(() => { if (ME) {
  const beat = () => { if (!document.hidden) fetch('social.php?action=presence', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'fetch' }, body: '{}' }).catch(() => { }); };
  beat(); loadFriends(); setInterval(beat, 45000); setInterval(() => { if (!document.hidden) loadFriends(); }, 30000);
} }, 0);
const ME = <?= json_encode($me ? ['id' => $me['id'], 'username' => $me['username']] : null) ?>;
let tokens = {};
try { tokens = JSON.parse(localStorage.getItem('rbx_tokens') || '{}') || {}; } catch (e) {}
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Inbyggt spel: den ursprungliga sandboxen
const SANDBOX = { id: 'sandbox', name: 'Sandbox', author: 'Vortex', thumb: null, builtin: true };

function card(g) {
  const own = !g.builtin && ME && g.ownerId === ME.id;
  const page = g.builtin ? `play.php?g=${esc(g.id)}` : `game.php?g=${esc(g.id)}`;
  const bg = g.thumb ? `background-image:url('${esc(g.thumb)}')` : 'background-image:linear-gradient(135deg,#4f9a43,#87ceeb)';
  return `<div class="card" data-id="${esc(g.id)}">
    <a class="thumb" href="${page}" style="${bg}">${g.builtin ? '<span class="tag">Classic</span>' : ''}<span class="play"><i></i></span></a>
    <div class="info"><a class="t" href="${page}" title="${esc(g.name)}" style="display:block;color:inherit;text-decoration:none">${esc(g.name)}</a><div class="by">By ${g.builtin ? esc(g.author) : `<a href="profile.php?u=${encodeURIComponent(g.author)}" style="color:inherit">${esc(g.author)}</a>`}${g.public === false ? ' · 🔒' : ''}</div>
    ${own ? `<div class="own"><a class="btn sm gr" href="studio.php?edit=${esc(g.id)}">Edit</a><button class="btn sm gr" data-del="${esc(g.id)}">Delete</button></div>` : ''}</div></div>`;
}
const DISCOVER = ['All', 'Adventure', 'Obby', 'Fighting', 'Horror', 'RPG', 'Sci-Fi', 'Town and City', 'Sports', 'Comedy', 'Building', 'FPS'];
let curGenre = 'All';
function renderChips() {
  $('#chips').innerHTML = DISCOVER.map(c => `<button class="chip ${c === curGenre ? 'on' : ''}" data-g="${esc(c)}">${esc(c)}</button>`).join('');
  $('#chips').querySelectorAll('.chip').forEach(ch => ch.onclick = () => { curGenre = ch.dataset.g; renderChips(); render(); });
}
function render() {
  const q = $('#q').value.trim().toLowerCase();
  const match = g => (curGenre === 'All' || g.genre === curGenre) && (!q || (g.name + ' ' + g.author + ' ' + (g.desc || '')).toLowerCase().includes(q));
  const all = [SANDBOX, ...games].filter(g => match(g) || (g === SANDBOX && curGenre === 'All' && !q));
  $('#grid').innerHTML = all.map(card).join('');
  const mine = games.filter(g => ME && g.ownerId === ME.id && match(g));
  $('#mine-wrap').style.display = mine.length ? '' : 'none';
  $('#mine').innerHTML = mine.map(card).join('');
  const recent = games.slice().sort((a, b) => (b.updated || 0) - (a.updated || 0)).slice(0, 10).filter(match);
  $('#recent-wrap').style.display = recent.length ? '' : 'none';
  $('#recent').innerHTML = recent.map(card).join('');
  $('#all-h').textContent = q ? 'Search results' : curGenre === 'All' ? 'All games' : esc(curGenre);
  renderUsers(q);
  $('#msg').innerHTML = (!games.length && !q) ? '<div class="empty">No published games yet.<br><a class="btn g" href="studio.php">Create the first one</a></div>' : '';
}
// ---------- spelarsökning: samma sökruta som spelen (klicka = profil där man kan adda vänner) ----------
let usersToken = 0;
async function renderUsers(q) {
  const t = ++usersToken;
  if (!q) { $('#users-wrap').style.display = 'none'; return; }
  try {
    const r = await fetch('api.php?action=users&q=' + encodeURIComponent(q), { cache: 'no-store' });
    const j = await r.json();
    if (t !== usersToken) return;
    const us = j.users || [];
    $('#users-wrap').style.display = '';
    $('#u-none').style.display = us.length ? 'none' : '';
    $('#users').innerHTML = us.map(u => `<a class="ucard" href="profile.php?u=${encodeURIComponent(u.username)}" title="Open profile – add friend"><span class="uav">${esc((u.display || u.username).charAt(0).toUpperCase())}</span><span class="um"><span class="un">${esc(u.display || u.username)}</span><span class="uat">@${esc(u.username)} · ID ${esc(u.id)}</span></span><span class="uadd">Add friend ›</span></a>`).join('');
  } catch (e) { }
}
renderChips();
async function load() {
  try {
    const r = await fetch('api.php?action=list', { cache: 'no-store' });
    const j = await r.json();
    games = j.games || [];
    if (j.error) throw new Error(j.error);
  } catch (e) { $('#msg').innerHTML = '<div class="empty">Could not load games (' + esc(e.message) + ').</div>'; }
  render();
}
document.addEventListener('click', async e => {
  const id = e.target.dataset && e.target.dataset.del; if (!id) return;
  if (!confirm('Delete this game permanently?')) return;
  const r = await fetch('api.php?action=delete', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) });
  const j = await r.json();
  if (j.error) return alert(j.error);
  delete tokens[id]; try { localStorage.setItem('rbx_tokens', JSON.stringify(tokens)); } catch (e) {}
  load();
});
$('#q').addEventListener('input', render);
load();
</script>
</body>
</html>
