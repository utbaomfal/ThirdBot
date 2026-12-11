// Roblox R6-karaktär (rigg från RobloxRig.blend) + klassiska Roblox-animationer (idle, walk, jump, fall).
// Inga beroenden till andra spelfiler. Inställningar: character.php.
const THREE = window.THREE;

const matCache = new Map(), geoCache = new Map();
export const mat = c => {
  const k = String(c); let m = matCache.get(k);
  if (!m) matCache.set(k, m = new THREE.MeshLambertMaterial({ color: c }));
  return m;
};
export const geo = (w, h, d) => {
  const k = w + ',' + h + ',' + d; let g = geoCache.get(k);
  if (!g) geoCache.set(k, g = new THREE.BoxGeometry(w, h, d));
  return g;
};
export const angleLerp = (a, b, t) => a + (((b - a + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI) * t;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

const b64 = s => { const bin = atob(s), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u.buffer; };

export function createCharacters(scene, cfg, RIG) {
  const C = cfg.character, A = cfg.animation;

  // ---- Geometri ur riggen (byggs en gång, delas av alla avatarer) ----
  const geos = {};
  for (const name of ['torso', 'head', 'armL', 'armR', 'legL', 'legR']) {
    const part = RIG[name];
    const p = new Int16Array(b64(part.p)), n = new Int8Array(b64(part.n));
    const pf = new Float32Array(p.length), nf = new Float32Array(n.length);
    for (let i = 0; i < p.length; i++) pf[i] = p[i] / 4096;
    for (let i = 0; i < n.length; i++) nf[i] = n[i] / 127;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pf, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nf, 3));
    g.computeBoundingSphere();
    geos[name] = g;
  }
  // Ansiktsdekal (följer huvudets form)
  const F = RIG.face, fp = new Int16Array(b64(F.p)), fpf = new Float32Array(fp.length), fuv = new Float32Array(fp.length / 3 * 2);
  for (let i = 0; i < fp.length; i += 3) {
    const x = fp[i] / 4096, y = fp[i + 1] / 4096, j = i / 3 * 2;
    fpf[i] = x; fpf[i + 1] = y; fpf[i + 2] = fp[i + 2] / 4096;
    fuv[j] = (x - F.x[0]) / (F.x[1] - F.x[0]); fuv[j + 1] = (y - F.y[0]) / (F.y[1] - F.y[0]);
  }
  const faceGeo = new THREE.BufferGeometry();
  faceGeo.setAttribute('position', new THREE.BufferAttribute(fpf, 3));
  faceGeo.setAttribute('uv', new THREE.BufferAttribute(fuv, 2));
  const faceMat = new THREE.MeshBasicMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2,
    map: (() => {
      const c = document.createElement('canvas'); c.width = c.height = 256;
      const g = c.getContext('2d');
      g.fillStyle = '#000';
      g.beginPath(); g.ellipse(102, 96, 7, 16, 0, 0, 7); g.fill();
      g.beginPath(); g.ellipse(154, 96, 7, 16, 0, 0, 7); g.fill();
      g.strokeStyle = '#000'; g.lineWidth = 9; g.lineCap = 'round';
      g.beginPath(); g.arc(128, 128, 56, 0.2 * Math.PI, 0.8 * Math.PI); g.stroke();
      const t = new THREE.CanvasTexture(c); t.anisotropy = 4; return t;
    })()
  });

  function makeLabel(text) {
    const c = document.createElement('canvas'); c.width = 256; c.height = 64;
    const g = c.getContext('2d');
    g.font = 'bold 30px sans-serif'; g.textAlign = 'center';
    g.lineWidth = 6; g.strokeStyle = 'rgba(0,0,0,.75)'; g.strokeText(text, 128, 42);
    g.fillStyle = '#fff'; g.fillText(text, 128, 42);
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false }));
    s.scale.set(6, 1.5, 1); s.position.y = C.nameTagHeight;
    return s;
  }
  function mesh(g, color) {
    const m = new THREE.Mesh(g, mat(color)); m.castShadow = m.receiveShadow = true; return m;
  }
  function joint(name, color) { // led = grupp placerad i axeln/höften, kroppsdelen hänger under
    const grp = new THREE.Group(); grp.position.fromArray(RIG[name].piv);
    grp.add(mesh(geos[name], color)); return grp;
  }

  function makeAvatar(num, name) {
    const root = new THREE.Group();
    const torsoColor = C.torsoColors[num % C.torsoColors.length], legColor = C.legColors[num % C.legColors.length];
    const armL = joint('armL', C.skin), armR = joint('armR', C.skin);
    const legL = joint('legL', legColor), legR = joint('legR', legColor);
    root.add(mesh(geos.torso, torsoColor), mesh(geos.head, C.skin), armL, armR, legL, legR);
    if (C.face) root.add(new THREE.Mesh(faceGeo, faceMat));
    if (C.nameTag) root.add(makeLabel(name));
    root.scale.setScalar(C.scale);
    // a = ledvinklar (positiv = framåt), state = aktuell animation
    root.userData = { armL, armR, legL, legR, phase: 0, a: { armL: 0, armR: 0, legL: 0, legR: 0 }, state: 'idle', segs: null };
    scene.add(root);
    return root;
  }

  function removeAvatar(av) {
    scene.remove(av);
    av.traverse(c => { if (c.isSprite) { c.material.map.dispose(); c.material.dispose(); } });
  }

  // ---- Klassiska Roblox R6-animationer (Animate-scriptets rörelser) ----
  // state: 'idle' | 'walk' | 'jump' | 'fall' | 'sit' | 'swim'.  speed = horisontell fart.  remotePhase = gångfas från annan spelare.
  function animateChar(av, dt, state, speed, remotePhase = null) {
    const u = av.userData, a = u.a;
    u.state = state;
    if (remotePhase !== null) u.phase = remotePhase;
    else if (state === 'walk') u.phase += dt * A.walkFrequency * (A.scaleWithSpeed ? clamp(speed / A.referenceSpeed, 0.4, 1.8) : 1);

    let armR = 0, armL = 0, legR = 0, legL = 0, motor = A.walkMotorSpeed;
    if (state === 'walk') {
      const s = Math.sin(u.phase) * A.walkAmplitude;     // armar och ben svänger i motfas
      armR = s; armL = -s; legR = -s; legL = s;
    } else if (state === 'jump') { armR = armL = A.jumpArmAngle; motor = A.airMotorSpeed; }  // armarna rakt upp
    else if (state === 'fall') { armR = armL = A.fallArmAngle; motor = A.airMotorSpeed; }    // armarna framåt
    else if (state === 'sit') { armR = armL = 0.35; legR = legL = 1.5; motor = 12; }
    else if (state === 'swim') { u.phase += dt * 6; const s = Math.sin(u.phase) * 0.7; armR = 1.4 + s * 0.5; armL = 1.4 - s * 0.5; legR = -s * 0.6; legL = s * 0.6; motor = 14; }
    // (idle: allt 0)

    const step = motor * dt;                              // ledens maxhastighet, som Roblox MaxVelocity
    a.armR += clamp(armR - a.armR, -step, step); a.armL += clamp(armL - a.armL, -step, step);
    a.legR += clamp(legR - a.legR, -step, step); a.legL += clamp(legL - a.legL, -step, step);
    u.armR.rotation.x = -a.armR; u.armL.rotation.x = -a.armL;  // framåt = +z, därför minus
    u.legR.rotation.x = -a.legR; u.legL.rotation.x = -a.legL;
  }

  // Armar/ben som linjesegment i världskoordinater (återanvänder objekt, inga allokeringar per frame)
  function limbSegments(av) {
    const u = av.userData;
    if (!u.segs) u.segs = [0, 1, 2, 3].map(() => [new THREE.Vector3(), new THREE.Vector3()]);
    av.updateMatrixWorld(true);
    [u.armL, u.armR, u.legL, u.legR].forEach((p, i) => {
      p.getWorldPosition(u.segs[i][0]);
      u.segs[i][1].set(0, -2, 0); p.localToWorld(u.segs[i][1]);
    });
    return u.segs;
  }

  return { makeAvatar, removeAvatar, animateChar, limbSegments };
}

