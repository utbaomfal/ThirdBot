// Humanoid + hälsosystem (Roblox-stil). Ren logik utan koppling till rendering: main.js matar in
// fysikens tillstånd varje frame och får tillbaka vilken animation/lås som gäller.
// Allt är klientsidigt: varje spelare äger sin egen hälsa och skickar den till de andra (se network.js).

export const STATES = ['Idle', 'Running', 'Jumping', 'Freefall', 'FallingDown', 'GettingUp', 'Seated', 'Swimming', 'Climbing', 'Dead', 'Landed', 'Physics', 'None'];
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export const HUMANOID_DEFAULTS = {
  WalkSpeed: 16, JumpPower: 50, HipHeight: 0, MaxHealth: 100, Health: 100, DisplayName: '',
  AutoRotate: true, PlatformStand: false, Sit: false, RespawnTime: 3, AutoHeal: true, FallDamage: false,
};

// opts: { P (CFG.player, muteras), emit(name, ...args) }
export function createHumanoid(opts) {
  const P = opts.P, emit = (n, ...a) => { try { opts.emit && opts.emit(n, ...a); } catch (e) { console.error(e); } };
  const p = { ...HUMANOID_DEFAULTS };
  let state = 'Idle', dead = false, deadT = 0, fallT = 0, upT = 0, regen = 0, wasAir = false, airVy = 0, runSent = -1, lastEmitT = 0, forced = null, forcedT = 0;
  const h = {
    p, autoRespawn: true,
    get state() { return state; }, get dead() { return dead; },
    get walkSpeed() { return p.WalkSpeed; },
  };

  // ---- egenskaper ----
  h.apply = () => {                       // kopierar Humanoid-egenskaper till fysikens konfiguration
    P.walkSpeed = p.WalkSpeed;
    P.jumpPower = p.JumpPower;            // samma enheter som Roblox (JumpPower 50, gravity 196.2)
  };
  h.configure = props => {                // t.ex. från en Humanoid placerad i Workspace
    for (const k of Object.keys(HUMANOID_DEFAULTS)) if (props && props[k] !== undefined) p[k] = props[k];
    p.MaxHealth = Math.max(1, p.MaxHealth); p.Health = clamp(p.Health, 0, p.MaxHealth);
    h.apply();
  };
  h.setProp = (k, v) => {
    if (!(k in HUMANOID_DEFAULTS)) return false;
    if (k === 'Health') { h.setHealth(v); return true; }
    if (k === 'MaxHealth') { p.MaxHealth = Math.max(1, +v || 1); if (p.Health > p.MaxHealth) h.setHealth(p.MaxHealth); return true; }
    p[k] = v;
    if (k === 'WalkSpeed' || k === 'JumpPower') h.apply();
    if (k === 'Sit' && v) { setState('Seated'); }
    return true;
  };

  // ---- hälsa ----
  h.setHealth = v => {
    if (dead && v > 0) return;            // döda återupplivas bara via respawn
    v = clamp(+v || 0, 0, p.MaxHealth);
    if (v === p.Health) return;
    const old = p.Health; p.Health = v; regen = 0;
    emit('HealthChanged', v, old);
    if (v <= 0) die();
  };
  h.takeDamage = d => { d = +d; if (d > 0 && !dead) h.setHealth(p.Health - d); };
  h.heal = a => { a = +a; if (a > 0 && !dead) h.setHealth(p.Health + a); };
  function die() {
    if (dead) return; dead = true; deadT = Math.max(0, p.RespawnTime); p.Sit = false;
    setState('Dead'); emit('Died');
  }
  h.kill = () => h.setHealth(0);
  h.reset = () => {                       // efter respawn
    dead = false; p.Health = p.MaxHealth; p.Sit = false; fallT = upT = 0; forced = null; state = 'Idle';
    emit('HealthChanged', p.Health, 0); setState('Idle');
  };

  // ---- tillstånd ----
  function setState(s) {
    if (s === state) return;
    const old = state; state = s;
    emit('StateChanged', old, s);
    if (s === 'Jumping') emit('Jumping', true);
    else if (s === 'Freefall') emit('FreeFalling', true);
    else if (s === 'Swimming') emit('Swimming', 0);
    else if (s === 'Climbing') emit('Climbing', 0);
    else if (s === 'GettingUp') emit('GettingUp', true);
    else if (s === 'FallingDown') emit('FallingDown', true);
  }
  h.changeState = s => {                  // Humanoid:ChangeState(Enum.HumanoidStateType.X)
    if (dead || !STATES.includes(s)) return;
    if (s === 'Dead') { h.kill(); return; }
    if (s === 'FallingDown') { fallT = 0.9; upT = 0; return; }
    if (s === 'Jumping') { forced = 'Jumping'; forcedT = 0.05; opts.jump && opts.jump(); return; }
    forced = s; forcedT = 0.3;
  };

  // f = { seated, swim, grounded, vy, speed, jump }  → { lock, pose, respawn }
  h.update = (dt, f) => {
    let respawn = false;
    if (dead) {
      setState('Dead');
      deadT -= dt; if (deadT <= 0 && h.autoRespawn) respawn = true;
      return { lock: true, pose: 'dead', respawn };
    }
    if (f.air === undefined) f.air = !f.grounded;
    // landning: hård landning => FallingDown -> GettingUp
    if (f.air) { wasAir = true; airVy = Math.min(airVy, f.vy); }
    else if (wasAir) {
      wasAir = false;
      const impact = -airVy; airVy = 0;
      if (p.FallDamage && impact > 60) h.takeDamage((impact - 60) * 1.6);
      if (impact > 75 && !dead) fallT = 0.8;
    }
    if (p.AutoHeal && p.Health < p.MaxHealth) {                          // regen: 1 % av MaxHealth per sekund
      p.Health = Math.min(p.MaxHealth, p.Health + p.MaxHealth * 0.01 * dt);
      regen += dt; if (regen >= 0.25 || p.Health >= p.MaxHealth) { regen = 0; emit('HealthChanged', p.Health); }
    }
    if (fallT > 0) { fallT -= dt; setState('FallingDown'); if (fallT <= 0) upT = 0.35; return { lock: true, pose: 'down', respawn }; }
    if (upT > 0) { upT -= dt; setState('GettingUp'); return { lock: upT > 0.15, pose: 'up', respawn }; }
    if (forcedT > 0) { forcedT -= dt; if (forcedT <= 0) forced = null; }

    let s;
    if (forced && forced !== 'Jumping') s = forced;
    else if (f.seated || p.Sit) s = 'Seated';
    else if (f.swim) s = 'Swimming';
    else if (f.air) s = f.vy > 0 ? 'Jumping' : 'Freefall';
    else s = f.speed > 0.5 ? 'Running' : 'Idle';
    if (p.PlatformStand && s !== 'Seated') s = 'Physics';
    setState(s);

    if ((s === 'Running' || s === 'Idle') && !f.air) {                 // Running(speed) – som Roblox: kontinuerligt medan man rör sig
      const sp = f.speed > 0.5 ? f.speed : 0;
      lastEmitT += dt;
      if (Math.abs(sp - runSent) > 0.4 && (lastEmitT > 0.1 || sp === 0)) { runSent = sp; lastEmitT = 0; emit('Running', sp); }
    } else runSent = -1;
    const locked = p.PlatformStand || (p.Sit && !f.seated) || s === 'Seated';
    return { lock: locked, pose: s === 'Seated' ? 'sit' : s === 'Swimming' ? 'swim' : s === 'Physics' ? 'fall' : null, respawn };
  };
  h.apply();
  return h;
}

