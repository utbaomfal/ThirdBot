<?php
// Backend för publicerade spel. Sparar kartor som filer i games/ (ingen databas behövs).
//   GET  ?action=list            -> lista med alla spel
//   GET  ?action=get&id=XXXX     -> kartdata för ett spel
//   GET  ?action=thumb&id=XXXX   -> miniatyrbild (jpeg)
//   POST ?action=publish         -> { id?, token?, map, thumb }  (skapar nytt eller uppdaterar ditt eget)
//   POST ?action=delete          -> { id, token }
// Ägarskap = hemlig token som webbläsaren sparar när man publicerar (inga konton).

require_once __DIR__ . '/games_lib.php';
ini_set('display_errors', '0');                    // api.php aer ren JSON: notices/varningar faer ALDRIG korrumpera svaret (bryter collab-sync i klienten)
require_once __DIR__ . '/avatar_items_lib.php';
const MAX_GAMES = 1000;
const MAX_BODY  = 6000000;     // byte
const MAX_PARTS = 2000;

header('Cache-Control: no-store');

function out($data, $code = 200) {
    http_response_code($code);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}
function fail($msg, $code = 400) { out(['error' => $msg], $code); }

function ensure_dir() {
    if (!is_dir(GAMES_DIR)) { @mkdir(GAMES_DIR, 0755, true); }
    if (!is_dir(GAMES_DIR) || !is_writable(GAMES_DIR)) fail('Servern kan inte skriva i mappen games/. Skapa mappen och ge den skrivrättigheter (chmod 755/775).', 500);
    $ht = GAMES_DIR . '/.htaccess';
    if (!is_file($ht)) @file_put_contents($ht, "Options -Indexes\n<IfModule mod_authz_core.c>\nRequire all denied\n</IfModule>\n<IfModule !mod_authz_core.c>\nDeny from all\n</IfModule>\n");
}
function valid_id($id) { return gm_valid_id($id); }
function game_path($id) { return GAMES_DIR . '/' . $id . '.json'; }
function write_atomic($path, $data) {
    $tmp = $path . '.' . bin2hex(random_bytes(4)) . '.tmp';
    if (file_put_contents($tmp, $data, LOCK_EX) === false) return false;
    return rename($tmp, $path);
}

// ---- Sanering av kartor (samma regler som sanitizeMap i js/mapkit.js, båda läser schema.json) ----
function num($v, $lo, $hi, $d) { if (!is_numeric($v)) return $d; $v = (float)$v; if (!is_finite($v)) return $d; return round(max($lo, min($hi, $v)), 3); }
function color($v, $d) { return (is_string($v) && preg_match('/^#[0-9a-fA-F]{6}$/', $v)) ? strtolower($v) : $d; }
function text($v, $n, $d = '') {
    if (!is_string($v)) return $d;
    $v = preg_replace('/[\x00-\x1f<>]/u', '', $v);
    return trim(mb_substr($v ?? '', 0, $n));
}
function schema() {
    static $s = null;
    if ($s === null) { $s = json_decode((string)file_get_contents(__DIR__ . '/schema.json'), true); if (!is_array($s)) fail('schema.json saknas på servern.', 500); }
    return $s;
}
function class_props($cls) {
    $S = schema(); $c = $S['classes'][$cls] ?? null; if (!$c) return null;
    $out = [];
    foreach ($c['bases'] as $b) $out = array_merge($out, $S['bases'][$b]);
    $out = array_merge($out, $c['props']);
    foreach (($c['defaults'] ?? []) as $k => $v) if (isset($out[$k])) $out[$k]['d'] = $v;
    return $out;
}
function clean_asset($v) {      // samma regler som cleanAsset i js/mapkit.js
    if (!is_string($v)) return '';
    $v = trim($v);
    if (preg_match('/^\d{1,15}$/', $v)) return 'rbxassetid://' . $v;
    if (preg_match('~^rbxassetid://(\d{1,15})$~i', $v, $m)) return 'rbxassetid://' . $m[1];
    if (preg_match('~^https?://(?:www\.|assetdelivery\.)?roblox\.com/(?:v1/)?asset/?\?(?:[^#]*&)?id=(\d{1,15})~i', $v, $m)) return 'rbxassetid://' . $m[1];
    return preg_match('~^https://[^\s<>"\']{1,290}$~', $v) ? $v : '';
}
function clean_prop($def, $v) {
    $t = $def['t']; $d = $def['d'];
    $lo = $def['min'] ?? -1e9; $hi = $def['max'] ?? 1e9;
    switch ($t) {
        case 'num': return num($v, $lo, $hi, $d);
        case 'int': return (int)round(num($v, $lo, $hi, $d));
        case 'bool': return is_bool($v) ? $v : $d;
        case 'color': return color($v, $d);
        case 'str': return text($v, $def['max'] ?? 200, $d);
        case 'code':
            if (!is_string($v)) return $d;
            $v = preg_replace(['/\r\n?/', '/[\x00-\x08\x0b-\x1f\x7f]/'], ["\n", ''], $v);
            return $v === null ? $d : mb_substr($v, 0, $def['max'] ?? 40000);
        case 'enum': return in_array($v, $def['o'], true) ? $v : $d;
        case 'ref': return (int)num($v, 0, 1e9, 0);
        case 'asset': return clean_asset($v);
        case 'url': return (is_string($v) && preg_match('~^https://[^\s<>"\']{1,290}$~', $v)) ? $v : '';
        default:
            $ranges = ['udim' => [[-10, 10], [-5000, 5000]], 'udim2' => [[-10, 10], [-5000, 5000], [-10, 10], [-5000, 5000]]];
            $o = [];
            foreach ($d as $i => $x) {
                $r = isset($ranges[$t]) ? $ranges[$t][$i] : [$lo, $hi];
                $o[] = num(is_array($v) ? ($v[$i] ?? null) : null, $r[0], $r[1], $x);
            }
            return $o;
    }
}
function clean_tree($list, &$st, $depth) {
    $out = [];
    if (!is_array($list) || $depth > 14) return $out;
    $S = schema();
    foreach ($list as $n) {
        if (!is_array($n) || $st['n'] >= 3000) continue;
        $cls = $n['cls'] ?? '';
        if (!is_string($cls) || !isset($S['classes'][$cls])) continue;
        $st['n']++;
        $src = isset($n['p']) && is_array($n['p']) ? $n['p'] : [];
        $p = [];
        foreach (class_props($cls) as $k => $def) $p[$k] = clean_prop($def, $src[$k] ?? null);
        $out[] = ['id' => (int)num($n['id'] ?? 0, 0, 1e9, 0), 'cls' => $cls, 'name' => text($n['name'] ?? '', 40, $cls) ?: $cls, 'p' => $p ?: new stdClass(), 'c' => clean_tree($n['c'] ?? [], $st, $depth + 1)];
    }
    return $out;
}
function sanitize_map($m) {
    if (!is_array($m)) fail('Ogiltig karta.');
    $b = isset($m['baseplate']) && is_array($m['baseplate']) ? $m['baseplate'] : [];
    $st = ['n' => 0];
    $out = [
        'v' => 2,
        'name' => text($m['name'] ?? '', 40), 'desc' => text($m['desc'] ?? '', 300), 'author' => text($m['author'] ?? '', 24),
        'sky' => color($m['sky'] ?? '', '#87ceeb'),
        'settings' => gm_clean_settings($m['settings'] ?? []),
        'baseplate' => ['enabled' => !(isset($b['enabled']) && $b['enabled'] === false), 'size' => num($b['size'] ?? 512, 16, 2048, 512), 'color' => color($b['color'] ?? '', '#4f9a43')],
        'workspace' => clean_tree($m['workspace'] ?? [], $st, 0),
        'startergui' => clean_tree($m['startergui'] ?? [], $st, 0),
        'serverscriptservice' => clean_tree($m['serverscriptservice'] ?? [], $st, 0),
        'replicatedstorage' => clean_tree($m['replicatedstorage'] ?? [], $st, 0),
        'serverstorage' => clean_tree($m['serverstorage'] ?? [], $st, 0),
    ];
    $cg = isset($m['collisionGroups']) && is_array($m['collisionGroups']) ? array_slice($m['collisionGroups'], 0, 32) : [];
    $out['collisionGroups'] = array_values(array_unique(array_filter(array_map(fn($x) => text($x ?? '', 100), $cg))));
    $rules = [];
    if (isset($m['collisionRules']) && is_array($m['collisionRules'])) {
        foreach (array_slice($m['collisionRules'], 0, 1024, true) as $rk => $rv) {
            if (!is_string($rk) || substr_count($rk, '|') !== 1 || strlen($rk) < 3 || strlen($rk) > 201) continue;
            [$ra, $rb] = explode('|', $rk, 2);
            if ($ra === '' || $rb === '' || strlen($ra) > 100 || strlen($rb) > 100) continue;
            $rules[$ra . '|' . $rb] = (bool)$rv;
        }
    }
    $out['collisionRules'] = $rules;
    $used = []; $nid = 1;
    $fix = function (&$list) use (&$fix, &$used, &$nid) { foreach ($list as &$n) { if (!$n['id'] || isset($used[$n['id']])) { while (isset($used[$nid])) $nid++; $n['id'] = $nid; } $used[$n['id']] = true; $fix($n['c']); } };
    foreach (['workspace', 'startergui', 'serverscriptservice', 'replicatedstorage', 'serverstorage'] as $rk) $fix($out[$rk]);
    return $out;
}
function count_nodes($list) { $c = 0; foreach ($list as $n) $c += 1 + count_nodes($n['c'] ?? []); return $c; }