// =====================================================================
// CHATT (chattruta + bubblor) – ligger här så att ingen extra fil behöver laddas upp
// =====================================================================
// Roblox-lik chatt: chattruta uppe till vänster (UI) + chattbubblor ovanför karaktärerna (3D).
// Inställningar: config.php -> 'chat'. Meddelanden skickas via network.js (följer med positionspaketen).

const FONT = "'Montserrat','Gotham','Gotham SSm','Source Sans Pro',Arial,sans-serif";

// Samma namnfärger och hash som Roblox chatt-script (GetNameValue)
const NAME_COLORS = ['#fd2943', '#01a2ff', '#02b857', '#6b327c', '#da8541', '#f5cd30', '#e8bac8', '#d7c59a'];
export function nameColor(name) {
  let v = 0; const n = name.length;
  for (let i = 1; i <= n; i++) {
    let c = name.charCodeAt(i - 1), r = n - i + 1;
    if (n % 2 === 1) r--;
    if (r % 4 >= 2) c = -c;
    v += c;
  }
  return NAME_COLORS[((v % 8) + 8) % 8];
}

const CSS = `
.rbx-chat-icon{position:fixed;top:10px;left:62px;width:44px;height:44px;border-radius:8px;background:rgba(25,27,29,.6);border:0;padding:0;cursor:pointer;z-index:20;display:flex;align-items:center;justify-content:center;-webkit-tap-highlight-color:transparent}
.rbx-chat-icon:hover{background:rgba(60,64,68,.7)}
.rbx-chat-icon svg{width:24px;height:24px;fill:#fff;opacity:.95}
.rbx-chat-icon.off svg{opacity:.5}
.rbx-chat{position:fixed;top:62px;left:8px;width:clamp(300px,30vw,480px);font:500 14px/1.35 ${FONT};color:#fff;z-index:20;user-select:none;-webkit-user-select:none}
.rbx-chat.hidden{display:none}
.rbx-chat-win{position:relative;height:clamp(150px,25vh,300px);border-radius:8px 8px 0 0;background:rgba(25,27,29,.3);transition:background .6s}
.rbx-chat.idle:not(:hover):not(.focus) .rbx-chat-win{background:rgba(25,27,29,0)}
.rbx-chat-list{position:absolute;inset:0;overflow-y:auto;padding:8px 10px;box-sizing:border-box;scrollbar-width:thin;scrollbar-color:rgba(255,255,255,.35) transparent;display:flex;flex-direction:column;justify-content:flex-end;
  -webkit-mask-image:linear-gradient(to bottom,transparent 0,#000 18px);mask-image:linear-gradient(to bottom,transparent 0,#000 18px)}
.rbx-chat-list::-webkit-scrollbar{width:6px}
.rbx-chat-list::-webkit-scrollbar-thumb{background:rgba(255,255,255,.35);border-radius:3px}
.rbx-msg{padding:2px 0;word-wrap:break-word;overflow-wrap:anywhere;user-select:text;-webkit-user-select:text;text-shadow:0 0 2px rgba(0,0,0,.7);transition:opacity .6s;flex:none}
.rbx-msg b{font-weight:700}
.rbx-msg.sys{color:#ffd24a}
.rbx-chat.idle:not(:hover):not(.focus) .rbx-msg{opacity:0}
.rbx-chat-bar{display:flex;align-items:center;height:34px;border-radius:0 0 8px 8px;background:rgba(25,27,29,.3);transition:background .15s;padding:0 4px 0 10px;box-sizing:border-box}
.rbx-chat.focus .rbx-chat-bar{background:rgba(25,27,29,.6)}
.rbx-chat-bar input{flex:1;min-width:0;background:transparent;border:0;outline:0;color:#fff;font:500 14px ${FONT};padding:0;user-select:text;-webkit-user-select:text}
.rbx-chat-bar input::placeholder{color:rgba(255,255,255,.6)}
.rbx-chat-bar button{width:28px;height:28px;border:0;background:transparent;cursor:pointer;padding:0;display:none;align-items:center;justify-content:center}
.rbx-chat.focus .rbx-chat-bar button{display:flex}
.rbx-chat-bar button svg{width:16px;height:16px;fill:#fff;opacity:.8}
.rbx-chat-bar button:hover svg{opacity:1}
`;

