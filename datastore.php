<?php
// DataStore-backend. Varje DataStore blir EN fil:  datastores/<spel-id>/<namn>.json
//   POST datastore.php?g=<spel-id>   { op, store, scope?, key?, value?, rev?, delta?, prefix? }
//   op: open | get | set | inc | remove | list
// Spel-id: sandbox | draft (Studio-testkörning) | 8 hex-tecken (publicerat spel). Varje spel har egna datastores.
// OBS: all "server"-kod körs i spelarens webbläsare (ingen riktig spelserver), så den som kan öppna spelet kan också anropa den här filen.
// Spara därför inget hemligt här. Gränser nedan skyddar bara mot att disken fylls.
const DS_DIR = __DIR__ . '/datastores';
const DS_MAX_VALUE = 65536;      // byte per värde (JSON)
const DS_MAX_KEYS = 1000;        // nycklar per datastore
const DS_MAX_STORES = 50;        // datastores per spel
const DS_MAX_BODY = 140000;

header('Cache-Control: no-store');
header('Content-Type: application/json; charset=utf-8');
function out($d, $code = 200) { http_response_code($code); echo json_encode($d, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRESERVE_ZERO_FRACTION); exit; }
function fail($m, $code = 400) { out(['error' => $m], $code); }

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') fail('POST only', 405);
$origin = $_SERVER['HTTP_ORIGIN'] ?? '';
if ($origin !== '' && parse_url($origin, PHP_URL_HOST) !== ($_SERVER['HTTP_HOST'] ? preg_replace('/:\d+$/', '', $_SERVER['HTTP_HOST']) : '')) fail('Cross-site requests are not allowed', 403);

$g = (string)($_GET['g'] ?? '');
if ($g !== 'sandbox' && $g !== 'draft' && !preg_match('/^[a-f0-9]{8}$/', $g) && !preg_match('/^[0-9]{10}$/', $g)) fail('Bad game id');
if ($g !== 'sandbox' && $g !== 'draft') {
    require_once __DIR__ . '/games_lib.php';
    if (!is_file(__DIR__ . '/games/' . $g . '.json')) fail('Game does not exist', 404);
    if (!gm_meta($g)['settings']['enableApi']) fail('Studio access to API services is not enabled for this game. Open Game Settings ▸ Security, turn on "Enable Studio Access to API Services" and publish.', 403);
}

$raw = file_get_contents('php://input', false, null, 0, DS_MAX_BODY + 1);
if ($raw === false || strlen($raw) > DS_MAX_BODY) fail('Request too large', 413);
$in = json_decode($raw, true);
if (!is_array($in)) fail('Bad JSON');

$op = (string)($in['op'] ?? '');
$store = (string)($in['store'] ?? '');
$scope = (string)($in['scope'] ?? 'global'); if ($scope === '') $scope = 'global';
if ($store === '' || mb_strlen($store) > 50) fail('DataStore name must be 1–50 characters');
if (mb_strlen($scope) > 50) fail('DataStore scope must be at most 50 characters');
$key = isset($in['key']) ? (string)$in['key'] : '';
if (in_array($op, ['get', 'set', 'inc', 'remove'], true) && ($key === '' || mb_strlen($key) > 50)) fail('Key name must be 1–50 characters (Roblox limit)');

// filnamn: läsbart men säkert; om något tecken byts ut läggs en kort hash till så att olika namn aldrig delar fil
function safe($s) { return preg_replace('/[^A-Za-z0-9_-]/', '_', $s); }
$fname = safe($store) . ($scope !== 'global' ? '__' . safe($scope) : '');
if (safe($store) !== $store || ($scope !== 'global' && safe($scope) !== $scope)) $fname .= '-' . substr(md5($store . "\0" . $scope), 0, 6);
$dir = DS_DIR . '/' . $g;
if (!is_dir($dir)) {
    if (!is_dir(DS_DIR)) { @mkdir(DS_DIR, 0755, true); @file_put_contents(DS_DIR . '/.htaccess', "Options -Indexes\n<IfModule mod_authz_core.c>\nRequire all denied\n</IfModule>\n<IfModule !mod_authz_core.c>\nDeny from all\n</IfModule>\n"); }
    @mkdir($dir, 0755, true);
}
if (!is_dir($dir) || !is_writable($dir)) fail('The server cannot write to datastores/. Create the folder and give it write permission (chmod 755/775).', 500);
$file = $dir . '/' . $fname . '.json';
if (!is_file($file)) {
    $existing = glob($dir . '/*.json') ?: [];
    if (count($existing) >= DS_MAX_STORES) fail('Too many DataStores in this game (max ' . DS_MAX_STORES . ')', 429);
}

