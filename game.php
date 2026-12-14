<?php
// Spelets sida (som Robloxs experience-sida): beskrivning, skapare, datum, likes/dislikes, åldersgräns, relaterade spel …
require __DIR__ . '/site_ui.php';
$cfg = require __DIR__ . '/config.php';
$me = auth_user(); $meId = $me ? $me['id'] : 0;
$id = (string)($_GET['g'] ?? '');
$e = gm_valid_id($id) ? (gm_index()[$id] ?? null) : null;
if (!$e || !gm_can_view($e, $meId)) {
    http_response_code(404); site_head('Game not found', $me);
    echo '<div class="wrap"><div class="empty"><h1>Game not found</h1><p>This game does not exist, or it is private.</p><a class="btn" href="./">Back to Home</a></div></div>'; site_foot(); exit;
}
$meta = gm_meta($id); $S = $meta['settings']; $accounts = acc_read()['users'];
$owner = $accounts[(string)$e['ownerId']] ?? null; $isOwner = gm_is_owner($e, $meId);
$byName = $owner ? $owner['username'] : ($e['author'] ?: 'Unknown'); $byShown = $owner ? ($owner['display'] ?? $byName) : $byName;
$total = $meta['likes'] + $meta['dislikes']; $pct = $total ? round($meta['likes'] / $total * 100) : null;
$mine = (int)($meta['votes'][(string)$meId] ?? 0); $fav = $meId && in_array($meId, $meta['favs'], true);
$ageOk = gm_age_ok($e['age'], $me); $reason = gm_age_reason($e['age'], $me);
$related = gm_related($e, $meId, 8); $hue = hexdec(substr(md5($id), 0, 3)) % 360;
$dev = []; foreach (['computer' => 'Computer', 'phone' => 'Phone', 'tablet' => 'Tablet'] as $k => $l) if ($S['devices'][$k]) $dev[] = $l;
$n = fn($v) => number_format((int)$v);
site_head($e['name'], $me, '<style>
.top{display:grid;grid-template-columns:1.55fr 1fr;gap:20px}.shot{aspect-ratio:16/9;border-radius:10px;overflow:hidden;display:flex;align-items:center;justify-content:center;background:linear-gradient(135deg,hsl(' . $hue . ',55%,78%),hsl(' . (($hue + 50) % 360) . ',55%,68%))}
.shot img{width:100%;height:100%;object-fit:cover}.shot .ph{font-size:90px;font-weight:800;opacity:.35;color:#fff;text-shadow:0 1px 3px rgba(25,27,29,.25)}
.by a{color:var(--blue);font-weight:700}.age{display:inline-flex;align-items:center;gap:6px;margin:10px 0 14px}
.play{width:100%;height:56px;font-size:20px}.rate{display:flex;gap:8px;margin-top:14px}.rate button{flex:1;height:40px;border:1px solid var(--line);border-radius:6px;background:var(--card);color:var(--text);font:700 14px Montserrat,Arial,sans-serif;cursor:pointer;transition:background .15s}.rate button:hover{background:#E3E4E5}.rate button.on{background:var(--blue);border-color:var(--blue);color:#fff}
.bar{height:5px;border-radius:3px;background:#E3E4E5;margin-top:12px;overflow:hidden}.bar i{display:block;height:100%;background:var(--green)}
.facts{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));background:var(--card);border-radius:10px;overflow:hidden;margin-top:20px}.facts div{padding:12px 14px;box-shadow:inset -1px -1px 0 var(--line)}.facts b{display:block;font-size:11px;color:var(--sub);font-weight:700;text-transform:uppercase;letter-spacing:.04em}.facts span{font-weight:700;font-size:15px}
.desc{white-space:pre-wrap;word-break:break-word}.warn{color:var(--red);font-size:13px;margin-top:8px}.tools{margin-top:10px;display:flex;gap:8px;flex-wrap:wrap}
.pl{display:flex;flex-wrap:wrap;gap:10px}.pl a{display:flex;align-items:center;gap:8px;background:var(--card);border:1px solid var(--line);border-radius:99px;padding:5px 14px 5px 5px;color:var(--text);text-decoration:none;font-weight:700;font-size:13px;transition:transform .1s}.pl a:hover{transform:translateY(-1px)}.pl .pav{width:28px;height:28px;border-radius:50%;color:#fff;font-weight:800;font-size:14px;line-height:28px;text-align:center}
</style>');
?>
<div class="wrap">
  <div class="top two">
    <div class="shot"><?php if ($e['thumb']): ?><img src="api.php?action=thumb&amp;id=<?= h($id) ?>&amp;v=<?= (int)$e['updated'] ?>" alt=""><?php else: ?><span class="ph"><?= h(mb_substr($e['name'], 0, 1)) ?></span><?php endif; ?></div>
    <div>
      <h1><?= h($e['name']) ?></h1>
      <div class="by sub">By <a href="profile.php?u=<?= h($byName) ?>"><?= h($byShown) ?></a><?= $owner && $byShown !== $byName ? ' <span class="sub">@' . h($byName) . '</span>' : '' ?></div>
      <div class="age"><span class="pill" title="Recommended age"><?= h(GM_AGES[$e['age']]) ?></span><span class="pill"><?= h($S['genre']) ?></span><?php if (!$S['public']): ?><span class="pill">🔒 Private</span><?php endif; ?></div>
      <?php if ($ageOk): ?><a class="btn g play" href="play.php?g=<?= h($id) ?>">▶ Play</a>
      <?php else: ?><span class="btn g play dis">▶ Play</span><div class="warn"><?= h($reason) ?> <?php if (!$me): ?><a href="login.php?next=<?= rawurlencode('game.php?g=' . $id) ?>" style="text-decoration:underline">Log In</a><?php endif; ?></div><?php endif; ?>
      <div class="rate"><button id="up" class="<?= $mine > 0 ? 'on' : '' ?>">👍 <span id="nl"><?= $n($meta['likes']) ?></span></button><button id="down" class="<?= $mine < 0 ? 'on' : '' ?>">👎 <span id="nd"><?= $n($meta['dislikes']) ?></span></button><button id="fav" class="<?= $fav ? 'on' : '' ?>"><?= '⭐' ?> <span id="nf"><?= $n($meta['favorites']) ?></span></button></div>
      <div class="bar" title="Like ratio"><i id="bar" style="width:<?= $pct === null ? 0 : $pct ?>%"></i></div>
      <div class="sub" style="font-size:12px;margin-top:4px" id="pct"><?= $pct === null ? 'No votes yet' : $pct . '% liked' ?></div>
      <?php if ($isOwner): ?><div class="tools"><a class="btn gr sm" href="studio.php?edit=<?= h($id) ?>">✎ Edit in Studio</a><button class="btn gr sm" id="del">Delete</button></div><?php endif; ?>
    </div>
  </div>

  <div class="facts">
    <div><b>Visits</b><span><?= $n($meta['visits']) ?></span></div>
    <div><b>Favorites</b><span><?= $n($meta['favorites']) ?></span></div>
    <div><b>Max players</b><span><?= (int)$S['maxPlayers'] ?></span></div>
    <div><b>Genre</b><span><?= h($S['genre']) ?></span></div>
    <div><b>Recommended age</b><span><?= h(GM_AGES[$e['age']]) ?></span></div>
    <div><b>Created</b><span title="<?= h(date('Y-m-d H:i', $e['created'])) ?>"><?= h(date('M j, Y', $e['created'])) ?></span></div>
    <div><b>Last updated</b><span title="<?= h(date('Y-m-d H:i', $e['updated'])) ?>"><?= h(gm_time_ago($e['updated'])) ?></span></div>
    <div><b>Playable on</b><span><?= h(implode(', ', $dev)) ?></span></div>
    <div><b>Objects</b><span><?= $n($e['parts']) ?></span></div>
    <div><b>Game ID</b><span style="font-family:monospace"><?= h($id) ?></span></div>
  </div>

  <h2>About</h2>
  <div class="card desc"><?= $e['desc'] !== '' ? h($e['desc']) : '<span class="sub">The creator has not written a description yet.</span>' ?></div>

  <h2>Active players <span class="sub" id="apc" style="font-weight:600;font-size:15px"></span></h2>
  <div class="card"><div class="pl" id="apl"><span class="sub"><?= $me ? 'Checking who is playing…' : 'Log in to see who is playing right now.' ?></span></div></div>

  <h2>Related games</h2>
  <?php if ($related): ?><div class="grid"><?php foreach ($related as $r) echo game_card($r, $accounts); ?></div>
  <?php else: ?><div class="empty">No related games yet.</div><?php endif; ?>
</div>
<script>
const ID = <?= json_encode($id) ?>, LOGGED = <?= $me ? 'true' : 'false' ?>;
// ---------- Active players (uppdateras var 30:e sekund, som Roblox) ----------
const aesc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
async function loadPlayers() {
  if (!LOGGED) return;
  const j = await fetch('social.php?action=game_players&id=' + encodeURIComponent(ID), { cache: 'no-store' }).then(r => r.json()).catch(() => ({}));
  const el = document.getElementById('apl'); if (!el || !j.ok) return;
  const ps = j.players || [];
  document.getElementById('apc').textContent = ps.length ? '(' + ps.length + ')' : '';
  el.innerHTML = ps.length ? ps.map(p => { const hue = (p.id * 47) % 360;
    return `<a data-uid="${p.id}" href="profile.php?u=${encodeURIComponent(p.username)}"><span class="pav" style="background:hsl(${hue},45%,42%)">${aesc((p.display || '?')[0].toUpperCase())}</span>${aesc(p.display)}</a>`; }).join('')
    : '<span class="sub">No one is playing right now. Be the first!</span>';
  if (window.paintPlayers) window.paintPlayers();          // portratt med klader (modulen nedan)
}
loadPlayers(); setInterval(() => { if (!document.hidden) loadPlayers(); }, 30000);
const $ = i => document.getElementById(i);
async function call(a, body) {
  if (!LOGGED) { location.href = 'login.php?next=' + encodeURIComponent('game.php?g=' + ID); return null; }
  const r = await fetch('api.php?action=' + a, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'fetch' }, body: JSON.stringify(body) });
  return r.json().catch(() => null);
}
function paint(j) {
  if (!j || j.error) return;
  $('nl').textContent = j.likes.toLocaleString('en-US'); $('nd').textContent = j.dislikes.toLocaleString('en-US'); $('nf').textContent = j.favorites.toLocaleString('en-US');
  $('up').classList.toggle('on', j.mine > 0); $('down').classList.toggle('on', j.mine < 0); $('fav').classList.toggle('on', !!j.fav);
  const t = j.likes + j.dislikes; $('bar').style.width = (t ? Math.round(j.likes / t * 100) : 0) + '%'; $('pct').textContent = t ? Math.round(j.likes / t * 100) + '% liked' : 'No votes yet';
}
$('up').onclick = async () => paint(await call('vote', { id: ID, v: 1 }));
$('down').onclick = async () => paint(await call('vote', { id: ID, v: -1 }));
$('fav').onclick = async () => paint(await call('favorite', { id: ID }));
const del = $('del'); if (del) del.onclick = async () => { if (!confirm('Delete this game forever?')) return; const j = await call('delete', { id: ID }); if (j && j.ok) location.href = './'; else alert((j && j.error) || 'Could not delete.'); };
</script>
<script src="https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"></script>
<script type="module">
// Portratt med klador/hattar for Active players-listan.
const CFGP = <?= json_encode(['character' => $cfg['character'], 'animation' => $cfg['animation']]) ?>;
window.paintPlayers = async () => {
  try {
    const { avatarImage, equipOf } = await import('./js/avatarview.js?v=<?= (int)max(array_map('filemtime', glob(__DIR__ . '/js/*.js'))) ?>');
    const eq = await equipOf([...new Set([...document.querySelectorAll('#apl a[data-uid]')].map(a => +a.dataset.uid))]);
    for (const a of document.querySelectorAll('#apl a[data-uid]')) {
      const s = a.querySelector('.pav');
      if (!a.isConnected || !s || s.style.backgroundImage) continue;
      const uid = +a.dataset.uid;
      avatarImage(uid, CFGP, eq[uid] || [], 'HeadShot').then(src => {
        if (!s.isConnected) return;
        s.style.backgroundImage = `url(${src})`; s.style.backgroundSize = 'cover'; s.style.backgroundPosition = 'center'; s.textContent = '';
      }).catch(e => console.warn('[vortex] spelarportraett misslyckades:', e));
    }
  } catch (e) { console.warn('[vortex] spelarportraett misslyckades:', e); }
};
window.paintPlayers();
new MutationObserver(() => window.paintPlayers()).observe(document.body, { childList: true, subtree: true });
</script>
<?php site_foot();
