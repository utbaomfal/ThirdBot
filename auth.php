<?php
// Konto-API (JSON).  POST auth.php?action=signup|login|logout     GET auth.php?action=me
//   signup: { username, password, month, day, year }
//   login:  { username, password }
require __DIR__ . '/auth_lib.php';
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
function out($d, $code = 200) { http_response_code($code); echo json_encode($d, JSON_UNESCAPED_UNICODE); exit; }
function fail($msg, $field = null, $code = 400) { out(['ok' => false, 'error' => $msg, 'field' => $field], $code); }

$action = (string)($_GET['action'] ?? '');
if ($action === 'me') { $u = auth_user(); out(['ok' => true, 'user' => $u]); }
if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') fail('POST only', null, 405);
if (!acc_same_origin() || ($_SERVER['HTTP_X_REQUESTED_WITH'] ?? '') !== 'fetch') fail('Request blocked.', null, 403);
if (!acc_ensure_dirs()) fail('The server cannot write to accounts/. Create the folder and give it write permission (chmod 755/775).', null, 500);

$raw = file_get_contents('php://input', false, null, 0, 4097);
$in = json_decode($raw ?: '', true); if (!is_array($in)) fail('Bad request.');
$ip = acc_ip();

if ($action === 'logout') { acc_logout(); out(['ok' => true]); }

if ($action === 'signup') {
    $username = trim((string)($in['username'] ?? '')); $password = (string)($in['password'] ?? '');
    if ($e = acc_check_birthday($in['month'] ?? 0, $in['day'] ?? 0, $in['year'] ?? 0)) fail($e, 'birthday');
    if ($e = acc_check_username($username)) fail($e, 'username');
    if ($e = acc_check_password($password, $username)) fail($e, 'password');
    if (!acc_rate('signup:' . $ip, 10, 3600, false)) fail('Too many accounts were created from this connection. Please try again later.', null, 429);
    [$id, $err] = acc_create($username, $password);
    if ($err) fail($err, 'username', 409);
    acc_rate('signup:' . $ip, 10, 3600);
    acc_save_user($id, ['birth' => sprintf('%04d-%02d-%02d', (int)$in['year'], (int)$in['month'], (int)$in['day'])]);
    acc_login_session($id);
    out(['ok' => true, 'user' => ['id' => $id, 'username' => $username]]);
}

if ($action === 'login') {
    $username = trim((string)($in['username'] ?? '')); $password = (string)($in['password'] ?? '');
    if ($username === '' || $password === '') fail('Please enter your username and password.', 'username');
    $k1 = 'login:' . $ip; $k2 = 'login:' . strtolower($username);
    if (!acc_rate($k1, 20, 900, false) || !acc_rate($k2, 8, 900, false)) fail('Too many attempts. Please wait a few minutes and try again.', null, 429);
    $u = acc_find_by_name($username);
    $ok = password_verify($password, $u['hash'] ?? '$2y$10$usesomesillystringfore7hnbRJHxXVLeakoG8K30oukPsA.ztMG');   // samma tid även om användaren saknas
    if (!$u || !$ok) { acc_rate($k1, 20, 900); acc_rate($k2, 8, 900); fail('Incorrect username or password.', 'password', 401); }
    acc_rate_clear($k2);
    $upd = ['lastActive' => time()];
    if (password_needs_rehash($u['hash'], PASSWORD_DEFAULT)) $upd['hash'] = password_hash($password, PASSWORD_DEFAULT);
    acc_save_user($u['id'], $upd);
    acc_login_session($u['id']);
    out(['ok' => true, 'user' => acc_public($u)]);
}

// ---- följa / nickname (kräver inloggning) ----
if (in_array($action, ['follow', 'unfollow', 'setdisplay'], true)) {
    $me = auth_user(); if (!$me) fail('Please log in first.', null, 401);
    if (!acc_rate('social:' . $me['id'], 60, 60)) fail('Slow down a little.', null, 429);
    if ($action === 'setdisplay') {
        $d = trim((string)($in['display'] ?? '')); if ($e = acc_check_display($d)) fail($e, 'display');
        acc_save_user($me['id'], ['display' => $d]); out(['ok' => true, 'display' => $d]);
    }
    $t = (int)($in['id'] ?? 0); $target = acc_load($t);
    if (!$target) fail('That user does not exist.', null, 404);
    if ($t === $me['id']) fail("You can't follow yourself.");
    acc_follow($me['id'], $t, $action === 'follow');
    $now = acc_load($t); out(['ok' => true, 'followers' => (int)($now['followers'] ?? 0), 'following' => $action === 'follow']);
}
fail('Unknown action', null, 404);
