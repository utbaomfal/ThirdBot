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
const AVI_SHAPES = ['box', 'cylinder', 'ball', 'wedge', 'fire', 'sparkle', 'smoke'];   // fire/sparkle/smoke = partikelemitters
const AVI_JOINTS = ['head', 'torso', 'armL', 'armR', 'legL', 'legR'];
const AVI_MAX_ITEMS = 500;
const AVI_MAX_EQUIPPED = 12;
const AVI_MAX_PARTS = 24;                   // max antal parts per artikel (Roblox: en Handle, här tillåts fler)

function avi_dirs() {
    if (!is_dir(AVI_DIR)) @mkdir(AVI_DIR, 0755, true);
    $ht = AVI_DIR . '/.htaccess';
    if (!is_file($ht)) @file_put_contents($ht, "Options -Indexes\n<IfModule mod_authz_core.c>\nRequire all denied\n</IfModule>\n<IfModule !mod_authz_core.c>\nDeny from all\n</IfModule>\n");
    return is_dir(AVI_DIR) && is_writable(AVI_DIR);
}
// Engångsreparation: artiklar sparade fore positions-klamp-fixen kan ha truncerats till y = 4
// (torsons overkant = nacken). Hattar/har med joint 'head' som ligger under huvudets topp lyfts sa
// att de vilar pa huvudet. Kopplas av med flaggan 'posfix' sa att det bara kors en gang.
function avi_repair_clamped($d) {
    if (!is_array($d) || !empty($d['posfix'])) return $d;
    $changed = false;
    foreach ($d['items'] as &$it) {
        if (($it['joint'] ?? '') !== 'head' || !in_array($it['cat'] ?? '', ['hat', 'hair'], true)) continue;
        $parts = isset($it['parts']) && is_array($it['parts']) && $it['parts'] ? $it['parts'] : [$it];
        $allClamped = true; $minY = INF;
        foreach ($parts as $p) {
            $y = (float)($p['pos'][1] ?? 0); $sy = (float)($p['size'][1] ?? 1);
            if (abs($y - 4.0) > 0.001) $allClamped = false;          // exakt klampgransen = sparad av gamla koden
            $minY = min($minY, $y - $sy / 2);
        }
        if (!$allClamped || $minY >= 5.05) continue;                 // redan pa/ovanfor huvudet
        $delta = round(5.15 - $minY, 3);
        foreach ($parts as &$p) $p['pos'][1] = round((float)($p['pos'][1] ?? 0) + $delta, 3);
        unset($p);
        if (isset($it['parts']) && is_array($it['parts'])) $it['parts'] = $parts;
        $it['pos'] = $parts[0]['pos']; $it['size'] = $parts[0]['size'];   // hall toppniva synkad (bakatkompatibelt)
        $changed = true;
    }
    unset($it);
    if ($changed) $d['v'] = (int)($d['v'] ?? 1) + 1;                 // browserna hamtar om katalogen
    $d['posfix'] = 1;
    return $d;
}
function avi_read($fresh = false) {
    static $cache = null;
    if ($fresh) $cache = null;
    if ($cache !== null) return $cache;
    $d = null;
    if (is_file(AVI_FILE)) {
        $d = json_decode((string)file_get_contents(AVI_FILE), true);
        if (!(is_array($d) && isset($d['items']))) $d = null;
    }
    if (!$d) return $cache = ['v' => 1, 'next' => AVI_FIRST_ID, 'items' => [], 'posfix' => 1];
    $fixed = avi_repair_clamped($d);
    if ($fixed !== $d && ($fh = fopen(AVI_FILE, 'c+'))) {   // persistera reparationen en gang (flock skyddar mot race)
        flock($fh, LOCK_EX);
        $cur = json_decode((string)stream_get_contents($fh), true);
        if (!is_array($cur) || !isset($cur['items'])) $cur = null;
        $out = avi_repair_clamped($cur ?: $fixed);
        ftruncate($fh, 0); rewind($fh); fwrite($fh, json_encode($out, JSON_UNESCAPED_UNICODE)); fflush($fh);
        flock($fh, LOCK_UN); fclose($fh);
        $fixed = $out;
    }
    return $cache = $fixed;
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
// Sanerar en part (form + färg + transform). Position/rotation är lokalt i den valda ledens system.
function avi_clean_part($p) {
    if (!is_array($p)) return null;
    $shape = in_array($p['shape'] ?? '', AVI_SHAPES, true) ? $p['shape'] : 'box';
    $color = (is_string($p['color'] ?? '') && preg_match('/^#[0-9a-fA-F]{6}$/', $p['color'])) ? strtolower($p['color']) : '#ffffff';
    return [
        'shape' => $shape, 'color' => $color,
        'joint' => in_array($p['joint'] ?? '', AVI_JOINTS, true) ? $p['joint'] : '',   // per-part attach: tom = artikelns joint (klader kan spanna over flera kroppsdelar)
        'pos'  => avi_vec3($p['pos'] ?? null, -10, 12, [0, 0, 0]),   // huvudets topp ligger pa y ~5.1: utrymme for hattar/har ovanfor huvudet
        'rot'  => avi_vec3($p['rot'] ?? null, -180, 180, [0, 0, 0]),
        'size' => avi_vec3($p['size'] ?? null, 0.05, 6, [1, 1, 1]),
    ];
}
// Sanerar en artikel från webbläsaren. En artikel = en eller flera parts (som ett Roblox-accessory av Model+Parts).
// Gamla enpartsartiklar (shape/color/pos/rot/size på toppnivå) konverteras automatiskt.
function avi_clean($in) {
    if (!is_array($in)) return null;
    $name = isset($in['name']) && is_string($in['name']) ? trim(preg_replace('/[\x00-\x1f<>]/u', '', $in['name'])) : '';
    $name = mb_substr($name, 0, 40);
    if ($name === '') return null;
    $cat = in_array($in['cat'] ?? '', AVI_CATS, true) ? $in['cat'] : 'accessory';
    $joint = in_array($in['joint'] ?? '', AVI_JOINTS, true) ? $in['joint'] : 'torso';
    $parts = [];
    if (isset($in['parts']) && is_array($in['parts'])) {
        foreach (array_slice($in['parts'], 0, AVI_MAX_PARTS) as $pp) { $c = avi_clean_part($pp); if ($c) $parts[] = $c; }
    }
    if (!$parts) { $c = avi_clean_part($in); if (!$c) return null; $parts[] = $c; }   // bakåtkompatibilitet
    $first = $parts[0];
    // Bild (texture) på kläder: data-URL (png/jpeg/webp), max ~150 kB. Tom sträng = ingen bild.
    $img = isset($in['img']) && is_string($in['img']) ? $in['img'] : '';
    if (!(strpos($img, 'data:image/png;base64,') === 0 || strpos($img, 'data:image/jpeg;base64,') === 0 || strpos($img, 'data:image/webp;base64,') === 0) || strlen($img) > 150000) $img = '';
    return [
        'name' => $name, 'cat' => $cat, 'joint' => $joint, 'parts' => $parts, 'img' => $img,
        'shape' => $first['shape'], 'color' => $first['color'],            // toppnivå = första part (bakåtkompatibelt)
        'pos' => $first['pos'], 'rot' => $first['rot'], 'size' => $first['size'],
    ];
}
function avi_public($it) {
    return ['id' => (int)$it['id'], 'name' => $it['name'], 'cat' => $it['cat'],
        'joint' => $it['joint'], 'parts' => $it['parts'] ?? [], 'img' => (string)($it['img'] ?? ''),
        'shape' => $it['shape'], 'color' => $it['color'], 'pos' => $it['pos'], 'rot' => $it['rot'], 'size' => $it['size'],
        'creator' => (int)$it['creator']];
}
// Giltiga, existerande artikel-id:n ur en lista från webbläsaren (t.ex. eq i nätpaketet / utrustningen).
function avi_existing_ids($ids) {
    $items = avi_read()['items']; $out = [];
    if (is_array($ids)) foreach ($ids as $id) { $k = (string)(int)$id; if (isset($items[$k])) $out[] = (int)$k; }
    return array_values(array_unique($out));
}
