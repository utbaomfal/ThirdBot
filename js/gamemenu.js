// Roblox-liknande Esc-meny: flikarna Players / Settings / Report / Help / Record och knapparna Respawn Character (R), Leave Game (L), Resume Game (ESC).
// Spelaren kan lägga till vänner, blocka och rapportera härifrån. Allt vänligt/sociellt går via social.php.
const FONT = "Montserrat,'Source Sans 3',Arial,sans-serif";
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const CSS = `
#rbxm-btn{position:fixed;top:10px;left:10px;width:44px;height:44px;border-radius:8px;background:rgba(25,27,29,.6);border:0;padding:0;cursor:pointer;z-index:25;display:flex;align-items:center;justify-content:center}
#rbxm-btn:hover{background:rgba(60,64,68,.75)}
#rbxm{position:fixed;inset:0;z-index:70;display:flex;flex-direction:column;align-items:center;background:rgba(14,15,18,0);visibility:hidden;pointer-events:none;font-family:${FONT};color:#fff;user-select:none;-webkit-user-select:none;transition:background .26s ease,visibility 0s linear .34s,backdrop-filter .26s ease}
#rbxm.open{background:rgba(14,15,18,.72);visibility:visible;pointer-events:auto;backdrop-filter:blur(8px) saturate(.9);-webkit-backdrop-filter:blur(8px) saturate(.9);transition:background .26s ease,visibility 0s,backdrop-filter .26s ease}
#rbxm .tabs,#rbxm .panel,#rbxm .foot{opacity:0;transition:transform .34s cubic-bezier(.2,.9,.25,1),opacity .24s ease}
#rbxm .tabs{transform:translateY(-56px) scale(.96)}#rbxm .panel{transform:translateY(-30px) scale(.965);transition-delay:.04s}#rbxm .foot{transform:translateY(64px) scale(.96);transition-delay:.08s}
#rbxm.open .tabs,#rbxm.open .panel,#rbxm.open .foot{opacity:1;transform:none}
#rbxm .tabs{display:flex;gap:6px;margin-top:max(3vh,18px);padding:5px;background:rgba(40,42,46,.9);border-radius:12px}
#rbxm .tab{display:flex;align-items:center;gap:8px;height:42px;padding:0 20px;border:0;border-radius:8px;background:none;color:#bdbebe;font:700 14px ${FONT};cursor:pointer}
#rbxm .tab:hover{color:#fff;background:rgba(255,255,255,.06)}#rbxm .tab.on{color:#fff;background:#3b3e42}
#rbxm .tab svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
#rbxm .panel{flex:1;min-height:0;width:min(940px,94vw);margin:14px 0;background:rgba(30,32,35,.94);border-radius:14px;overflow:auto;padding:18px 22px}
#rbxm .foot{display:flex;gap:12px;margin-bottom:max(3vh,18px)}
#rbxm .fb{display:flex;align-items:center;gap:14px;height:52px;padding:0 20px;border:0;border-radius:10px;background:#3b3e42;color:#fff;font:700 15px ${FONT};cursor:pointer;min-width:200px;justify-content:space-between}
#rbxm .fb:hover{background:#4a4e53}#rbxm .fb kbd{font:700 12px ${FONT};background:rgba(255,255,255,.14);padding:3px 8px;border-radius:5px}
#rbxm h3{margin:0 0 12px;font-size:17px;font-weight:800}
#rbxm .prow{display:flex;align-items:center;gap:14px;padding:9px 6px;border-bottom:1px solid rgba(255,255,255,.07)}
#rbxm .prow.me{background:rgba(255,255,255,.04);border-radius:8px}
#rbxm .pav{width:52px;height:52px;border-radius:10px;flex:0 0 auto;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:20px;overflow:hidden;position:relative}#rbxm .pav img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
#rbxm .pn{flex:1;min-width:0}#rbxm .pn b{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}#rbxm .pn span{color:#9a9c9e;font-size:12px}
#rbxm .stat{min-width:70px;text-align:right}#rbxm .stat i{display:block;font-style:normal;color:#9a9c9e;font-size:11px}
#rbxm .sb{height:34px;padding:0 14px;border:0;border-radius:8px;background:#3b3e42;color:#fff;font:700 12px ${FONT};cursor:pointer;white-space:nowrap}
#rbxm .sb:hover{background:#4d5156}#rbxm .sb.g{background:#00a65a}#rbxm .sb.dis{opacity:.55;cursor:default;pointer-events:none}#rbxm .sb.red{background:#a8323a}
#rbxm .more{position:relative}#rbxm .dd{position:absolute;right:0;top:38px;z-index:3;background:#2b2d31;border-radius:8px;box-shadow:0 6px 22px #000a;min-width:150px;padding:4px}
#rbxm .dd button{display:block;width:100%;text-align:left;border:0;background:none;color:#fff;padding:9px 12px;border-radius:6px;font:600 13px ${FONT};cursor:pointer}#rbxm .dd button:hover{background:#3b3e42}
#rbxm .srow{display:flex;align-items:center;gap:16px;padding:14px 4px;border-bottom:1px solid rgba(255,255,255,.07)}
#rbxm .srow label{flex:0 0 240px;font-weight:700}#rbxm .srow .c{flex:1;display:flex;align-items:center;gap:14px}#rbxm .srow .v{min-width:44px;text-align:right;color:#bdbebe;font-weight:700}
#rbxm input[type=range]{flex:1;accent-color:#fff;height:4px}
#rbxm .sw{position:relative;width:52px;height:28px;border-radius:14px;background:#5a5d62;border:0;cursor:pointer;padding:0}#rbxm .sw::after{content:"";position:absolute;left:3px;top:3px;width:22px;height:22px;border-radius:50%;background:#fff;transition:left .12s}
#rbxm .sw.on{background:#00a65a}#rbxm .sw.on::after{left:27px}
#rbxm select,#rbxm textarea{width:100%;background:#26282b;border:1px solid #4a4d50;border-radius:8px;color:#fff;font:600 14px ${FONT};padding:10px 12px;outline:0}#rbxm textarea{resize:vertical;min-height:90px}
#rbxm .fld{margin-bottom:16px}#rbxm .fld label{display:block;margin-bottom:6px;font-weight:700;font-size:13px}
#rbxm .hk{display:grid;grid-template-columns:200px 1fr;gap:10px 16px;align-items:center}#rbxm .hk kbd{display:inline-block;background:#3b3e42;border-radius:6px;padding:5px 10px;margin-right:6px;font:700 12px ${FONT}}
#rbxm .note{color:#9a9c9e;font-size:12px;line-height:1.6;margin-top:10px}#rbxm .ok{color:#6fe3a2;font-weight:700;margin-top:10px}#rbxm .bad{color:#ff8a8a;font-weight:700;margin-top:10px}
#rbxm .dlg{position:fixed;inset:0;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,0);z-index:5;transition:background .2s ease}#rbxm .dlg.in{background:rgba(0,0,0,.55)}#rbxm .dlg>div{width:min(420px,90vw);background:#2b2d31;border-radius:14px;padding:26px;text-align:center;transform:scale(.9) translateY(14px);opacity:0;transition:transform .26s cubic-bezier(.22,1,.36,1),opacity .18s ease}#rbxm .dlg.in>div{transform:none;opacity:1}#rbxm .dlg .sb:focus-visible{outline:2px solid #fff;outline-offset:2px}
#rbxm .dlg h3{font-size:20px}#rbxm .dlg p{color:#bdbebe;margin:0 0 20px;line-height:1.5}#rbxm .dlg .r{display:flex;gap:10px}#rbxm .dlg .r button{flex:1;height:44px}
@media(max-width:700px){#rbxm .tab span{display:none}#rbxm .tab{padding:0 14px}#rbxm .foot{flex-direction:column;width:92vw}#rbxm .fb{min-width:0}#rbxm .srow label{flex-basis:120px}}`;
const ICON = {
  players: '<svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M16 4.8a3.4 3.4 0 0 1 0 6.4M18.5 14.4c1.9.8 3 2.7 3 5.6"/></svg>',
  settings: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7"/></svg>',
  report: '<svg viewBox="0 0 24 24"><path d="M5 21V4M5 4h12l-2.2 4L17 12H5"/></svg>',
  help: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M9.2 9.4a2.9 2.9 0 0 1 5.6.9c0 1.9-2.8 2.4-2.8 4M12 17.6v.4"/></svg>',
  record: '<svg viewBox="0 0 24 24"><rect x="3" y="6" width="13" height="12" rx="2.5"/><path d="M16 10.5l5-2.5v8l-5-2.5"/></svg>',
};
const LOGO = '<svg width="26" height="26" viewBox="0 0 26 26"><g transform="rotate(14 13 13)"><rect x="3.5" y="3.5" width="19" height="19" rx="3.6" fill="none" stroke="#fff" stroke-width="2.6"/><rect x="10" y="10" width="6" height="6" rx="1" fill="#fff"/></g></svg>';

