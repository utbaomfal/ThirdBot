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
:root{--bg:#F7F7F8;--card:#FFFFFF;--card2:#F0F0F0;--line:#E3E4E5;--hover:#F0F0F0;--text:#191B1D;--sub:#606162;--blue:#335FFF;--blue-h:#2A50D8;--green:#00A65A;--red:#E2231A}
*{box-sizing:border-box}html,body{margin:0;min-height:100%;background:var(--bg);color:var(--text);font:500 14px/1.5 'Source Sans 3',Montserrat,Arial,sans-serif}
a{color:inherit;text-decoration:none}::selection{background:#D6E0FF}
nav{height:56px;background:#fff;display:flex;align-items:center;gap:4px;padding:0 20px;border-bottom:1px solid var(--line);position:sticky;top:0;z-index:20}
.logo{font-weight:800;font-size:21px;letter-spacing:-.4px;margin-right:16px;color:var(--blue)}
nav .l{padding:8px 14px;border-radius:8px;font-weight:700;color:var(--sub);transition:background .15s,color .15s}nav .l:hover{color:var(--text);background:var(--hover)}
nav .l.on{color:var(--blue);background:#EDEFFF}.sp{flex:1}
.who{display:flex;align-items:center;gap:8px;font-weight:700;padding:5px 12px 5px 6px;border-radius:99px;border:1px solid transparent;transition:background .15s,border-color .15s}.who:hover{background:var(--hover);border-color:var(--line)}
.av{width:30px;height:30px;border-radius:50%;background:linear-gradient(135deg,#335FFF,#7B5CFF);color:#fff;display:flex;align-items:center;justify-content:center;font-size:13px}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;height:38px;padding:0 18px;border:0;border-radius:8px;background:var(--blue);color:#fff;font:700 14px 'Source Sans 3',Montserrat,Arial,sans-serif;cursor:pointer;transition:background .15s,transform .1s}
.btn:hover{background:var(--blue-h)}.btn:active{transform:scale(.98)}.btn.sm{height:30px;padding:0 12px;font-size:12px;border-radius:6px}.btn.g{background:var(--green)}.btn.g:hover{background:#00914E}.btn.gr{background:var(--card2);color:var(--text)}.btn.gr:hover{background:#E3E4E5}.btn.o{background:transparent;border:1px solid var(--line);color:var(--text)}.btn.o:hover{background:var(--hover)}
.btn:disabled,.btn.dis{opacity:.45;cursor:default;pointer-events:none}
.wrap{max-width:1120px;margin:0 auto;padding:24px 20px 70px}
.card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:20px}
h1{margin:0;font-size:28px;font-weight:800;line-height:1.2}h2{font-size:19px;margin:30px 0 12px;font-weight:800}
.sub{color:var(--sub)}.pill{display:inline-block;padding:2px 10px;border-radius:99px;background:var(--card2);font-size:12px;font-weight:700;color:var(--sub)}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(178px,1fr));gap:16px}
.gc{display:block;background:var(--card);border:1px solid var(--line);border-radius:10px;overflow:hidden;transition:transform .15s,box-shadow .15s}.gc:hover{transform:translateY(-3px);box-shadow:0 8px 20px rgba(25,27,29,.08)}
.gc .th{aspect-ratio:16/9;display:flex;align-items:center;justify-content:center;overflow:hidden}.gc .th img{width:100%;height:100%;object-fit:cover;display:block}.gc .ph{font-size:38px;font-weight:800;color:#fff;opacity:.75}
.gc .nm{padding:9px 12px 0;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.gc .by{padding:0 12px 11px;font-size:12px;color:var(--sub);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.empty{padding:30px;text-align:center;color:var(--sub);background:var(--card);border:1px solid var(--line);border-radius:12px}
@media(max-width:760px){.two{grid-template-columns:1fr!important}nav{padding:0 10px}.wrap{padding:16px 12px 60px}}
CSS;
CSS;