const ICON_CHAT = '<svg viewBox="0 0 24 24"><path d="M4 3h16a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2h-6.6L8 22v-4H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/></svg>';
const ICON_SEND = '<svg viewBox="0 0 24 24"><path d="M2 21l21-9L2 3v7l15 2-15 2z"/></svg>';

export function createChat(cfg, { getName, onSend }) {
  const C = Object.assign({ maxMessages: 80, maxLength: 200, bubbleDuration: 15, maxBubbles: 3, bubbleDistance: 100, fadeAfter: 12, cooldown: 0.6 }, cfg.chat || {});
  const state = { typing: false };

  // ---------- CSS + font ----------
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  const lk = document.createElement('link'); lk.rel = 'stylesheet';
  lk.href = 'https://fonts.googleapis.com/css2?family=Montserrat:wght@500;600;700&display=swap';
  document.head.appendChild(lk);
  try { document.fonts.load('500 16px Montserrat'); } catch (e) {}

  // ---------- UI ----------
  const icon = document.createElement('button');
  icon.className = 'rbx-chat-icon'; icon.title = 'Chat'; icon.innerHTML = ICON_CHAT;
  const root = document.createElement('div'); root.className = 'rbx-chat idle';
  root.innerHTML = '<div class="rbx-chat-win"><div class="rbx-chat-list"></div></div><div class="rbx-chat-bar"><input type="text" autocomplete="off" spellcheck="false" placeholder="To chat click here or press / key"><button type="button" title="Send">' + ICON_SEND + '</button></div>';
  document.body.append(icon, root);
  const list = root.querySelector('.rbx-chat-list'), input = root.querySelector('input'), sendBtn = root.querySelector('button');
  input.maxLength = C.maxLength;

  let idleTimer = 0;
  const wake = () => { root.classList.remove('idle'); clearTimeout(idleTimer); idleTimer = setTimeout(() => { if (!state.typing) root.classList.add('idle'); }, C.fadeAfter * 1000); };
  root.addEventListener('mouseenter', wake); root.addEventListener('mousemove', wake);
  wake();

  icon.addEventListener('click', () => { const h = root.classList.toggle('hidden'); icon.classList.toggle('off', h); if (!h) wake(); icon.blur(); });
  // Klick/scroll i chatten ska aldrig styra kameran eller spelet
  for (const ev of ['mousedown', 'wheel', 'touchstart']) { root.addEventListener(ev, e => e.stopPropagation(), { passive: true }); icon.addEventListener(ev, e => e.stopPropagation(), { passive: true }); }

  input.addEventListener('focus', () => { state.typing = true; root.classList.add('focus'); wake(); });
  input.addEventListener('blur', () => { state.typing = false; root.classList.remove('focus'); wake(); });
  input.addEventListener('keydown', e => {
    e.stopPropagation();
    if (e.key === 'Enter') { e.preventDefault(); submit(); }
    else if (e.key === 'Escape') { input.value = ''; input.blur(); }
  });
  input.addEventListener('keyup', e => e.stopPropagation());
  sendBtn.addEventListener('mousedown', e => e.preventDefault()); // behåll fokus
  sendBtn.addEventListener('click', () => submit(true));

  let lastSend = 0;
  function submit(keepFocus) {
    const text = input.value.replace(/\s+/g, ' ').trim().slice(0, C.maxLength);
    const now = performance.now() / 1000;
    if (text) {
      if (now - lastSend < C.cooldown) { system('Du skriver för snabbt. Vänta en liten stund.'); }
      else { lastSend = now; input.value = ''; onSend(text); }
    }
    if (!keepFocus) input.blur();
  }

  function focus() { root.classList.remove('hidden'); icon.classList.remove('off'); input.focus(); }

  function push(el) {
    list.appendChild(el);
    while (list.children.length > C.maxMessages) list.firstChild.remove();
    list.scrollTop = list.scrollHeight;
    wake();
  }
  function system(text) {
    const d = document.createElement('div'); d.className = 'rbx-msg sys'; d.textContent = text; push(d);
  }
  function logMessage(name, text) {
    const d = document.createElement('div'); d.className = 'rbx-msg';
    const b = document.createElement('b'); b.style.color = nameColor(name); b.textContent = name + ':';
    d.append(b, ' ', document.createTextNode(text)); push(d);
  }

  // ---------- Chattbubblor (3D, ovanför huvudet) ----------
  const PX = 22;          // bubbelpixlar per stud
  const SCALE = 2;        // canvas-upplösning
  const tailH = 7;
  const bubbleMap = new Map(); // avatar -> [bubbles, nyast först]

  function wrap(g, text, maxW) {
    const lines = []; let cur = '';
    for (const word of text.split(' ')) {
      let w = word;
      while (g.measureText(w).width > maxW) {           // för långa ord bryts
        let i = w.length; while (i > 1 && g.measureText(w.slice(0, i)).width > maxW) i--;
        if (cur) { lines.push(cur); cur = ''; }
        lines.push(w.slice(0, i)); w = w.slice(i);
      }
      const t = cur ? cur + ' ' + w : w;
      if (cur && g.measureText(t).width > maxW) { lines.push(cur); cur = w; } else cur = t;
    }
    if (cur) lines.push(cur);
    return lines;
  }
  function drawBubble(lines, textW, tail) {
    const padX = 14, padY = 10, lh = 21, r = 12;
    const w = Math.ceil(textW + padX * 2), bh = lines.length * lh + padY * 2, h = bh + (tail ? tailH : 0);
    const c = document.createElement('canvas'); c.width = w * SCALE; c.height = h * SCALE;
    const g = c.getContext('2d'); g.scale(SCALE, SCALE);
    g.fillStyle = 'rgba(250,250,250,0.93)';
    g.beginPath(); g.roundRect ? g.roundRect(0, 0, w, bh, r) : g.rect(0, 0, w, bh); g.fill();
    if (tail) { g.beginPath(); g.moveTo(w / 2 - 7, bh - 1); g.lineTo(w / 2 + 7, bh - 1); g.lineTo(w / 2, bh + tailH); g.closePath(); g.fill(); }
    g.fillStyle = '#393b3d'; g.font = '500 16px ' + FONT; g.textBaseline = 'middle'; g.textAlign = 'left';
    lines.forEach((l, i) => g.fillText(l, padX, padY + lh * i + lh / 2 + 1));
    const t = new THREE.CanvasTexture(c);
    t.minFilter = THREE.LinearFilter; t.generateMipmaps = false; t.anisotropy = 4;
    return { tex: t, w, h };
  }
  const measure = document.createElement('canvas').getContext('2d');

  function addBubble(avatar, text) {
    if (!avatar || !avatar.parent) return;
    measure.font = '500 16px ' + FONT;
    const lines = wrap(measure, text, 240);
    const textW = Math.max(...lines.map(l => measure.measureText(l).width));
    const plain = drawBubble(lines, textW, false), tail = drawBubble(lines, textW, true);
    const mat = new THREE.SpriteMaterial({ map: tail.tex, transparent: true, depthTest: false, depthWrite: false });
    const sprite = new THREE.Sprite(mat); sprite.center.set(0.5, 0); sprite.renderOrder = 10;
    const base = cfg.character.nameTagHeight + 0.9;
    sprite.position.set(0, base, 0);
    avatar.add(sprite);
    const b = { sprite, mat, plain, tail, hasTail: true, age: 0, y: base, base, life: C.bubbleDuration, dying: false };
    sprite.scale.set(0.001, 0.001, 1);
    let arr = bubbleMap.get(avatar); if (!arr) bubbleMap.set(avatar, arr = []);
    arr.unshift(b);
    for (let i = C.maxBubbles; i < arr.length; i++) arr[i].life = Math.min(arr[i].life, arr[i].age + 0.3); // äldsta försvinner snabbt
  }
  function killBubble(avatar, b) {
    avatar.remove(b.sprite); b.mat.dispose(); b.plain.tex.dispose(); b.tail.tex.dispose();
  }

  const _v = new THREE.Vector3();
  function update(dt, camera) {
    for (const [av, arr] of bubbleMap) {
      if (!av.parent) { arr.forEach(b => { b.mat.dispose(); b.plain.tex.dispose(); b.tail.tex.dispose(); }); bubbleMap.delete(av); continue; }
      const far = av.getWorldPosition(_v).distanceTo(camera.position) > C.bubbleDistance;
      let y = cfg.character.nameTagHeight + 0.9;
      for (let i = 0; i < arr.length; i++) {
        const b = arr[i]; b.age += dt;
        if (b.age >= b.life) { killBubble(av, b); arr.splice(i--, 1); continue; }
        const wantTail = i === 0;
        if (wantTail !== b.hasTail) { b.hasTail = wantTail; b.mat.map = (wantTail ? b.tail : b.plain).tex; b.mat.needsUpdate = true; }
        const d = b.hasTail ? b.tail : b.plain;
        const pop = Math.min(1, b.age / 0.15), s = 0.6 + 0.4 * (1 - Math.pow(1 - pop, 3));
        const fade = Math.min(1, (b.life - b.age) / 1) * pop;
        b.y += (y - b.y) * Math.min(1, dt * 14);
        b.sprite.position.y = b.y;
        b.sprite.scale.set(d.w / PX * s, d.h / PX * s, 1);
        b.mat.opacity = fade; b.sprite.visible = !far;
        y += d.h / PX + 0.3;
      }
      if (!arr.length) bubbleMap.delete(av);
    }
  }

  // ---------- Publikt ----------
  function addMessage(name, text, avatar) {
    text = String(text || '').slice(0, C.maxLength);
    if (!text.trim()) return;
    logMessage(name, text);
    addBubble(avatar, text);
  }

  return { state, addMessage, system, update, focus, blur: () => input.blur() };
}