// ===================== Team Create (collaboration) =====================
// Allting lagras i games/collab/<id>.json: medlemmar+roller, eventloggar med seq (realtidssync via polling)
// och presence (vem aer online, vad goer hen). SjAlva kartan aer auktoritativ i games/<id>.json: varje op
// appliceras pa filen under flock sa alla klienter kanoniserar samma laege (inga skriv-oeverskrivningar).
const COLLAB_ROLES = ['owner', 'admin', 'developer', 'tester', 'viewer'];
const COLLAB_EDIT = ['owner', 'admin', 'developer'];
const COLLAB_MAX_MEMBERS = 5;      // utover aegaren
const COLLAB_PRESENCE_TTL = 12;    // sekunder innan man raknas som offline
const COLLAB_LOG_MAX = 400;
const COLLAB_PALETTE = ['#e05656', '#e0a83c', '#42c76b', '#3ca4e0', '#9a5ce0', '#e05ca4'];
function collab_path($id) { return GAMES_DIR . '/collab/' . $id . '.json'; }
function collab_read($id) {
    $f = collab_path($id);
    if (!is_file($f)) return null;
    $fh = fopen($f, 'r'); if (!$fh) return null;
    flock($fh, LOCK_SH); $txt = stream_get_contents($fh); flock($fh, LOCK_UN); fclose($fh);
    $d = json_decode((string)$txt, true);
    return is_array($d) ? $d : null;
}
function collab_write($id, $d) {
    if (!is_dir(GAMES_DIR . '/collab')) @mkdir(GAMES_DIR . '/collab', 0755, true);
    return write_atomic(collab_path($id), json_encode($d, JSON_UNESCAPED_UNICODE));
}
function collab_init($id, $ownerUid) {
    $d = collab_read($id);
    if ($d) {
        // Reparera gammal meta som initierades med owner uid 0 (legacy-spel foere agarsreparationen)
        if ($ownerUid && isset($d['members']['0'])) {
            $z = $d['members']['0']; unset($d['members']['0']);
            if (!isset($d['members'][(string)(int)$ownerUid])) $d['members'][(string)(int)$ownerUid] = ['r' => 'owner', 'n' => (string)($z['n'] ?? 'Owner'), 'o' => 0];
            collab_write($id, $d);
        }
        return $d;
    }
    $u = acc_load($ownerUid);
    $d = ['seq' => 0, 'log' => [], 'members' => [(string)(int)$ownerUid => ['r' => 'owner', 'n' => $u ? (string)$u['username'] : 'Owner', 'o' => 0]], 'ver' => [], 'pres' => new stdClass()];
    collab_write($id, $d);
    return $d;
}
function collab_role_of($d, $uid) { $m = $d['members'][(string)(int)$uid] ?? null; return $m ? (string)$m['r'] : ''; }
function collab_can_edit($d, $uid) { return in_array(collab_role_of($d, $uid), COLLAB_EDIT, true); }
function collab_color($d, $uid) { $m = $d['members'][(string)(int)$uid] ?? null; return COLLAB_PALETTE[(int)($m['o'] ?? 0) % count(COLLAB_PALETTE)]; }
// hittar nodens sokvaeg t.ex. ['workspace', 0, 'c', 3] (for referensmutation)
function collab_find_path($list, $id, $trail = []) {
    foreach ($list as $i => $n) {
        if ((int)($n['id'] ?? 0) === (int)$id) return array_merge($trail, [$i]);
        $p = ($n['c'] ?? null);
        if (is_array($p) && $p) { $r = collab_find_path($p, $id, array_merge($trail, [$i, 'c'])); if ($r) return $r; }
    }
    return null;
}
function &collab_at(&$map, $path) {                // RETURERAR REFERENS: mutationer via $node = &collab_at(...) ska landa i kartan
    $ref = &$map;
    foreach ($path as $k) { if (!is_array($ref)) { $null = null; return $null; } $ref = &$ref[$k]; }
    return $ref;
}
function collab_find_full(&$map, $id) {            // sokvaeg fran roten (inkl root-nyckel), t.ex. ['workspace', 0, 'c', 3]
    foreach (['workspace', 'startergui', 'serverscriptservice', 'replicatedstorage', 'serverstorage'] as $rk) {
        $p = collab_find_path($map[$rk], $id);
        if ($p) return array_merge([$rk], $p);
    }
    return null;
}
function collab_collect_ids($list, &$used) { foreach ($list as $n) { $used[(int)($n['id'] ?? 0)] = true; if (!empty($n['c'])) collab_collect_ids($n['c'], $used); } }
function collab_clean_node($n, &$st, $depth) {           // samma regler som clean_tree men for en enskild op-nod
    if (!is_array($n) || $depth > 14 || $st['n'] >= 3000) return null;
    $S = schema(); $cls = $n['cls'] ?? '';
    if (!is_string($cls) || !isset($S['classes'][$cls])) return null;
    $st['n']++;
    $src = isset($n['p']) && is_array($n['p']) ? $n['p'] : [];
    $p = [];
    foreach (class_props($cls) as $k => $def) $p[$k] = clean_prop($def, $src[$k] ?? null);
    $out = ['id' => (int)num($n['id'] ?? 0, 0, 1e9, 0), 'cls' => $cls, 'name' => text($n['name'] ?? '', 40, $cls) ?: $cls, 'p' => $p ?: new stdClass(), 'c' => []];
    foreach (($n['c'] ?? []) as $ch) { $cn = collab_clean_node($ch, $st, $depth + 1); if ($cn) $out['c'][] = $cn; }
    return $out;
}
// applicerar en op pa auktoritativa kartan; returnerar [ok, extraPayload] eller [false, felmeddelande]
function collab_apply_op(&$map, $op, &$st) {
    $kind = $op['kind'] ?? '';
    if ($kind === 'full') {
        $m = sanitize_map($op['map'] ?? null);
        if (!count($m['workspace'])) return [false, 'empty map'];
        foreach (['v', 'name', 'desc', 'author', 'sky', 'settings', 'baseplate', 'workspace', 'startergui', 'serverscriptservice', 'replicatedstorage', 'serverstorage', 'collisionGroups', 'collisionRules'] as $k) $map[$k] = $m[$k];
        $st['used'] = [];
        foreach (['workspace', 'startergui', 'serverscriptservice', 'replicatedstorage', 'serverstorage'] as $rk) collab_collect_ids($map[$rk], $st['used']);
        return [true, null];
    }
    $id = (int)($op['id'] ?? 0);
    if ($kind === 'create') {
        $node = collab_clean_node($op['node'] ?? null, $st, 0);
        if (!$node) return [false, 'invalid node'];
        $st['lastNode'] = $node;
        $used = $st['used']; collab_collect_ids([$node], $used);
        $nid = 1; $fix = function (&$n) use (&$fix, &$used, &$nid) { if (!$n['id'] || isset($used[$n['id']])) { while (isset($used[$nid])) $nid++; $n['id'] = $nid; } $used[$n['id']] = true; foreach ($n['c'] as &$ch) $fix($ch); };
        $fix($node);
        $st['used'] = $used;
        $parent = $op['parent'] ?? 'workspace';
        if (is_string($parent)) {
            if (!in_array($parent, ['workspace', 'startergui', 'serverscriptservice', 'replicatedstorage', 'serverstorage'], true)) return [false, 'bad parent'];
            $map[$parent][] = $node;
        } else {
            $pp = collab_find_full($map, (int)$parent);
            if (!$pp) return [false, 'parent not found'];
            $t = &collab_at($map, $pp);
            if (!is_array($t)) return [false, 'parent not found'];
            $t['c'][] = $node;
        }
        return [true, null];
    }
    $path = collab_find_full($map, $id);
    if (!$path) return [false, 'node not found'];
    if ($kind === 'delete') {
        $idx = (int)end($path); $parentPath = array_slice($path, 0, -1);
        $t = &collab_at($map, $parentPath);
        if (!is_array($t)) return [false, 'parent list not found'];
        array_splice($t, $idx, 1);
        return [true, null];
    }
    $node = &collab_at($map, $path);
    if (!is_array($node)) return [false, 'node not found'];
    if ($kind === 'set') {
        $k = (string)($op['key'] ?? '');
        $def = class_props($node['cls'])[$k] ?? null;
        if (!$def) return [false, 'unknown property'];
        $node['p'][$k] = clean_prop($def, $op['value'] ?? null);
        return [true, null];
    }
    if ($kind === 'rename') { $node['name'] = text($op['name'] ?? '', 40) ?: $node['cls']; return [true, null]; }
    if ($kind === 'source') {
        $def = class_props($node['cls'])['Source'] ?? null;
        if (!$def) return [false, 'not a script'];
        $src = (string)($op['source'] ?? '');
        $src = preg_replace(['/\\r\\n?/', '/[\\x00-\\x08\\x0b-\\x1f\\x7f]/'], ["\n", ''], $src);
        $node['p']['Source'] = function_exists('mb_substr') ? mb_substr($src ?? '', 0, 40000) : substr($src ?? '', 0, 40000);
        $ver = (int)($st['ver'][$id] ?? 0) + 1; $st['ver'][$id] = $ver;
        return [true, ['v' => $ver]];
    }
    if ($kind === 'reparent') {
        $idx = (int)end($path);
        $pp = (int)($op['parent'] ?? 0) ? collab_find_full($map, (int)($op['parent'] ?? 0)) : null;
        if ((int)($op['parent'] ?? 0) && !$pp) return [false, 'parent not found'];
        // skydd: inte flytta en nod in i sig selv eller sina barn
        if ($pp) { $np = implode(',', $pp); $np2 = implode(',', $path); if (strpos($np . ',', $np2 . ',') === 0) return [false, 'cannot parent to descendant']; }
        $parentPath = array_slice($path, 0, -1);
        $oldList = &collab_at($map, $parentPath);
        if (!is_array($oldList)) return [false, 'parent list not found'];
        $nodeCopy = $node;
        array_splice($oldList, $idx, 1);
        if ($pp) { $t = &collab_at($map, $pp); if (!is_array($t)) return [false, 'parent not found']; $t['c'][] = $nodeCopy; }
        else {
            $root = (string)($op['root'] ?? 'workspace');
            if (!in_array($root, ['workspace', 'startergui', 'serverscriptservice', 'replicatedstorage', 'serverstorage'], true)) return [false, 'bad root'];
            $map[$root][] = $nodeCopy;
        }
        return [true, null];
    }
    return [false, 'unknown op'];
}
function collab_push_event(&$d, $kind, $uid, $name, $payload = []) {
    $d['seq'] = (int)($d['seq'] ?? 0) + 1;
    $ev = array_merge(['seq' => $d['seq'], 't' => time(), 'uid' => (int)$uid, 'n' => (string)$name, 'kind' => $kind], $payload);
    $d['log'][] = $ev;
    if (count($d['log']) > COLLAB_LOG_MAX) $d['log'] = array_slice($d['log'], -COLLAB_LOG_MAX);
    return $ev;
}

