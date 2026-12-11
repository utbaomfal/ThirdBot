<?php
// Fysik och rörelse. Enheter = studs (Roblox). Ändra, spara, ladda om med Ctrl+F5.
return [
  'player' => [
    'walkSpeed'        => 16,    // gånghastighet. Roblox = 16
    'sprintEnabled'    => false, // Shift = Shift Lock (som i Roblox), därför är spring av
    'sprintMultiplier' => 1.6,
    'acceleration'     => 0,     // 0 = full fart direkt. T.ex. 120 = mjuk start/stopp
    'airControl'       => 1.0,   // styrning i luften: 1 = full, 0 = ingen
    'turnSpeed'        => 18,    // hur snabbt karaktären vänder sig
    'jumpPower'        => 50,    // hoppstyrka. Roblox JumpPower 50. Höjd = jumpPower² / (2 × gravity)
    'gravity'          => 196.2, // Roblox: 196.2 studs/s²
    'maxFallSpeed'     => 400,
    'maxJumps'         => 1,     // 2 = dubbelhopp, 3 = trippelhopp ...
    'holdToJump'       => false, // true = hoppar om och om igen när Space hålls nere
    'jumpBuffer'       => 0.10,  // sek: Space strax före landning räknas ändå
    'coyoteTime'       => 0.10,  // sek: man kan hoppa strax efter att man gått av en kant
    'stepHeight'       => 1.0,   // högsta kant man går upp på utan att hoppa
    'radius'           => 0.72,
    'height'           => 5.2,
    'edgeGrip'         => 0.5,   // 0–1: hur långt över en kant man kan stå
    'worldRadius'      => 480,
    'spawnRadius'      => 3,
  ],
  'collision' => [
    'world'      => true,   // byggnader är solida
    'players'    => true,   // spelare knuffar bort varandra
    'playerPush' => 0.5,
    'standOnPlayers' => true, // man kan stå/hoppa på andra spelare (som Roblox)
    'limbs'      => true,   // armar/ben kan nudda andra spelares armar/ben
    'limbRadius' => 0.58,
    'limbPush'   => 0.12,
  ],
];
