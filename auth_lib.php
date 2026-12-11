<?php
// Konton (sign up / log in). Ingen databas – EN fil för alla konton:
//   accounts/accounts.json   { next, users: { "<userId>": { id, username, display, hash, created, lastActive, games:[spel-id], following:[userId], followers } } }
//   accounts/sessions/       PHP-sessioner (cookie "vsid", httponly)
//   accounts/rate/           räknare för hastighetsbegränsning
// Lösenord sparas bara som bcrypt-hash (password_hash). Mappen skyddas med .htaccess.
// Skrivningar (signup, spel publicerat, follow, namnbyte, "senast aktiv" max var 10:e minut) låser filen kort; läsningar är gratis.

const ACC_DIR = __DIR__ . '/accounts';
const ACC_FIRST_ID = 1000000001;      // första kontots UserId
const ACC_SESSION_DAYS = 30;

function acc_ensure_dirs() {
    foreach (['', '/sessions', '/rate'] as $d) { if (!is_dir(ACC_DIR . $d)) @mkdir(ACC_DIR . $d, 0755, true); }
    $ht = ACC_DIR . '/.htaccess';
    if (!is_file($ht)) @file_put_contents($ht, "Options -Indexes\n<IfModule mod_authz_core.c>\nRequire all denied\n</IfModule>\n<IfModule !mod_authz_core.c>\nDeny from all\n</IfModule>\n");
    return is_dir(ACC_DIR) && is_writable(ACC_DIR);
}
function acc_session_start() {
    if (session_status() === PHP_SESSION_ACTIVE) return;
    acc_ensure_dirs();
    session_name('vsid');
    @session_save_path(ACC_DIR . '/sessions');
    @ini_set('session.gc_maxlifetime', (string)(ACC_SESSION_DAYS * 86400));
    @ini_set('session.gc_probability', '1'); @ini_set('session.gc_divisor', '100');
    @ini_set('session.use_strict_mode', '1'); @ini_set('session.use_only_cookies', '1');
    session_set_cookie_params(['lifetime' => ACC_SESSION_DAYS * 86400, 'path' => '/', 'httponly' => true, 'samesite' => 'Lax', 'secure' => !empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off']);
    @session_start();
}

// ---------- kontoregistret (en fil) ----------
const ACC_FILE = ACC_DIR . '/accounts.json';
function acc_migrate_old() {            // från v18 (en fil per konto) till en enda fil
    $db = ['v' => 1, 'next' => ACC_FIRST_ID, 'users' => []];
    foreach (glob(ACC_DIR . '/users/*.json') ?: [] as $f) {
        $u = json_decode((string)file_get_contents($f), true);
        if (!is_array($u) || !isset($u['id'], $u['username'], $u['hash'])) continue;
        $db['users'][(string)$u['id']] = ['id' => (int)$u['id'], 'username' => $u['username'], 'display' => $u['username'], 'hash' => $u['hash'], 'created' => (int)($u['created'] ?? time()), 'lastActive' => (int)($u['lastLogin'] ?? time()), 'games' => [], 'following' => [], 'followers' => 0];
        $db['next'] = max($db['next'], (int)$u['id'] + 1);
    }
    return $db;
}
function acc_read($fresh = false) {
    static $cache = null;
    if ($fresh) $cache = null;
    if ($cache !== null) return $cache;
    acc_ensure_dirs();
    if (!is_file(ACC_FILE)) { $cache = acc_migrate_old(); return $cache; }
    $db = json_decode((string)file_get_contents(ACC_FILE), true);
    if (!is_array($db) || !isset($db['users'])) $db = ['v' => 1, 'next' => ACC_FIRST_ID, 'users' => []];
    return $cache = $db;
}
// Läs-ändra-skriv under lås. $fn tar $db (by ref) och returnerar valfritt resultat.
function acc_mutate($fn) {
    acc_ensure_dirs();
    $fh = fopen(ACC_FILE, 'c+'); if (!$fh) return null;
    flock($fh, LOCK_EX);
    $txt = stream_get_contents($fh); $db = $txt !== '' && $txt !== false ? json_decode($txt, true) : null;
    if (!is_array($db) || !isset($db['users'])) $db = acc_migrate_old();
    if (!isset($db['next']) || $db['next'] < ACC_FIRST_ID) $db['next'] = ACC_FIRST_ID;
    $res = $fn($db);
    if ($res !== false) { ftruncate($fh, 0); rewind($fh); fwrite($fh, json_encode($db, JSON_UNESCAPED_UNICODE)); fflush($fh); }
    flock($fh, LOCK_UN); fclose($fh); acc_read(true);
    return $res === false ? null : $res;
}
function acc_load($id) { $db = acc_read(); $u = $db['users'][(string)(int)$id] ?? null; return is_array($u) ? $u : null; }
function acc_find_by_name($name) {
    if (!is_string($name) || !preg_match('/^[A-Za-z0-9_]{3,20}$/', $name)) return null;
    $l = strtolower($name);
    foreach (acc_read()['users'] as $u) if (strtolower($u['username']) === $l) return $u;
    return null;
}
function acc_public($u) { return ['id' => (int)$u['id'], 'username' => $u['username'], 'display' => $u['display'] ?? $u['username']]; }
// Inloggad användare eller null. Släpper sessionslåset direkt. Uppdaterar "senast aktiv" högst var 10:e minut.
function auth_user() {
    acc_session_start();
    $id = (int)($_SESSION['uid'] ?? 0);
    session_write_close();
    if ($id <= 0) return null;
    $u = acc_load($id);
    if (!$u) return null;
    if (time() - (int)($u['lastActive'] ?? 0) > 600) acc_mutate(function (&$db) use ($id) { if (isset($db['users'][(string)$id])) $db['users'][(string)$id]['lastActive'] = time(); });
    return acc_public($u);
}
function acc_login_session($id) {
    acc_session_start();
    session_regenerate_id(true);
    $_SESSION['uid'] = (int)$id; $_SESSION['t'] = time();
    session_write_close();
}
function acc_logout() {
    acc_session_start();
    $_SESSION = [];
    if (ini_get('session.use_cookies')) { $p = session_get_cookie_params(); setcookie(session_name(), '', time() - 3600, $p['path'], $p['domain'] ?? '', $p['secure'], true); }
    @session_destroy();
}
function acc_ip() { return $_SERVER['REMOTE_ADDR'] ?? '0'; }
// Hastighetsbegränsning: true om ok, false om gränsen nåtts. $hit=false bara läser.
function acc_rate($key, $limit, $window, $hit = true) {
    acc_ensure_dirs();
    $f = ACC_DIR . '/rate/' . md5($key) . '.json';
    $fh = @fopen($f, 'c+'); if (!$fh) return true;
    flock($fh, LOCK_EX);
    $d = json_decode((string)stream_get_contents($fh), true); if (!is_array($d)) $d = [];
    $now = time(); $d = array_values(array_filter($d, fn($t) => $t > $now - $window));
    $ok = count($d) < $limit;
    if ($hit) { $d[] = $now; ftruncate($fh, 0); rewind($fh); fwrite($fh, json_encode($d)); }
    flock($fh, LOCK_UN); fclose($fh);
    return $ok;
}
function acc_rate_clear($key) { @unlink(ACC_DIR . '/rate/' . md5($key) . '.json'); }

// ---------- regler (samma som Roblox) ----------
function acc_check_username($u) {
    if (!is_string($u) || $u === '') return 'Please enter a username.';
    if (strlen($u) < 3 || strlen($u) > 20) return 'Usernames can be 3 to 20 characters long.';
    if (!preg_match('/^[A-Za-z0-9_]+$/', $u)) return 'Usernames can contain letters (a-z), numbers (0-9), and one underscore (_).';
    if (substr_count($u, '_') > 1) return 'Usernames can have at most one underscore (_).';
    if ($u[0] === '_' || substr($u, -1) === '_') return 'Usernames cannot start or end with an underscore (_).';
    if (ctype_digit($u)) return 'Usernames cannot be only numbers.';
    return null;
}
function acc_check_password($p, $u) {
    if (!is_string($p) || $p === '') return 'Please enter a password.';
    if (strlen($p) < 8) return 'Password must be at least 8 characters long.';
    if (strlen($p) > 200) return 'Password is too long.';
    if ($u !== '' && stripos($p, $u) !== false) return 'Password cannot contain your username.';
    if (preg_match('/^(.)\1+$/', $p)) return 'Password is too simple. Try a mix of letters and numbers.';
    if (in_array(strtolower($p), ['password', 'password1', '12345678', '123456789', '1234567890', 'qwertyui', 'qwerty123', 'iloveyou', 'abc12345', 'password123'], true)) return 'This password is too common. Please choose another one.';
    return null;
}
function acc_check_birthday($m, $d, $y) {
    $m = (int)$m; $d = (int)$d; $y = (int)$y;
    if (!$m || !$d || !$y || !checkdate($m, $d, $y) || $y < 1900) return 'Please enter a valid birthday.';
    if (mktime(0, 0, 0, $m, $d, $y) > time()) return 'Please enter a valid birthday.';
    return null;
}

// Skapar kontot. Returnerar [id, null] eller [null, felmeddelande].
function acc_create($username, $password) {
    $hash = password_hash($password, PASSWORD_DEFAULT);
    $res = acc_mutate(function (&$db) use ($username, $hash) {
        $l = strtolower($username);
        foreach ($db['users'] as $u) if (strtolower($u['username']) === $l) return ['err' => 'Username is already in use.'];
        $id = (int)$db['next']++;
        $db['users'][(string)$id] = ['id' => $id, 'username' => $username, 'display' => $username, 'hash' => $hash, 'created' => time(), 'lastActive' => time(), 'games' => [], 'following' => [], 'followers' => 0];
        return ['id' => $id];
    });
    if (!$res) return [null, 'The server could not save the account.'];
    return isset($res['err']) ? [null, $res['err']] : [$res['id'], null];
}
function acc_save_user($id, $fields) {        // uppdatera valda fält på ett konto
    return acc_mutate(function (&$db) use ($id, $fields) { $k = (string)(int)$id; if (!isset($db['users'][$k])) return false; foreach ($fields as $f => $v) $db['users'][$k][$f] = $v; return true; });
}
function acc_add_game($uid, $gid) {
    acc_mutate(function (&$db) use ($uid, $gid) { $k = (string)(int)$uid; if (!isset($db['users'][$k])) return false; if (in_array($gid, $db['users'][$k]['games'] ?? [], true)) return false; $db['users'][$k]['games'][] = $gid; return true; });
}
function acc_remove_game($uid, $gid) {
    acc_mutate(function (&$db) use ($uid, $gid) { $k = (string)(int)$uid; if (!isset($db['users'][$k])) return false; $db['users'][$k]['games'] = array_values(array_diff($db['users'][$k]['games'] ?? [], [$gid])); return true; });
}
function acc_follow($uid, $target, $on) {
    return acc_mutate(function (&$db) use ($uid, $target, $on) {
        $a = (string)(int)$uid; $b = (string)(int)$target;
        if ($a === $b || !isset($db['users'][$a], $db['users'][$b])) return false;
        if (in_array((int)$target, $db['users'][$a]['blocked'] ?? [], true) || in_array((int)$uid, $db['users'][$b]['blocked'] ?? [], true)) return false;
        $f = $db['users'][$a]['following'] ?? []; $has = in_array((int)$target, $f, true);
        if ($on && !$has) { if (count($f) >= 1000) return false; $f[] = (int)$target; $db['users'][$b]['followers'] = (int)($db['users'][$b]['followers'] ?? 0) + 1; }
        elseif (!$on && $has) { $f = array_values(array_diff($f, [(int)$target])); $db['users'][$b]['followers'] = max(0, (int)($db['users'][$b]['followers'] ?? 1) - 1); }
        else return false;
        $db['users'][$a]['following'] = $f; return true;
    });
}
// Profilens siffror
function acc_counts($u) {
    return ['friends' => count($u['friends'] ?? []), 'followers' => (int)($u['followers'] ?? 0), 'following' => count($u['following'] ?? [])];
}
function acc_age($u) {          // ålder i år från födelsedatum (null = okänd, t.ex. konton från före åldersfältet)
    $b = $u['birth'] ?? null; if (!is_string($b) || !preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', $b, $m)) return null;
    $age = (int)date('Y') - (int)$m[1]; if ((int)date('md') < (int)($m[2] . $m[3])) $age--; return max(0, $age);
}
function acc_check_display($d) {
    if (!is_string($d)) return 'Please enter a nickname.';
    $d = trim($d); $len = mb_strlen($d);
    if ($len < 3 || $len > 20) return 'Nicknames can be 3 to 20 characters long.';
    if (preg_match('/[\x00-\x1F<>&"\\\\]/u', $d)) return 'That nickname contains characters that are not allowed.';
    return null;
}
function acc_same_origin() {
    $o = $_SERVER['HTTP_ORIGIN'] ?? ''; if ($o === '') return true;
    return parse_url($o, PHP_URL_HOST) === preg_replace('/:\d+$/', '', (string)($_SERVER['HTTP_HOST'] ?? ''));
}
function acc_safe_next($n) {                 // bara relativa adresser på den här sidan
    $n = (string)$n;
    return ($n !== '' && preg_match('~^[A-Za-z0-9_./?=&%-]{1,200}$~', $n) && strpos($n, '//') === false && $n[0] !== '/' && strpos($n, '..') === false) ? $n : './';
}


// ---------- vänner, förfrågningar, blockering (allt i accounts.json) ----------
// users[id]: friends:[id], reqIn:[id] (förfrågningar till mig), reqOut:[id] (mina skickade), blocked:[id]
function acc_rel_state($me, $otherId) {          // $me = kontopost
    $o = (int)$otherId; if ($o === (int)$me['id']) return 'self';
    if (in_array($o, $me['blocked'] ?? [], true)) return 'blocked';
    if (in_array($o, $me['friends'] ?? [], true)) return 'friend';
    if (in_array($o, $me['reqOut'] ?? [], true)) return 'out';
    if (in_array($o, $me['reqIn'] ?? [], true)) return 'in';
    $other = acc_load($o); if ($other && in_array((int)$me['id'], $other['blocked'] ?? [], true)) return 'blockedby';
    return 'none';
}
function acc_friend_op($meId, $op, $otherId, &$err) {
    $err = null;
    $r = acc_mutate(function (&$db) use ($meId, $op, $otherId, &$err) {
        $a = (string)(int)$meId; $b = (string)(int)$otherId;
        if ($a === $b) { $err = "You can't do that to yourself."; return false; }
        if (!isset($db['users'][$a], $db['users'][$b])) { $err = 'That user does not exist.'; return false; }
        $A = &$db['users'][$a]; $B = &$db['users'][$b]; $ai = (int)$meId; $bi = (int)$otherId;
        foreach (['friends', 'reqIn', 'reqOut', 'blocked'] as $k) { $A[$k] = $A[$k] ?? []; $B[$k] = $B[$k] ?? []; }
        $rm = fn(&$list, $v) => $list = array_values(array_diff($list, [$v]));
        if ($op === 'request') {
            if (in_array($bi, $A['blocked'], true)) { $err = 'Unblock this user first.'; return false; }
            if (in_array($ai, $B['blocked'], true)) { $err = "You can't send a friend request to this user."; return false; }
            if (in_array($bi, $A['friends'], true)) { $err = 'You are already friends.'; return false; }
            if (in_array($bi, $A['reqOut'], true)) { $err = 'Friend request already sent.'; return false; }
            if (in_array($bi, $A['reqIn'], true)) { $rm($A['reqIn'], $bi); $rm($B['reqOut'], $ai); $A['friends'][] = $bi; $B['friends'][] = $ai; return true; }   // ni bad varandra -> vänner direkt
            if (count($A['friends']) >= 200) { $err = 'You have reached the friend limit (200).'; return false; }
            if (count($A['reqOut']) >= 50 || count($B['reqIn']) >= 100) { $err = 'Too many pending friend requests.'; return false; }
            $A['reqOut'][] = $bi; $B['reqIn'][] = $ai; return true;
        }
        if ($op === 'accept') {
            if (!in_array($bi, $A['reqIn'], true)) { $err = 'There is no friend request from this user.'; return false; }
            if (count($A['friends']) >= 200 || count($B['friends']) >= 200) { $err = 'Friend limit reached.'; return false; }
            $rm($A['reqIn'], $bi); $rm($B['reqOut'], $ai); $A['friends'][] = $bi; $B['friends'][] = $ai; return true;
        }
        if ($op === 'decline') { $rm($A['reqIn'], $bi); $rm($B['reqOut'], $ai); return true; }
        if ($op === 'cancel') { $rm($A['reqOut'], $bi); $rm($B['reqIn'], $ai); return true; }
        if ($op === 'unfriend') { $rm($A['friends'], $bi); $rm($B['friends'], $ai); return true; }
        if ($op === 'block') {
            if (in_array($bi, $A['blocked'], true)) return false;
            if (count($A['blocked']) >= 500) { $err = 'Block list is full.'; return false; }
            $A['blocked'][] = $bi;
            foreach (['friends', 'reqIn', 'reqOut'] as $k) { $rm($A[$k], $bi); }
            foreach (['friends', 'reqIn', 'reqOut'] as $k) { $rm($B[$k], $ai); }
            // följ-relationer tas bort åt båda håll (och räknarna justeras)
            if (in_array($bi, $A['following'] ?? [], true)) { $rm($A['following'], $bi); $B['followers'] = max(0, (int)($B['followers'] ?? 1) - 1); }
            if (in_array($ai, $B['following'] ?? [], true)) { $rm($B['following'], $ai); $A['followers'] = max(0, (int)($A['followers'] ?? 1) - 1); }
            return true;
        }
        if ($op === 'unblock') { if (!in_array($bi, $A['blocked'], true)) return false; $rm($A['blocked'], $bi); return true; }
        $err = 'Unknown action.'; return false;
    });
    return $r === true;
}

// ---------- närvaro (online / i spel). Små filer per användare så att accounts.json inte skrivs om hela tiden ----------
const PRES_ONLINE_SECS = 150;
function pres_dir() { $d = ACC_DIR . '/presence'; if (!is_dir($d)) @mkdir($d, 0755, true); return $d; }
function pres_set($id, $game) {
    $f = pres_dir() . '/' . (int)$id . '.json';
    @file_put_contents($f, json_encode(['t' => time(), 'game' => $game]), LOCK_EX);
}
function pres_get($id) {
    $f = ACC_DIR . '/presence/' . (int)$id . '.json'; if (!is_file($f)) return ['status' => 'offline', 'game' => null];
    $d = json_decode((string)@file_get_contents($f), true);
    if (!is_array($d) || time() - (int)($d['t'] ?? 0) > PRES_ONLINE_SECS) return ['status' => 'offline', 'game' => null];
    $g = isset($d['game']) && is_string($d['game']) && preg_match('/^(sandbox|draft|[a-f0-9]{8}|[0-9]{10})$/', $d['game']) ? $d['game'] : null;
    return ['status' => $g ? 'ingame' : 'online', 'game' => $g];
}