function read_game($id) {
    $f = game_path($id);
    if (!is_file($f)) return null;
    $j = json_decode((string)file_get_contents($f), true);
    return is_array($j) ? $j : null;
}
function read_body() {
    $raw = file_get_contents('php://input', false, null, 0, MAX_BODY + 1);
    if ($raw === false || strlen($raw) > MAX_BODY) fail('För stor förfrågan.', 413);
    $j = json_decode($raw, true);
    if (!is_array($j)) fail('Ogiltig JSON.');
    return $j;
}

$action = $_GET['action'] ?? '';
$me = auth_user();
$meId = $me ? $me['id'] : 0;
$accounts = acc_read()['users'];
$entryOut = function ($e) use ($accounts) {
    $o = $accounts[(string)$e['ownerId']] ?? null;
    return ['id' => $e['id'], 'name' => $e['name'], 'desc' => $e['desc'], 'author' => $o ? $o['username'] : ($e['author'] ?: 'Unknown'), 'ownerId' => $e['ownerId'], 'genre' => $e['genre'], 'age' => $e['age'],
        'public' => $e['public'], 'created' => $e['created'], 'updated' => $e['updated'], 'parts' => $e['parts'],
        'thumb' => $e['thumb'] ? 'api.php?action=thumb&id=' . $e['id'] . '&v=' . $e['updated'] : null];
};

