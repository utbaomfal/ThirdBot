<?php
// Delat bibliotek för spel (api.php, game.php, profile.php, index.php, play.php, datastore.php).
//   games/<id>.json        hela spelet (karta + ägare)                       – läses bara när någon spelar/redigerar
//   games/index.json       liten lista med metadata om alla spel               – det enda som startsidan/profiler läser (snabbt)
//   games/meta/<id>.json   inställningar + besök/likes/dislikes/favoriter      – liten fil per spel
//   games/<id>.jpg         miniatyr
// Alla spel har ett id (8 hex-tecken). Skrivningar låser bara den lilla filen som ändras.
require_once __DIR__ . '/auth_lib.php';

const GAMES_DIR = __DIR__ . '/games';
const GM_GENRES = ['All', 'Adventure', 'Building', 'Comedy', 'Fighting', 'FPS', 'Horror', 'Medieval', 'Military', 'Naval', 'Obby', 'RPG', 'Sci-Fi', 'Sports', 'Town and City', 'Western'];
const GM_AGES = ['all' => 'All ages', '9' => '9+', '13' => '13+', '17' => '17+'];

function gm_dirs() {
    foreach ([GAMES_DIR, GAMES_DIR . '/meta'] as $d) if (!is_dir($d)) @mkdir($d, 0755, true);
    $ht = GAMES_DIR . '/meta/.htaccess';
    if (!is_file($ht)) @file_put_contents($ht, "Options -Indexes\n<IfModule mod_authz_core.c>\nRequire all denied\n</IfModule>\n<IfModule !mod_authz_core.c>\nDeny from all\n</IfModule>\n");
    return is_dir(GAMES_DIR) && is_writable(GAMES_DIR);
}
function gm_valid_id($id) { return is_string($id) && (preg_match('/^[0-9]{10}$/', $id) || preg_match('/^[a-f0-9]{8}$/', $id)); }
// Nytt spel-id: numeriskt (10 siffror, som UserId:n), sekventiellt från 1000000001. Räknaren lever i indexet.
function gm_next_id() {
    $games = gm_index(); $next = 1000000001;
    foreach ($games as $g) if (preg_match('/^[0-9]{10}$/', (string)$g['id'])) $next = max($next, (int)$g['id'] + 1);
    while (isset($games[(string)$next])) $next++;
    return (string)$next;
}

function gm_default_settings() {
    return ['genre' => 'All', 'age' => 'all', 'maxPlayers' => 20, 'public' => true, 'devices' => ['computer' => true, 'phone' => true, 'tablet' => true], 'enableApi' => false, 'allowHttp' => false];
}
function gm_clean_settings($s) {
    $d = gm_default_settings(); if (!is_array($s)) return $d;
    $dev = isset($s['devices']) && is_array($s['devices']) ? $s['devices'] : [];
    $out = [
        'genre' => in_array($s['genre'] ?? '', GM_GENRES, true) ? $s['genre'] : $d['genre'],
        'age' => isset(GM_AGES[(string)($s['age'] ?? '')]) ? (string)$s['age'] : $d['age'],
        'maxPlayers' => max(1, min(100, (int)($s['maxPlayers'] ?? $d['maxPlayers']))),
        'public' => !(isset($s['public']) && $s['public'] === false),
        'devices' => ['computer' => !(isset($dev['computer']) && $dev['computer'] === false), 'phone' => !(isset($dev['phone']) && $dev['phone'] === false), 'tablet' => !(isset($dev['tablet']) && $dev['tablet'] === false)],
        'enableApi' => isset($s['enableApi']) && $s['enableApi'] === true,
        'allowHttp' => isset($s['allowHttp']) && $s['allowHttp'] === true,
    ];
    if (!$out['devices']['computer'] && !$out['devices']['phone'] && !$out['devices']['tablet']) $out['devices'] = $d['devices'];
    return $out;
}

