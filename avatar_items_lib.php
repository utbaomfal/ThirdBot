<?php
// Avatar-artiklar (katalogen för t-shirts, hattar, hår, glasögon, accessoarer ...).
//   avatar_items/avatar_items.json   { v, next, items: { "<itemId>": { id, name, cat, shape, color, joint, pos, rot, size, creator, created, updated } } }
// Artikel-id:n är numeriska (10 siffror, från 1000000001) såsom UserId och spel-id.
// En artikel är en primitiv form (box/cylinder/ball/wedge) + färg, fästad vid en riggled
// med skapardefinierad position/rotation/storlek – renderas identiskt på alla klienter
// utan någon asset-nedladdning (katalogen är bara några kB, cachas i webbläsaren).

const AVI_DIR  = __DIR__ . '/avatar_items';
const AVI_FILE = AVI_DIR . '/avatar_items.json';
const AVI_FIRST_ID = 1000000001;
const AVI_CREATOR_ID = 1000000001;          // bara den här användaren får skapa/publicera artiklar
const AVI_CATS   = ['tshirt', 'shirt', 'pants', 'hat', 'hair', 'glasses', 'accessory'];
const AVI_SHAPES = ['box', 'cylinder', 'ball', 'wedge'];
const AVI_JOINTS = ['head', 'torso', 'armL', 'armR', 'legL', 'legR'];
const AVI_MAX_ITEMS = 500;
const AVI_MAX_EQUIPPED = 12;

function avi_dirs() {
    if (!is_dir(AVI_DIR)) @mkdir(AVI_DIR, 0755, true);
    $ht = AVI_DIR . '/.htaccess';
    if (!is_file($ht)) @file_put_contents($ht, "Options -Indexes\n<IfModule mod_authz_core.c>\nRequire all denied\n</IfModule>\n<IfModule !mod_authz_core.c>\nDeny from all\n</IfModule>\n");
    return is_dir(AVI_DIR) && is_writable(AVI_DIR);
}
function avi_read($fresh = false) {
    static $cache = null;
    if ($fresh) $cache = null;
    if ($cache !== null) return $cache;
    if (is_file(AVI_FILE)) {
        $d = json_decode((string)file_get_contents(AVI_FILE), true);
        if (is_array($d) && isset($d['items'])) return $cache = $d;
    }
    return $cache = ['v' => 1, 'next' => AVI_FIRST_ID, 'items' => []];
}
function avi_mutate($fn) {
    avi_dirs();
    $fh = fopen(AVI_FILE, 'c+'); if (!$fh) return null;
    flock($fh, LOCK_EX);
    $txt = stream_get_contents($fh); $d = $txt ? json_decode($txt, true) : null;
    if (!is_array($d) || !isset($d['items'])) $d = ['v' => 1, 'next' => AVI_FIRST_ID, 'items' => []];
    if (!isset($d['next']) || $d['next'] < AVI_FIRST_ID) $d['next'] = AVI_FIRST_ID;
    if (!isset($d['v'])) $d['v'] = 1;
    $r = $fn($d);
    if ($r !== false) { ftruncate($fh, 0); rewind($fh); fwrite($fh, json_encode($d, JSON_UNESCAPED_UNICODE)); fflush($fh); }
    flock($fh, LOCK_UN); fclose($fh); avi_read(true);
    return $r === false ? null : $r;
}
function avi_is_creator($me) { return $me && (int)$me['id'] === AVI_CREATOR_ID; }

function avi_vec3($v, $lo, $hi, $d) {
    if (!is_array($v)) return $d;
    $o = [];
    for ($i = 0; $i < 3; $i++) {
        $x = isset($v[$i]) && is_numeric($v[$i]) ? (float)$v[$i] : $d[$i];
        if (!is_finite($x)) $x = $d[$i];
        $o[] = round(max($lo, min($hi, $x)), 3);
    }
    return $o;
}
// Sanerar en artikel från webbläsaren. Returnerar fältlistan (utan id) eller null.
function avi_clean($in) {
    if (!is_array($in)) return null;
    $name = isset($in['name']) && is_string($in['name']) ? trim(preg_replace('/[\x00-\x1f<>]/u', '', $in['name'])) : '';
    $name = mb_substr($name, 0, 40);
    if ($name === '') return null;
    $cat = in_array($in['cat'] ?? '', AVI_CATS, true) ? $in['cat'] : 'accessory';
    $shape = in_array($in['shape'] ?? '', AVI_SHAPES, true) ? $in['shape'] : 'box';
    $color = (is_string($in['color'] ?? '') && preg_match('/^#[0-9a-fA-F]{6}$/', $in['color'])) ? strtolower($in['color']) : '#ffffff';
    $joint = in_array($in['joint'] ?? '', AVI_JOINTS, true) ? $in['joint'] : 'torso';
    return [
        'name' => $name, 'cat' => $cat, 'shape' => $shape, 'color' => $color, 'joint' => $joint,
        'pos'  => avi_vec3($in['pos'] ?? null, -4, 4, [0, 0, 0]),
        'rot'  => avi_vec3($in['rot'] ?? null, -180, 180, [0, 0, 0]),
        'size' => avi_vec3($in['size'] ?? null, 0.05, 6, [1, 1, 1]),
    ];
}
function avi_public($it) {
    return ['id' => (int)$it['id'], 'name' => $it['name'], 'cat' => $it['cat'], 'shape' => $it['shape'], 'color' => $it['color'],
        'joint' => $it['joint'], 'pos' => $it['pos'], 'rot' => $it['rot'], 'size' => $it['size'], 'creator' => (int)$it['creator']];
}
// Giltiga, existerande artikel-id:n ur en lista från webbläsaren (t.ex. eq i nätpaketet / utrustningen).
function avi_existing_ids($ids) {
    $items = avi_read()['items']; $out = [];
    if (is_array($ids)) foreach ($ids as $id) { $k = (string)(int)$id; if (isset($items[$k])) $out[] = (int)$k; }
    return array_values(array_unique($out));
}
