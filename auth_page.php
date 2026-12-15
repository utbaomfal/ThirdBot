<?php
// Delad sida för login.php och signup.php (mörkt Roblox-liknande formulär).
require_once __DIR__ . '/auth_lib.php';
function render_auth_page($mode) {
    $cfg = require __DIR__ . '/config.php';
    $next = acc_safe_next($_GET['next'] ?? '');
    if (auth_user()) { header('Location: ' . $next); exit; }
    $signup = $mode === 'signup';
    $title = htmlspecialchars($cfg['title']);
    $nextQ = $next !== './' ? '?next=' . rawurlencode($next) : '';
    $months = ['Month', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
?><!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title><?= $signup ? 'Sign Up' : 'Log In' ?> – <?= $title ?></title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Montserrat:wght@500;600;700;800&display=swap">
<style>
:root{--bg:#232527;--nav:#191b1d;--card:#393b3d;--field:#232527;--line:#4a4d50;--text:#fff;--sub:#bdbebe;--blue:#335fff;--green:#00b06f;--red:#e5636b}
*{box-sizing:border-box}
html,body{margin:0;min-height:100%;background:var(--bg);color:var(--text);font:500 14px/1.45 Montserrat,Arial,sans-serif}
a{color:inherit;text-decoration:none}
nav{height:48px;background:var(--nav);display:flex;align-items:center;gap:6px;padding:0 16px;border-bottom:1px solid #000}
.logo{font-weight:800;font-size:20px;letter-spacing:-.5px;margin-right:14px}
nav a.l{padding:6px 12px;border-radius:6px;font-weight:600;color:var(--sub)}nav a.l:hover{color:#fff;background:#2d2f31}
.wrap{display:flex;justify-content:center;padding:44px 14px 60px}
.card{width:100%;max-width:420px;background:var(--card);border-radius:10px;padding:30px 30px 26px;box-shadow:0 8px 30px #0006}
h1{margin:0 0 4px;font-size:24px;font-weight:800;text-align:center}
.sub{margin:0 0 22px;text-align:center;color:var(--sub);font-size:13px}
label{display:block;margin:14px 0 6px;font-weight:700;font-size:13px}
label small{font-weight:500;color:var(--sub)}
input,select{width:100%;height:42px;border-radius:6px;border:1px solid var(--line);background:var(--field);color:#fff;padding:0 12px;font:500 14px Montserrat,Arial,sans-serif;outline:0}
input:focus,select:focus{border-color:#a2a5a8}
.bday{display:grid;grid-template-columns:1.25fr .8fr 1fr;gap:8px}
select{padding:0 8px;appearance:none;background-image:linear-gradient(45deg,transparent 50%,#bdbebe 50%),linear-gradient(135deg,#bdbebe 50%,transparent 50%);background-position:calc(100% - 17px) 18px,calc(100% - 12px) 18px;background-size:5px 5px;background-repeat:no-repeat}
.pw{position:relative}.pw button{position:absolute;right:6px;top:6px;height:30px;padding:0 9px;border:0;border-radius:5px;background:transparent;color:var(--sub);font:700 12px Montserrat,Arial,sans-serif;cursor:pointer}
.pw button:hover{color:#fff}.pw input{padding-right:62px}
.err{min-height:18px;margin-top:5px;font-size:12px;color:var(--red);font-weight:600}
.bad input,.bad select{border-color:var(--red)}
.btn{margin-top:20px;width:100%;height:44px;border:0;border-radius:6px;color:#fff;font:700 15px Montserrat,Arial,sans-serif;cursor:pointer;background:var(--blue)}
.btn.g{background:var(--green)}.btn:hover{filter:brightness(1.12)}.btn:disabled{opacity:.55;cursor:default;filter:none}
.top-err{display:none;margin:0 0 6px;padding:9px 12px;border-radius:6px;background:rgba(229,99,107,.15);border:1px solid var(--red);color:#ffb3b8;font-size:13px;font-weight:600}
.alt{margin-top:22px;padding-top:18px;border-top:1px solid var(--line);text-align:center;color:var(--sub);font-size:13px}
.alt a{color:#fff;font-weight:700;text-decoration:underline}
.fine{margin-top:16px;color:var(--sub);font-size:11.5px;line-height:1.5;text-align:center}
</style>
</head>
<body>
<nav><a class="logo" href="./"><?= $title ?></a><a class="l" href="./">Home</a><a class="l" href="studio.php">Create</a></nav>
<div class="wrap"><form class="card" id="f" autocomplete="on" novalidate>
<?php if ($signup): ?>
  <h1>Sign up and start having fun!</h1><p class="sub">Create your account in a few seconds.</p>
<?php else: ?>
  <h1>Log In</h1><p class="sub">Welcome back to <?= $title ?>.</p>
<?php endif; ?>
  <div class="top-err" id="top"></div>
<?php if ($signup): ?>
  <div id="g-birthday"><label>Birthday</label>
    <div class="bday">
      <select id="month" aria-label="Month"><?php foreach ($months as $i => $m) echo '<option value="' . ($i ? $i : '') . '">' . $m . '</option>'; ?></select>
      <select id="day" aria-label="Day"><option value="">Day</option><?php for ($d = 1; $d <= 31; $d++) echo "<option>$d</option>"; ?></select>
      <select id="year" aria-label="Year"><option value="">Year</option><?php for ($y = (int)date('Y'); $y >= 1920; $y--) echo "<option>$y</option>"; ?></select>
    </div><div class="err" data-e="birthday"></div></div>
<?php endif; ?>
  <div id="g-username"><label for="username"><?= $signup ? 'Username <small>(don\'t use your real name)</small>' : 'Username' ?></label>
    <input id="username" name="username" type="text" maxlength="20" autocomplete="username" autocapitalize="none" spellcheck="false" placeholder="<?= $signup ? 'Don\'t use your real name' : 'Username' ?>"><div class="err" data-e="username"></div></div>
  <div id="g-password"><label for="password">Password<?= $signup ? ' <small>(minimum 8 characters)</small>' : '' ?></label>
    <div class="pw"><input id="password" name="password" type="password" maxlength="200" autocomplete="<?= $signup ? 'new-password' : 'current-password' ?>" placeholder="<?= $signup ? 'Minimum 8 characters' : 'Password' ?>"><button type="button" id="eye">Show</button></div><div class="err" data-e="password"></div></div>
  <button class="btn <?= $signup ? 'g' : '' ?>" id="go" type="submit"><?= $signup ? 'Sign Up' : 'Log In' ?></button>
<?php if ($signup): ?>
  <p class="fine">Your password is stored securely (hashed). Every account gets its own unique user ID.</p>
  <div class="alt">Already have an account? <a href="login.php<?= $nextQ ?>">Log In</a></div>
<?php else: ?>
  <div class="alt">Don't have an account? <a href="signup.php<?= $nextQ ?>">Sign Up</a></div>
<?php endif; ?>
</form></div>
<script>
const SIGNUP = <?= $signup ? 'true' : 'false' ?>, NEXT = <?= json_encode($next) ?>;
const $ = id => document.getElementById(id), f = $('f');
function setErr(field, msg) { const g = $('g-' + field); if (!g) { showTop(msg); return; } g.classList.toggle('bad', !!msg); const e = g.querySelector('.err'); if (e) e.textContent = msg || ''; }
function showTop(msg) { const t = $('top'); t.style.display = msg ? 'block' : 'none'; t.textContent = msg || ''; }
const rules = {
  username(u) { if (!u) return 'Please enter a username.'; if (u.length < 3 || u.length > 20) return 'Usernames can be 3 to 20 characters long.'; if (!/^[A-Za-z0-9_]+$/.test(u)) return 'Usernames can contain letters (a-z), numbers (0-9), and one underscore (_).'; if ((u.match(/_/g) || []).length > 1) return 'Usernames can have at most one underscore (_).'; if (u[0] === '_' || u.endsWith('_')) return 'Usernames cannot start or end with an underscore (_).'; if (/^\d+$/.test(u)) return 'Usernames cannot be only numbers.'; return ''; },
  password(p, u) { if (!p) return 'Please enter a password.'; if (p.length < 8) return 'Password must be at least 8 characters long.'; if (u && p.toLowerCase().includes(u.toLowerCase())) return 'Password cannot contain your username.'; return ''; },
  birthday(m, d, y) { m = +m; d = +d; y = +y; if (!m || !d || !y) return 'Please enter a valid birthday.'; const t = new Date(y, m - 1, d); if (t.getMonth() !== m - 1 || t.getDate() !== d || t > new Date()) return 'Please enter a valid birthday.'; return ''; },
};
$('eye').onclick = () => { const p = $('password'); const show = p.type === 'password'; p.type = show ? 'text' : 'password'; $('eye').textContent = show ? 'Hide' : 'Show'; };
if (SIGNUP) {
  $('username').addEventListener('blur', () => setErr('username', $('username').value ? rules.username($('username').value.trim()) : ''));
  $('password').addEventListener('blur', () => setErr('password', $('password').value ? rules.password($('password').value, $('username').value.trim()) : ''));
  for (const id of ['month', 'day', 'year']) $(id).addEventListener('change', () => { if ($('month').value && $('day').value && $('year').value) setErr('birthday', rules.birthday($('month').value, $('day').value, $('year').value)); });
}
f.addEventListener('submit', async e => {
  e.preventDefault(); showTop(''); for (const k of ['birthday', 'username', 'password']) setErr(k, '');
  const username = $('username').value.trim(), password = $('password').value; let bad = false;
  if (SIGNUP) {
    const eb = rules.birthday($('month').value, $('day').value, $('year').value), eu = rules.username(username), ep = rules.password(password, username);
    if (eb) { setErr('birthday', eb); bad = true; } if (eu) { setErr('username', eu); bad = true; } if (ep) { setErr('password', ep); bad = true; }
  } else { if (!username) { setErr('username', 'Please enter your username.'); bad = true; } if (!password) { setErr('password', 'Please enter your password.'); bad = true; } }
  if (bad) return;
  const btn = $('go'); btn.disabled = true; const label = btn.textContent; btn.textContent = '…';
  try {
    const body = SIGNUP ? { username, password, month: $('month').value, day: $('day').value, year: $('year').value } : { username, password };
    const r = await fetch('auth.php?action=' + (SIGNUP ? 'signup' : 'login'), { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'fetch' }, body: JSON.stringify(body) });
    let j = null; try { j = await r.json(); } catch (x) { }
    if (j && j.ok) { location.href = NEXT; return; }
    const msg = (j && j.error) || 'Something went wrong. Please try again.';
    if (j && j.field && $('g-' + j.field)) setErr(j.field, msg); else showTop(msg);
  } catch (x) { showTop('Could not reach the server. Check your connection and try again.'); }
  btn.disabled = false; btn.textContent = label;
});
$(SIGNUP ? 'month' : 'username').focus();
</script>
</body>
</html>
<?php
}