function gm_write_atomic($path, $data) {
    $tmp = $path . '.' . bin2hex(random_bytes(4)) . '.tmp';
    if (@file_put_contents($tmp, $data, LOCK_EX) === false) return false;
    return @rename($tmp, $path) ?: (@unlink($tmp) && false);
}
function gm_read_game($id) {
    if (!gm_valid_id($id)) return null;
    $f = GAMES_DIR . '/' . $id . '.json'; if (!is_file($f)) return null;
    $g = json_decode((string)file_get_contents($f), true);
    return is_array($g) && isset($g['id'], $g['map']) ? $g : null;
}
function gm_entry_from_game($g, $oldEntry = null) {
    $m = $g['map'];
    return [
        'id' => $g['id'], 'name' => $m['name'] !== '' ? $m['name'] : 'Untitled Game', 'desc' => mb_substr((string)($m['desc'] ?? ''), 0, 300),
        'ownerId' => (int)($g['ownerId'] ?? 0), 'author' => (string)($m['author'] ?? ''),
        'genre' => $m['settings']['genre'] ?? 'All', 'age' => $m['settings']['age'] ?? 'all', 'public' => $m['settings']['public'] ?? true,
        'created' => (int)($g['created'] ?? 0), 'updated' => (int)($g['updated'] ?? 0),
        'parts' => isset($m['workspace']) ? gm_count($m['workspace']) : 0, 'thumb' => is_file(GAMES_DIR . '/' . $g['id'] . '.jpg'),
    ];
}
function gm_count($list) { $c = 0; foreach ($list as $n) $c += 1 + gm_count($n['c'] ?? []); return $c; }

// ---------- index ----------
const GM_INDEX = GAMES_DIR . '/index.json';
function gm_index($fresh = false) {
    static $cache = null; if ($fresh) $cache = null; if ($cache !== null) return $cache;
    if (is_file(GM_INDEX)) { $d = json_decode((string)file_get_contents(GM_INDEX), true); if (is_array($d) && isset($d['games'])) return $cache = $d['games']; }
    // första gången (eller efter uppgradering): bygg indexet från spelfilerna
    $games = [];
    foreach (glob(GAMES_DIR . '/*.json') ?: [] as $f) {
        if (basename($f) === 'index.json') continue;
        $g = json_decode((string)file_get_contents($f), true); if (!is_array($g) || !isset($g['id'], $g['map'])) continue;
        $g['map']['settings'] = gm_clean_settings($g['map']['settings'] ?? []);
        $games[$g['id']] = gm_entry_from_game($g);
    }
    if (gm_dirs()) gm_write_atomic(GM_INDEX, json_encode(['games' => $games], JSON_UNESCAPED_UNICODE));
    return $cache = $games;
}
function gm_index_mutate($fn) {
    gm_dirs(); $fh = fopen(GM_INDEX, 'c+'); if (!$fh) return null;
    flock($fh, LOCK_EX); $txt = stream_get_contents($fh); $d = $txt ? json_decode($txt, true) : null;
    if (!is_array($d) || !isset($d['games'])) { gm_index(true); $d = ['games' => gm_index(true)]; }
    $r = $fn($d['games']);
    ftruncate($fh, 0); rewind($fh); fwrite($fh, json_encode(['games' => $d['games']], JSON_UNESCAPED_UNICODE)); fflush($fh);
    flock($fh, LOCK_UN); fclose($fh); gm_index(true);
    return $r;
}
function gm_is_owner($entryOrGame, $viewerId) { return $viewerId && (int)($entryOrGame['ownerId'] ?? 0) === (int)$viewerId; }
function gm_can_view($entry, $viewerId) { return !empty($entry['public']) || gm_is_owner($entry, $viewerId); }
// Legacy-spel (skapat foere ownerId-faeltet infordes) har ingen ownerId => gm_is_owner returnerar false
// och spelarens EGEN skapare fick 403 i collab_sync (offline => inga markoerer, ingen script-synk).
// Sjaelvlaekande reparation: om ownerId saaknas och anroparen ar 1000000001 (samma regel som klienten)
// eller kartans author matchar anvandarnamnet => skriv ownerId i spelFilen + index (repareras en gang foer alla).
function gm_repair_owner($id, array &$g, $meId, $meName = '') {
    if (!empty($g['ownerId']) || !$meId) return (int)($g['ownerId'] ?? 0);
    $isCreator = ((int)$meId === 1000000001) || ((string)($g['map']['author'] ?? '') !== '' && (string)$meName !== '' && (string)$g['map']['author'] === (string)$meName);
    if (!$isCreator) return 0;
    $g['ownerId'] = (int)$meId;
    $f = GAMES_DIR . '/' . $id . '.json';           // atomar skrivning (write_atomic ligger i api.php – haoll den sjaelvstaendig haer)
    $tmp = $f . '.' . bin2hex(random_bytes(4)) . '.tmp';
    if (@file_put_contents($tmp, json_encode($g, JSON_UNESCAPED_UNICODE), LOCK_EX) !== false) @rename($tmp, $f); else @unlink($tmp);
    gm_index_mutate(function (&$games) use ($id, $meId) { if (isset($games[$id]) && empty($games[$id]['ownerId'])) $games[$id]['ownerId'] = (int)$meId; });
    return (int)$meId;
}

