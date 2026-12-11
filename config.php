<?php
// =====================================================================
//  SPELINSTÄLLNINGAR (huvudfil). Fysik  -> physics.php
//  Karaktär/animation -> character.php.  Ändra, spara, Ctrl+F5.
//  Apinator-nycklarna ligger i apinator_config.php (secret skickas aldrig till klienten).
// =====================================================================
return array_merge(require __DIR__ . '/physics.php', require __DIR__ . '/character.php', [

  'title' => 'Sandbox',

  'maxPlayers' => 50,        // max spelare i sandboxen (per spel ställs det in i Studio → Game Settings)

  'camera' => [
    'fov' => 70, 'distance' => 14, 'minDistance' => 5, 'maxDistance' => 60, 'zoomSpeed' => 0.02,
    'pitch' => 0.35, 'minPitch' => 0.05, 'maxPitch' => 1.4,
    'sensitivity' => 0.005, 'invertY' => false,
    'targetHeight' => 3,       // kameran tittar på denna höjd över fötterna
    // Shift Lock: tryck Shift (eller knappen nere till höger). Musen låses, karaktären tittar dit kameran tittar.
    'shiftLock' => ['enabled' => true, 'offset' => 1.75, 'turnSpeed' => 30],
  ],

  // Chatt: tryck / eller Enter för att skriva. Bubblor syns ovanför huvudet.
  'chat' => [
    'maxLength' => 200, 'maxMessages' => 80, 'cooldown' => 0.6,
    'bubbleDuration' => 15, 'maxBubbles' => 3, 'bubbleDistance' => 100,
    'fadeAfter' => 12,         // sek utan aktivitet tills chattrutan tonar ut
  ],

  'world' => [
    'seed' => 1337, 'size' => 1000, 'buildings' => 50,
    'minWidth' => 6, 'maxWidth' => 20, 'minHeight' => 3, 'maxHeight' => 23, 'spread' => 400,
    'groundColor' => '#4f9a43', 'gridColor' => '#3d7c34', 'showGrid' => true,
    'skyColor' => '#87ceeb', 'fogNear' => 150, 'fogFar' => 450,
  ],

  'graphics' => [
    'pixelRatioMax' => 1.5,    // lägre = snabbare på skarpa skärmar
    'antialias' => true, 'shadows' => true,
    'shadowMapSize' => 2048,   // 1024 = snabbare, 4096 = skarpare
    'shadowDistance' => 90, 'showFps' => false,
  ],

  // Roblox-assets (MeshId, textures, sounds) hämtas via asset.php. Publika assets funkar utan inställningar.
  // Egna assets: skapa en Open Cloud API-nyckel (behörighet asset:read) på create.roblox.com och klistra in här. Nyckeln skickas aldrig till webbläsaren.
  'roblox' => ['apiKey' => '', 'placeId' => 0],

  // Konton (sign up / log in). required = true: man måste vara inloggad för att spela. false: gäster får spela (de får ett tillfälligt UserId).
  'accounts' => ['required' => false],

  'network' => [
    'cluster' => 'eu',
    'room' => 'presence-vortex-room-1',
    'sendInterval' => 100,     // ms mellan paket
    'sampleRate' => 30,        // mätningar/s som packas i varje paket
    'interpDelay' => 0.16,     // sek andra spelare visas bakåt i tiden (lägre = snabbare, högre = mjukare)
    'timeout' => 6000,         // ms utan paket tills en spelare tas bort
  ],
]);