$fh = fopen($file, 'c+');
if (!$fh) fail('Could not open the DataStore file', 500);
flock($fh, LOCK_EX);
$txt = stream_get_contents($fh);
$db = $txt !== '' && $txt !== false ? json_decode($txt, true) : null;
if (!is_array($db) || !isset($db['keys']) || !is_array($db['keys'])) $db = ['name' => $store, 'scope' => $scope, 'created' => time(), 'updated' => time(), 'keys' => new stdClass()];
$keys = (array)$db['keys'];
$dirty = false; $res = ['ok' => true];

switch ($op) {
    case 'open': $dirty = true; break;      // skapar filen direkt när GetDataStore() anropas
    case 'get': {
        $e = $keys[$key] ?? null;
        $res['value'] = $e['v'] ?? null; $res['rev'] = $e['rev'] ?? 0; break;
    }
    case 'set': {
        if (!array_key_exists('value', $in) || $in['value'] === null) fail('Cannot store nil – use RemoveAsync');
        if (strlen(json_encode($in['value'])) > DS_MAX_VALUE) fail('Value is too large (max ' . DS_MAX_VALUE . ' bytes)', 413);
        $e = $keys[$key] ?? null;
        if (isset($in['rev']) && (int)$in['rev'] !== (int)($e['rev'] ?? 0)) { $res = ['ok' => true, 'conflict' => true, 'value' => $e['v'] ?? null, 'rev' => $e['rev'] ?? 0]; break; }
        if ($e === null && count($keys) >= DS_MAX_KEYS) fail('This DataStore has too many keys (max ' . DS_MAX_KEYS . ')', 429);
        $rev = (int)($e['rev'] ?? 0) + 1;
        $keys[$key] = ['v' => $in['value'], 'rev' => $rev, 't' => time()];
        $res['value'] = $in['value']; $res['rev'] = $rev; $dirty = true; break;
    }
    case 'inc': {
        $d = $in['delta'] ?? 1; if (!is_int($d) && !is_float($d)) fail('Increment must be a number');
        $e = $keys[$key] ?? null; $old = $e['v'] ?? 0;
        if (!is_int($old) && !is_float($old)) fail('Cannot increment a non-number value');
        if ($e === null && count($keys) >= DS_MAX_KEYS) fail('This DataStore has too many keys (max ' . DS_MAX_KEYS . ')', 429);
        $new = $old + $d; $rev = (int)($e['rev'] ?? 0) + 1;
        $keys[$key] = ['v' => $new, 'rev' => $rev, 't' => time()];
        $res['value'] = $new; $res['rev'] = $rev; $dirty = true; break;
    }
    case 'remove': {
        $e = $keys[$key] ?? null; $res['value'] = $e['v'] ?? null;
        if ($e !== null) { unset($keys[$key]); $dirty = true; } break;
    }
    case 'list': {
        $prefix = (string)($in['prefix'] ?? ''); $after = (string)($in['after'] ?? ''); $limit = max(1, min(100, (int)($in['limit'] ?? 50)));
        $names = array_map('strval', array_keys($keys)); sort($names, SORT_STRING);
        $names = array_values(array_filter($names, fn($k) => ($prefix === '' || strpos($k, $prefix) === 0) && ($after === '' || strcmp($k, $after) > 0)));
        $res['keys'] = array_slice($names, 0, $limit); $res['more'] = count($names) > $limit; break;
    }
    default: flock($fh, LOCK_UN); fclose($fh); fail('Unknown operation');
}
if ($dirty) {
    $db['updated'] = time(); $db['name'] = $store; $db['scope'] = $scope; $db['keys'] = count($keys) ? $keys : new stdClass();
    $json = json_encode($db, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRESERVE_ZERO_FRACTION | JSON_PRETTY_PRINT);
    ftruncate($fh, 0); rewind($fh); fwrite($fh, $json); fflush($fh);
}
flock($fh, LOCK_UN); fclose($fh);
out($res);
