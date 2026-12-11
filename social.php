<?php
// Socialt API (JSON): vänner, förfrågningar, blockering, närvaro, rapporter. Kräver inloggning.
//   GET  social.php?action=friends                 -> vänner som är online/i spel (offline visas inte) + förfrågningar
//   GET  social.php?action=status&ids=1,2          -> relation till andra användare (none|friend|out|in|blocked|blockedby)
//   GET  social.php?action=blocked                 -> mina blockerade
//   GET  social.php?action=presence_of&id=123      -> närvaro för en vän (profilsidan)
//   POST presence {game?}   friend {op,id}   block {op,id}   report {id?,reason,text}
require_once __DIR__ . '/games_lib.php';
header('Content-Type: application/json; charset=utf-8'); header('Cache-Control: no-store');
function out($d, $code = 200) { http_response_code($code); echo json_encode($d, JSON_UNESCAPED_UNICODE); exit; }
function fail($m, $code = 400) { out(['ok' => false, 'error' => $m], $code); }

$me = auth_user(); if (!$me) fail('Please log in first.', 401);
$meId = $me['id']; $action = (string)($_GET['action'] ?? '');
$db = acc_read(); $mine = $db['users'][(string)$meId] ?? null; if (!$mine) fail('Account not found.', 401);
$idx = gm_index();

function person($u) { return ['id' => (int)$u['id'], 'username' => $u['username'], 'display' => $u['display'] ?? $u['username']]; }
// Närvaro + vad man kan göra med den (join)
function presence_info($uid, $viewer, $idx) {
    $p = pres_get($uid); $o = ['status' => $p['status'], 'game' => null, 'canJoin' => false];
    if ($p['status'] === 'ingame') {
        if ($p['game'] === 'sandbox') { $o['game'] = ['id' => 'sandbox', 'name' => 'Sandbox']; $o['canJoin'] = true; }
        elseif (isset($idx[$p['game']]) && gm_can_view($idx[$p['game']], $viewer['id'])) { $e = $idx[$p['game']]; $o['game'] = ['id' => $e['id'], 'name' => $e['name']]; $o['canJoin'] = gm_age_ok($e['age'], $viewer); }
        else $o['private'] = true;           // spelar något privat: syns som "In a private game", ingen Join
    }
    return $o;
}

if ($action === 'friends') {
    $list = [];
    foreach ($mine['friends'] ?? [] as $fid) {
        $u = $db['users'][(string)$fid] ?? null; if (!$u) continue;
        $pi = presence_info($fid, $me, $idx); if ($pi['status'] === 'offline') continue;      // offline visas inte
        $list[] = person($u) + $pi;
    }
    usort($list, fn($a, $b) => [$a['status'] === 'ingame' ? 0 : 1, strtolower($a['display'])] <=> [$b['status'] === 'ingame' ? 0 : 1, strtolower($b['display'])]);
    $req = []; foreach ($mine['reqIn'] ?? [] as $rid) if (isset($db['users'][(string)$rid])) $req[] = person($db['users'][(string)$rid]);
    out(['ok' => true, 'friends' => $list, 'total' => count($mine['friends'] ?? []), 'requests' => $req]);
}
if ($action === 'status') {
    $ids = array_slice(array_filter(array_map('intval', explode(',', (string)($_GET['ids'] ?? ''))), fn($v) => $v > 0), 0, 40); $res = [];
    foreach ($ids as $i) if (isset($db['users'][(string)$i])) { $st = acc_rel_state($mine, $i); $res[$i] = $st === 'blockedby' ? 'none' : $st; }
    out(['ok' => true, 'states' => (object)$res]);
}
if ($action === 'blocked') { $b = []; foreach ($mine['blocked'] ?? [] as $i) if (isset($db['users'][(string)$i])) $b[] = person($db['users'][(string)$i]); out(['ok' => true, 'blocked' => $b, 'ids' => array_values($mine['blocked'] ?? [])]); }
if ($action === 'presence_of') {
    $i = (int)($_GET['id'] ?? 0); if (!in_array($i, $mine['friends'] ?? [], true)) out(['ok' => true, 'status' => 'offline']);
    out(['ok' => true] + presence_info($i, $me, $idx));
}

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') fail('Unknown action', 404);
if (!acc_same_origin() || ($_SERVER['HTTP_X_REQUESTED_WITH'] ?? '') !== 'fetch') fail('Request blocked.', 403);
$in = json_decode((string)file_get_contents('php://input', false, null, 0, 4097), true); if (!is_array($in)) $in = [];

if ($action === 'presence') {                    // hjärtslag var ~45:e sekund från startsidan och från spel
    if (!acc_rate('pres:' . $meId, 12, 60)) out(['ok' => true]);
    $g = $in['game'] ?? null; $game = null;
    if (is_string($g) && ($g === 'sandbox' || (gm_valid_id($g) && isset($idx[$g])))) $game = $g;
    pres_set($meId, $game); out(['ok' => true]);
}
if (!acc_rate('social:' . $meId, 60, 60)) fail('Slow down a little.', 429);
if ($action === 'friend' || $action === 'block') {
    $op = (string)($in['op'] ?? ''); $id = (int)($in['id'] ?? 0);
    if (!acc_load($id)) fail('That user does not exist.', 404);
    if ($action === 'block' && !in_array($op, ['block', 'unblock'], true)) fail('Unknown action.');
    if ($action === 'friend' && !in_array($op, ['request', 'accept', 'decline', 'cancel', 'unfriend'], true)) fail('Unknown action.');
    $ok = acc_friend_op($meId, $op, $id, $err);
    $now = acc_load($meId);
    if (!$ok && $err) fail($err);
    out(['ok' => true, 'state' => str_replace('blockedby', 'none', acc_rel_state($now, $id)), 'friends' => count($now['friends'] ?? [])]);
}
if ($action === 'report') {
    if (!acc_rate('report:' . $meId, 5, 3600)) fail('You have sent too many reports. Try again later.', 429);
    $reason = mb_substr(trim((string)($in['reason'] ?? '')), 0, 60); $text = mb_substr(trim((string)($in['text'] ?? '')), 0, 500);
    if ($reason === '') fail('Please choose a reason.');
    $line = json_encode(['t' => time(), 'from' => $meId, 'about' => (int)($in['id'] ?? 0), 'game' => (string)($in['game'] ?? ''), 'reason' => $reason, 'text' => $text], JSON_UNESCAPED_UNICODE) . "\n";
    @file_put_contents(ACC_DIR . '/reports.log', $line, FILE_APPEND | LOCK_EX); out(['ok' => true]);
}
fail('Unknown action', 404);
