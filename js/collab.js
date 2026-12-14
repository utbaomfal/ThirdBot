// Team Create-motor: realtidssamarbete via polling mot api.php?action=collab_sync.
// Servern auktoritativ: varje op (set/create/delete/reparent/rename/source/full) appliceras pa
// kartfilen under flock och loggas med seq; klienter pollear events + presence (vem aer online,
// vad goer hen, markerar, skriver). Egen farg per medlem, roller Owner/Admin/Developer/Tester/Viewer.
export const ROLES = ['owner', 'admin', 'developer', 'tester', 'viewer'];
export const ROLE_LABEL = { owner: 'Owner', admin: 'Admin', developer: 'Developer', tester: 'Tester', viewer: 'Viewer' };
export const ROLE_INFO = {
  owner: 'Owns the project and has full control.',
  admin: 'Can manage the project and other members.',
  developer: 'Can edit the whole project.',
  tester: 'Can test the game and report problems.',
  viewer: 'Can only look at the project.',
};
export const CAN_EDIT = new Set(['owner', 'admin', 'developer']);
export const CAN_MANAGE = new Set(['owner', 'admin']);
export const PALETTE = ['#e05656', '#e0a83c', '#42c76b', '#3ca4e0', '#9a5ce0', '#e05ca4'];

async function post(action, body) {
  const r = await fetch('api.php?action=' + action, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'fetch' }, body: JSON.stringify(body) });
  const j = await r.json();
  if (j.error) throw new Error(j.error);
  return j;
}

export function createCollab({ gameId, me, interval = 1400 }) {
  const uid = me ? +me.id : 0;
  const sid = (typeof crypto !== 'undefined' && crypto.randomUUID) ? crypto.randomUUID() : 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  const api = {
    id: gameId, uid, sid, name: me ? (me.display || me.username) : 'Guest',
    seq: 0, role: '', members: {}, presence: {}, err: '', online: false,
    pending: [], pres: { s: '', sel: [], cur: null, pos: null, dir: null, open: [], sid },
    lastEdit: {},                 // nodid -> { n, c, t } (vem som senast andrade vad)
    stopped: false, inflight: false, timer: 0,
    _ev: [], _st: [],
  };
  function fire(list, arg) { for (const fn of list) { try { fn(arg); } catch (e) { } } }
  function onEvent(fn) { api._ev.push(fn); }
  function onState(fn) { api._st.push(fn); }
  function send(op) {                        // koa opp; skickas i naesta poll-runda
    if (!CAN_EDIT.has(api.role)) return false;
    if (op && op.kind === 'source') {        // coalescera: bara senaste kodsavrunden per script behover skickas
      for (let i = api.pending.length - 1; i >= 0; i--) if (api.pending[i] && api.pending[i].kind === 'source' && api.pending[i].id === op.id) api.pending.splice(i, 1);
    }
    api.pending.push(op);
    if (api.pending.length > 300) api.pending.splice(0, api.pending.length - 300);
    return true;
  }
  function setPresence(patch) { Object.assign(api.pres, patch); }
  async function tick() {
    if (api.stopped || api.inflight || !api.id || !api.uid) return;
    api.inflight = true;
    const ops = api.pending; api.pending = [];
    try {
      const j = await post('collab_sync', { id: api.id, since: api.seq, ops, pres: api.pres });
      api.err = ''; api.online = true;
      api.seq = j.seq || api.seq; api.role = j.role || api.role; api.members = j.members || {}; api.presence = j.presence || {};
      for (const ev of j.events || []) { if (ev.uid === api.uid && (!ev.sid || ev.sid === api.sid)) continue; for (const k of (ev.id ? [ev.id] : [])) api.lastEdit[k] = { n: ev.n, c: (api.presence[ev.uid] || {}).c || PALETTE[0], t: Date.now() }; fire(api._ev, ev); }
      for (const k of Object.keys(api.lastEdit)) if (Date.now() - api.lastEdit[k].t > 30000) delete api.lastEdit[k];
      fire(api._st, api);
    } catch (e) {
      api.pending = ops.concat(api.pending);      // forsok igen: gaar inte att tappa bort andringar
      api.online = false; api.err = String(e && e.message || e);
      fire(api._st, api);
    } finally { api.inflight = false; }
  }
  api.start = () => {                        // dynamisk hastighet: snabbare poll nar nagon annan ar online (mjukare markorer/cursors)
    api.stopped = false; clearTimeout(api.timer); clearInterval(api.timer);
    const loop = () => { tick(); if (!api.stopped) api.timer = setTimeout(loop, (api.presence && Object.keys(api.presence).length > 1) ? Math.max(500, interval / 2) : interval); };
    loop();
  };
  api.stop = () => { api.stopped = true; clearTimeout(api.timer); clearInterval(api.timer); };
  api.restart = id => { api.id = id; api.seq = 0; api.pending = []; api.start(); };
  api.send = send; api.setPresence = setPresence; api.onEvent = onEvent; api.onState = onState; api.tick = tick;
  api.canEdit = () => CAN_EDIT.has(api.role);
  api.canManage = () => CAN_MANAGE.has(api.role);
  api.invite = (username, role) => post('collab_invite', { id: api.id, username, role });
  api.setRole = (uid2, role) => post('collab_role', { id: api.id, uid: uid2, role });
  api.remove = uid2 => post('collab_remove', { id: api.id, uid: uid2 });
  // andra anvandaras live-narvaro (utan mig): [{ uid, n, c, r, s, sel, cur, pos, open }]
  api.peers = () => {
    const out = [];
    for (const [u, p] of Object.entries(api.presence || {})) { if (+u === api.uid) continue; out.push({ uid: +u, n: p.n, c: p.c || PALETTE[0], r: p.r, s: p.s, sel: p.sel || [], cur: p.cur, pos: p.pos, dir: p.dir, open: p.open || [] }); }
    return out;
  };
  return api;
}
