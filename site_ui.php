<?php
// Delad sidmall (nav + stilar) för game.php och profile.php.
require_once __DIR__ . '/games_lib.php';
require_once __DIR__ . '/avatar_items_lib.php';
function h($s) { return htmlspecialchars((string)$s, ENT_QUOTES, 'UTF-8'); }

function site_head($title, $me, $extraHead = '') {
    $cfg = require __DIR__ . '/config.php';
    $t = h($cfg['title']);
    echo '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">';
    echo '<title>' . h($title) . ' – ' . $t . '</title>';
    echo '<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Montserrat:wght@500;600;700;800&display=swap">';
    echo '<style>' . SITE_CSS . '</style>' . $extraHead . '</head><body>';
    echo '<nav><a class="logo" href="./">' . $t . '</a><a class="l" href="./">Home</a><a class="l" href="studio.php">Create</a><a class="l" href="marketplace.php">Marketplace</a><span class="sp"></span>';
    if ($me) {
        if (avi_is_creator($me)) echo '<a class="l" href="creator.php">Creator</a>';
        echo '<a class="who" href="profile.php?u=' . h($me['username']) . '" title="My profile · User ID ' . (int)$me['id'] . '"><span class="av">' . h(strtoupper(substr($me['username'], 0, 1))) . '</span>' . h($me['display']) . '</a><button class="btn gr sm" id="logout">Log Out</button>';
    } else {
        echo '<a class="btn o sm" href="login.php?next=' . rawurlencode(ltrim($_SERVER['REQUEST_URI'] ?? '', '/')) . '">Log In</a><a class="btn sm" href="signup.php">Sign Up</a>';
    }
    echo '</nav>';
}
function site_foot() {
    echo '<script>const lo=document.getElementById("logout");if(lo)lo.onclick=async()=>{try{await fetch("auth.php?action=logout",{method:"POST",headers:{"Content-Type":"application/json","X-Requested-With":"fetch"},body:"{}"})}catch(e){}location.reload()};</script></body></html>';
}
// Spelkort (miniatyr + namn + skapare). $e = indexpost, $accounts = alla konton.
function game_card($e, $accounts) {
    $o = $accounts[(string)$e['ownerId']] ?? null; $by = $o ? $o['username'] : ($e['author'] ?: 'Unknown');
    $hue = hexdec(substr(md5($e['id']), 0, 3)) % 360;
    $img = $e['thumb'] ? '<img loading="lazy" decoding="async" src="api.php?action=thumb&amp;id=' . h($e['id']) . '&amp;v=' . (int)$e['updated'] . '" alt="">' : '<span class="ph">' . h(mb_substr($e['name'], 0, 1)) . '</span>';
    return '<a class="gc" href="game.php?g=' . h($e['id']) . '"><div class="th" style="background:linear-gradient(135deg,hsl(' . $hue . ',45%,32%),hsl(' . (($hue + 50) % 360) . ',45%,22%))">' . $img . '</div><div class="nm">' . h($e['name']) . '</div><div class="by">By ' . h($by) . (empty($e['public']) ? ' · 🔒 Private' : '') . '</div></a>';
}

const SITE_CSS = <<<'CSS'
:root{--bg:#232527;--nav:#191b1d;--card:#2e3033;--card2:#393b3d;--line:#4a4d50;--text:#fff;--sub:#bdbebe;--blue:#335fff;--green:#00b06f;--red:#e5636b}
*{box-sizing:border-box}html,body{margin:0;min-height:100%;background:var(--bg);color:var(--text);font:500 14px/1.5 Montserrat,Arial,sans-serif}
a{color:inherit;text-decoration:none}
nav{height:48px;background:var(--nav);display:flex;align-items:center;gap:6px;padding:0 16px;border-bottom:1px solid #000;position:sticky;top:0;z-index:20}
.logo{font-weight:800;font-size:20px;letter-spacing:-.5px;margin-right:14px}nav .l{padding:6px 12px;border-radius:6px;font-weight:600;color:var(--sub)}nav .l:hover{color:#fff;background:#2d2f31}.sp{flex:1}
.who{display:flex;align-items:center;gap:8px;font-weight:700;padding:4px 10px;border-radius:6px}.who:hover{background:#2d2f31}.av{width:26px;height:26px;border-radius:50%;background:#4a4d50;display:flex;align-items:center;justify-content:center;font-size:12px}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;height:38px;padding:0 18px;border:0;border-radius:6px;background:var(--blue);color:#fff;font:700 14px Montserrat,Arial,sans-serif;cursor:pointer}
.btn:hover{filter:brightness(1.12)}.btn.sm{height:30px;padding:0 12px;font-size:12px}.btn.g{background:var(--green)}.btn.gr{background:#4a4d50}.btn.o{background:transparent;border:1px solid #8b8d90}.btn:disabled,.btn.dis{opacity:.5;cursor:default;filter:none;pointer-events:none}
.wrap{max-width:1040px;margin:0 auto;padding:22px 16px 60px}
.card{background:var(--card);border-radius:10px;padding:18px 20px}
h1{margin:0;font-size:26px;font-weight:800;line-height:1.2}h2{font-size:18px;margin:26px 0 12px;font-weight:700}
.sub{color:var(--sub)}.pill{display:inline-block;padding:2px 9px;border-radius:99px;background:var(--card2);font-size:12px;font-weight:700}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(168px,1fr));gap:14px}
.gc{display:block;background:var(--card);border-radius:8px;overflow:hidden;transition:transform .12s}.gc:hover{transform:translateY(-2px);background:#35373a}
.gc .th{aspect-ratio:16/9;display:flex;align-items:center;justify-content:center;overflow:hidden}.gc .th img{width:100%;height:100%;object-fit:cover;display:block}.gc .ph{font-size:38px;font-weight:800;opacity:.55}
.gc .nm{padding:8px 10px 0;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.gc .by{padding:0 10px 10px;font-size:12px;color:var(--sub);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.empty{padding:26px;text-align:center;color:var(--sub);background:var(--card);border-radius:10px}
@media(max-width:760px){.two{grid-template-columns:1fr!important}}
CSS;