if ($action === 'list') {                       // startsidan: bara det lilla indexet läses
    ensure_dir(); $owner = (int)($_GET['owner'] ?? 0); $rows = [];
    foreach (gm_index() as $e) { if (!gm_can_view($e, $meId)) continue; if ($owner && $e['ownerId'] !== $owner) continue; if (!$owner && !$e['public']) continue; $rows[] = $e; }
    usort($rows, fn($x, $y) => $y['updated'] <=> $x['updated']);
    out(['games' => array_map($entryOut, array_slice($rows, 0, 300))]);
}
if ($action === 'mine') {                       // Studio: mina spel (även privata)
    if (!$me) fail('Please log in to see your creations.', 401);
    $rows = []; foreach (gm_index() as $e) if ($e['ownerId'] === $meId) $rows[] = $e;
    usort($rows, fn($x, $y) => $y['updated'] <=> $x['updated']);
    out(['games' => array_map($entryOut, $rows)]);
}
if ($action === 'users') {                      // sök spelare (homepage-sökrutan: spel + spelare)
    $q = strtolower(trim((string)($_GET['q'] ?? '')));
    if ($q === '' || strlen($q) > 40) out(['users' => []]);
    $rows = [];
    foreach (acc_read()['users'] as $u) {
        $p = acc_public($u);
        $hay = strtolower($p['username'] . ' ' . $p['display']);
        if (strpos($hay, $q) !== false) $rows[] = $p + ['exact' => strtolower($p['username']) === $q || strtolower($p['display']) === $q];
        if (count($rows) >= 24) break;
    }
    usort($rows, fn($a, $b) => ($b['exact'] <=> $a['exact']) ?: strcasecmp($a['username'], $b['username']));
    out(['users' => array_slice(array_map(fn($u) => ['id' => $u['id'], 'username' => $u['username'], 'display' => $u['display']], $rows), 0, 12)]);
}
if ($action === 'equipped') {                   // vad andra anvandare har utrustat (offentligt, som Roblox) - portrait-rendering pa hemsidan
    $ids = array_slice(array_filter(array_map('intval', explode(',', (string)($_GET['ids'] ?? ''))), fn($v) => $v > 0), 0, 40);
    $acc = acc_read()['users']; $eq = [];
    foreach ($ids as $i) { $u = $acc[(string)$i] ?? null; $eq[$i] = is_array($u) ? array_values(array_slice($u['equipped'] ?? [], 0, 12)) : []; }
    out(['ok' => true, 'eq' => $eq]);
}
if ($action === 'get') {
    $id = $_GET['id'] ?? ''; if (!valid_id($id)) fail('Ogiltigt id.');
    $g = read_game($id); if (!$g) fail('Spelet finns inte.', 404);
    gm_repair_owner($id, $g, $meId, $me ? (string)$me['username'] : '');   // legacy-spel: saknad ownerId => agaren fick 403/saknade roll (Team Create offline)
    $own = gm_is_owner($g, $meId);
    $cd = $meId ? collab_init($id, (int)($g['ownerId'] ?? 0)) : null;
    $role = $cd ? collab_role_of($cd, $meId) : '';
    if (empty($g['map']['settings']['public']) && !$own && !$role) fail('This game is private.', 403);
    out(['id' => $id, 'map' => $g['map'], 'isOwner' => $own, 'legacy' => empty($g['ownerId']), 'updated' => (int)($g['updated'] ?? 0),
        'role' => $own ? 'owner' : $role, 'collab' => $cd ? ['seq' => (int)$cd['seq'], 'members' => $cd['members']] : null]);
}
if ($action === 'thumb') {
    $id = $_GET['id'] ?? '';
    if (!valid_id($id) || !is_file(GAMES_DIR . '/' . $id . '.jpg')) { http_response_code(404); exit; }
    header_remove('Cache-Control'); header('Cache-Control: public, max-age=86400');
    header('Content-Type: image/jpeg'); readfile(GAMES_DIR . '/' . $id . '.jpg'); exit;
}

