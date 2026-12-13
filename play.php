<?php
// Själva spelet. play.php?g=sandbox  |  play.php?g=<id>  |  play.php?g=draft (testkör från Studio, kartan hämtas från webbläsaren)
$cfg = require __DIR__ . '/config.php';
if (is_file(__DIR__ . '/apinator_config.php')) require_once __DIR__ . '/apinator_config.php';
require_once __DIR__ . '/auth_lib.php';
require_once __DIR__ . '/avatar_items_lib.php';
$acct = auth_user();          // inloggad användare (eller null = gäst)

$g = (string)($_GET['g'] ?? 'sandbox');
if ($g !== 'sandbox' && $g !== 'draft' && !preg_match('/^[0-9]{10}$/', $g) && !preg_match('/^[a-f0-9]{8}$/', $g)) { http_response_code(404); exit('Spelet finns inte.'); }
$room = 'presence-game-' . $g;      // varje spel har sitt eget rum
if ($g === 'sandbox') $room = $cfg['network']['room'];

if (isset($_GET['rt_ping'])) {          // ping-mätning: svaret innehåller tiden så klienten räknar roundtrip
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode(['t' => microtime(true)]);
    exit;
}

if (isset($_GET['rt_auth'])) {
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    $in = json_decode(file_get_contents('php://input'), true) ?: [];
    $socket  = (string)($in['socket_id'] ?? '');
    $channel = (string)($in['channel_name'] ?? '');
    $userId  = preg_replace('/[^a-zA-Z0-9_.-]/', '', $socket);
    $num     = (hexdec(substr(hash('sha256', $userId), 0, 6)) % 9000) + 1000;
    if (!defined('APINATOR_APP_SECRET') || !$userId || $channel !== $room) {
        http_response_code(403); echo json_encode(['error' => 'auth_denied']); exit;
    }
    $channelData = json_encode(['user_id' => $userId, 'user_info' => ['name' => $acct ? $acct['username'] : 'Player ' . $num, 'num' => $num, 'uid' => $acct ? $acct['id'] : 0]], JSON_UNESCAPED_SLASHES);
    $sig = hash_hmac('sha256', $socket . ':' . $channel . ':' . $channelData, APINATOR_APP_SECRET);
    echo json_encode(['auth' => APINATOR_APP_KEY . ':' . $sig, 'channel_data' => $channelData]);
    exit;
}

// Kräv inloggning om config.php säger det (Studios testkörning i iframe undantagen)
if (!empty($cfg['accounts']['required']) && !$acct && !isset($_GET['embed'])) { header('Location: login.php?next=' . rawurlencode('play.php?g=' . $g)); exit; }

// Karta + titel
$map = null; $title = $cfg['title'];
if ($g !== 'sandbox' && $g !== 'draft') {
    require_once __DIR__ . '/games_lib.php';
    $f = __DIR__ . '/games/' . $g . '.json';
    $rec = is_file($f) ? json_decode((string)file_get_contents($f), true) : null;
    if (!is_array($rec) || !isset($rec['map'])) { http_response_code(404); exit('Spelet finns inte (längre).'); }
    $map = $rec['map']; $title = $map['name'] ?: 'Game';
    $map['settings'] = gm_clean_settings($map['settings'] ?? []);
    $viewer = $acct ? $acct['id'] : 0;
    $stop = function ($head, $msg, $btn) use ($g) { http_response_code(403); echo '<!DOCTYPE html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' . htmlspecialchars($head) . '</title><body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#232527;color:#fff;font:500 15px Montserrat,Arial,sans-serif;text-align:center"><div style="max-width:420px;padding:24px"><h1 style="font-size:24px">' . htmlspecialchars($head) . '</h1><p style="color:#bdbebe;line-height:1.6">' . htmlspecialchars($msg) . '</p>' . $btn . '</div></body>'; exit; };
    $btnHome = '<a href="./" style="display:inline-block;margin-top:8px;padding:10px 22px;border-radius:6px;background:#335fff;color:#fff;text-decoration:none;font-weight:700">Back to Home</a>';
    if (!$map['settings']['public'] && (int)($rec['ownerId'] ?? 0) !== $viewer) $stop('This game is private', 'Only its creator can play it.', $btnHome);
    if (!isset($_GET['embed'])) {
        if (!gm_age_ok($map['settings']['age'], $acct)) $stop('Age restricted', gm_age_reason($map['settings']['age'], $acct), $acct ? $btnHome : '<a href="login.php?next=' . rawurlencode('play.php?g=' . $g) . '" style="display:inline-block;margin-top:8px;padding:10px 22px;border-radius:6px;background:#335fff;color:#fff;text-decoration:none;font-weight:700">Log In</a>');
        if (acc_rate('visit:' . $g . ':' . ($viewer ?: acc_ip()), 1, 3600)) gm_meta_mutate($g, function (&$m) { $m['visits']++; });      // besök räknas högst 1 gång/timme per spelare
    }
}

