<?php
$cfg = require __DIR__ . '/config.php';
require_once __DIR__ . '/auth_lib.php';
$me = auth_user();
$ver = max(filemtime(__FILE__), ...array_map('filemtime', glob(__DIR__ . '/js/*.js')));
// Byggmarkoer: syns i Team Create-dialogen – sa man DIRECT kan se att den nya koden faktiskt aer deployad
// (faest vaerde per release: gamla releaser har ingen markoer => "okänd – gammal kod?")
$build = 'TC3-legacyfix';
?><!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Studio – <?= htmlspecialchars($cfg['title']) ?></title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Montserrat:wght@500;600;700&family=Source+Sans+3:wght@400;600&display=swap">
<style>
:root{--bg:#232527;--panel:#2d2f31;--panel2:#26282a;--line:#111;--hover:#3c3f42;--text:#e6e6e6;--sub:#9a9c9e;--blue:#0a84ff;--sel:#1e4f8f}
*{box-sizing:border-box}
html,body{margin:0;height:100%;overflow:hidden;background:var(--bg);color:var(--text);font:500 12px/1.3 Montserrat,Arial,sans-serif;user-select:none;-webkit-user-select:none}
#app{display:grid;grid-template-rows:34px auto var(--ribbon-h,74px) minmax(4px,4px) 1fr 22px;height:100%}
#rgrip{background:var(--panel);border-bottom:1px solid var(--line);cursor:ns-resize;position:relative}
#rgrip::after{content:"";position:absolute;left:50%;top:1px;width:36px;height:2px;margin-left:-18px;border-radius:1px;background:#4a4d50}
#rgrip:hover::after{background:var(--blue)}
#top{display:flex;align-items:center;gap:4px;padding:0 10px;background:#191b1d;border-bottom:1px solid var(--line)}
#top b{font-weight:700;margin-right:12px;font-size:13px}
#top a,#top button{color:var(--text);text-decoration:none;background:none;border:0;padding:6px 10px;border-radius:4px;font:600 12px Montserrat,Arial,sans-serif;cursor:pointer}
#top a:hover,#top button:hover{background:var(--hover)}
#top .sp{flex:1}
#top .pub{background:var(--blue);color:#fff}#top .pub:hover{background:#2f97ff}
#top .play{background:#0a8f5a;color:#fff}#top .play:hover{background:#12a96d}
#rtabs{display:flex;gap:2px;background:var(--panel);border-bottom:1px solid var(--line);padding:4px 6px 0}
#rtabs button{border:0;background:none;color:var(--sub);font:700 12px Montserrat,Arial,sans-serif;padding:7px 14px;cursor:pointer;border-radius:6px 6px 0 0}
#rtabs button:hover{background:var(--hover);color:var(--text)}
#rtabs button.on{background:var(--card2);color:var(--text)}
#ribbon{display:flex;align-items:stretch;gap:0;background:var(--panel);padding:4px 6px;overflow-x:auto;overflow-y:auto;height:100%}
#ribbon .grp[data-page]{display:none}
#ribbon .grp[data-page~="home"]{display:flex}
body.running #rtabs{pointer-events:none;opacity:.6}
body.running #rgrip,body.running #sgrip,body.running #pgrip{pointer-events:none}
.grp{display:flex;flex-direction:column;border-right:1px solid #1d1f21;padding:0 8px;flex:0 0 auto}
.grp .row{display:flex;gap:2px;flex:1;align-items:center}
.grp .lbl{text-align:center;color:var(--sub);font-size:10px;padding-top:2px}
.rb{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;min-width:46px;height:46px;padding:2px 6px;background:none;border:1px solid transparent;border-radius:4px;color:var(--text);font:600 10px Montserrat,Arial,sans-serif;cursor:pointer}
.rb svg{width:22px;height:22px;fill:none;stroke:#d8d8d8;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}
.rb:hover{background:var(--hover)}.rb.on{background:var(--sel);border-color:#2f6db5}
.rb:disabled{opacity:.35;pointer-events:none}
.snap{display:flex;flex-direction:column;gap:3px;justify-content:center;font-size:11px}
.snap label{display:flex;align-items:center;justify-content:space-between;gap:8px;color:var(--sub)}
.snap input{width:52px}
input[type=text],input[type=number],select,textarea{background:#1b1d1f;border:1px solid #3d4043;color:var(--text);border-radius:3px;padding:3px 5px;font:500 12px Montserrat,Arial,sans-serif;outline:0;user-select:text;-webkit-user-select:text;min-width:0}
input:focus,select:focus,textarea:focus{border-color:var(--blue)}
#main{display:grid;grid-template-columns:1fr 4px var(--side-w,290px);min-height:0}
#sgrip{background:var(--panel);border-left:1px solid var(--line);cursor:ew-resize;position:relative}
#sgrip::after{content:"";position:absolute;top:50%;left:1px;height:36px;width:2px;margin-top:-18px;border-radius:1px;background:#4a4d50}
#sgrip:hover::after{background:var(--blue)}
#vp{position:relative;min-width:0;min-height:0;background:#87ceeb}
#vp canvas{display:block;width:100%;height:100%}
body.running #ribbon{pointer-events:none}body.running #ribbon .rb{opacity:.35}body.running #ribbon .rb[data-runok]{opacity:1;pointer-events:auto}#top .play.stop{background:#b3261e}
body.running #hint,body.running #guiBox{display:none}
#guiLayer{position:absolute;inset:0;overflow:hidden;pointer-events:none}
#guiBox{position:absolute;display:none;border:2px solid #0a84ff;pointer-events:none;box-sizing:border-box}
#guiBox .gh{position:absolute;width:10px;height:10px;margin:-5px 0 0 -5px;background:#fff;border:1px solid #0a84ff;pointer-events:auto}
#worldGuiLayer{position:absolute;inset:0;overflow:hidden;pointer-events:none}
#guiBox .gh{display:none}#guiBox.h .gh{display:block}
.ex .ic{width:15px;height:15px;border:1px solid #000;border-radius:3px;flex:none;display:inline-flex;align-items:center;justify-content:center;font-style:normal;font-size:9px;font-weight:700;color:#fff}
.ex .nm{overflow:hidden;text-overflow:ellipsis}.ex .cl{color:var(--sub);font-size:10px;margin-left:2px;overflow:hidden;text-overflow:ellipsis}
.ex{position:relative}.ex.dragging{opacity:.4}
.ex.dz-before::before,.ex.dz-after::after{content:"";position:absolute;left:0;right:0;height:2px;background:#4da3ff}
.ex.dz-before::before{top:0}.ex.dz-after::after{bottom:0}.ex.dz-in{background:#245a96;outline:1px solid #4da3ff}
.ctx.ins{width:240px;max-height:70vh;display:flex;flex-direction:column;padding:6px}
.ctx.ins .ititle{padding:2px 6px 6px;color:var(--sub);font-size:11px;cursor:default}.ctx.ins .isearch{margin:0 0 4px;width:100%}
.ctx.ins .ilist{overflow:auto;flex:1;min-height:0;overscroll-behavior:contain}.ctx.ins .ihead{padding:6px 6px 2px;color:var(--sub);font-size:10px;font-weight:700;text-transform:uppercase;cursor:default}
.ctx.ins .ihead:hover,.ctx.ins .ititle:hover{background:none}
.ctx.ins .iitem{display:flex;align-items:center;gap:8px;padding:4px 8px}
.ctx.ins .iitem i{width:16px;height:16px;border-radius:3px;display:inline-flex;align-items:center;justify-content:center;font-style:normal;font-size:9px;font-weight:700;color:#fff;flex:none}
.warn{color:#e8b04a}.pr small{color:var(--sub)}
.ex .plus{margin-left:auto;display:none;width:18px;height:18px;line-height:16px;text-align:center;border-radius:3px;background:#3d4043;color:#fff;font-weight:700}
.ex:hover .plus{display:block}.ex .plus:hover{background:var(--blue)}
.ex .car{width:10px;flex:none;color:var(--sub);font-size:9px;text-align:center}
.ex i.gui{display:inline-flex;align-items:center;justify-content:center;font-style:normal;font-size:8px;font-weight:700;background:#3a6fb5;color:#fff;border-color:#1d3f6e}
.ctx{position:fixed;z-index:70;background:#2d2f31;border:1px solid #000;border-radius:5px;padding:4px;min-width:140px;box-shadow:0 6px 20px #000a}
.ctx div{padding:6px 10px;border-radius:3px;cursor:pointer}.ctx>div:hover,.ctx .iitem:hover,.ctx .ilist>div.iitem:hover{background:var(--blue)}.ctx.ins>div:hover,.ctx.ins .ilist:hover{background:none}.ctx.ins .iitem:hover{background:var(--blue)}
.pr .two{display:flex;gap:3px;flex:1}.pr .two input{width:0;flex:1}
#hint{position:absolute;left:10px;bottom:8px;color:#fff;font-size:11px;text-shadow:0 0 3px #000;pointer-events:none;opacity:.8}
#side{display:grid;grid-template-rows:var(--ex-h,38%) 4px minmax(80px,1fr);min-height:0;background:var(--panel)}
#pgrip{background:var(--panel);border-top:1px solid var(--line);border-bottom:1px solid var(--line);cursor:ns-resize;position:relative}
#pgrip::after{content:"";position:absolute;top:50%;left:50%;width:36px;height:2px;margin:-1px 0 0 -18px;border-radius:1px;background:#4a4d50}
#pgrip:hover::after{background:var(--blue)}
.pn{display:flex;flex-direction:column;min-height:0}
.pn h3{margin:0;padding:6px 10px;background:#191b1d;font-size:11px;font-weight:700;letter-spacing:.3px;border-bottom:1px solid var(--line)}
.pn .body{overflow:auto;flex:1;padding:4px 0}
.ex{display:flex;align-items:center;gap:6px;padding:3px 10px;cursor:pointer;white-space:nowrap}
.ex:hover{background:var(--hover)}.ex.on{background:var(--sel)}
.ex i{width:12px;height:12px;border:1px solid #000;flex:none;display:inline-block}
.ex i.ball{border-radius:50%}.ex i.cylinder{border-radius:3px/6px}.ex i.spawn{border-style:dashed}
.ex span{overflow:hidden;text-overflow:ellipsis}
.ex.root{color:var(--sub);cursor:default;font-weight:700}
.sec{padding:6px 10px 2px;color:var(--sub);font-weight:700;font-size:10px;text-transform:uppercase;letter-spacing:.4px}
.pr{display:flex;align-items:center;gap:6px;padding:2px 10px}
.pr>label{width:86px;flex:none;color:#c3c5c7}
.pr input[type=text],.pr input[type=number],.pr select{flex:1;width:0}
.pr .xyz{display:flex;gap:3px;flex:1}.pr .xyz input{width:0;flex:1}
.pr input[type=color]{width:34px;height:22px;padding:0;border:1px solid #3d4043;background:none;border-radius:3px;cursor:pointer}
.pr input[type=checkbox]{width:15px;height:15px}
.none{padding:14px 10px;color:var(--sub)}
#status{display:flex;align-items:center;gap:16px;padding:0 10px;background:#191b1d;border-top:1px solid var(--line);color:var(--sub);font-size:11px}
.ov{position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:50;display:flex;align-items:center;justify-content:center}
.dlg{width:min(440px,92vw);background:var(--panel);border:1px solid #000;border-radius:8px;padding:18px;box-shadow:0 10px 40px #000a}
.dlg h2{margin:0 0 12px;font-size:16px}
.dlg .f{display:flex;flex-direction:column;gap:4px;margin-bottom:10px}
.dlg .f input,.dlg .f textarea{width:100%;font-size:13px;padding:7px 8px}
.dlg .acts{display:flex;justify-content:flex-end;gap:8px;margin-top:14px}
.b{height:32px;padding:0 16px;border:0;border-radius:5px;background:#4a4d50;color:#fff;font:700 12px Montserrat,Arial,sans-serif;cursor:pointer}
.b.p{background:var(--blue)}.b.g{background:#0a8f5a}.b:hover{filter:brightness(1.15)}
.dlg a{color:#6cb6ff;word-break:break-all;user-select:text}
#toast{position:fixed;left:50%;bottom:40px;transform:translateX(-50%);background:#000c;color:#fff;padding:8px 14px;border-radius:6px;z-index:60;opacity:0;transition:opacity .2s;pointer-events:none}
#toast.on{opacity:1}
#err{display:none;position:fixed;left:8px;right:8px;bottom:30px;background:#7a0000ee;color:#fff;font:12px monospace;padding:10px;z-index:99;white-space:pre-wrap;max-height:40vh;overflow:auto;user-select:text}

/* Startskärm (som Roblox Studios Home) */
#home{position:fixed;inset:0;z-index:60;background:#1e2022;display:flex;font-family:Montserrat,Arial,sans-serif}#home[hidden]{display:none}
#home aside{width:210px;background:#17191a;padding:16px 10px;display:flex;flex-direction:column;gap:4px;border-right:1px solid #000}
#home aside .hb{font-weight:800;font-size:18px;padding:4px 10px 16px}#home aside button,#home aside a{display:flex;align-items:center;gap:8px;text-align:left;border:0;background:none;color:#c9cbcd;font:600 13px Montserrat,Arial,sans-serif;padding:10px 12px;border-radius:6px;cursor:pointer;text-decoration:none}
#home aside button:hover,#home aside a:hover{background:#26292b;color:#fff}#home aside button.on{background:#2f3337;color:#fff}#home aside .sp{flex:1}#home .usr{padding:10px 12px;color:#9a9c9e;font-size:12px}
#home main{flex:1;overflow:auto;padding:26px 34px 50px}#home h2{margin:0 0 4px;font-size:22px;font-weight:800;color:#fff}#home p.s{margin:0 0 20px;color:#9a9c9e;font-size:13px}
.tgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:16px}
.tc{background:#2a2d30;border-radius:10px;overflow:hidden;cursor:pointer;border:2px solid transparent;transition:transform .12s,border-color .12s;text-align:left;padding:0;color:inherit;font:inherit}.tc:hover{transform:translateY(-3px);border-color:#0a84ff}
.tc .tp{height:130px;display:flex;align-items:center;justify-content:center;font-size:44px;background-size:cover;background-position:center}.tc .tn{padding:10px 12px 2px;font-weight:700;font-size:14px;color:#fff}.tc .td{padding:0 12px 12px;color:#9a9c9e;font-size:12px;line-height:1.4}
#home .msg{padding:30px;background:#26292b;border-radius:10px;color:#9a9c9e;line-height:1.7}#home .msg a{color:#7da4ff}
#home .x{position:absolute;right:16px;top:12px;background:none;border:0;color:#9a9c9e;font-size:22px;cursor:pointer}#home .x:hover{color:#fff}
.gname{margin:0 10px 0 4px;color:#9a9c9e;font-weight:600;max-width:260px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.gname i{font-style:normal;margin-left:8px;padding:2px 8px;border-radius:99px;background:#3a3d40;font-size:10px}.gname i.pub{background:#1f6b45;color:#dff}
.ov .dlg .tabs{display:flex;gap:4px;border-bottom:1px solid #3a3d40;margin:-4px 0 14px}.dlg .tabs button{border:0;background:none;color:#9a9c9e;font:700 12px Montserrat,Arial,sans-serif;padding:8px 12px;cursor:pointer;border-bottom:2px solid transparent}.dlg .tabs button.on{color:#fff;border-color:#0a84ff}
.dlg .hint{color:#9a9c9e;font-size:11px;line-height:1.5;margin-top:4px}.dlg .chk{display:flex;gap:8px;align-items:flex-start;padding:6px 0;font-size:12px;color:#e6e6e6;cursor:pointer}.dlg .chk input{margin-top:2px;width:auto}.dlg .chk b{display:block;font-weight:700}.dlg .warn{background:#3a2d12;color:#ffd58a;padding:8px 10px;border-radius:6px;font-size:11px;line-height:1.5;margin-top:6px}
</style>
</head>
<body>
<div id="home" hidden>
  <aside><div class="hb">Studio</div>
    <button data-tab="mine" class="on">📁 My Creations</button>
    <button data-tab="all">🌐 All Games</button>
    <button data-tab="new">＋ New</button>
    <span class="sp"></span>
    <a href="./">⌂ Back to Home</a>
    <div class="usr" id="h-user"></div></aside>
  <main>
    <section id="h-mine"><h2>My Creations</h2><p class="s">Games you have published. Click one to open it in Studio.</p><div id="mgrid" class="tgrid"></div></section>
    <section id="h-all" hidden><h2>All Games</h2><p class="s">Browse every published game here. Only the game owner can edit it – open your own games under Mine.</p><div id="agrid" class="tgrid"></div></section>
    <section id="h-new" hidden><h2>New game</h2><p class="s">Pick a template to start from. A new game has to be published once to be saved online.</p><div id="tgrid" class="tgrid"></div></section>
  </main>
  <button class="x" id="h-close" title="Close" hidden>✕</button>
</div>
<div id="app">
  <div id="top">
    <b>Studio</b><span class="gname" id="gname"></span>
    <button id="b-new">New</button>
    <button id="b-set" title="Game Settings: info, permissions, API services, HTTP, age guidelines">⚙ Game Settings</button>
    <button id="b-team" hidden title="Team Create: collaborators, roles and live status">👥 Team Create</button>
    <a href="./">Home</a>
    <span class="sp"></span>
<?php if ($me): ?>
    <span title="User ID <?= (int)$me['id'] ?>" style="color:var(--sub);font-size:12px;margin-right:8px">👤 <?= htmlspecialchars($me['username']) ?></span>
<?php else: ?>
    <a href="login.php?next=studio.php" style="margin-right:6px">Log In</a>
<?php endif; ?>
    <button id="b-play" class="play">▶ Play</button>
    <button id="b-pub" class="pub">Publish</button>
  </div>
  <div id="rtabs">
    <button data-rtab="home" class="on">Home</button>
    <button data-rtab="model">Model</button>
    <button data-rtab="ui">UI</button>
    <button data-rtab="scripts">Scripts</button>
    <button data-rtab="view">View</button>
  </div>
  <div id="ribbon">
    <div class="grp" data-page="home on"><div class="row">
      <button class="rb" data-tool="look" title="Look (1): left-click + drag looks around"><svg viewBox="0 0 24 24"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>Look</button>
      <button class="rb" data-tool="select" title="Select (2): click objects to select them"><svg viewBox="0 0 24 24"><path d="M5 3l14 8-6 2 4 7-3 1.5-4-7-5 4z"/></svg>Select</button>
      <button class="rb" data-tool="move" title="Move (3)"><svg viewBox="0 0 24 24"><path d="M12 2v20M2 12h20M12 2l-3 3M12 2l3 3M12 22l-3-3M12 22l3-3M2 12l3-3M2 12l3 3M22 12l-3-3M22 12l-3 3"/></svg>Move</button>
      <button class="rb" data-tool="scale" title="Scale (4)"><svg viewBox="0 0 24 24"><rect x="4" y="9" width="11" height="11"/><path d="M15 9l5-5M14 4h6v6"/></svg>Scale</button>
    </div><div class="lbl">Tools</div></div>
    <div class="grp"><div class="row">
      <button class="rb" data-add="block" title="Insert Block"><svg viewBox="0 0 24 24"><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9zM12 12l8-4.5M12 12v9M12 12L4 7.5"/></svg>Block</button>
      <button class="rb" data-add="ball" title="Insert Ball"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><ellipse cx="12" cy="12" rx="8" ry="3"/></svg>Ball</button>
      <button class="rb" data-add="cylinder" title="Insert Cylinder"><svg viewBox="0 0 24 24"><ellipse cx="12" cy="6" rx="7" ry="2.5"/><path d="M5 6v12c0 1.5 3 2.5 7 2.5s7-1 7-2.5V6"/></svg>Cylinder</button>
      <button class="rb" data-add="wedge" title="Insert WedgePart"><svg viewBox="0 0 24 24"><path d="M3 19h18V8zM3 19V8"/></svg>Wedge</button>
      <button class="rb" data-add="spawn" title="Insert SpawnLocation"><svg viewBox="0 0 24 24"><rect x="3" y="14" width="18" height="5" rx="1"/><path d="M12 3v8M8.5 7.5L12 11l3.5-3.5"/></svg>Spawn</button>
      <button class="rb" id="b-obj" title="Insert any object (Model, Terrain, ParticleEmitter, UIGradient …)"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v10M7 12h10"/></svg>Object…</button>
    </div><div class="lbl">Insert</div></div>
    <div class="grp" data-page="scripts"><div class="row">
      <button class="rb" id="b-scr" title="Script – runs on the (emulated) server. Goes into ServerScriptService."><svg viewBox="0 0 24 24"><path d="M7 3h8l4 4v14H7zM15 3v4h4M10 12h6M10 16h6"/></svg>Script</button>
      <button class="rb" id="b-lscr" title="LocalScript – runs on the client"><svg viewBox="0 0 24 24"><path d="M7 3h8l4 4v14H7zM15 3v4h4M10 13l2 2 3-4"/></svg>Local</button>
      <button class="rb" id="b-mod" title="ModuleScript – use with require(). Goes into ReplicatedStorage."><svg viewBox="0 0 24 24"><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9"/></svg>Module</button>
      <button class="rb" id="b-rev" title="RemoteEvent (ReplicatedStorage)"><svg viewBox="0 0 24 24"><path d="M4 8h14l-3-3M20 16H6l3 3"/></svg>Event</button>
      <button class="rb" id="b-rfn" title="RemoteFunction (ReplicatedStorage)"><svg viewBox="0 0 24 24"><path d="M4 8h14l-3-3M20 16H6l3 3M12 11v2"/></svg>Function</button>
      <button class="rb" id="b-val" title="Values: StringValue, NumberValue, IntValue, BoolValue, ObjectValue, Color3Value, Vector3Value"><svg viewBox="0 0 24 24"><rect x="4" y="6" width="16" height="12" rx="2"/><path d="M8 12h8"/></svg>Value…</button>
    </div><div class="lbl">Scripting</div></div>
    <div class="grp" data-page="model"><div class="row">
      <button class="rb" id="b-cg" title="Collision Groups (PhysicsService): create groups for this game. Set them on parts with the CollisionGroup property – parts in groups that are not set collidable do not collide."><svg viewBox="0 0 24 24"><circle cx="8" cy="12" r="4"/><circle cx="16" cy="12" r="4"/></svg>Collision Groups</button>
      <button class="rb" id="b-imp" title="Import a Roblox file: .rbxl .rbxm .rbxlx .rbxmx"><svg viewBox="0 0 24 24"><path d="M12 3v12M7 10l5 5 5-5M4 19h16"/></svg>Import</button>
      <button class="rb" id="b-mesh" title="Insert a MeshPart from a MeshId (+ TextureID), same format as Roblox Studio"><svg viewBox="0 0 24 24"><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9M8 5.3l8 4.5M16 5.3l-8 4.5"/></svg>Mesh</button>
      <button class="rb" id="b-snd" title="Insert a Sound from a SoundId"><svg viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9zM16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11"/></svg>Sound</button>
    </div><div class="lbl">Roblox assets</div></div>
    <input type="file" id="f-imp" accept=".rbxl,.rbxm,.rbxlx,.rbxmx" hidden>
    <div class="grp" data-page="home on"><div class="row">
      <button class="rb" id="b-dup" title="Duplicate (Ctrl+D)"><svg viewBox="0 0 24 24"><rect x="8" y="8" width="12" height="12" rx="1"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/></svg>Duplicate</button>
      <button class="rb" id="b-del" title="Delete (Del)"><svg viewBox="0 0 24 24"><path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/></svg>Delete</button>
      <button class="rb" id="b-rot" title="Rotate 90° (R)"><svg viewBox="0 0 24 24"><path d="M20 12a8 8 0 1 1-3-6.2M20 4v5h-5"/></svg>Rotate 90°</button>
      <button class="rb" id="b-anc" title="Anchored"><svg viewBox="0 0 24 24"><circle cx="12" cy="5" r="2"/><path d="M12 7v13M6 12h12M5 15c0 3 3 5 7 5s7-2 7-5"/></svg>Anchor</button>
      <button class="rb" id="b-col" title="CanCollide"><svg viewBox="0 0 24 24"><rect x="3" y="8" width="8" height="8"/><rect x="13" y="8" width="8" height="8" stroke-dasharray="2 2"/></svg>Collide</button>
    </div><div class="lbl">Edit</div></div>
    <div class="grp" data-page="ui"><div class="row">
      <button class="rb" data-gadd="ScreenGui" title="Insert ScreenGui into StarterGui"><svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="1"/><path d="M3 9h18"/></svg>ScreenGui</button>
      <button class="rb" data-gadd="Frame" title="Insert Frame"><svg viewBox="0 0 24 24"><rect x="5" y="6" width="14" height="12" rx="1"/></svg>Frame</button>
      <button class="rb" data-gadd="TextLabel" title="Insert TextLabel"><svg viewBox="0 0 24 24"><path d="M6 7h12M12 7v11M9 18h6"/></svg>Label</button>
      <button class="rb" data-gadd="TextButton" title="Insert TextButton"><svg viewBox="0 0 24 24"><rect x="3" y="8" width="18" height="8" rx="3"/><path d="M9 12h6"/></svg>Button</button>
      <button class="rb" id="b-bb" title="Insert a BillboardGui + TextLabel into the selected Part (200×50 px, StudsOffset 0,3,0 – shrinks when you walk away)"><svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="9" rx="1"/><path d="M12 13v8M8 21h8"/></svg>Billboard</button>
      <button class="rb" data-gadd="UICorner" title="Insert UICorner into the selected UI object"><svg viewBox="0 0 24 24"><path d="M5 19V11a6 6 0 0 1 6-6h8"/></svg>UICorner</button>
      <button class="rb" data-gadd="UIStroke" title="Insert UIStroke into the selected UI object"><svg viewBox="0 0 24 24"><rect x="4" y="6" width="16" height="12" rx="2" stroke-width="3"/></svg>UIStroke</button>
      <button class="rb" data-gadd="UIGradient" title="Insert UIGradient into the selected UI object"><svg viewBox="0 0 24 24"><rect x="4" y="6" width="16" height="12" rx="1"/><path d="M8 6v12M12 6v12M16 6v12" stroke-dasharray="1 2"/></svg>UIGradient</button>
    </div><div class="lbl">UI</div></div>
    <div class="grp" data-page="view"><div class="row">
      <button class="rb" id="b-free" title="Free look (Tab): the mouse is locked so you can look anywhere without holding a button. Esc or Tab to exit."><svg viewBox="0 0 24 24"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>Free look</button>
    </div><div class="lbl">Camera</div></div>
    <div class="grp" data-page="model"><div class="snap">
      <label>Move snap <input type="number" id="snap-move" value="1" min="0" step="0.5"></label>
      <label>Scale snap <input type="number" id="snap-scale" value="1" min="0" step="0.5"></label>
    </div><div class="lbl">Grid</div></div>
    <div class="grp" data-page="home on"><div class="row">
      <button class="rb" id="b-undo" title="Undo (Ctrl+Z)"><svg viewBox="0 0 24 24"><path d="M9 7L4 12l5 5M4 12h10a6 6 0 0 1 0 12"/></svg>Undo</button>
      <button class="rb" id="b-redo" title="Redo (Ctrl+Y)"><svg viewBox="0 0 24 24"><path d="M15 7l5 5-5 5M20 12H10a6 6 0 0 0 0 12"/></svg>Redo</button>
    </div><div class="lbl">History</div></div>
  </div>
  <div id="rgrip" title="Drag: resize ribbon · double-click: collapse/expand"></div>
  <div id="main">
    <div id="vp"><div id="worldGuiLayer"></div><div id="guiLayer"></div><div id="guiBox"></div><div id="hint">Left-click + drag: look · W A S D Q E: fly · Tab: free look · Scroll: zoom · Shift: slow · F: focus · 1 Look · 2 Select · 3 Move · 4 Scale · R: rotate</div></div>
    <div id="sgrip" title="Drag: resize side panels"></div>
    <div id="side">
      <div class="pn"><h3>EXPLORER</h3><div class="body" id="explorer"></div></div>
      <div id="pgrip" title="Drag: resize Explorer / Properties"></div>
      <div class="pn"><h3>PROPERTIES</h3><div class="body" id="props"></div></div>
    </div>
  </div>
  <div id="status"><span id="st-tool"></span><span id="st-sel"></span><span id="st-parts"></span><span id="st-save" style="margin-left:auto"></span></div>
</div>
<div id="toast"></div><pre id="err"></pre>
<script>window.STUDIO_CFG = <?= json_encode(['title' => $cfg['title'], 'user' => $me ? ['id' => $me['id'], 'username' => $me['username'], 'display' => $me['display']] : null, 'character' => $cfg['character'], 'animation' => $cfg['animation'], 'build' => $build], JSON_HEX_TAG | JSON_HEX_AMP) ?>;
window.addEventListener('error', e => { const x = document.getElementById('err'); x.style.display = 'block'; x.textContent += 'Fel: ' + e.message + ' (' + (e.filename || '').split('/').pop() + ':' + e.lineno + ')\n'; });
window.addEventListener('unhandledrejection', e => { const x = document.getElementById('err'); x.style.display = 'block'; x.textContent += 'Fel: ' + (e.reason && (e.reason.stack || e.reason.message) || e.reason) + '\n'; });</script>
<script>window.RBX_SCHEMA = <?= trim(file_get_contents(__DIR__ . '/schema.json')) ?>;</script>
<script src="https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"></script>
<script type="module" src="js/studio.js?v=<?= $ver ?>"></script>
</body>
</html>
