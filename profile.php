<?php
// Profilsida (som Robloxs): avatar (2D/3D), nickname, @användarnamn, join date, friends/followers/following, skapade spel.
require __DIR__ . '/site_ui.php';
$cfg = require __DIR__ . '/config.php';
$me = auth_user(); $meId = $me ? $me['id'] : 0;
$q = trim((string)($_GET['u'] ?? ''));
if ($q === '' && $me) $q = $me['username'];
$u = $q === '' ? null : (ctype_digit($q) ? acc_load((int)$q) : acc_find_by_name($q));
if (!$u) {
    http_response_code(404); site_head('User not found', $me);
    echo '<div class="wrap"><div class="empty"><h1>User not found</h1><p>' . ($q === '' ? 'Log in to see your profile.' : 'There is no user called “' . h($q) . '”.') . '</p><a class="btn" href="' . ($q === '' ? 'login.php?next=profile.php' : './') . '">' . ($q === '' ? 'Log In' : 'Back to Home') . '</a></div></div>'; site_foot(); exit;
}
$isMe = $meId === (int)$u['id']; $c = acc_counts($u); $accounts = acc_read()['users'];
$display = $u['display'] ?? $u['username'];
$meRec = $meId ? acc_load($meId) : null; $following = $meRec && in_array((int)$u['id'], $meRec['following'] ?? [], true);
$rel = $meRec && !$isMe ? str_replace('blockedby', 'none', acc_rel_state($meRec, (int)$u['id'])) : 'none';
$games = []; foreach (gm_index() as $e) if ($e['ownerId'] === (int)$u['id'] && gm_can_view($e, $meId)) $games[] = $e;
usort($games, fn($a, $b) => $b['updated'] <=> $a['updated']);
$ver = max(array_map('filemtime', glob(__DIR__ . '/js/*.js')));
$three = '<script src="https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"></script>';
site_head($display, $me, '<style>
.head{display:grid;grid-template-columns:300px 1fr;gap:26px;align-items:center}.stage{position:relative;width:300px;height:380px;border-radius:12px;background:radial-gradient(circle at 50% 35%,#EDF0F5,#D6DCE5 70%);overflow:hidden}
.seg{position:absolute;left:50%;bottom:10px;transform:translateX(-50%);display:flex;background:var(--card);border:1px solid var(--line);border-radius:8px;padding:3px;gap:2px;z-index:2}.seg button{border:0;background:transparent;color:var(--sub);font:700 12px Montserrat,Arial,sans-serif;padding:6px 16px;border-radius:6px;cursor:pointer;transition:background .15s,color .15s}.seg button.on{background:var(--blue);color:#fff}
.nick{font-size:30px;font-weight:800;line-height:1.15;word-break:break-word}.un{color:var(--sub);font-weight:600;margin:2px 0 14px}
.stats{display:flex;gap:26px;margin:14px 0}.stats a,.stats div{text-align:left}.stats b{display:block;font-size:22px;font-weight:800}.stats span{font-size:12px;color:var(--sub);font-weight:600}
.meta{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));background:var(--card);border-radius:10px;overflow:hidden;margin-top:18px}.meta div{padding:12px 14px;box-shadow:inset -1px -1px 0 var(--line)}.meta b{display:block;font-size:11px;color:var(--sub);text-transform:uppercase;letter-spacing:.04em}
.row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}.msg{color:var(--red);font-size:12px;min-height:16px}
input.t{height:36px;border-radius:6px;border:1px solid var(--line);background:var(--card);color:var(--text);padding:0 10px;font:600 14px Montserrat,Arial,sans-serif;width:230px}
@media(max-width:760px){.head{grid-template-columns:1fr}.stage{margin:0 auto}}
.ward{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px}
.wi{background:var(--card2);border:2px solid transparent;border-radius:8px;padding:10px;cursor:pointer;transition:transform .1s,border-color .1s}
.wi:hover{transform:translateY(-2px)}
.wi.on{border-color:var(--green);background:#EAF7F0}
.wi b{display:block;font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.wi span{font-size:11px;color:var(--sub)}
.wi .sw{display:block;height:6px;border-radius:3px;margin:6px 0}
</style>' . $three);
?>
<div class="wrap">
  <div class="card head">
    <div class="stage" id="stage"><div class="seg"><button id="b2" class="on">2D</button><button id="b3">3D</button></div></div>
    <div>
      <div class="nick" id="nick"><?= h($display) ?></div>
      <div class="un">@<?= h($u['username']) ?></div>
      <div class="row">
<?php if ($isMe): ?>
        <button class="btn gr sm" id="editnick">✎ Change nickname</button>
<?php elseif ($me): ?>
<?php if ($rel === 'none'): ?><button class="btn g sm" data-f="request">＋ Add Friend</button>
<?php elseif ($rel === 'out'): ?><button class="btn gr sm" data-f="cancel">Pending… (cancel)</button>
<?php elseif ($rel === 'in'): ?><button class="btn g sm" data-f="accept">✓ Accept friend request</button><button class="btn gr sm" data-f="decline">Decline</button>
<?php elseif ($rel === 'friend'): ?><span class="pill">✓ Friends</span><button class="btn gr sm" data-f="unfriend">Unfriend</button>
<?php endif; ?>
<?php if ($rel !== 'blocked'): ?><button class="btn sm <?= $following ? 'gr' : '' ?>" id="follow"><?= $following ? 'Following ✓' : 'Follow' ?></button><button class="btn gr sm" data-b="block" title="Blocked users cannot message or friend you">⛔ Block</button>
<?php else: ?><span class="pill">⛔ Blocked</span><button class="btn gr sm" data-b="unblock">Unblock</button><?php endif; ?>
<?php else: ?>
        <a class="btn sm" href="login.php?next=<?= rawurlencode('profile.php?u=' . $u['username']) ?>">Log in to add friends</a>
<?php endif; ?>
      </div>
      <div id="pres"></div>
      <div class="stats">
        <div><b id="sf"><?= number_format($c['friends']) ?></b><span>Friends</span></div>
        <div><b id="sfo"><?= number_format($c['followers']) ?></b><span>Followers</span></div>
        <div><b><?= number_format($c['following']) ?></b><span>Following</span></div>
      </div>
    </div>
  </div>
  <div class="meta">
    <div><b>Nickname</b><?= h($display) ?></div>
    <div><b>Username</b>@<?= h($u['username']) ?></div>
    <div><b>Join date</b><span title="<?= h(date('Y-m-d H:i', $u['created'])) ?>"><?= h(date('M j, Y', $u['created'])) ?></span></div>
    <div><b>Last online</b><?= h(gm_time_ago((int)$u['lastActive'])) ?></div>
    <div><b>Games created</b><?= count($games) ?></div>
    <div><b>User ID</b><span style="font-family:monospace"><?= (int)$u['id'] ?></span></div>
  </div>
  <h2><?= $isMe ? 'My games' : h($display) . '’s games' ?> <span class="pill"><?= count($games) ?></span></h2>
<?php if ($games): ?><div class="grid"><?php foreach ($games as $e) echo game_card($e, $accounts); ?></div>
<?php else: ?><div class="empty"><?= $isMe ? 'You have not published any games yet. <a href="studio.php" style="text-decoration:underline">Open Studio</a> and create one!' : 'No public games yet.' ?></div><?php endif; ?>
</div>
<?php if ($isMe): ?>
  <h2>Avatar Editor <span class="pill">Wardrobe</span></h2>
  <div class="card"><p class="sub" style="margin:0 0 12px">Klicka på en artikel för att ta på/ta av den. Din avatar sparas och visas likadant för alla spelare.</p>
    <div class="ward" id="wardrobe"><span class="sub">Laddar katalogen …</span></div>
  </div>
<?php endif; ?>
<script type="module">
const $ = i => document.getElementById(i), UID = <?= (int)$u['id'] ?>;
const CFG = <?= json_encode(['character' => $cfg['character'], 'animation' => $cfg['animation']]) ?>;
let avView = null;
(async () => {
  try {
    const { createAvatarView } = await import('./js/avatarview.js?v=<?= $ver ?>');
    const EQ0 = <?= json_encode(array_values($u['equipped'] ?? [])) ?>;
    avView = await createAvatarView($('stage'), UID, CFG, EQ0);
    const set = m => { view.show(m); $('b2').classList.toggle('on', m === '2d'); $('b3').classList.toggle('on', m === '3d'); };
    $('b2').onclick = () => set('2d'); $('b3').onclick = () => set('3d');
  } catch (e) { $('stage').insertAdjacentHTML('afterbegin', '<div style="padding:20px;color:#606162">Could not load the avatar.</div>'); console.error(e); }
})();
const post = async (a, b) => { const r = await fetch('auth.php?action=' + a, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'fetch' }, body: JSON.stringify(b) }); return r.json().catch(() => ({})); };
document.querySelectorAll('[data-f]').forEach(b => { b.onclick = async () => { b.disabled = true; const r = await fetch('social.php?action=friend', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'fetch' }, body: JSON.stringify({ op: b.dataset.f, id: UID }) }); const j = await r.json().catch(() => ({})); if (j.ok) location.reload(); else { b.disabled = false; alert(j.error || 'Something went wrong.'); } }; });
document.querySelectorAll('[data-b]').forEach(b => { b.onclick = async () => { if (b.dataset.b === 'block' && !confirm('Block this user? You will stop being friends and they cannot add you or follow you.')) return; const r = await fetch('social.php?action=block', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'fetch' }, body: JSON.stringify({ op: b.dataset.b, id: UID }) }); const j = await r.json().catch(() => ({})); if (j.ok) location.reload(); else alert(j.error || 'Something went wrong.'); }; });
<?php if ($rel === 'friend'): ?>
fetch('social.php?action=presence_of&id=' + UID, { cache: 'no-store' }).then(r => r.json()).then(j => {
  if (!j || j.status === 'offline' || !j.status) return;
  const dot = c => `<span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${c};margin-right:6px"></span>`;
  $('pres').innerHTML = j.status === 'ingame'
    ? `<div class="row" style="margin-top:10px">${dot('#02b757')}<b>${j.game ? 'Playing ' + j.game.name.replace(/[<>&]/g, '') : 'In a private game'}</b>${j.canJoin ? ` <a class="btn g sm" href="play.php?g=${j.game.id}">Join</a>` : ''}</div>`
    : `<div class="row" style="margin-top:10px">${dot('#00a2ff')}<b>Online</b></div>`;
}).catch(() => { });
<?php endif; ?>
const fb = $('follow'); if (fb) fb.onclick = async () => {
  const on = fb.textContent.startsWith('Follow') && !fb.textContent.includes('✓'); fb.disabled = true;
  const j = await post(on ? 'follow' : 'unfollow', { id: UID }); fb.disabled = false;
  if (j.ok) { fb.textContent = on ? 'Following ✓' : 'Follow'; fb.className = 'btn sm ' + (on ? 'gr' : 'g'); $('sfo').textContent = j.followers.toLocaleString('en-US'); }
};
const en = $('editnick'); if (en) en.onclick = () => {
  const box = document.createElement('span'); box.className = 'row';
  box.innerHTML = '<input class="t" id="nn" maxlength="20" value="' + $('nick').textContent.replace(/"/g, '&quot;') + '"><button class="btn g sm" id="ns">Save</button><span class="msg" id="nm"></span>';
  en.replaceWith(box); $('nn').focus();
  const save = async () => { const j = await post('setdisplay', { display: $('nn').value }); if (j.ok) location.reload(); else $('nm').textContent = j.error || 'Could not save.'; };
  $('ns').onclick = save; $('nn').onkeydown = e => { if (e.key === 'Enter') save(); };
};
<?php if ($isMe): ?>
let EQ = <?= json_encode(array_values($u['equipped'] ?? [])) ?>;
(async () => {
  try {
    const { loadCatalog, withCatalog, catLabel } = await import('./js/avataritems.js?v=<?= $ver ?>');
    await loadCatalog();
    withCatalog(cat => {
      const items = [...cat.values()].sort((a, b) => b.id - a.id);
      const el = $('wardrobe');
      el.innerHTML = items.length ? items.map(it => {
        const on = EQ.includes(it.id);
        return `<div class="wi ${on ? 'on' : ''}" data-id="${it.id}" title="#${it.id}"><b>${it.name.replace(/[<>&]/g, '')}</b><span>#${it.id} · ${catLabel(it.cat)} · ${it.joint} · ${(it.parts?.length || 1)} part${(it.parts?.length || 1) > 1 ? 's' : ''}</span><span class="sw" style="background:${(it.parts?.[0] || it).color}"></span><span>${on ? '✓ Worn' : 'Wear'}</span></div>`;
      }).join('') : '<span class="sub">No items published yet.</span>';
      el.querySelectorAll('.wi').forEach(card => card.onclick = async () => {
        const id = +card.dataset.id;
        EQ = EQ.includes(id) ? EQ.filter(x => x !== id) : [...EQ, id].slice(0, 12);
        const r = await fetch('api.php?action=avatar_equip', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'fetch' }, body: JSON.stringify({ ids: EQ }) });
        const j = await r.json().catch(() => ({}));
        if (!j.ok) { EQ = j.equipped || EQ.filter(x => x !== id); return; }
        EQ = j.equipped; if (avView) avView.setItems(EQ);
        card.classList.toggle('on', EQ.includes(id));
        card.children[3].textContent = EQ.includes(id) ? '✓ Worn' : 'Wear';
      });
    });
  } catch (e) { console.error(e); }
})();
<?php endif; ?>
</script>
<?php site_foot();
