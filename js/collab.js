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

export function createCollab({ gameId, me, interval = 1300 }) {
  const uid = me ? +me.id : 0;
  const api = {
    id: gameId, uid, name: me ? (me.display || me.username) : 'Guest',
    seq: 0, role: '', members: {}, presence: {}, err: '', online: false,
    pending: [], pres: { s: '', sel: [], cur: null, pos: null, open: [] },
    lastEdit: {},                 // nodid -> { n, c, t } (vem som senast andrade vad)
    stopped: false, inflight: false, timer: 0,
    _ev: [], _st: [],
  };
  function fire(list, arg) { for (const fn of list) { try { fn(arg); } catch (e) { } } }
  function onEvent(fn) { api._ev.push(fn); }
  function onState(fn) { api._st.push(fn); }
  function send(op) {                        // koa opp; skickas i naesta poll-runda
    if (!CAN_EDIT.has(api.role)) return false;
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
      for (const ev of j.events || []) { if (ev.uid === api.uid) continue; for (const k of (ev.id ? [ev.id] : [])) api.lastEdit[k] = { n: ev.n, c: (api.presence[ev.uid] || {}).c || PALETTE[0], t: Date.now() }; fire(api._ev, ev); }
      for (const k of Object.keys(api.lastEdit)) if (Date.now() - api.lastEdit[k].t > 30000) delete api.lastEdit[k];
      fire(api._st, api);
    } catch (e) {
      api.pending = ops.concat(api.pending);      // forsok igen: gaar inte att tappa bort andringar
      api.online = false; api.err = String(e && e.message || e);
      fire(api._st, api);
    } finally { api.inflight = false; }
  }
  api.start = () => { api.stopped = false; clearInterval(api.timer); api.timer = setInterval(tick, interval); tick(); };
  api.stop = () => { api.stopped = true; clearInterval(api.timer); };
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
    for (const [u, p] of Object.entries(api.presence || {})) { if (+u === api.uid) continue; out.push({ uid: +u, n: p.n, c: p.c || PALETTE[0], r: p.r, s: p.s, sel: p.sel || [], cur: p.cur, pos: p.pos, open: p.open || [] }); }
    return out;
  };
  return api;
}