$public = $cfg;
unset($public['roblox']);        // API-nyckeln får aldrig skickas till webbläsaren
$public['gameId'] = $g;
$public['isOwner'] = ($g === 'sandbox' || $g === 'draft') ? true : ((int)($rec['ownerId'] ?? 0) === (int)($acct['id'] ?? 0));   // utvecklar-konsolen (kommandorad) visas bara för spelets ägare/skaparkontot
$public['maxPlayers'] = ($map !== null) ? (int)$map['settings']['maxPlayers'] : (int)($cfg['maxPlayers'] ?? 50);   // serverns maxgräns (Game Settings)
$acctRec = $acct ? acc_load($acct['id']) : null;
$equipped = $acctRec && is_array($acctRec['equipped'] ?? null) ? avi_existing_ids($acctRec['equipped']) : [];
$public['account'] = $acct ? ['userId' => $acct['id'], 'username' => $acct['username'], 'display' => $acct['display'], 'equipped' => $equipped] : null;
$public['network']['appKey'] = defined('APINATOR_APP_KEY') ? APINATOR_APP_KEY : '';
$public['network']['room'] = $room;
$public['network']['authEndpoint'] = 'play.php?rt_auth=1&g=' . $g;
if ($g === 'draft') $public['network']['enabled'] = false;   // testkörning är solo
$ver = max(filemtime(__FILE__), filemtime(__DIR__ . '/config.php'), filemtime(__DIR__ . '/physics.php'), filemtime(__DIR__ . '/character.php'), ...array_map('filemtime', glob(__DIR__ . '/js/*.js')));
?><!DOCTYPE html>
<html lang="sv">
<head>
<meta charset="utf-8">
<title><?= htmlspecialchars($title) ?></title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Montserrat:wght@500;600;700&family=Source+Sans+3:wght@400;600&display=swap">
<style>html,body{margin:0;height:100%;overflow:hidden;background:#87ceeb}canvas{display:block}
.leave{position:fixed;top:10px;right:10px;z-index:30;height:36px;padding:0 14px;border-radius:8px;background:rgba(25,27,29,.6);color:#fff;font:600 13px/36px Montserrat,Arial,sans-serif;text-decoration:none}
.leave:hover{background:rgba(60,64,68,.75)}</style>
</head>
<body>
<script>window.GAME_CONFIG = <?= json_encode($public, JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP) ?>;
window.RBX_SCHEMA = <?= trim(file_get_contents(__DIR__ . '/schema.json')) ?>;
<?php if ($map !== null): ?>window.GAME_MAP = <?= json_encode($map, JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP) ?>;
<?php elseif ($g === 'draft'): ?>try { window.GAME_MAP = JSON.parse(localStorage.getItem('rbx_draft') || 'null'); } catch (e) { window.GAME_MAP = null; }
<?php endif; ?></script>
<script src="https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"></script>
<script src="js/vendor/OrbitControls.js?v=<?= $ver ?>"></script>
<script src="js/vendor/TransformControls.js?v=<?= $ver ?>"></script>
<script type="module" src="js/main.js?v=<?= $ver ?>"></script>
</body>
</html>