// ---------- metadata per spel ----------
function gm_meta($id) {
    $d = ['settings' => gm_default_settings(), 'visits' => 0, 'likes' => 0, 'dislikes' => 0, 'favorites' => 0, 'votes' => [], 'favs' => []];
    $f = GAMES_DIR . '/meta/' . $id . '.json';
    if (is_file($f)) { $m = json_decode((string)file_get_contents($f), true); if (is_array($m)) { $d = array_merge($d, $m); $d['settings'] = gm_clean_settings($d['settings']); } }
    return $d;
}
function gm_meta_mutate($id, $fn) {
    gm_dirs(); $f = GAMES_DIR . '/meta/' . $id . '.json'; $fh = fopen($f, 'c+'); if (!$fh) return null;
    flock($fh, LOCK_EX); $txt = stream_get_contents($fh); $m = $txt ? json_decode($txt, true) : null;
    $d = ['settings' => gm_default_settings(), 'visits' => 0, 'likes' => 0, 'dislikes' => 0, 'favorites' => 0, 'votes' => [], 'favs' => []];
    if (is_array($m)) $d = array_merge($d, $m);
    $r = $fn($d);
    if ($r !== false) { ftruncate($fh, 0); rewind($fh); fwrite($fh, json_encode($d, JSON_UNESCAPED_UNICODE)); fflush($fh); }
    flock($fh, LOCK_UN); fclose($fh);
    return $r === false ? null : $r;
}
// Relaterade spel: samma skapare eller samma genre. Offentliga, senast uppdaterade först.
function gm_related($entry, $viewerId, $limit = 8) {
    $idx = gm_index(); $score = [];
    foreach ($idx as $id => $e) {
        if ($id === $entry['id'] || !gm_can_view($e, $viewerId)) continue;
        $s = 0; if ($entry['ownerId'] && $e['ownerId'] === $entry['ownerId']) $s += 2; if (($e['genre'] ?? 'All') === ($entry['genre'] ?? 'All') && ($e['genre'] ?? 'All') !== 'All') $s += 1;
        if ($s) $score[$id] = [$s, $e['updated']];
    }
    uasort($score, fn($a, $b) => $b <=> $a);
    return array_map(fn($id) => $idx[$id], array_slice(array_keys($score), 0, $limit));
}
function gm_time_ago($t) {
    $d = time() - $t; if ($d < 60) return 'just now'; if ($d < 3600) return floor($d / 60) . ' min ago'; if ($d < 86400) return floor($d / 3600) . ' h ago';
    if ($d < 86400 * 30) return floor($d / 86400) . ' days ago'; return date('M j, Y', $t);
}

// Får användaren spela ett spel med den här åldersgränsen? Gäster får bara spela "All ages".
function gm_age_ok($age, $user) {
    $need = $age === 'all' ? 0 : (int)$age; if ($need === 0) return true; if (!$user) return false;
    $a = acc_age(acc_load($user['id']) ?: []); return $a === null || $a >= $need;
}
function gm_age_reason($age, $user) {
    if (gm_age_ok($age, $user)) return '';
    return $user ? 'This game is rated ' . GM_AGES[$age] . ' – you are too young to play it.' : 'This game is rated ' . GM_AGES[$age] . '. Log in to play it.';
}
