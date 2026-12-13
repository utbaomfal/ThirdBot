// Multiplayer via Apinator. Skickar mätningar 30 ggr/s i paket 10 ggr/s, spelar upp andras rörelser mjukt.
const THREE = window.THREE;
const V = new URL(import.meta.url).search;   // samma versionsnummer som övriga moduler
const q = v => Math.round(v * 100) / 100;
const r3 = v => Math.round(v * 1000) / 1000;
const angleLerp = (a, b, t) => a + (((b - a + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI) * t;

export function createNetwork(cfg, characters, identity, onError, onChat, itemsMod) {
  const N = cfg.network;
  const MAXP = N.maxPlayers || cfg.maxPlayers || 0;   // serverns maxgräns (Game Settings → Permissions)
  const others = new Map();   // id -> { avatar, snaps, off, lastSeen }
  const list = [];            // avatarer (till fysiken)
  const outbox = [];
  const chatOut = [];         // chattmeddelanden som väntar på nästa paket
  let client = null, room = null, userId = null, ready = false;
  let lastSample = 0, lastFlush = 0, lastS = null;

  const rebuild = () => { list.length = 0; others.forEach(o => list.push(o.avatar)); };
  function add(id, info) {
    if (!id || id === userId || others.has(id)) return others.get(id);
    const num = info?.num || ((Array.from(id).reduce((a, c) => a + c.charCodeAt(0), 0) % 9000) + 1000);
    const name = info?.name || 'Player ' + num;
    const o = { name, num, uid: info?.uid > 0 ? info.uid : 0, avatar: characters.makeAvatar(info?.uid > 0 ? info.uid : num, name), snaps: [], off: null, lastSeen: performance.now() };
    others.set(id, o); rebuild(); return o;
  }
  function remove(id) {
    const o = others.get(id); if (!o) return;
    characters.removeAvatar(o.avatar); others.delete(id); rebuild();
  }

  async function start() {
    try {
      const { Apinator } = await import('https://cdn.jsdelivr.net/npm/@apinator/client@2.3.0/dist/index.mjs');
      client = new Apinator({ appKey: N.appKey, cluster: N.cluster, authEndpoint: N.authEndpoint || '?rt_auth=1' });
      client.bind('state_change', s => console.log('[Apinator]', s.current));
      client.bind('realtime:error', e => console.error('[Apinator]', e));
      client.connect();
      room = client.subscribe(N.room);
      room.bind('realtime:subscription_succeeded', () => {
        userId = room.me?.user_id || null;
        if (room.me?.user_info?.num) identity.num = room.me.user_info.num;
        ready = !!userId;
        for (const m of room.getMembers()) add(m.user_id, m.user_info);
        if (MAXP && room.memberCount > MAXP) {                           // servern är full (som Roblox)
          ready = false;
          try { room.unsubscribe(); } catch (e) { }
          console.warn('[Apinator] Servern är full:', room.memberCount, '/', MAXP);
          onError?.('full');
          return;
        }
        console.log('[Apinator] Ansluten. Spelare online:', room.memberCount);
      });
      room.bind('realtime:subscription_error', e => { ready = false; console.error('[Apinator] Auth misslyckades', e); onError?.(); });
      room.bind('realtime:member_added', m => add(m.user_id, m.user_info));
      room.bind('realtime:member_removed', m => remove(m.user_id));
      room.bind('client-position', onPacket);
    } catch (e) { console.error('[Apinator] Kunde inte starta', e); onError?.(); }
  }

  function onPacket(data) {
    if (!data || data.id === userId || !Array.isArray(data.s)) return;
    if (typeof data.name === 'string' && data.name.length < 40 && others.has(data.id)) others.get(data.id).name = data.name;
    const o = others.get(data.id) || add(data.id, { num: data.num, name: data.name, uid: data.s });
    if (o && !o.uid && data.s > 0) o.uid = data.s;
    if (!o) return;
    const nowMs = performance.now(), recv = nowMs / 1000;
    o.lastSeen = nowMs;
    o.seat = +data.sd || 0; o.pnum = data.num;
    if (typeof data.hp === 'number') { o.hp = Math.max(0, Math.min(1e6, data.hp)); o.mh = Math.max(1, Math.min(1e6, +data.mh || 100)); }
    if (Array.isArray(data.c)) for (const m of data.c.slice(0, 3)) if (typeof m === 'string' && m.trim()) onChat?.(o.name, m.slice(0, 200), o.avatar, o.uid);
    // Optimerat: utrustning appliceras bara när den faktiskt ändrats (den skickas i vart positionspaket, 10/s)
    if (Array.isArray(data.eq) && itemsMod) { const sig = data.eq.slice(0, 12).join(','); if (sig !== o.eqS) { o.eqS = sig; itemsMod.applyEquipped(o.avatar, data.eq.slice(0, 12).map(x => +x || 0)); } }
    for (const s of data.s.slice(0, 16)) { // [t, x, y, z, ry, fas, flaggor]
      const d = recv - s[0];                // min-filter: tar bort nätverks-jitter från avsändarens klocka
      if (o.off === null || d < o.off) o.off = d; else o.off += (d - o.off) * 0.005;
      let t = s[0] + o.off;
      const last = o.snaps[o.snaps.length - 1];
      if (last && t <= last.t) t = last.t + 0.0005;
      o.snaps.push({ t, x: s[1], y: s[2], z: s[3], ry: s[4], phase: s[5], moving: !!(s[6] & 1), air: !!(s[6] & 2), rising: !!(s[6] & 4) });
    }
    if (o.snaps.length > 64) o.snaps.splice(0, o.snaps.length - 64);
  }

  function pushSample(t, st, force) {
    const s = [r3(t), q(st.x), q(st.y), q(st.z), q(st.ry), q(st.phase), (st.moving ? 1 : 0) | (st.air ? 2 : 0) | (st.rising ? 4 : 0)];
    if (!force && lastS && s[1] === lastS[1] && s[2] === lastS[2] && s[3] === lastS[3] && s[4] === lastS[4] && s[6] === lastS[6]) return;
    lastS = s; outbox.push(s);
    if (outbox.length > 12) outbox.shift();
  }

  const CULL2 = 150 * 150;               // spellare längre bort än 150 studs uppdateras inte (prestanda, som Roblox LOD)
  function updateRemotes(dt, nowMs, viewPos) {
    const rt = nowMs / 1000 - N.interpDelay;
    others.forEach((o, id) => {           // forEach: ingen entry-array per spelare per frame
      if (nowMs - o.lastSeen > N.timeout) { remove(id); return; }
      const sn = o.snaps, len = sn.length; if (!len) return;
      const av = o.avatar, last = sn[len - 1];
      if (viewPos) { const dx = last.x - viewPos.x, dz = last.z - viewPos.z; if (dx * dx + dz * dz > CULL2) { if (av.visible) av.visible = false; return; } }
      if (!av.visible) av.visible = true;
      let x, y, z, ry, phase, moving, air, rising;
      if (rt >= last.t) { ({ x, y, z, ry, phase, moving, air, rising } = last); }
      else if (rt <= sn[0].t) { ({ x, y, z, ry, phase, moving, air, rising } = sn[0]); }
      else {
        let i = len - 2; while (i > 0 && sn[i].t > rt) i--;
        const a = sn[i], b = sn[i + 1], f = (rt - a.t) / (b.t - a.t);
        x = a.x + (b.x - a.x) * f; y = a.y + (b.y - a.y) * f; z = a.z + (b.z - a.z) * f;
        ry = angleLerp(a.ry, b.ry, f); phase = a.phase + (b.phase - a.phase) * f;
        moving = b.moving; air = b.air; rising = b.rising;
        if (i > 4) sn.splice(0, i - 2);                           // släng gamla mätningar
      }
      const dead = o.hp !== undefined && o.hp <= 0, u = av.userData;
      u.lay = (u.lay || 0) + ((dead ? 1 : 0) - (u.lay || 0)) * Math.min(1, dt * 8);
      av.rotation.order = 'YXZ'; av.position.set(x, y + u.lay * 0.5, z); av.rotation.y = ry; av.rotation.x = -u.lay * Math.PI / 2;
      characters.animateChar(av, dt, dead ? 'idle' : o.seat ? 'sit' : air ? (rising ? 'jump' : 'fall') : moving ? 'walk' : 'idle', 0, phase);
    });
  }

  // Anropas varje frame. st = { x, y, z, ry, phase, moving, air }, viewPos = kamerans position (för culling)
  function update(dt, st, viewPos) {
    const nowMs = performance.now(), nowS = nowMs / 1000;
    if (ready && client.state === 'connected') {
      if (nowS - lastSample >= 1 / N.sampleRate) { lastSample = nowS; pushSample(nowS, st, false); }
      if (nowMs - lastFlush >= N.sendInterval) {
        lastFlush = nowMs;
        if (!outbox.length) pushSample(nowS, st, true);              // hjärtslag när man står still
        room.trigger('client-position', { id: userId, num: identity.num, s: identity.seed || 0, name: identity.name || 'Player ' + identity.num, hp: q(st.hp ?? 100), mh: q(st.mh ?? 100), sd: st.seat || 0, s: outbox.splice(0), ...(identity.eq && identity.eq.length ? { eq: identity.eq.slice(0, 12) } : {}), ...(chatOut.length ? { c: chatOut.splice(0, 3) } : {}) });
      }
    }
    updateRemotes(dt, nowMs, viewPos);
  }

  const sendChat = text => { chatOut.push(text); if (chatOut.length > 6) chatOut.shift(); };
  const stop = () => { try { client?.disconnect(); } catch (e) {} };
  return { start, update, stop, list, sendChat, remotes: others };
}