export function createGameMenu(o) {
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  const btn = document.createElement('button'); btn.id = 'rbxm-btn'; btn.title = 'Menu (Esc)'; btn.innerHTML = LOGO; document.body.appendChild(btn);
  const root = document.createElement('div'); root.id = 'rbxm';
  root.innerHTML = `<div class="tabs">${[['players', 'Players'], ['settings', 'Settings'], ['report', 'Report'], ['help', 'Help'], ['record', 'Record']].map(([k, l]) => `<button class="tab" data-tab="${k}">${ICON[k]}<span>${l}</span></button>`).join('')}</div>
    <div class="panel" id="rbxm-panel"></div>
    <div class="foot"><button class="fb" data-a="respawn">Respawn Character <kbd>R</kbd></button><button class="fb" data-a="leave">Leave Game <kbd>L</kbd></button><button class="fb" data-a="resume">Resume Game <kbd>ESC</kbd></button></div>`;
  document.body.appendChild(root);
  const panel = root.querySelector('#rbxm-panel');
  let tab = 'players', openState = false, rel = {}, toast = '';
  const S = o.settings;

  const hue = s => Math.abs(Math.floor(s) * 47) % 360;
  const avatar = p => `<div class="pav" style="background:linear-gradient(160deg,hsl(${hue(p.seed || p.uid || p.name.length)},30%,34%),hsl(${hue(p.seed || p.uid || p.name.length)},30%,22%))"><img data-seed="${p.seed || p.uid || p.name.length}" alt="" style="display:none"><span>${esc((p.display || p.name)[0].toUpperCase())}</span></div>`;
  const post = async (a, body) => { try { const r = await fetch('social.php?action=' + a, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'fetch' }, body: JSON.stringify(body) }); return await r.json(); } catch (e) { return { ok: false, error: 'Could not reach the server.' }; } };

  async function renderPlayers() {
    const list = o.getPlayers(), stats = o.getStats();
    const ids = list.filter(p => !p.me && p.uid > 0).map(p => p.uid);
    if (o.user && ids.length) { try { const j = await (await fetch('social.php?action=status&ids=' + ids.join(','), { cache: 'no-store' })).json(); if (j.ok) rel = j.states; } catch (e) { } }
    const rows = list.map(p => {
      let act = '';
      if (!p.me && p.uid > 0 && o.user) {
        const s = o.blocked.has(p.uid) ? 'blocked' : rel[p.uid] || 'none';
        act = (s === 'none' ? `<button class="sb g" data-f="request" data-id="${p.uid}">＋ Add Friend</button>` : s === 'out' ? '<button class="sb dis">Pending</button>' : s === 'in' ? `<button class="sb g" data-f="accept" data-id="${p.uid}">Accept</button>` : s === 'friend' ? '<button class="sb dis">✓ Friends</button>' : s === 'blocked' ? '<button class="sb dis">Blocked</button>' : '')
          + `<div class="more"><button class="sb" data-more="${p.uid}">⋯</button></div>`;
      } else if (!p.me && !(p.uid > 0)) act = '<span style="color:#9a9c9e;font-size:12px">Guest</span>';
      const sc = p.me ? stats.map(s => `<div class="stat"><b>${esc(s.value)}</b><i>${esc(s.name)}</i></div>`).join('') : '';
      return `<div class="prow ${p.me ? 'me' : ''}" data-uid="${p.uid || 0}">${avatar(p)}<div class="pn"><b>${esc(p.display || p.name)}${p.me ? ' (you)' : ''}</b><span>@${esc(p.name)}</span></div>${sc}${act}</div>`;
    }).join('');
    panel.innerHTML = `<h3>Players <span style="color:#9a9c9e;font-weight:600">${list.length}</span></h3>${rows}${toast ? `<div class="bad">${esc(toast)}</div>` : ''}${o.user ? '' : '<div class="note">Log in to add friends and block players.</div>'}`;
    toast = '';
    if (o.thumb) {
      // Hämta vad alla spelare har utrustat så porträtten visar kläder/hattar (som Roblox).
      const uids = [...new Set(list.filter(p => p.uid > 0).map(p => p.uid))];
      let eqMap = {};
      if (uids.length) { try { const j = await (await fetch('api.php?action=equipped&ids=' + uids.slice(0, 40).join(','), { cache: 'no-store' })).json(); if (j.ok) eqMap = j.eq || {}; } catch (e) { } }
      panel.querySelectorAll('.pav img').forEach(im => {
        const seed = +im.dataset.seed;
        const p = list.find(q => (q.seed || q.uid || q.name.length) === seed);
        o.thumb(seed, p && eqMap[p.uid] || []).then(src => { im.src = src; im.style.display = 'block'; const s = im.nextSibling; if (s) s.style.display = 'none'; }).catch(() => { });
      });
    }
    panel.querySelectorAll('[data-f]').forEach(b => { b.onclick = async () => { b.classList.add('dis'); const j = await post('friend', { op: b.dataset.f, id: +b.dataset.id }); if (!j.ok) toast = j.error || 'Something went wrong.'; renderPlayers(); }; });
    panel.querySelectorAll('[data-more]').forEach(b => { b.onclick = e => { e.stopPropagation(); closeDd(); const uid = +b.dataset.more, blocked = o.blocked.has(uid), d = document.createElement('div'); d.className = 'dd';
      d.innerHTML = `<button data-x="profile">View Profile</button><button data-x="${blocked ? 'unblock' : 'block'}">${blocked ? 'Unblock' : 'Block'}</button><button data-x="report">Report</button>`; b.parentNode.appendChild(d);
      d.onclick = async ev => { const x = ev.target.dataset.x; if (!x) return; closeDd();
        if (x === 'profile') { const p = list.find(q => q.uid === uid); window.open('profile.php?u=' + encodeURIComponent(p ? p.name : uid), '_blank'); }
        else if (x === 'report') { reportTarget = uid; setTab('report'); }
        else { if (x === 'block' && !confirm('Block this player? You will not see their chat messages, and they cannot add you as a friend.')) return; const j = await post('block', { op: x, id: uid }); if (j.ok) { x === 'block' ? o.blocked.add(uid) : o.blocked.delete(uid); if (x === 'block') rel[uid] = 'blocked'; } else toast = j.error || 'Something went wrong.'; renderPlayers(); } }; }; });
  }
  const closeDd = () => root.querySelectorAll('.dd').forEach(d => d.remove());
  root.addEventListener('click', e => { if (!e.target.closest('.more')) closeDd(); });

  function slider(key, label, min, max, fmt) { const v = S.get()[key]; return `<div class="srow"><label>${label}</label><div class="c"><input type="range" min="${min}" max="${max}" step="1" value="${v}" data-s="${key}"><span class="v" data-v="${key}">${fmt(v)}</span></div></div>`; }
  function toggle(key, label, hint) { const v = S.get()[key]; return `<div class="srow"><label>${label}${hint ? `<div style="font-weight:500;color:#9a9c9e;font-size:12px;margin-top:2px">${hint}</div>` : ''}</label><div class="c"><button class="sw ${v ? 'on' : ''}" data-t="${key}"></button></div></div>`; }
  function choice(key, label, opts, hint) { const v = S.get()[key]; return `<div class="srow"><label>${label}${hint ? `<div style="font-weight:500;color:#9a9c9e;font-size:12px;margin-top:2px">${hint}</div>` : ''}</label><div class="c"><select data-c="${key}" style="max-width:280px">${opts.map(([val, lab]) => `<option value="${val}" ${String(v) === String(val) ? 'selected' : ''}>${lab}</option>`).join('')}</select></div></div>`; }
  function renderSettings() {
    const q = n => n === 0 ? 'Auto' : n;
    panel.innerHTML = `<h3>Settings</h3>${slider('quality', 'Graphics Quality', 0, 10, q)}
      ${toggle('shadows', 'Shadows', 'Turn off for better performance')}${toggle('fps', 'Show FPS', 'Small FPS counter in the corner')}
      ${choice('stats', 'Performance Stats', [['0', 'Off'], ['1', 'Simple (FPS)'], ['2', 'Detailed (FPS, ping, GPU, CPU)']], 'Roblox Studio-style summary. Shift+F5 cycles modes.')}
      ${slider('volume', 'Master Volume', 0, 10, v => v)}${slider('sens', 'Camera Sensitivity', 1, 10, v => v)}
      ${slider('fov', 'Camera Field of View', 50, 100, v => v + '°')}${toggle('invertY', 'Invert Camera Y', 'Invert vertical camera movement')}
      ${choice('cameraMode', 'Camera Mode', [['default', 'Default'], ['shift', 'Shift Lock']], 'Shift Lock keeps the camera behind your character (like Roblox)')}
      ${toggle('shiftLock', 'Shift Lock Switch', 'When ON, pressing Shift toggles shift lock. When OFF, Shift does nothing.')}
      <div class="srow"><label>Fullscreen</label><div class="c"><button class="sb" id="fs">${document.fullscreenElement ? 'Exit fullscreen' : 'Enter fullscreen'}</button></div></div>
      <div class="srow" style="border:0"><label>Reset</label><div class="c"><button class="sb red" id="rs">Reset all settings</button></div></div>`;
    panel.querySelectorAll('[data-s]').forEach(i => { i.oninput = () => { const k = i.dataset.s, v = +i.value; S.set(k, v); panel.querySelector(`[data-v="${k}"]`).textContent = k === 'quality' ? q(v) : k === 'fov' ? v + '°' : v; }; });
    panel.querySelectorAll('[data-t]').forEach(b => { b.onclick = () => { const k = b.dataset.t, v = !S.get()[k]; S.set(k, v); b.classList.toggle('on', v); }; });
    panel.querySelectorAll('[data-c]').forEach(sel => { sel.onchange = () => { S.set(sel.dataset.c, sel.dataset.c === 'stats' ? +sel.value : sel.value); }; });
    panel.querySelector('#fs').onclick = () => { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(() => { }); setTimeout(renderSettings, 250); };
    panel.querySelector('#rs').onclick = () => { S.reset(); renderSettings(); };
  }

  let reportTarget = 0, reportMsg = null;
  function renderReport() {
    const list = o.getPlayers().filter(p => !p.me && p.uid > 0);
    panel.innerHTML = `<h3>Report an Issue</h3>${!o.user ? '<div class="note" style="margin-bottom:12px">Please log in to send a report.</div>' : ''}
      <div class="fld"><label>Who or what are you reporting?</label><select id="rp-who"><option value="0">The game itself</option>${list.map(p => `<option value="${p.uid}" ${p.uid === reportTarget ? 'selected' : ''}>${esc(p.display || p.name)} (@${esc(p.name)})</option>`).join('')}</select></div>
      <div class="fld"><label>Type of abuse</label><select id="rp-why"><option value="">Choose one…</option><option>Bullying or harassment</option><option>Cheating or exploiting</option><option>Inappropriate content or language</option><option>Scam or spam</option><option>Other</option></select></div>
      <div class="fld"><label>Short description</label><textarea id="rp-txt" maxlength="500" placeholder="What happened?"></textarea></div>
      <button class="sb g" id="rp-go" style="height:42px;padding:0 26px;font-size:14px" ${o.user ? '' : 'disabled'}>Submit Report</button>${reportMsg ? `<div class="${reportMsg.ok ? 'ok' : 'bad'}">${esc(reportMsg.t)}</div>` : ''}`;
    panel.querySelector('#rp-go').onclick = async () => {
      const why = panel.querySelector('#rp-why').value; if (!why) { reportMsg = { ok: false, t: 'Please choose the type of abuse.' }; return renderReport(); }
      const j = await post('report', { id: +panel.querySelector('#rp-who').value, reason: why, text: panel.querySelector('#rp-txt').value, game: o.gameId });
      reportMsg = j.ok ? { ok: true, t: 'Thanks! Your report was sent.' } : { ok: false, t: j.error || 'Could not send the report.' }; reportTarget = 0; renderReport();
    };
  }
  function renderHelp() {
    const R = [['Move', '<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> or arrow keys'], ['Jump', '<kbd>Space</kbd>'], ['Rotate the camera', 'Hold <kbd>Right mouse</kbd> and drag'], ['Zoom', '<kbd>Mouse wheel</kbd>'], ['Shift Lock', '<kbd>Shift</kbd>'],
      ['Chat', '<kbd>/</kbd> or <kbd>Enter</kbd>'], ['Open this menu', '<kbd>Esc</kbd>'], ['Respawn (in the menu)', '<kbd>R</kbd>'], ['Leave the game (in the menu)', '<kbd>L</kbd>'], ['Interact with seats / prompts', 'Walk up to them']];
    panel.innerHTML = `<h3>Help</h3><div class="hk">${R.map(([a, b]) => `<div style="font-weight:700">${a}</div><div>${b}</div>`).join('')}</div><div class="note">Tip: you can add friends from the Players tab and see which friends are playing on the Friends page.</div>`;
  }
  function renderRecord() {
    const rec = o.rec.active();
    panel.innerHTML = `<h3>Record</h3><div class="srow"><label>Screenshot<div style="font-weight:500;color:#9a9c9e;font-size:12px;margin-top:2px">Saves a picture of the game as PNG</div></label><div class="c"><button class="sb g" id="shot" style="height:40px;padding:0 22px">Take Screenshot</button></div></div>
      <div class="srow" style="border:0"><label>Video<div style="font-weight:500;color:#9a9c9e;font-size:12px;margin-top:2px">Records the game window as WebM until you stop it</div></label><div class="c"><button class="sb ${rec ? 'red' : 'g'}" id="vid" style="height:40px;padding:0 22px">${rec ? '■ Stop recording' : '● Start recording'}</button></div></div>${toast ? `<div class="ok">${esc(toast)}</div>` : ''}`;
    toast = '';
    panel.querySelector('#shot').onclick = () => { o.rec.shot(); toast = 'Screenshot saved.'; renderRecord(); };
    panel.querySelector('#vid').onclick = () => { o.rec.toggle(); if (o.rec.active()) close(); else { toast = 'Recording saved.'; renderRecord(); } };
  }
  const RENDER = { players: renderPlayers, settings: renderSettings, report: renderReport, help: renderHelp, record: renderRecord };
  function setTab(t) { tab = t; root.querySelectorAll('.tab').forEach(b => b.classList.toggle('on', b.dataset.tab === t)); RENDER[t](); }
  root.querySelectorAll('.tab').forEach(b => { b.onclick = () => setTab(b.dataset.tab); });

  function open(t) { if (openState) { if (t) setTab(t); return; } openState = true; root.classList.add('open'); if (document.exitPointerLock) document.exitPointerLock(); setTab(t || 'players'); o.onOpen && o.onOpen(); }
  function close() { if (!openState) return; openState = false; root.classList.remove('open'); closeDd(); const d = root.querySelector('.dlg'); if (d) d.remove(); o.onClose && o.onClose(); }
  const toggleMenu = () => (openState ? close() : open());
  // Bekräftelseruta som i Roblox: Enter = bekräfta, Esc = avbryt
  function confirmBox(title, text, yes, onYes) {
    const old = root.querySelector('.dlg'); if (old) old.remove();
    const d = document.createElement('div'); d.className = 'dlg';
    d.innerHTML = `<div><h3>${esc(title)}</h3><p>${esc(text)}</p><div class="r"><button class="sb" data-c="no">Cancel</button><button class="sb g" data-c="yes">${esc(yes)}</button></div></div>`; root.appendChild(d);
    d.confirm = () => { d.remove(); onYes(); }; d.cancel = () => { d.classList.remove('in'); setTimeout(() => d.remove(), 180); };
    d.onclick = e => { const c = e.target.dataset.c; if (c === 'yes') d.confirm(); else if (c === 'no' || e.target === d) d.cancel(); };
    requestAnimationFrame(() => { d.classList.add('in'); d.querySelector('[data-c=yes]').focus(); });
  }
  const confirmLeave = () => confirmBox('Leave Game', 'Are you sure you want to leave the experience?', 'Leave', () => { close(); o.onLeave(); });
  const confirmRespawn = () => confirmBox('Respawn Character', 'Are you sure you want to respawn your character?', 'Respawn', () => { close(); o.onRespawn(); });
  root.querySelector('.foot').onclick = e => { const a = e.target.closest('[data-a]'); if (!a) return; const k = a.dataset.a; if (k === 'respawn') confirmRespawn(); else if (k === 'leave') confirmLeave(); else close(); };
  btn.onclick = e => { e.stopPropagation(); toggleMenu(); }; btn.addEventListener('mousedown', e => e.stopPropagation());
  addEventListener('keydown', e => {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test((e.target || {}).tagName || '');
    const dlg = openState && root.querySelector('.dlg');
    if (dlg) {                                                           // en bekräftelseruta är öppen: Enter = ja, Esc = avbryt
      if (e.code === 'Enter' || e.code === 'NumpadEnter') { e.preventDefault(); e.stopPropagation(); dlg.confirm(); }
      else if (e.code === 'Escape') { e.preventDefault(); e.stopPropagation(); dlg.cancel(); }
      else if (e.code === 'KeyR' || e.code === 'KeyL') { e.preventDefault(); e.stopPropagation(); }
      return;
    }
    if (e.code === 'Escape') { if (typing && !root.contains(e.target)) return; e.preventDefault(); e.stopPropagation(); toggleMenu(); return; }
    if (!openState || typing) return;
    if (e.code === 'KeyR') { e.preventDefault(); e.stopPropagation(); confirmRespawn(); }
    else if (e.code === 'KeyL') { e.preventDefault(); e.stopPropagation(); confirmLeave(); }
  }, true);
  return { open, close, toggle: toggleMenu, isOpen: () => openState, refresh: () => { if (openState) RENDER[tab](); } };
}