// ---------- Hälsobarer ----------
const barColor = f => f > 0.6 ? '#4cd964' : f > 0.3 ? '#f5c518' : '#e8433a';

// Bar över huvudet (DOM, projiceras varje frame) + hälsomätare i hörnet.
export function createHealthUI(THREE, camera, nameTagShown) {
  const layer = document.createElement('div');
  Object.assign(layer.style, { position: 'fixed', inset: '0', pointerEvents: 'none', zIndex: 7, overflow: 'hidden' });
  document.body.appendChild(layer);
  const bars = new Map();               // nyckel -> { el, fill, shown, name }
  const v = new THREE.Vector3();
  const DIST = 100;                     // Roblox: HealthDisplayDistance

  function mk(name, showName) {
    const el = document.createElement('div');
    Object.assign(el.style, { position: 'absolute', left: 0, top: 0, width: '120px', marginLeft: '-60px', display: 'none', textAlign: 'center', font: '600 14px "Source Sans 3","Gotham",Arial,sans-serif', color: '#fff', textShadow: '-1px -1px 0 #222,1px -1px 0 #222,-1px 1px 0 #222,1px 1px 0 #222,0 0 4px #000', willChange: 'transform' });
    if (showName) { const t = document.createElement('div'); t.textContent = name; t.style.marginBottom = '2px'; el.appendChild(t); }
    const bg = document.createElement('div');
    Object.assign(bg.style, { height: '9px', background: '#66737a', border: '2px solid #1c2b33', borderRadius: '6px', overflow: 'hidden', boxShadow: '0 0 0 1px rgba(255,255,255,.18)' });
    const fill = document.createElement('div');
    Object.assign(fill.style, { height: '100%', width: '100%', background: '#4cd964', transformOrigin: 'left', borderRadius: '4px', boxShadow: 'inset 0 1px 0 rgba(255,255,255,.45)' });
    bg.appendChild(fill); el.appendChild(bg); layer.appendChild(el);
    return { el, fill, f: 1, name, lastF: -1 };
  }
  // target: { key, x, y, z (huvudhöjd), hp, max, name, self }
  function place(t, dist) {
    let b = bars.get(t.key);
    if (!b) { b = mk(t.name, !nameTagShown); b.f = t.max ? t.hp / t.max : 1; bars.set(t.key, b); }
    b.seen = true;
    const goal = t.max ? clamp(t.hp / t.max, 0, 1) : 1;
    b.f += (goal - b.f) * 0.18;                              // mjuk animation
    const hide = (t.self && goal >= 1) || (t.hp <= 0) || dist > DIST;
    v.set(t.x, t.y, t.z).project(camera);
    if (hide || v.z > 1) { b.el.style.display = 'none'; return; }
    b.el.style.display = 'block';
    b.el.style.transform = `translate(${(v.x * 0.5 + 0.5) * innerWidth}px,${(-v.y * 0.5 + 0.5) * innerHeight}px)`;
    // optimerat: DOM-skrivningarna för färg/skalning görs bara när värdet faktiskt ändrats
    const f = Math.round(b.f * 200) / 200;
    if (f !== b.lastF) { b.lastF = f; b.fill.style.transform = `scaleX(${b.f})`; b.fill.style.background = barColor(b.f); }
  }
  function begin() { for (const b of bars.values()) b.seen = false; }
  function end() { for (const [k, b] of bars) if (!b.seen) { b.el.remove(); bars.delete(k); } }

  // Skärm-HUD (nere till vänster) – samma pill-stil som baren över huvudet
  const hud = document.createElement('div');
  Object.assign(hud.style, { position: 'fixed', left: '16px', bottom: '16px', width: '210px', zIndex: 12, pointerEvents: 'none', font: '700 13px "Source Sans 3",Arial,sans-serif', color: '#fff' });
  hud.innerHTML = '<div style="position:relative;height:20px;background:#66737a;border:3px solid #1c2b33;border-radius:12px;overflow:hidden;box-shadow:0 0 0 1px rgba(255,255,255,.18)"><div data-f style="position:absolute;inset:0;background:#4cd964;transform-origin:left;border-radius:9px;box-shadow:inset 0 2px 0 rgba(255,255,255,.4)"></div><div data-t style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;text-shadow:0 0 3px #000,0 0 3px #000">100</div></div>';
  document.body.appendChild(hud);
  const hudF = hud.querySelector('[data-f]'), hudT = hud.querySelector('[data-t]');
  let hf = 1, flash = 0, lastHp = 100, lastFh = -1, lastTh = '', lastOp = -1;
  const dmg = document.createElement('div');   // röd blink vid skada
  Object.assign(dmg.style, { position: 'fixed', inset: 0, pointerEvents: 'none', zIndex: 6, boxShadow: 'inset 0 0 120px 30px rgba(255,0,0,.7)', opacity: 0 });
  document.body.appendChild(dmg);

  function updateHud(hp, max, dt, dead) {
    const goal = clamp(hp / max, 0, 1);
    hf += (goal - hf) * Math.min(1, dt * 8);
    // optimerat: DOM-skrivningar bara när visat värde ändrats (annars layout/invalidering per frame)
    const fh = Math.round(hf * 200) / 200, th = dead ? 'Dead' : String(Math.ceil(hp));
    if (fh !== lastFh) { lastFh = fh; hudF.style.transform = `scaleX(${hf})`; hudF.style.background = barColor(hf); }
    if (th !== lastTh) { lastTh = th; hudT.textContent = th; }
    if (hp < lastHp - 0.5) flash = 1; lastHp = hp;
    flash = Math.max(0, flash - dt * 2.2);
    const op = dead ? 0.55 : Math.round(flash * 0.8 * 100) / 100;
    if (op !== lastOp) { lastOp = op; dmg.style.opacity = String(op); }
  }
  return { place, begin, end, updateHud, setHudVisible: on => { hud.style.display = on ? '' : 'none'; } };
}