if ($action === 'avatar_items') {              // offentlig katalog (litet JSON, cachas i webbläsaren => nästan ingen fördröjning)
    $db = avi_read();
    header_remove('Cache-Control'); header('Cache-Control: public, max-age=30');
    out(['v' => (int)$db['v'], 'items' => array_map('avi_public', array_values($db['items']))]);
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') fail('Okänd åtgärd.', 404);
if (!acc_same_origin()) fail('Request blocked.', 403);

if ($action === 'collab_info') {                 // meta for dialogen (GET)
    $id = $_GET['id'] ?? ''; if (!valid_id($id)) fail('Ogiltigt id.');
    $g = read_game($id); if (!$g) fail('Spelet finns inte.', 404);
    gm_repair_owner($id, $g, $meId, $me ? (string)$me['username'] : '');
    $d = collab_init($id, (int)($g['ownerId'] ?? 0));
    $role = gm_is_owner($g, $meId) ? 'owner' : collab_role_of($d, $meId);
    $presOut = []; $now = time();
    foreach (($d['pres'] ?? []) as $u => $pp) if ($now - (int)($pp['t'] ?? 0) <= COLLAB_PRESENCE_TTL) $presOut[$u] = $pp;
    out(['role' => $role, 'members' => $d['members'], 'presence' => $presOut, 'seq' => (int)$d['seq']]);
}
if ($action === 'collab_invite') {               // bjuda in (max 5 utokar aegaren) - Owner/Admin
    if (!$me) fail('Please log in first.', 401);
    $in = read_body(); $id = (string)($in['id'] ?? '');
    if (!valid_id($id)) fail('Ogiltigt id.');
    if (!acc_rate('collabinv:' . $meId, 20, 60)) fail('Slow down a little.', 429);
    $g = read_game($id); if (!$g) fail('Spelet finns inte.', 404);
    gm_repair_owner($id, $g, $meId, $me ? (string)$me['username'] : '');
    $d = collab_init($id, (int)($g['ownerId'] ?? 0));
    $role = gm_is_owner($g, $meId) ? 'owner' : collab_role_of($d, $meId);
    if (!in_array($role, ['owner', 'admin'], true)) fail('Only the Owner or an Admin can invite collaborators.', 403);
    $u = acc_find_by_name((string)($in['username'] ?? ''));
    if (!$u) fail('No user with that username.', 404);
    if (isset($d['members'][(string)$u['id']])) fail('That user is already a collaborator.', 409);
    $others = array_filter($d['members'], fn($m, $uid) => (int)$uid !== (int)($g['ownerId'] ?? 0), ARRAY_FILTER_USE_BOTH);
    if (count($others) >= COLLAB_MAX_MEMBERS) fail('Team Create is full (max ' . COLLAB_MAX_MEMBERS . ' collaborators).', 409);
    $maxO = 0; foreach ($d['members'] as $m) $maxO = max($maxO, (int)($m['o'] ?? 0));
    $d['members'][(string)$u['id']] = ['r' => in_array((string)($in['role'] ?? ''), COLLAB_ROLES, true) && (string)($in['role'] ?? '') !== 'owner' ? (string)$in['role'] : 'developer', 'n' => (string)$u['username'], 'o' => $maxO + 1];
    collab_push_event($d, 'join', $u['id'], (string)$u['username'], ['role' => $d['members'][(string)$u['id']]['r']]);
    collab_write($id, $d);
    out(['ok' => true, 'members' => $d['members']]);
}
if ($action === 'collab_role') {                 // andra roll - bara Owner
    if (!$me) fail('Please log in first.', 401);
    $in = read_body(); $id = (string)($in['id'] ?? ''); $uid = (int)($in['uid'] ?? 0);
    if (!valid_id($id)) fail('Ogiltigt id.');
    $g = read_game($id); if (!$g) fail('Spelet finns inte.', 404);
    gm_repair_owner($id, $g, $meId, $me ? (string)$me['username'] : '');
    $d = collab_init($id, (int)($g['ownerId'] ?? 0));
    if (!gm_is_owner($g, $meId)) fail('Only the Owner can change roles.', 403);
    if (!isset($d['members'][(string)$uid])) fail('That user is not a collaborator.', 404);
    if ($uid === (int)($g['ownerId'] ?? 0)) fail("The Owner's role cannot change.", 400);
    $r = (string)($in['role'] ?? '');
    if (!in_array($r, COLLAB_ROLES, true) || $r === 'owner') fail('Ogiltig roll.');
    $d['members'][(string)$uid]['r'] = $r;
    collab_push_event($d, 'role', $uid, (string)($d['members'][(string)$uid]['n'] ?? ''), ['role' => $r]);
    collab_write($id, $d);
    out(['ok' => true, 'members' => $d['members']]);
}
if ($action === 'collab_remove') {               // ta bort medlem - Owner eller Admin (inte aegaren)
    if (!$me) fail('Please log in first.', 401);
    $in = read_body(); $id = (string)($in['id'] ?? ''); $uid = (int)($in['uid'] ?? 0);
    if (!valid_id($id)) fail('Ogiltigt id.');
    $g = read_game($id); if (!$g) fail('Spelet finns inte.', 404);
    gm_repair_owner($id, $g, $meId, $me ? (string)$me['username'] : '');
    $d = collab_init($id, (int)($g['ownerId'] ?? 0));
    $role = gm_is_owner($g, $meId) ? 'owner' : collab_role_of($d, $meId);
    if (!in_array($role, ['owner', 'admin'], true)) fail('Only the Owner or an Admin can remove collaborators.', 403);
    if ($uid === (int)($g['ownerId'] ?? 0)) fail('The Owner cannot be removed.', 400);
    if (!isset($d['members'][(string)$uid])) fail('That user is not a collaborator.', 404);
    if ($role === 'admin' && ($d['members'][(string)$uid]['r'] ?? '') === 'admin') fail('An Admin cannot remove another Admin.', 403);
    $nm = (string)($d['members'][(string)$uid]['n'] ?? '');
    unset($d['members'][(string)$uid]); unset($d['pres'][(string)$uid]);
    collab_push_event($d, 'leave', $uid, $nm, []);
    collab_write($id, $d);
    out(['ok' => true, 'members' => $d['members']]);
}

if ($action === 'visit') {                      // räknas högst en gång per timme och besökare
    $id = $_GET['id'] ?? ''; $e = gm_index()[$id] ?? null; if (!$e || !gm_can_view($e, $meId)) out(['ok' => false]);
    if (acc_rate('visit:' . $id . ':' . ($meId ?: acc_ip()), 1, 3600)) gm_meta_mutate($id, function (&$m) { $m['visits']++; });
    out(['ok' => true]);
}
if (in_array($action, ['vote', 'favorite'], true)) {
    if (!$me) fail('Please log in first.', 401);
    $in = read_body(); $id = (string)($in['id'] ?? ''); $e = gm_index()[$id] ?? null;
    if (!$e || !gm_can_view($e, $meId)) fail('Spelet finns inte.', 404);
    if (!acc_rate('vote:' . $meId, 60, 60)) fail('Slow down a little.', 429);
    $r = gm_meta_mutate($id, function (&$m) use ($action, $in, $meId) {
        $k = (string)$meId;
        if ($action === 'vote') {
            $v = (int)($in['v'] ?? 0); $v = $v > 0 ? 1 : ($v < 0 ? -1 : 0);
            if ($v === 0 || (($m['votes'][$k] ?? 0) === $v)) unset($m['votes'][$k]); else $m['votes'][$k] = $v;
            $m['likes'] = count(array_filter($m['votes'], fn($x) => $x > 0)); $m['dislikes'] = count(array_filter($m['votes'], fn($x) => $x < 0));
        } else {
            $has = in_array($meId, $m['favs'], true);
            $m['favs'] = $has ? array_values(array_diff($m['favs'], [$meId])) : array_merge($m['favs'], [$meId]);
            $m['favorites'] = count($m['favs']);
        }
        return ['likes' => $m['likes'], 'dislikes' => $m['dislikes'], 'favorites' => $m['favorites'], 'mine' => (int)($m['votes'][$k] ?? 0), 'fav' => in_array($meId, $m['favs'], true)];
    });
    out(['ok' => true] + ($r ?: []));
}

if ($action === 'publish') {
    ensure_dir(); gm_dirs();
    if (!$me) fail('Please log in to publish your game.', 401);
    $in = read_body();
    $map = sanitize_map($in['map'] ?? null);
    if ($map['name'] === '') fail('Spelet behöver ett namn.');
    if (!count($map['workspace']) && $map['baseplate']['enabled'] === false) fail('Kartan är tom.');
    $map['author'] = $me['username'];
    $id = $in['id'] ?? null; $token = (string)($in['token'] ?? '');
    $now = time(); $created = $now;
    if ($id !== null && $id !== '') {                       // uppdatera befintligt spel – BARA ägaren får redigera
        if (!valid_id($id)) fail('Ogiltigt id.');
        $old = read_game($id);
        if (!$old) fail('Spelet finns inte längre.', 404);
        gm_repair_owner($id, $old, $meId, $me ? (string)$me['username'] : '');   // legacy-spel: saknad ownerId => 403 vid uppdatering
        $cd = collab_read($id); if (!collab_can_edit($cd ?: collab_init($id, (int)($old['ownerId'] ?? 0)), $meId) && !gm_is_owner($old, $meId) && !((int)($old['ownerId'] ?? 0) === 0 && $meId === 1000000001))
            fail('You do not have permission to edit this game (ask the Owner for a Team Create role).', 403);
        $created = $old['created'] ?? $now;
        $ownerId = (int)($old['ownerId'] ?? 0) ?: $meId;    // originalets ägare behålls
    } else {                                                // nytt spel
        if (count(gm_index()) >= MAX_GAMES) fail('Servern är full (max ' . MAX_GAMES . ' spel).', 507);
        if (count(acc_load($meId)['games'] ?? []) >= 50) fail('You can have at most 50 games.', 429);
        do { $id = gm_next_id(); } while (is_file(game_path($id)));
        $ownerId = $meId;
    }
    $rec = ['id' => $id, 'ownerId' => $ownerId, 'created' => $created, 'updated' => $now, 'map' => $map];
    if (!write_atomic(game_path($id), json_encode($rec, JSON_UNESCAPED_UNICODE))) fail('Kunde inte spara spelet.', 500);
    $thumb = $in['thumb'] ?? '';                            // miniatyr (valfri): data-URL med jpeg, max 200 kB
    if (is_string($thumb) && strpos($thumb, 'data:image/jpeg;base64,') === 0 && strlen($thumb) < 280000) {
        $bin = base64_decode(substr($thumb, 23), true);
        if ($bin !== false && substr($bin, 0, 3) === "\xFF\xD8\xFF" && strlen($bin) < 200000) write_atomic(GAMES_DIR . '/' . $id . '.jpg', $bin);
    }
    gm_meta_mutate($id, function (&$m) use ($map) { $m['settings'] = $map['settings']; });
    $entry = gm_entry_from_game($rec);
    gm_index_mutate(function (&$games) use ($id, $entry) { $games[$id] = $entry; });
    if ($ownerId === $meId) acc_add_game($meId, $id);       // bara ägarens konto listar spelet under Mina spel
    out(['id' => $id, 'token' => $token]);
}

if ($action === 'delete') {
    ensure_dir();
    if (!$me) fail('Please log in first.', 401);
    $in = read_body(); $id = $in['id'] ?? '';
    if (!valid_id($id)) fail('Ogiltigt id.');
    $g = read_game($id); if (!$g) fail('Spelet finns inte.', 404);
    gm_repair_owner($id, $g, $meId, $me ? (string)$me['username'] : '');   // legacy-spel: annars kan skaparen inte radera
    if (!gm_is_owner($g, $meId)) fail('Du äger inte det här spelet.', 403);
    @unlink(game_path($id)); @unlink(GAMES_DIR . '/' . $id . '.jpg'); @unlink(GAMES_DIR . '/meta/' . $id . '.json');
    gm_index_mutate(function (&$games) use ($id) { unset($games[$id]); });
    acc_remove_game($meId, $id);
    out(['ok' => true]);
}

if ($action === 'avatar_item_save') {           // skapa artikel: bara skaparkontot (uid 1000000001). Uppdatera: bara artikelns skapare.
    if (!$me) fail('Please log in first.', 401);
    $in = read_body();
    $isEdit = (int)($in['item']['id'] ?? 0) !== 0;
    if (!$isEdit && !avi_is_creator($me)) fail('Only the item creator can publish new avatar items.', 403);
    $fields = avi_clean($in['item'] ?? null);
    if (!$fields) fail('Ogiltig artikel (namn krävs).');
    $now = time();
    $res = avi_mutate(function (&$db) use ($in, $fields, $me, $now) {
        if (count($db['items']) >= AVI_MAX_ITEMS && empty($in['item']['id'])) return ['err' => 'Item catalog is full.', 'code' => 507];
        $id = (int)($in['item']['id'] ?? 0);
        if ($id) {
            $old = $db['items'][(string)$id] ?? null;
            if (!$old) return ['err' => 'Artikeln finns inte.', 'code' => 404];
            if ((int)($old['creator'] ?? 0) !== (int)$me['id']) return ['err' => 'You do not own this item – only its creator can edit it.', 'code' => 403];
            $db['items'][(string)$id] = $old + $fields + ['updated' => $now];
        } else {
            $id = (int)$db['next']++;
            $db['items'][(string)$id] = $fields + ['id' => $id, 'creator' => (int)$me['id'], 'created' => $now, 'updated' => $now];
        }
        $db['v'] = (int)($db['v'] ?? 1) + 1;
        return ['id' => $id];
    });
    if (!$res) fail('Kunde inte spara artikeln.', 500);
    if (isset($res['err'])) fail($res['err'], $res['code'] ?? 400);
    $db = avi_read();
    out(['ok' => true, 'item' => avi_public($db['items'][(string)$res['id']])]);
}
if ($action === 'avatar_item_delete') {
    if (!avi_is_creator($me)) fail('Only the item creator can delete avatar items.', 403);
    $in = read_body(); $id = (string)(int)($in['id'] ?? 0);
    avi_mutate(function (&$db) use ($id) { if (isset($db['items'][$id])) { unset($db['items'][$id]); $db['v'] = (int)($db['v'] ?? 1) + 1; } });
    out(['ok' => true]);
}
if ($action === 'avatar_equip') {               // vem som helst som är inloggad kan utrusta artiklar (som Roblox Avatar Editor)
    if (!$me) fail('Please log in first.', 401);
    $in = read_body();
    $ids = avi_existing_ids(is_array($in['ids'] ?? null) ? $in['ids'] : []);
    if (count($ids) > AVI_MAX_EQUIPPED) fail('Du kan som mest utrusta ' . AVI_MAX_EQUIPPED . ' artiklar.', 400);
    if (!acc_rate('equip:' . $meId, 30, 60)) fail('Slow down a little.', 429);
    acc_save_user($meId, ['equipped' => $ids]);
    out(['ok' => true, 'equipped' => $ids]);
}

// ===================== Team Create: actions =====================
if ($action === 'collab_sync') {                 // hjartat: en runda = skicka ops + presence, fa events + medlemmar + presence
    if (!$me) fail('Please log in first.', 401);
    $in = read_body(); $id = (string)($in['id'] ?? '');
    if (!valid_id($id)) fail('Ogiltigt id.');
    if (!acc_rate('collab:' . $id . ':' . $meId, 300, 60)) fail('Slow down a little.', 429);
    $g = read_game($id); if (!$g) fail('Spelet finns inte.', 404);
    gm_repair_owner($id, $g, $meId, $me ? (string)$me['username'] : '');   // legacy-spel: annars 403 "not a collaborator" => helt offline
    $d = collab_init($id, (int)($g['ownerId'] ?? 0));
    $role = gm_is_owner($g, $meId) ? 'owner' : collab_role_of($d, $meId);
    if (!$role) fail('You are not a collaborator on this game.', 403);
    $st = ['n' => 0, 'used' => [], 'ver' => is_array($d['ver'] ?? null) ? $d['ver'] : []];
    $changed = false;
    $mySid = is_array($in['pres'] ?? null) ? text($in['pres']['sid'] ?? '', 40) : '';   // session-id: samma konto i tva fonster ska inte hoppa over egna events i det andra fonstret
    $opsIn = is_array($in['ops'] ?? null) ? array_slice($in['ops'], 0, 200) : [];
    if ($opsIn && in_array($role, COLLAB_EDIT, true)) {
        $g2 = read_game($id);                                    // ladda auktoritativa kartan under arbetet
        $map = $g2['map'];
        foreach ($opsIn as $op) {
            if (!is_array($op)) continue;
            $st['n'] = 0;
            [$ok, $extra] = collab_apply_op($map, $op, $st);
            if ($ok) {
                $changed = true;
                $payload = $extra && is_array($extra) ? $extra : [];
                $kind2 = (string)$op['kind'];
                if ($kind2 === 'create') {
                    $j = json_encode($st['lastNode'] ?? null);
                    if ($j === false || strlen($j) > 60000) $payload = ['refetch' => true];   // for stor nod: hamta via get
                    else $payload['node'] = $st['lastNode'];
                    $payload['parent'] = $op['parent'] ?? 'workspace';
                }
                if ($kind2 === 'full') $payload = ['refetch' => true];
                if ($kind2 === 'rename') $payload['name'] = (string)($op['name'] ?? '');
                if ($kind2 === 'reparent') { $payload['parent'] = (int)($op['parent'] ?? 0); $payload['root'] = (string)($op['root'] ?? ''); }
                if ($kind2 === 'source') { $srcLen = strlen((string)($op['source'] ?? '')); if ($srcLen <= 8000) $payload['source'] = (string)$op['source']; else $payload['refetch'] = true; }
                collab_push_event($d, $kind2, $meId, $me['username'], $payload + ['id' => (int)($op['id'] ?? 0), 'key' => (string)($op['key'] ?? ''), 'value' => $kind2 === 'set' ? ($op['value'] ?? null) : null, 'sid' => $mySid]);
            } else {
                collab_push_event($d, 'operror', $meId, $me['username'], ['id' => (int)($op['id'] ?? 0), 'kind' => (string)($op['kind'] ?? ''), 'error' => (string)$extra]);
            }
        }
        if ($changed) {
            $g2['map'] = $map; $g2['updated'] = time();
            write_atomic(game_path($id), json_encode($g2, JSON_UNESCAPED_UNICODE));
            gm_index_mutate(function (&$games) use ($id, $g2) { if (isset($games[$id])) $games[$id]['updated'] = (int)$g2['updated']; });
            $d['ver'] = $st['ver'];
        }
    } elseif ($opsIn) {
        collab_push_event($d, 'denied', $meId, $me['username'], ['role' => $role]);
    }
    // presence: vem aer online och vad goer hen
    $pres = is_array($in['pres'] ?? null) ? $in['pres'] : [];
    $p = [
        't' => time(), 'u' => $meId, 'n' => (string)$me['username'], 'r' => $role, 'c' => collab_color($d, $meId), 'sid' => $mySid !== '' ? $mySid : (string)$meId,
        's' => text($pres['s'] ?? '', 32), 'sel' => [], 'cur' => null, 'pos' => null, 'dir' => null, 'open' => [],
    ];
    if (is_array($pres['sel'] ?? null)) { foreach (array_slice($pres['sel'], 0, 60) as $x) if (is_numeric($x)) $p['sel'][] = (int)$x; }
    if (is_array($pres['cur'] ?? null)) {
        $c = $pres['cur'];
        if (is_numeric($c['id'] ?? null)) $p['cur'] = ['id' => (int)$c['id'], 'l' => (int)num($c['l'] ?? 0, 0, 1e6, 0), 'c0' => (int)num($c['c0'] ?? 0, 0, 1e6, 0), 'c1' => (int)num($c['c1'] ?? 0, 0, 1e6, 0), 'a' => (int)num($c['a'] ?? -1, -1, 1e9, -1), 'b' => (int)num($c['b'] ?? -1, -1, 1e9, -1)];
    }
    if (is_array($pres['pos'] ?? null) && count($pres['pos']) === 3) $p['pos'] = array_map(fn($x) => (float)num($x, -5000, 5000, 0), array_values($pres['pos']));
    if (is_array($pres['dir'] ?? null) && count($pres['dir']) === 3) $p['dir'] = array_map(fn($x) => (float)num($x, -5000, 5000, 0), array_values($pres['dir']));
    if (is_array($pres['open'] ?? null)) { foreach (array_slice($pres['open'], 0, 12) as $x) if (is_numeric($x)) $p['open'][] = (int)$x; }
    if (!is_array($d['pres'])) $d['pres'] = [];
    $myKey = $mySid !== '' ? $mySid : (string)$meId;         // nyckla per SESSION (inte uid): samma konto i tva fonster = tva markorer, ingen skriver over den andra
    $d['pres'][$myKey] = $p;
    foreach ($d['pres'] as $u => $pp) if ($u !== $myKey && (time() - (int)($pp['t'] ?? 0)) > COLLAB_PRESENCE_TTL * 5) unset($d['pres'][$u]);
    collab_write($id, $d);
    // events sedan "since"
    $since = (int)($in['since'] ?? 0);
    $events = array_values(array_filter($d['log'], fn($e) => (int)($e['seq'] ?? 0) > $since));
    $presOut = [];
    $now = time();
    foreach (($d['pres'] ?? []) as $u => $pp) if ($now - (int)($pp['t'] ?? 0) <= COLLAB_PRESENCE_TTL) $presOut[$u] = $pp;
    out(['seq' => (int)$d['seq'], 'role' => $role, 'events' => $events, 'members' => $d['members'], 'presence' => $presOut]);
}
fail('Okänd åtgärd.', 404);
