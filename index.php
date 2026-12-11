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
:root{--bg:#232527;--nav:#191b1d;--card:#393b3d;--card2:#2d2f31;--text:#fff;--sub:#bdbebe;--blue:#335fff;--green:#00b06f}
*{box-sizing:border-box}
html,body{margin:0;min-height:100%;background:var(--bg);color:var(--text);font:500 14px/1.4 Montserrat,Arial,sans-serif}
a{color:inherit;text-decoration:none}
nav{position:sticky;top:0;z-index:5;height:48px;background:var(--nav);display:flex;align-items:center;gap:6px;padding:0 16px;border-bottom:1px solid #000}
.logo{font-weight:800;font-size:20px;letter-spacing:-.5px;margin-right:14px}
nav a.l{padding:6px 12px;border-radius:6px;font-weight:600;color:var(--sub)}
nav a.l:hover,nav a.l.on{color:#fff;background:#2d2f31}
nav .sp{flex:1}
nav input{width:min(340px,38vw);height:32px;border-radius:6px;border:1px solid #4a4d50;background:#232527;color:#fff;padding:0 12px;font:500 13px Montserrat,Arial,sans-serif;outline:0}
nav input:focus{border-color:#8b8d90}
.nav-r{display:flex;align-items:center;gap:8px;margin-left:12px}.nav-r .who{display:flex;align-items:center;gap:8px;font-weight:700;padding:4px 8px;border-radius:6px}.nav-r .who:hover{background:#2d2f31}.nav-r .av{width:28px;height:28px;border-radius:50%;background:#4a4d50;display:flex;align-items:center;justify-content:center;font-size:13px}.btn.o{background:transparent;border:1px solid #8b8d90}.btn.o:hover{background:#2d2f31;filter:none}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;height:36px;padding:0 16px;border:0;border-radius:6px;background:var(--blue);color:#fff;font:700 13px Montserrat,Arial,sans-serif;cursor:pointer}
.btn:hover{filter:brightness(1.12)}.btn.g{background:var(--green)}.btn.gr{background:#4a4d50}.btn.sm{height:28px;padding:0 10px;font-size:12px}
main{max-width:1180px;margin:0 auto;padding:24px 16px 60px}
.head{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:18px;flex-wrap:wrap}
h1{margin:0;font-size:26px;font-weight:800}
h2{margin:26px 0 12px;font-size:18px;font-weight:700}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:16px}
.card{background:var(--card2);border-radius:10px;overflow:hidden;display:flex;flex-direction:column;transition:transform .12s,background .12s;position:relative}
.card:hover{background:var(--card);transform:translateY(-2px)}
.thumb{aspect-ratio:16/9;background:#4a4d50 center/cover no-repeat;position:relative;display:block}
.thumb .play{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.35);opacity:0;transition:opacity .12s}
.card:hover .play{opacity:1}
.play i{width:46px;height:46px;border-radius:50%;background:var(--green);display:flex;align-items:center;justify-content:center}
.play i:after{content:"";border-left:14px solid #fff;border-top:9px solid transparent;border-bottom:9px solid transparent;margin-left:4px}
.info{padding:10px 12px 12px;display:flex;flex-direction:column;gap:2px;min-height:64px}
.t{font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.by{color:var(--sub);font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.own{display:flex;gap:6px;margin-top:8px}
.tag{position:absolute;top:8px;left:8px;background:rgba(0,0,0,.65);color:#fff;font-size:11px;font-weight:700;padding:3px 8px;border-radius:5px}
.empty{background:var(--card2);border-radius:10px;padding:30px;text-align:center;color:var(--sub)}
.empty .btn{margin-top:12px}

.fstrip{display:flex;gap:18px;overflow-x:auto;padding:4px 2px 10px}.fr{flex:0 0 auto;width:86px;text-align:center;font-size:12px}
.fr a.av2{position:relative;display:block;width:68px;height:68px;margin:0 auto 6px;border-radius:50%;color:#fff;font-weight:800;font-size:26px;line-height:68px;text-decoration:none;box-shadow:0 2px 8px #0005}
.fr .dot{position:absolute;right:0;bottom:2px;width:18px;height:18px;border-radius:50%;border:3px solid #232527;background:#00a2ff}.fr .dot.g{background:#02b757}
.fr .n{font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.fr .st{color:#bdbebe;font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-height:15px}
.fr .join{margin-top:4px;height:24px;padding:0 12px;font-size:11px}.nof{color:#8f9193;font-size:13px;padding:6px 2px 10px}
.rq{display:flex;align-items:center;gap:10px;background:#2e3033;border-radius:8px;padding:8px 12px;margin-bottom:8px;max-width:520px}.rq b{flex:1}.rq .btn{height:28px;padding:0 12px;font-size:12px}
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
  <input id="q" type="search" placeholder="Search games" autocomplete="off">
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
<main>
  <div class="head"><h1>Home</h1><a class="btn g" href="studio.php">＋ Create a game</a></div>
  <div id="friends-wrap" style="display:none"><h2>Friends <span id="fcount" style="color:#bdbebe;font-weight:600"></span></h2>
    <div id="freq"></div><div id="fstrip" class="fstrip"></div></div>
  <div id="mine-wrap" style="display:none"><h2>My games</h2><div class="grid" id="mine"></div></div>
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
function render() {
  const q = $('#q').value.trim().toLowerCase();
  const match = g => !q || (g.name + ' ' + g.author + ' ' + (g.desc || '')).toLowerCase().includes(q);
  const all = [SANDBOX, ...games].filter(match);
  $('#grid').innerHTML = all.map(card).join('');
  const mine = games.filter(g => ME && g.ownerId === ME.id && match(g));
  $('#mine-wrap').style.display = mine.length ? '' : 'none';
  $('#mine').innerHTML = mine.map(card).join('');
  $('#all-h').textContent = q ? 'Search results' : 'Games';
  $('#msg').innerHTML = (!games.length && !q) ? '<div class="empty">No published games yet.<br><a class="btn g" href="studio.php">Create the first one</a></div>' : '';
}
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
