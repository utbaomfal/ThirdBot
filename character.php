<?php
// Karaktär (Roblox R6-rigg) och animationer.
return [
  'character' => [
    'scale'         => 1,      // storlek (2 = dubbelt så stor, fysiken följer med)
    'skin'          => '#f5cd30',
    'torsoColors'   => ['#0d69ac', '#c4281c', '#287f47', '#da8541', '#6b327c', '#008f9c', '#f5cd30', '#4b974b'],
    'legColors'     => ['#a4bd47', '#203a56', '#1b2a35', '#6c6e68', '#287f47', '#5a4c42', '#0d69ac', '#7b2e2f'],
    'face'          => true,
    'nameTag'       => true,
    'nameTagHeight' => 6.4,
  ],
  // Klassiska Roblox R6-animationer (som Animate-scriptet). Vinklar i radianer.
  'animation' => [
    'walkAmplitude'    => 1.0,   // hur långt armar/ben svänger (Roblox = 1)
    'walkFrequency'    => 9,     // gå-tempo i rad/s (Roblox = 9)
    'scaleWithSpeed'   => true,  // snabbare steg när man springer
    'referenceSpeed'   => 16,    // fart där tempot är normalt
    'walkMotorSpeed'   => 9,     // maxhastighet för leder vid gång (0.15 rad/frame × 60)
    'airMotorSpeed'    => 30,    // maxhastighet vid hopp/fall (0.5 rad/frame × 60)
    'jumpArmAngle'     => 3.14,  // hopp: armarna rakt upp
    'fallArmAngle'     => 1.0,   // fall: armarna lite framåt
  ],
];
