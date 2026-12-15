// Script Editor i stil med Roblox Studio. Stor kodeditor med tabs (flera scripts samtidigt),
// Luau-syntaxfarger, autocomplete mot en Roblox API-databas, radnummer, felmarkering,
// find/replace, auto-indrag, blockkommandon m.m. Allt fungerar paa riktigt: sparar Source,
// korsSyntax-koll via luau.js och felrad markeras direkt.
// Exporterar createScriptEditor(opts) + highlight/localVars/membersOf foer test.
const Q = new URL(import.meta.url).search;
const LUA = await import('./luau.js' + Q);

const escHtml = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// ===================== Roblox/Luau API-databas =====================
// kind: f=funktion p=egenskap e=event c=klass s=service v=varde k=keyword g=global d=datatyp
const KW = new Set(['and','break','do','else','elseif','end','false','for','function','if','in','local','nil','not','or','repeat','return','then','true','until','while','continue','self','export']);

const GLOBAL_DOC = {
  game: 'Roten till Roblox-hierarkin. Har alla tjänster: game:GetService("Players") etc.',
  workspace: 'Workspace: alla fysiska delar i världen. Kortform för game.Workspace.',
  script: 'Det här skriptet (Script/LocalScript/ModuleScript). Har Source, Name, Parent.',
  Enum: 'Alla Roblox-enums, t.ex. Enum.Material.Neon, Enum.KeyCode.X, Enum.ThumbnailType.HeadShot.',
  Instance: 'Instance.new(className, parent) skapar nya instanser.',
  Vector3: '3D-vektor (x, y, z). Vector3.new(0, 5, 0). Har Magnitude, Unit, metoder.',
  Vector2: '2D-vektor (x, y) för UI och 2D-beräkningar.',
  CFrame: 'Position + rotation i 3D. CFrame.new(pos) · CFrame.lookAt(from, to).',
  Color3: 'Färg i RGB 0–1. Color3.fromRGB(255, 0, 0), Color3.new(r, g, b).',
  UDim2: 'Storlek/position för GUI. UDim2.new(xScale, xOffset, yScale, yOffset).',
  UDim: 'Enskild skal+offset, t.ex. för UIStroke.Thickness-gränser.',
  TweenInfo: 'Inställningar för TweenService:Create: tid, easing, upprepning.',
  Ray: 'Ray.new(origin, direction) för raycasts.',
  Random: 'Random.new():NextNumber(min, max) / NextInteger för slump.',
  BrickColor: 'Äldre färg-typ, t.ex. BrickColor.new("Bright red").',
  NumberRange: 'NumberRange.new(min, max) – används av partiklar/ ljus.',
  task: 'task.wait(sek), task.spawn(fn), task.delay(tid, fn) – modern tidsstyrning.',
  math: 'math.pi, math.floor, math.abs, math.random, math.clamp, math.huge m.fl.',
  string: 'string.format, string.sub, string.split, string.rep, string.upper m.fl.',
  table: 'table.insert, table.remove, table.find, table.sort, table.clone m.fl.',
  os: 'os.time(), os.clock(), os.date() – systemtid.',
  utf8: 'utf8.char, utf8.codes, utf8.len – Unicode-hantering.',
  warn: 'warn(...) skriver en varning till utdata/konsolen.',
  print: 'print(...) skriver till utdata/konsolen.',
  pcall: 'pcall(fn) – kör skyddat, returnerar ok + resultat/fel.',
  require: 'require(ModuleScript) kör modulen och returnerar dess returvärde.',
  typeof: 'typeof(v) – Roblox-typ som sträng ("Instance", "Vector3", "string"...).',
  tostring: 'tostring(v) – textrepresentation.',
  tonumber: 'tonumber(s) – text till tal (nil om ogiltigt).',
  assert: 'assert(villkor, msg) – kastar fel om villkoret är falskt.',
  select: 'select(n, ...) – plockar argument ur varargs.',
  unpack: 'unpack(t) / table.unpack – listar tabell som flera returvärden.',
  next: 'next(t) – nästa nyckel i en tabell (används av pairs).',
  ipairs: 'ipairs(t) – numrerad loop över en tabell.',
  pairs: 'pairs(t) – loop över alla nyckel/värde-par.',
  setmetatable: 'setmetatable(t, mt) – metatabell (OOP i Luau).',
  getmetatable: 'getmetatable(t) – hämtar metatabellen.',
  waitForChild: 'inst:WaitForChild("Namn") – vänta tills ett barn finns.',
  collectgarbage: 'collectgarbage() – sophämtning (sällan behövd).',
};

const DATA_TYPES = { Vector3: 1, Vector2: 1, CFrame: 1, Color3: 1, UDim2: 1, UDim: 1, TweenInfo: 1, Ray: 1, Random: 1, BrickColor: 1, NumberRange: 1, NumberSequence: 1, ColorSequence: 1, Rect: 1, Region3: 1 };

const SERVICES = ['Players','Workspace','Lighting','ReplicatedStorage','ServerStorage','ServerScriptService','StarterGui','StarterPlayer','RunService','UserInputService','TweenService','HttpService','DataStoreService','SoundService','TeleportService','CollectionService','ContextActionService','Debris','Chat','Teams','MarketplaceService','BadgeService','PhysicsService','PathfindingService'];

const ENUMS = {
  Material: { doc: 'Delens material – påverkar utseende och fysikljud.', items: ['Plastic','Wood','WoodPlanks','Concrete','Metal','CorrodedMetal','DiamondPlate','Foam','Grass','Ice','Marble','Granite','Brick','Pebble','Sand','Fabric','Slate','SmoothPlastic','Neon','Glass','ForceField'] },
  KeyCode: { doc: 'Tangenter för UserInputService/InputObject.', items: ['A','B','C','D','E','F','G','H','I','J','K','L','M','N','O','P','Q','R','S','T','U','V','W','X','Y','Z','Space','Return','Escape','Tab','Up','Down','Left','Right','LeftShift','RightShift','LeftControl','RightControl','LeftAlt','One','Two','Three','Four','Five','F'] },
  ThumbnailType: { doc: 'Typ av spelarporträtt för Players:GetUserThumbnailAsync.', items: ['HeadShot','AvatarBust','AvatarThumbnail'] },
  ThumbnailSize: { doc: 'Storlek på spelarporträtt.', items: ['Size48x48','Size60x60','Size100x100','Size150x150','Size180x180','Size420x420'] },
  HumanoidStateType: { doc: 'Humanoids tillståndsmaskin.', items: ['Jumping','Freefall','Landed','Running','RunningNoPhysics','Seated','PlatformStanding','Dead','Physics','GettingUp','Swimming','Climbing'] },
  UserInputType: { doc: 'Typ av input (mus/tangent/pekare).', items: ['MouseButton1','MouseButton2','MouseMovement','Keyboard','Touch','Gamepad1','TextInput'] },
  EasingStyle: { doc: 'Tweens easing-kurva.', items: ['Linear','Sine','Back','Bounce','Elastic','Exponential','Cubic','Quad','Quart','Quint'] },
  EasingDirection: { doc: 'Tweens easing-riktning.', items: ['In','Out','InOut'] },
  FillDirection: { doc: 'Riktning för UIListLayout/UIGridLayout.', items: ['Horizontal','Vertical'] },
  TextAlignX: { doc: 'Textjustering horisontellt (TextLabel).', items: ['Left','Center','Right'] },
  BodyPart: { doc: 'Kroppsdelar (t.ex. GetPartsObscuringTarget).', items: ['Head','Torso','LeftArm','RightArm','LeftLeg','RightLeg'] },
  NormalId: { doc: 'Riktningar: Top/Bottom/Front/Back/Left/Right.', items: ['Top','Bottom','Front','Back','Left','Right'] },
  Font: { doc: 'Texttypsnitt för GUI.', items: ['Legacy','Arial','ArialBold','SourceSans','SourceSansBold','SourceSansSemibold','Code','Gotham','GothamMedium','GothamBold','Bangers','Creepster'] },
};

// M(name, kind, doc) – kort helper foer medlemmar. falt `t` = tippad mottagare foer kedjning (a.b.)
const M = (name, kind, doc, t) => t ? { name, kind, doc, t } : { name, kind, doc };
const INSTANCE_BASE = [
  M('Name', 'p', 'Instansens namn (syns i Explorer).', 's-str'),
  M('Parent', 'p', 'Instansens förälder i trädet.', 'u'),
  M('ClassName', 'p', 'Läsklassnamn, t.ex. "Part".'),
  M('Destroy', 'f', 'inst:Destroy() – tar bort instansen permanent.'),
  M('Clone', 'f', 'inst:Clone() – returns en kopia (Source/ej arkiverade barn).', 'u'),
  M('FindFirstChild', 'f', 'inst:FindFirstChild("Namn") – barn eller nil.', 'u'),
  M('FindFirstChildOfClass', 'f', 'inst:FindFirstChildOfClass("Humanoid") – första barnet av klass.', 'u'),
  M('WaitForChild', 'f', 'inst:WaitForChild("Namn") – väntar tills barnet finns.', 'u'),
  M('GetChildren', 'f', 'inst:GetChildren() – array av direkt underliggande instanser.'),
  M('GetDescendants', 'f', 'inst:GetDescendants() – hela underträdet som array.'),
  M('IsA', 'f', 'inst:IsA("BasePart") – true om instansen är/ärver klassen.'),
  M('IsAncestorOf', 'f', 'inst:IsAncestorOf(x) – true om x ligger under instansen.'),
  M('GetPropertyChangedSignal', 'f', 'inst:GetPropertyChangedSignal("X"):Connect(fn).'),
  M('ChildAdded', 'e', 'Utlöses när ett barn läggs till.'),
  M('ChildRemoved', 'e', 'Utlöses när ett barn tas bort.'),
  M('AncestryChanged', 'e', 'Utlöses när någon förädre ändras.'),
  M('Destroying', 'e', 'Utlöses precis innan Destroy.'),
];
const MEMBERS = {
  Instance: INSTANCE_BASE,
  DataModel: [M('GetService', 'f', 'game:GetService("Namn") – hämtar (eller startar) en tjänst.', 'u'), M('Workspace', 'p', 'game.Workspace – kortform.', 'class:Workspace'), M('Players', 'p', 'game.Players.', 'service:Players'), M('Lighting', 'p', 'game.Lighting – ljus/miljö.', 'service:Lighting'), M('PlaceId', 'p', 'Aktuella platsens id.'), M('JobId', 'p', 'Serverns unika id.')],
  Workspace: [M('Gravity', 'p', 'Gravitation (studios/s²), default 196.2.'), M('CurrentCamera', 'p', 'Aktiva kameran.', 'class:Camera'), M('Parts', 'p', 'GetPartBoundsInBox-miljö (query-API).'), M('Raycast', 'f', 'workspace:Raycast(origin, dir, params) – raycast.', 'u'), M('FindFirstChildOfClass', 'f', 't.ex. Humanoid / Camera.', 'u'), M('Terrain', 'p', 'Terrains-objektet.')],
  BasePart: [M('Position', 'p', 'Delens position (Vector3).', 'dt:Vector3'), M('Rotation', 'p', 'Euler-rotation i grader.', 'dt:Vector3'), M('CFrame', 'p', 'Position + rotation.', 'dt:CFrame'), M('Size', 'p', 'Delens storlek (Vector3).', 'dt:Vector3'), M('Anchored', 'p', 'true = påverkas inte av fysik.'), M('CanCollide', 'p', 'Kan kollidera med andra delar.'), M('Transparency', 'p', '0 = synlig, 1 = osynlig.'), M('Color', 'p', 'Delens färg.', 'dt:Color3'), M('BrickColor', 'p', 'Äldre färg-typ.', 'u'), M('Material', 'p', 'Enum.Material.Neon m.fl.', 'u'), M('Shape', 'p', 'Enum.Shape.Block/Ball/Cylinder (Part).'), M('Velocity', 'p', 'Linjär hastighet (Vector3).', 'dt:Vector3'), M('RotVelocity', 'p', 'Rotationshastighet.', 'dt:Vector3'), M('Massless', 'p', 'Räknas ej i massan.'), M('CastShadow', 'p', 'Kastar skugga.'), M('Touched', 'e', 'part.Touched:Connect(hit => ...) vid kollision.'), M('TouchEnded', 'e', 'När kollisionen slutar.'), M('GetTouchingParts', 'f', 'Alla delar som överlappar.')],
  Part: [],
  Humanoid: [M('Health', 'p', 'Liv 0–MaxHealth.'), M('MaxHealth', 'p', 'Maximalt liv.'), M('WalkSpeed', 'p', 'Gåfart i studios/s (16 = default).'), M('JumpPower', 'p', 'Hoppstyrka (50 = default).'), M('Jump', 'f', 'humanoid.Jump = true – hoppa.'), M('Move', 'f', 'humanoid:Move(dir) – styr rörelse.'), M('Sit', 'p', 'Sitter?'), M('PlatformStand', 'p', 'Frys i platform-ställning.'), M('Died', 'e', 'humanoid.Died:Connect(fn) – vid död.'), M('StateChanged', 'e', 'humanoid.StateChanged:Connect(old, new).'), M('Touched', 'e', 'Vid kontakt med annan del.'), M('GetState', 'f', 'Enum.HumanoidStateType just nu.'), M('ChangeState', 'f', 'humanoid:ChangeState(Enum.HumanoidStateType.Jumping)')],
  Player: [M('UserId', 'p', 'Unikt användar-id.'), M('Name', 'p', 'Användarnamn.'), M('DisplayName', 'p', 'Visningsnamn.'), M('Character', 'p', 'Karaktärsmodellen (kan vara nil).', 'class:Model'), M('PlayerGui', 'p', 'Spelarens GUI-container.', 'u'), M('Backpack', 'p', 'Verktyg som inte hålls.', 'u'), M('CharacterAdded', 'e', 'player.CharacterAdded:Connect(char => ...).'), M('CharacterRemoving', 'e', 'Innan karaktären tas bort.'), M('GetPlayerFromCharacter', 'f', '(på Players) karakter -> Player.'), M('Kick', 'f', 'player:Kick("Anledning") – kastar ut spelaren.')],
  Players: [M('LocalPlayer', 'p', 'Den lokala spelaren (klientskript).', 'class:Player'), M('MaxPlayers', 'p', 'Max antal spelare.'), M('GetPlayers', 'f', 'players:GetPlayers() – array av alla Player.'), M('GetPlayerFromCharacter', 'f', 'players:GetPlayerFromCharacter(char).', 'class:Player'), M('GetUserThumbnailAsync', 'f', 'players:GetUserThumbnailAsync(userId, thumbnailType, thumbnailSize) → (content, isReady).'), M('PlayerAdded', 'e', 'Players.PlayerAdded:Connect(player => ...).'), M('PlayerRemoving', 'e', 'Innan en spelare lämnar.')],
  RunService: [M('RenderStepped', 'e', 'Körs varje frame INNAN render (klient). rbx.RenderStepped:Connect(fn).'), M('Heartbeat', 'e', 'Körs varje frame efter fysik.'), M('Stepped', 'e', 'Körs varje fysik-frame.'), M('IsClient', 'p', 'Kör vi som klient?'), M('IsServer', 'p', 'Kör vi på servern?'), M('IsStudio', 'p', 'Kör vi i studio/test?')],
  UserInputService: [M('IsKeyDown', 'f', 'uis:IsKeyDown(Enum.KeyCode.X) – hålls tangenten nere?'), M('IsMouseButtonPressed', 'f', 'Musknapp nere?'), M('GetMouseLocation', 'f', 'Musens position (Vector2).', 'dt:Vector2'), M('InputBegan', 'e', 'uis.InputBegan:Connect(input, gameProcessed).'), M('InputEnded', 'e', 'uis.InputEnded:Connect(input).'), M('MouseBehavior', 'p', 'Enum.MouseBehavior – t.ex. LockCenter.'), M('TouchEnabled', 'p', 'Pekskärm?'), M('KeyboardEnabled', 'p', 'Tangentbord?')],
  TweenService: [M('Create', 'f', 'ts:Create(inst, tweenInfo, props) – skapa tween. :Play() för att starta.', 'class:Tween')],
  Tween: [M('Play', 'f', 'tween:Play() – starta.'), M('Cancel', 'f', 'Avbryt tweenen.'), M('Completed', 'e', 'tween.Completed:Connect(state => ...).')],
  Lighting: [M('Brightness', 'p', 'Ljusstyrka (0–10).'), M('ClockTime', 'p', 'Tid på dygnet (0–24).'), M('Ambient', 'p', 'Omgivningsljus.', 'dt:Color3'), M('OutdoorAmbient', 'p', 'Utomhus-omgivningsljus.', 'dt:Color3'), M('FogEnd', 'p', 'Där dimman är som tätast.'), M('FogStart', 'p', 'Där dimman börjar.'), M('GlobalShadows', 'p', 'Skuggor på/av.'), M('EnvironmentDiffuseScale', 'p', 'Miljödiffusion.')],
  HttpService: [M('GetAsync', 'f', 'hs:GetAsync(url) – GET (kräver påslaget HttpEnabled).'), M('PostAsync', 'f', 'hs:PostAsync(url, data) – POST.'), M('JSONEncode', 'f', 'hs:JSONEncode(t) – tabell -> JSON-sträng.'), M('JSONDecode', 'f', 'hs:JSONDecode(s) – JSON-sträng -> tabell.')],
  DataStoreService: [M('GetDataStore', 'f', 'dss:GetDataStore("Namn") – hämta datastore.', 'class:DataStore')],
  DataStore: [M('GetAsync', 'f', 'ds:GetAsync(key) – hämta värde.'), M('SetAsync', 'f', 'ds:SetAsync(key, value) – spara.'), M('RemoveAsync', 'f', 'Ta bort nyckel.'), M('GetSortedAsync', 'f', 'Sorterad fråga (lederboards).')],
  Sound: [M('SoundId', 'p', 'rbxassetid://... ljudet.'), M('Volume', 'p', 'Volym 0–10.'), M('Pitch', 'p', 'Uppspelningshastighet.'), M('Playing', 'p', 'Spelar just nu?'), M('Play', 'f', 'sound:Play()'), M('Stop', 'f', 'sound:Stop()'), M('Ended', 'e', 'När ljudet spelat klart.')],
  ParticleEmitter: [M('Rate', 'p', 'Partiklar per sekund.'), M('Lifetime', 'p', 'NumberRange för livslängd.', 'u'), M('Speed', 'p', 'NumberRange för hastighet.', 'u'), M('Emit', 'f', 'emitter:Emit(n) – spruta n partiklar direkt.'), M('Color', 'p', 'ColorSequence.', 'u'), M('Size', 'p', 'NumberSequence.', 'u'), M('Enabled', 'p', 'Emitter på/av.')],
  Model: [M('PrimaryPart', 'p', 'Modellens referensdel (för PivotTo).', 'class:BasePart'), M('PivotTo', 'f', 'model:PivotTo(cframe) – flytta hela modellen.'), M('GetPivot', 'f', 'Modellens pivot (CFrame).', 'dt:CFrame'), M('MoveTo', 'f', 'model:MoveTo(pos) – flytta till position.'), M('ScaleTo', 'f', 'model:ScaleTo(faktor) – skala hela modellen.')],
  Mouse: [M('Hit', 'p', 'Musens träffposition i världen (CFrame).', 'dt:CFrame'), M('Target', 'p', 'DelUnder musen.', 'class:BasePart'), M('X', 'p', 'Musens x-koordinat.'), M('Y', 'p', 'Musens y-koordinat.'), M('Button1Down', 'e', 'Vänsterklick.')],
  RemoteEvent: [M('FireServer', 'f', 'remote:FireServer(...) – klient -> server.'), M('FireClient', 'f', 'remote:FireClient(player, ...) – server -> klient.'), M('FireAllClients', 'f', 'remote:FireAllClients(...) – till alla.'), M('OnServerEvent', 'e', 'remote.OnServerEvent:Connect(player, ...).'), M('OnClientEvent', 'e', 'remote.OnClientEvent:Connect(...).')],
  RemoteFunction: [M('InvokeServer', 'f', 'remote:InvokeServer(...) – anrop med returvärde.'), M('InvokeClient', 'f', 'Server -> klient-anrop.'), M('OnServerInvoke', 'p', 'remote.OnServerInvoke = fn(player, ...).'), M('OnClientInvoke', 'p', 'remote.OnClientInvoke = fn(...)')],
  BindableEvent: [M('Fire', 'f', 'event:Fire(...) – träffa lyssnare i samma skriptmiljö.'), M('Event', 'e', 'event.Event:Connect(fn).')],
  Camera: [M('CFrame', 'p', 'Kamerans position + riktning.', 'dt:CFrame'), M('FieldOfView', 'p', 'Synfält i grader (70 = default).'), M('CameraType', 'p', 'Enum.CameraType.Scriptable m.fl.'), M('CameraSubject', 'p', 'Vad kameran följer (t.ex. Humanoid).'), M('WorldToViewportPoint', 'f', 'Världspunkt -> skärmpunkt (Vector3).', 'dt:Vector3'), M('ViewportSize', 'p', 'Skärmstorlek (Vector2).', 'dt:Vector2')],
  ScreenGui: [M('ResetOnSpawn', 'p', 'Nollställ GUI när karaktären spawnas.'), M('Enabled', 'p', 'GUI på/av.'), M('IgnoreGuiInset', 'p', 'Rita över toppbaren.'), M('DisplayOrder', 'p', 'Z-ordning mellan ScreenGui.')],
  GuiObject: [M('Position', 'p', 'UDim2-position.', 'dt:UDim2'), M('Size', 'p', 'UDim2-storlek.', 'dt:UDim2'), M('BackgroundColor3', 'p', 'Bakgrundsfärg.', 'dt:Color3'), M('BackgroundTransparency', 'p', '0–1 genomskinlighet.'), M('Visible', 'p', 'Synlig?'), M('AnchorPoint', 'p', 'Förankringspunkt (Vector2).', 'dt:Vector2'), M('AbsolutePosition', 'p', 'Skärmposition (läs).', 'dt:Vector2'), M('AbsoluteSize', 'p', 'Skärmstorlek (läs).', 'dt:Vector2'), M('Rotation', 'p', 'Rotation i grader.'), M('Activated', 'e', 'GuiButton.Activated:Connect(fn) – klick.')],
  TextLabel: [M('Text', 'p', 'Texten som visas.'), M('TextColor3', 'p', 'Textfärg.', 'dt:Color3'), M('TextSize', 'p', 'Textstorlek i px.'), M('Font', 'p', 'Enum.Font.GothamBold m.fl.'), M('TextScaled', 'p', 'Skala text till ramen.'), M('TextWrapped', 'p', 'Radbryt text.')],
  TextBox: [M('Text', 'p', 'Textfältets innehåll.'), M('FocusLost', 'e', 'enterPressed-flaggan talar om om Enter trycktes.'), M('Focused', 'e', 'Fältet fick fokus.'), M('ClearTextOnFocus', 'p', 'Töm vid fokus.'), M('PlaceholderText', 'p', 'Tips-text när tom.')],
  ImageButton: [M('Image', 'p', 'rbxassetid:// eller data:image-URL.'), M('ImageColor3', 'p', 'Toning.', 'dt:Color3'), M('Activated', 'e', 'Klick.')],
  ImageLabel: [M('Image', 'p', 'Bild-URL (t.ex. från GetUserThumbnailAsync).'), M('ImageColor3', 'p', 'Toning.', 'dt:Color3'), M('ImageTransparency', 'p', '0–1.')],
  ValueBase: [M('Value', 'p', 'Värdet som lagras.'), M('Changed', 'e', 'value.Changed:Connect(newVal).')],
  Vector3: [M('X', 'p', 'x-komponent.'), M('Y', 'p', 'y-komponent.'), M('Z', 'p', 'z-komponent.'), M('Magnitude', 'p', 'Längden på vektorn.'), M('Unit', 'p', 'Riktningsvektor med längd 1.', 'dt:Vector3'), M('new', 'f', 'Vector3.new(x, y, z).', 'dt:Vector3'), M('Zero', 'p', 'Vector3.new(0, 0, 0).', 'dt:Vector3'), M('One', 'p', 'Vector3.new(1, 1, 1).', 'dt:Vector3')],
  Vector2: [M('X', 'p', 'x-komponent.'), M('Y', 'p', 'y-komponent.'), M('Magnitude', 'p', 'Längd.'), M('Unit', 'p', 'Normaliserad.', 'dt:Vector2'), M('new', 'f', 'Vector2.new(x, y).', 'dt:Vector2'), M('Zero', 'p', 'Vector2.new(0, 0).', 'dt:Vector2')],
  CFrame: [M('Position', 'p', 'Positions-delen.', 'dt:Vector3'), M('LookVector', 'p', 'Framåt-riktning.', 'dt:Vector3'), M('RightVector', 'p', 'Höger-riktning.', 'dt:Vector3'), M('UpVector', 'p', 'Uppåt-riktning.', 'dt:Vector3'), M('new', 'f', 'CFrame.new(x, y, z) / CFrame.new(pos).', 'dt:CFrame'), M('lookAt', 'f', 'CFrame.lookAt(from, to) – titta mot en punkt.', 'dt:CFrame'), M('angles', 'f', 'CFrame.Angles(rx, ry, rz) – rotation i radianer.', 'dt:CFrame'), M('ToWorldSpace', 'f', 'cf:ToWorldSpace(cf2) – lokal -> värld.'), M('ToObjectSpace', 'f', 'cf:ToObjectSpace(cf2) – värld -> lokal.')],
  Color3: [M('R', 'p', 'Röd 0–1.'), M('G', 'p', 'Grön 0–1.'), M('B', 'p', 'Blå 0–1.'), M('new', 'f', 'Color3.new(r, g, b).', 'dt:Color3'), M('fromRGB', 'f', 'Color3.fromRGB(255, 128, 0).', 'dt:Color3'), M('fromHSV', 'f', 'Color3.fromHSV(h, s, v).', 'dt:Color3'), M('toHSV', 'f', 'Konvertera till HSV.')],
  UDim2: [M('new', 'f', 'UDim2.new(xScale, xOffset, yScale, yOffset).', 'dt:UDim2'), M('fromScale', 'f', 'UDim2.fromScale(x, y).', 'dt:UDim2'), M('fromOffset', 'f', 'UDim2.fromOffset(x, y).', 'dt:UDim2'), M('X', 'p', 'Horisontell del.', 'u'), M('Y', 'p', 'Vertikal del.', 'u')],
  UDim: [M('new', 'f', 'UDim.new(scale, offset).', 'u')],
  TweenInfo: [M('new', 'f', 'TweenInfo.new(tid, easingStyle, easingDirection, repeats, reverses, delay).', 'u')],
  Ray: [M('new', 'f', 'Ray.new(origin, direction).', 'u'), M('Origin', 'p', 'Startpunkt.', 'dt:Vector3'), M('Direction', 'p', 'Riktning.', 'dt:Vector3')],
  Random: [M('new', 'f', 'Random.new(seed).', 'u'), M('NextNumber', 'f', 'rng:NextNumber(min, max).'), M('NextInteger', 'f', 'rng:NextInteger(min, max).')],
  BrickColor: [M('new', 'f', 'BrickColor.new("Bright red") / nummer.', 'u'), M('palette', 'f', 'BrickColor.palette(i).', 'u'), M('random', 'f', 'BrickColor.random().', 'u')],
  NumberRange: [M('new', 'f', 'NumberRange.new(min, max).', 'u')],
  NumberSequence: [M('new', 'f', 'NumberSequence.new(a) / .new({ keypoints }).', 'u')],
  ColorSequence: [M('new', 'f', 'ColorSequence.new(c1, c2).', 'u')],
  Task: [M('wait', 'f', 'task.wait(sek) – pausa tråden (yield).'), M('spawn', 'f', 'task.spawn(fn) – kör nu i ny tråd.'), M('delay', 'f', 'task.delay(sek, fn) – kör senare.'), M('defer', 'f', 'task.defer(fn) – kör nästa frame.')],
  Math: [M('pi', 'p', 'math.pi.'), M('huge', 'p', 'Oändlighet.'), M('floor', 'f', 'math.floor(x).'), M('ceil', 'f', 'math.ceil(x).'), M('abs', 'f', 'math.abs(x).'), M('sqrt', 'f', 'math.sqrt(x).'), M('random', 'f', 'math.random(min, max).'), M('clamp', 'f', 'math.clamp(x, min, max).'), M('sin', 'f', 'math.sin(rad).'), M('cos', 'f', 'math.cos(rad).'), M('atan2', 'f', 'math.atan2(y, x).'), M('rad', 'f', 'math.rad(grader) -> radianer.'), M('deg', 'f', 'math.deg(radianer) -> grader.'), M('min', 'f', 'math.min(a, b, ...).'), M('max', 'f', 'math.max(a, b, ...).')],
  String: [M('format', 'f', 'string.format("%d", x).'), M('sub', 'f', 'string.sub(s, i, j).'), M('split', 'f', 'string.split(s, sep) -> array.'), M('rep', 'f', 'string.rep(s, n).'), M('upper', 'f', 'string.upper(s).'), M('lower', 'f', 'string.lower(s).'), M('gmatch', 'f', 'string.gmatch(s, pattern) – iterator.'), M('find', 'f', 'string.find(s, pattern) -> start, slut.'), M('gsub', 'f', 'string.gsub(s, pat, repl).')],
  Table: [M('insert', 'f', 'table.insert(t, v) / table.insert(t, pos, v).'), M('remove', 'f', 'table.remove(t, pos).'), M('find', 'f', 'table.find(t, v) -> index eller nil.'), M('sort', 'f', 'table.sort(t, cmpFn).'), M('clone', 'f', 'table.clone(t).'), M('concat', 'f', 'table.concat(t, sep).')],
  Os: [M('time', 'f', 'os.time() – unix-tid (sekunder).'), M('clock', 'f', 'os.clock() – CPU-tid.'), M('date', 'f', 'os.date(fmt).')],
  Utf8: [M('char', 'f', 'utf8.char(kodpunkt).'), M('len', 'f', 'utf8.len(s).'), M('codes', 'f', 'utf8.codes(s) – iterator.')],
  Debris: [M('AddItem', 'f', 'Debris:AddItem(inst, sek) – ta bort automatiskt efter tid.')],
  CollectionService: [M('AddTag', 'f', 'cs:AddTag(inst, "Tagg").'), M('RemoveTag', 'f', 'cs:RemoveTag(inst, "Tagg").'), M('GetTagged', 'f', 'cs:GetTagged("Tagg") -> array.'), M('GetInstanceAddedSignal', 'f', 'cs:GetInstanceAddedSignal("Tagg"):Connect(fn).')],
  ContextActionService: [M('BindAction', 'f', 'cas:BindAction("Namn", fn, touch, Enum.KeyCode.X).'), M('UnbindAction', 'f', 'cas:UnbindAction("Namn").')],
  SoundService: [M('PlayLocalSound', 'f', 'ss:PlayLocalSound(sound).'), M('AmbientReverb', 'p', 'Enum.ReverbType.')],
  TeleportService: [M('Teleport', 'f', 'ts:Teleport(placeId, player).')],
};
const CLASS_OF = { Part: 'BasePart', MeshPart: 'BasePart', WedgePart: 'BasePart', CornerWedgePart: 'BasePart', TrussPart: 'BasePart', SpawnLocation: 'BasePart', Seat: 'BasePart', VehicleSeat: 'BasePart', TextLabel: 'GuiObject', TextButton: 'GuiObject', ImageButton: 'GuiObject', ImageLabel: 'GuiObject', Frame: 'GuiObject', ScrollingFrame: 'GuiObject', TextBox: 'GuiObject', BillboardGui: 'GuiObject', ScreenGui: 'ScreenGui', IntValue: 'ValueBase', StringValue: 'ValueBase', NumberValue: 'ValueBase', BoolValue: 'ValueBase', ObjectValue: 'ValueBase', CFrameValue: 'ValueBase', Vector3Value: 'ValueBase', Message: 'ValueBase', Terrain: 'BasePart', Humanoid: 'Humanoid', Script: 'Instance', LocalScript: 'Instance', ModuleScript: 'Instance' };

// ===================== lokal kodanalys =====================
// localVars: tolka src och gaess vad variabler inhaaller (service/klass/datatyp/funktion/var).
function localVars(src) {
  const vars = new Map();
  const add = (name, t, doc) => { if (name && !['and','or','not','in','local','function','then','do','end'].includes(name)) vars.set(name, { t, doc: doc || '' }); };
  for (const line of String(src).split('\n')) {
    let m;
    if ((m = line.match(/\blocal\s+([A-Za-z_]\w*)\s*=\s*game\s*[:.]\s*GetService\s*\(\s*["'](\w+)["']\s*\)/))) add(m[1], 'service:' + m[2], 'Tjänsten ' + m[2] + ' (game:GetService("' + m[2] + '")).');
    else if ((m = line.match(/\blocal\s+([A-Za-z_]\w*)\s*=\s*Instance\.new\s*\(\s*["'](\w+)["']/))) add(m[1], 'class:' + m[2], 'Instance.new("' + m[2] + '").');
    else if ((m = line.match(/\blocal\s+([A-Za-z_]\w*)\s*=\s*(Vector3|Vector2|CFrame|Color3|UDim2|UDim|TweenInfo|Ray|Random|BrickColor|NumberRange|NumberSequence|ColorSequence)\s*[.:]/))) add(m[1], 'dt:' + m[2], m[2] + '-värde.');
    else if ((m = line.match(/\blocal\s+([A-Za-z_]\w*)\s*=\s*Enum\s*\.\s*(\w+)/))) add(m[1], 'enumitem:' + m[2], 'Enum.' + m[2] + '-objekt.');
    else if ((m = line.match(/\b(?:local\s+)?function\s+([A-Za-z_]\w*)\s*\(([^)]*)\)/))) { add(m[1], 'func', 'Funktion (' + m[2] + ').'); for (const p of m[2].split(',')) add(p.trim(), 'var', 'Parameter.'); }
    else if ((m = line.match(/\blocal\s+([A-Za-z_]\w*(?:\s*,\s*[A-Za-z_]\w*)*)\s*=/))) for (const p of m[1].split(',')) add(p.trim(), 'var', 'Lokal variabel.');
    else if ((m = line.match(/\bfor\s+([A-Za-z_]\w*(?:\s*,\s*[A-Za-z_]\w*)*)\s*=/))) for (const p of m[1].split(',')) add(p.trim(), 'var', 'Loop-variabel.');
    else if ((m = line.match(/\bfor\s+([A-Za-z_]\w*)\s*,\s*([A-Za-z_]\w*)\s+in\b/))) { add(m[1], 'var', 'Loop-nyckel.'); add(m[2], 'var', 'Loop-värde.'); }
  }
  return vars;
}

// resolveBase: naame -> typstrang ('service:X' | 'class:X' | 'dt:X' | 'enum' | 'enumitem:X' | 'game' | 'workspace' | 'script' | 'func' | 'var')
function resolveBase(name, vars) {
  if (vars && vars.has(name)) return vars.get(name).t;
  if (name === 'game') return 'game';
  if (name === 'workspace' || name === 'Workspace') return 'workspace';
  if (name === 'script') return 'script';
  if (name === 'Enum') return 'enum';
  if (name === 'Instance') return 'class:Instance';
  if (DATA_TYPES[name]) return 'dt:' + name;
  if (SERVICES.includes(name)) return 'service:' + name;
  if (name === 'task') return 'class:Task';
  if (name === 'math') return 'class:Math';
  if (name === 'string') return 'class:String';
  if (name === 'table') return 'class:Table';
  if (name === 'os') return 'class:Os';
  if (name === 'utf8') return 'class:Utf8';
  if (MEMBERS[name]) return 'class:' + name;
  return null;
}

// membersOf(recv): alla medlemmar foer en typstrang. null om typen aer okand.
function membersOf(recv) {
  if (!recv) return null;
  if (recv === 'game') return [M('GetService', 'f', 'game:GetService("Namn") – hämta en tjänst.', 'u'), ...SERVICES.map(s => M(s, 's', 'Tjänsten ' + s + '.', 'service:' + s))];
  if (recv === 'workspace') return MEMBERS.Workspace;
  if (recv === 'script') return [M('Source', 'p', 'Skriptets källkod (Luau-text).'), ...INSTANCE_BASE];
  if (recv === 'enum') return Object.keys(ENUMS).map(e => M(e, 'e', ENUMS[e].doc, 'enumitem:' + e));
  if (recv.startsWith('enumitem:')) { const e = ENUMS[recv.slice(9)]; return e ? e.items.map(i => M(i, 'v', recv.slice(9) + '.' + i)) : null; }
  if (recv.startsWith('service:')) { const s = recv.slice(8); return MEMBERS[s] ? [...MEMBERS[s], ...INSTANCE_BASE] : INSTANCE_BASE; }
  if (recv.startsWith('class:')) { const cn = recv.slice(6); const key = CLASS_OF[cn] || cn; const own = MEMBERS[cn] || []; const base = MEMBERS[key] || []; const merged = key === cn ? base : [...own, ...base, ...INSTANCE_BASE]; return merged.length ? merged : INSTANCE_BASE; }
  if (recv.startsWith('dt:')) return MEMBERS[recv.slice(3)] || null;
  return null;
}

// ===================== syntaxfargning (Roblox Studio mork palett) =====================
const NUM_RE = /^(0[xX][0-9a-fA-F]+|\d+\.\d*(?:[eE][+-]?\d+)?|\.\d+(?:[eE][+-]?\d+)?|\d+(?:[eE][+-]?\d+)?)/;
const WORD_RE = /^[A-Za-z_][A-Za-z0-9_]*/;
function highlight(src) {
  let out = '', i = 0;
  const push = (txt, cls) => { out += cls ? '<span class="' + cls + '">' + escHtml(txt) + '</span>' : escHtml(txt); };
  while (i < src.length) {
    const ch = src[i];
    if (ch === '-' && src[i + 1] === '-') {
      if (src[i + 2] === '[' && src[i + 3] === '[') { const e = src.indexOf(']]', i + 4); const j = e < 0 ? src.length : e + 2; push(src.slice(i, j), 'c'); i = j; continue; }
      let j = src.indexOf('\n', i); if (j < 0) j = src.length; push(src.slice(i, j), 'c'); i = j; continue;
    }
    if (ch === '"' || ch === "'") { let j = i + 1; while (j < src.length && src[j] !== ch && src[j] !== '\n') { if (src[j] === '\\') j++; j++; } push(src.slice(i, Math.min(j + 1, src.length)), 's'); i = Math.min(j + 1, src.length); continue; }
    if (ch === '[' && src[i + 1] === '[') { const e = src.indexOf(']]', i + 2); const j = e < 0 ? src.length : e + 2; push(src.slice(i, j), 's'); i = j; continue; }
    if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(src[i + 1] || ''))) { const m = NUM_RE.exec(src.slice(i)); const j = i + m[0].length; push(src.slice(i, j), 'n'); i = j; continue; }
    const w = WORD_RE.exec(src.slice(i));
    if (w) {
      const word = w[0]; let j = i + word.length;
      let k = j; while (k < src.length && (src[k] === ' ' || src[k] === '\t')) k++;
      if (KW.has(word)) push(word, 'k');
      else if (src[k] === '(') {
        const lower = word.toLowerCase();
        if (lower === 'if' || lower === 'while' || lower === 'for' || lower === 'function' || lower === 'return') push(word, 'k');
        else push(word, 'f');
      }
      else if (GLOBAL_DOC[word] || DATA_TYPES[word]) push(word, 'g');
      else push(word);
      i = j; continue;
    }
    if (ch === '\n') { out += '\n'; i++; continue; }
    push(ch); i++;
  }
  return out;
}

// ===================== editorn sjalv =====================
function createScriptEditor(opts) {
  const getMap = opts.map, doCommit = opts.commit, pathOf = opts.pathOf, runMode = opts.runMode, collabSave = opts.collabSave, collabLive = opts.collabLive;
  const FONT_KEY = 'rbx_se_font';
  let fontSize = 13;
  try { const v = parseInt(localStorage.getItem(FONT_KEY)); if (v >= 10 && v <= 28) fontSize = v; } catch (e) { }

  const css = document.createElement('style');
  css.textContent = `#se{position:absolute;inset:0;z-index:45;background:#1e1e1e;border:0;border-radius:0;display:none;flex-direction:column;color:#d7dadd;font:13px sans-serif;overflow:hidden}
#se *{box-sizing:border-box}
#sebar{display:flex;flex-direction:column}
#sebar.inmain{position:absolute;top:0;left:0;right:0;z-index:40;box-shadow:0 2px 10px rgba(0,0,0,.45)}
#se .tabrow,#sebar .tabrow{display:flex;align-items:stretch;gap:0;padding:0 6px;background:#2d2d30;border-bottom:1px solid #1e1e1e;flex:none;overflow:hidden}
#se .crumbline,#sebar .crumbline{flex:none;padding:3px 12px 4px;background:#1e1e1e;color:#9d9d9d;font-size:11px;border-bottom:1px solid #2d2d30;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:none}
#sebar .tabs{display:flex;gap:2px;overflow-x:auto;flex:1;scrollbar-width:thin}
#sebar .tab{display:flex;align-items:center;gap:6px;padding:7px 9px;color:#cccccc;cursor:pointer;white-space:nowrap;font-size:12px;user-select:none;border-right:1px solid #252526;border-top:2px solid transparent;background:transparent}
#sebar .tab:hover{background:#3a3d41}
#sebar .tab.on{background:#264f78;color:#fff;border-top:2px solid #9cd2ff}
#sebar .tab .ico{font-size:11px;opacity:.85}
#sebar .tab .dot{width:7px;height:7px;border-radius:50%;background:#e5c07b;display:none;flex:none}
#sebar .tab.dirty .dot{display:block}
#sebar .tab .x{opacity:.45;cursor:pointer;padding:0 3px;border-radius:3px}
#sebar .tab .x:hover{opacity:1;background:#4a4d52;color:#fff}
#sebar .btns{display:flex;gap:6px;flex:none}
#sebar button{background:#3b6fd4;color:#fff;border:0;border-radius:5px;padding:5px 12px;cursor:pointer;font-size:12px}
#sebar button.g{background:#44494f}
#se .main{flex:1;display:flex;min-height:0;position:relative}
#se .gutter{width:58px;flex:none;background:#1e1e1e;color:#858585;text-align:right;padding:8px 10px 8px 0;overflow:hidden;white-space:pre;user-select:none;font-family:Consolas,'Courier New',monospace}
#se .gutter .err{color:#ff7b72;font-weight:bold}
#se .docs{flex:1;position:relative;min-width:0}
#se .doc{position:absolute;inset:0;display:none}
#se .peers{position:absolute;inset:0;pointer-events:none;z-index:6;overflow:hidden}
#se .peers .rcur{position:absolute;width:2px;border-radius:1px}
#se .peers .rcur b{position:absolute;bottom:100%;left:-1px;font:700 9px Montserrat,Arial,sans-serif;color:#fff;padding:1px 4px;border-radius:3px;white-space:nowrap}
#se .peers .rsel{position:absolute;opacity:.28;border-radius:2px}
#se .doc.on{display:block}
#se pre.hl,#se textarea{position:absolute;inset:0;margin:0;padding:8px 8px 8px 8px;font-family:Consolas,'Courier New',monospace;font-size:13px;line-height:19px;tab-size:2;white-space:pre;overflow:auto}
#se pre.hl{color:#d4d4d4;pointer-events:none;overflow:hidden}
#se pre.hl .k{color:#569cd6}#se pre.hl .g{color:#4ec9b0}#se pre.hl .s{color:#e5c07b}#se pre.hl .n{color:#b5cea8}#se pre.hl .c{color:#6a9955;font-style:italic}#se pre.hl .f{color:#dcdcaa}
#se textarea{background:transparent;color:transparent;caret-color:#ffffff;border:0;outline:0;resize:none;scrollbar-width:none}
#se textarea::selection{background:rgba(90,136,224,.4)}
#se .errline{position:absolute;left:0;right:0;background:rgba(255,80,80,.13);border-bottom:1px solid rgba(255,80,80,.4);pointer-events:none;display:none}
#se .helpbar{flex:none;padding:4px 12px;background:#252526;color:#9da3ab;font-size:12px;min-height:24px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:none}
#se .status{flex:none;display:flex;align-items:center;gap:14px;padding:4px 12px;background:#2d2d30;border-top:1px solid #252526;font-size:12px;color:#9da3ab}
#se .status .emsg{flex:1;text-align:right}
#se .status .emsg.bad{color:#ff7b72}#se .status .emsg.good{color:#7bd88f}
#se .findbar{flex:none;display:none;align-items:center;gap:6px;padding:6px 10px;background:#232427;border-top:1px solid #1b1c1f}
#se .findbar.on{display:flex}
#se .findbar input{background:#1e1f22;color:#d7dadd;border:1px solid #3a3d42;border-radius:5px;padding:4px 8px;font-size:12px;outline:0;width:180px}
#se .findbar .cnt{font-size:12px;color:#9da3ab;min-width:44px}
#se .findbar button{padding:4px 9px}
#se .ac{position:absolute;background:#252526;border:1px solid #454545;border-radius:6px;max-height:216px;overflow-y:auto;z-index:9;display:none;box-shadow:0 8px 24px rgba(0,0,0,.5);font-family:Consolas,'Courier New',monospace;font-size:12px;scrollbar-width:thin}
#se .ac .it{display:flex;align-items:center;gap:7px;padding:3px 9px;cursor:pointer;white-space:nowrap}
#se .ac .it.on{background:#264f78;color:#fff}
#se .ac .bd{width:17px;height:17px;text-align:center;border-radius:4px;font-size:10px;line-height:17px;flex:none;font-family:sans-serif;font-weight:bold}
#se .ac .nm{color:#d7dadd}#se .ac .it.on .nm{color:#fff}
#se .ac .ds{color:#6f7580;overflow:hidden;text-overflow:ellipsis;max-width:420px}
#se .meas{position:absolute;visibility:hidden;white-space:pre;left:-9999px;top:0;font-family:Consolas,'Courier New',monospace}`;
  document.head.appendChild(css);

  const barEl = document.createElement('div'); barEl.id = 'sebar'; barEl.style.display = 'none';
  barEl.innerHTML = '<div class="tabrow"><div class="tabs"></div><div class="btns" style="align-self:center;padding-left:8px"><button data-a="save">Save</button><button class="g" data-a="close">Close</button></div></div><div class="crumbline"></div>';
  document.body.appendChild(barEl);
  const se = document.createElement('div'); se.id = 'se';
  se.innerHTML = '<div class="findbar"><input class="fq" placeholder="Sök (Enter = nästa)" spellcheck="false"><input class="rq" placeholder="Ersätt med" spellcheck="false"><span class="cnt"></span><button data-a="prev">Prev</button><button data-a="next">Next</button><button data-a="rep">Replace</button><button data-a="replall">All</button><button class="g" data-a="findx">✕</button></div>'
    + '<div class="main"><div class="gutter"></div><div class="docs"><div class="meas">0000000000</div><div class="errline"></div><div class="ac"></div><div class="peers"></div></div></div>'
    + '<div class="helpbar"></div><div class="status"><span class="pos"></span><span class="sel"></span><span class="emsg"></span><span class="zoom"></span><span style="opacity:.55">Luau · Ctrl+Space = förslag · Ctrl+S = spara</span></div>';
  document.body.appendChild(se);
  const tabsEl = barEl.querySelector('.tabs'), crumbEl = barEl.querySelector('.crumbline'), gutterEl = se.querySelector('.gutter'),
    docsEl = se.querySelector('.docs'), measEl = se.querySelector('.meas'), errlineEl = se.querySelector('.errline'),
    acEl = se.querySelector('.ac'), peersEl = se.querySelector('.peers'), helpEl = se.querySelector('.helpbar'), findEl = se.querySelector('.findbar'),
    fqEl = se.querySelector('.fq'), rqEl = se.querySelector('.rq'), cntEl = se.querySelector('.cnt'),
    posEl = se.querySelector('.pos'), selEl = se.querySelector('.sel'), emsgEl = se.querySelector('.emsg'), zoomEl = se.querySelector('.zoom');

  const docs = [];          // { node, doc, ta, pre, saved, errLine, errMsg }
  let active = -1;
  let worldOn = false;      // World-fliken aktiv = overlay dold, flikraden ligger over 3D-vyn
  const barHost = () => (typeof opts.barHost === 'function' ? opts.barHost() : opts.barHost) || document.body;
  function mountBar(where) {
    if (where === 'se') { if (barEl.parentNode !== se) se.insertBefore(barEl, se.firstChild); barEl.classList.remove('inmain'); }
    else { const h = barHost(); if (barEl.parentNode !== h) h.appendChild(barEl); barEl.classList.add('inmain'); }
  }
  function worldView() {
    if (!docs.length) return;
    se.style.display = 'none'; worldOn = true;
    mountBar('host'); renderTabs(); closeAC(); findEl.classList.remove('on');
  }
  function mountSe() { const h = barHost(); if (se.parentNode !== h) h.appendChild(se); }
  function showScript(i) {
    worldOn = false; mountSe(); mountBar('se'); se.style.display = 'flex';
    switchTo(i);
  }
  let charW = 7.2, LH = 19;

  const isOpen = () => se.style.display === 'flex';
  const cur = () => (active >= 0 ? docs[active] : null);
  const taOf = d => d.ta;

  function applyFont() {
    LH = Math.round(fontSize * 1.45);
    const fs = fontSize + 'px', lh = LH + 'px';
    for (const d of docs) { d.pre.style.fontSize = fs; d.pre.style.lineHeight = lh; d.ta.style.fontSize = fs; d.ta.style.lineHeight = lh; }
    gutterEl.style.fontSize = fs; gutterEl.style.lineHeight = lh;
    measEl.style.fontSize = fs; measEl.style.lineHeight = lh;
    charW = (measEl.getBoundingClientRect ? (measEl.getBoundingClientRect().width || 0) : 0) / 10 || 7.2;
    try { localStorage.setItem(FONT_KEY, String(fontSize)); } catch (e) { }
    const d = cur(); if (d) { render(d); placeErrline(d); }
    zoomEl.textContent = Math.round(fontSize / 13 * 100) + '%';
  }

  // ---- radnummer + highlight + felrad ----
  function render(d) {
    const n = d.ta.value.split('\n').length;
    let html = '';
    for (let i = 1; i <= n; i++) html += '<div' + (d.errLine === i ? ' class="err"' : '') + '>' + i + '</div>';
    gutterEl.innerHTML = html;
    gutterEl.scrollTop = d.ta.scrollTop;
    d.pre.innerHTML = highlight(d.ta.value) + '\n';
    d.pre.scrollLeft = d.ta.scrollLeft; d.pre.scrollTop = d.ta.scrollTop;
  }

  function placeErrline(d) {
    if (!d.errLine) { errlineEl.style.display = 'none'; return; }
    errlineEl.style.display = 'block';
    errlineEl.style.top = (8 + (d.errLine - 1) * LH - d.ta.scrollTop) + 'px';
    errlineEl.style.height = LH + 'px';
  }

  function checkDoc(d) {
    const err = LUA.checkSyntax(d.ta.value);
    if (err) { const m = err.match(/:(\d+):\s*(.*)$/); d.errLine = m ? parseInt(m[1]) : 1; d.errMsg = (m ? m[2] : err); emsgEl.textContent = '✖ ' + d.errMsg; emsgEl.className = 'emsg bad'; }
    else { d.errLine = 0; d.errMsg = ''; emsgEl.textContent = '✔ Inga syntaxfel'; emsgEl.className = 'emsg good'; }
    if (cur() === d) { placeErrline(d); render(d); }
  }

  function statusUpdate(d) {
    const p = d.ta.selectionStart, before = d.ta.value.slice(0, p);
    const lines = before.split('\n');
    posEl.textContent = 'Ln ' + lines.length + ', Col ' + (lines[lines.length - 1].length + 1);
    const s = Math.abs(d.ta.selectionEnd - d.ta.selectionStart);
    selEl.textContent = s ? '(' + s + ' tecken valda)' : '';
  }

  function saveDoc(d) {
    d.node.p.Source = d.ta.value.slice(0, 40000);
    d.saved = d.ta.value;
    clearTimeout(d.liveT);                          // spara sander direkt => ingen extra live-op behovs
    if (collabSave) { try { collabSave(d.node, d.saved); } catch (e) { } }
    try { doCommit(); } catch (e) { }
    renderTabs();
  }
  function liveSync(d) {                            // realtid: skicka koden medan man skriver (debounced 350 ms, sparas inte lokalt)
    if (!collabLive || !d) return;
    clearTimeout(d.liveT);
    d.liveT = setTimeout(() => { if (d.ta.value !== d.saved) { try { collabLive(d.node, d.ta.value); } catch (e) { } } }, 350);
  }

  // ---- tabs + docs ----
  function renderTabs() {
    barEl.style.display = docs.length ? 'flex' : 'none';
    let h = '<div class="tab wtab' + (worldOn ? ' on' : '') + '" data-i="-1" title="Tillbaka till v\u00e4rlden"><span class="ico">\ud83c\udf0d</span>World</div>';
    docs.forEach((d, i) => {
      const path = (() => { try { return (pathOf(d.node) || []).join(' \u25b8 '); } catch (e) { return d.node.name; } })();
      h += '<div class="tab' + (i === active ? ' on' : '') + (d.ta.value !== d.saved ? ' dirty' : '') + '" data-i="' + i + '" title="' + escHtml(path) + '"><span class="ico">\ud83d\udcdc</span>' + escHtml(d.node.name) + '<span class="dot"></span><span class="x" data-x="' + i + '" title="St\u00e4ng (sparar)">\u2715</span></div>';
    });
    tabsEl.innerHTML = h;
    const d = cur();
    if (d) { crumbEl.style.display = 'block'; crumbEl.textContent = (getMap() && getMap().name ? getMap().name + ' > ' : '') + (() => { try { return (pathOf(d.node) || []).join(' > '); } catch (e) { return d.node.name; } })(); } else crumbEl.style.display = 'none';
  }

  function switchTo(i) {
    if (i < 0 || i >= docs.length) { active = -1; return; }
    worldOn = false;
    active = i;
    docs.forEach((d, k) => d.doc.classList.toggle('on', k === i));
    const d = cur();
    emsgEl.textContent = d.errMsg ? '\u2716 ' + d.errMsg : (d.errLine === 0 && d.errMsg === '' ? '' : '');
    emsgEl.className = 'emsg' + (d.errMsg ? ' bad' : '');
    placeErrline(d); render(d); statusUpdate(d); renderTabs(); closeAC(); renderPeers();
    d.ta.focus();
  }

  function openDoc(node) {
    let i = docs.findIndex(d => d.node === node);
    if (i < 0) {
      const doc = document.createElement('div'); doc.className = 'doc';
      const pre = document.createElement('pre'); pre.className = 'hl';
      const ta = document.createElement('textarea'); ta.spellcheck = false; ta.maxLength = 40000;
      doc.appendChild(pre); doc.appendChild(ta); docsEl.appendChild(doc);
      const d = { node, doc, pre, ta, saved: String(node.p.Source || ''), errLine: 0, errMsg: '' };
      ta.value = d.saved;
      docs.push(d); i = docs.length - 1;
      ta.addEventListener('input', () => { d.lastType = Date.now(); render(d); dirtyCheck(d); onInput(d); liveSync(d); });
      ta.addEventListener('scroll', () => { d.pre.scrollTop = ta.scrollTop; d.pre.scrollLeft = ta.scrollLeft; gutterEl.scrollTop = ta.scrollTop; placeErrline(d); closeAC(); renderPeers(); });
      ta.addEventListener('input', () => renderPeers());
      ta.addEventListener('keyup', () => { statusUpdate(d); updateSignature(d); });
      ta.addEventListener('click', () => { statusUpdate(d); maybeShowAC(d); });
      ta.addEventListener('keydown', onKey);
      checkDoc(d);
    }
    applyFont();
    showScript(i);
  }

  function dirtyCheck(d) { clearTimeout(d.checkT); d.checkT = setTimeout(() => checkDoc(d), 350); renderTabs(); }

  function closeDoc(i) {
    if (docs[i] && docs[i].liveT) clearTimeout(docs[i].liveT);
    const d = docs[i]; if (!d) return;
    if (d.pendT) { clearTimeout(d.pendT); if (d.pendSrc != null) { d.node.p.Source = d.pendSrc; d.saved = d.pendSrc; } d.pendSrc = null; }   // koad remote-andring landar i noden vid stangning
    if (d.ta.value !== d.saved) saveDoc(d);
    d.doc.remove(); docs.splice(i, 1);
    if (!docs.length) { se.style.display = 'none'; active = -1; worldOn = false; barEl.style.display = 'none'; if (barEl.parentNode) barEl.parentNode.removeChild(barEl); return; }
    showScript(Math.min(i, docs.length - 1));
  }

  // ---- autocomplete ----
  const KIND_LBL = { f: ['\u0192', '#e8bb39'], p: ['P', '#39c8bb'], e: ['E', '#ff7b9c'], c: ['C', '#7bd88f'], s: ['S', '#e5a04b'], v: ['V', '#c8cdd3'], k: ['K', '#f86a50'], g: ['G', '#39c8bb'], d: ['D', '#39c8bb'] };
  let acItems = [], acIdx = 0;

  function caretXY(ta) {
    const p = ta.selectionStart, before = ta.value.slice(0, p);
    const lines = before.split('\n');
    const line = lines.length - 1, col = lines[lines.length - 1].length;
    return { x: 8 + col * charW - ta.scrollLeft, y: 8 + (line + 1) * LH - ta.scrollTop, line, col };
  }

  function buildAC(d, items, wordStart) {
    if (!items.length) { closeAC(); return; }
    acItems = items; acIdx = 0; d.acWordStart = wordStart;
    let h = '';
    items.forEach((it, i) => {
      const [ch, col] = KIND_LBL[it.kind] || ['?', '#888'];
      h += '<div class="it' + (i === 0 ? ' on' : '') + '" data-i="' + i + '"><span class="bd" style="background:' + col + ';color:#1e1f22">' + ch + '</span><span class="nm">' + escHtml(it.name) + '</span><span class="ds">' + escHtml((it.doc || '').slice(0, 90)) + '</span></div>';
    });
    acEl.innerHTML = h;
    acEl.style.display = 'block';
    const p = caretXY(d.ta);
    acEl.style.left = Math.max(4, Math.min(p.x, (docsEl.clientWidth || 600) - 470)) + 'px';
    acEl.style.top = Math.min(p.y + 4, Math.max(4, (docsEl.clientHeight || 400) - 220)) + 'px';
    helpEl.textContent = items[0].doc || items[0].name;
    helpEl.style.display = 'block';
  }
  function closeAC() { acEl.style.display = 'none'; acItems = []; helpEl.style.display = 'none'; }
  function hideHelp() { helpEl.style.display = 'none'; }
  function acMove(d, dir) {
    if (!acItems.length) return;
    acIdx = (acIdx + dir + acItems.length) % acItems.length;
    [...acEl.querySelectorAll('.it')].forEach((el, i) => el.classList.toggle('on', i === acIdx));
    const el = acEl.querySelectorAll('.it')[acIdx]; if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' });
    helpEl.textContent = acItems[acIdx].doc || acItems[acIdx].name;
  }
  function acceptAC(d) {
    if (!acItems.length) return false;
    const it = acItems[acIdx];
    const ta = d.ta, p = ta.selectionStart;
    const ws = d.acWordStart != null ? d.acWordStart : p;
    ta.setRangeText(it.name + (it.suffix || ''), ws, p, 'end');       // suffix = avslutande citattecken foer strang-forslag
    closeAC(); onInput(d); statusUpdate(d);
    return true;
  }

  // ---- Explorer-forslag: WaitForChild("...") / FindFirstChild("...") foreslar objekt ur Explorer-tradet ----
  let acIdxCache = null;                                              // { map, par, byId, names } – byggs om nar kartan byts
  function acIndex() {
    const map = (() => { try { return getMap(); } catch (e) { return null; } })();
    if (!map) return null;
    if (acIdxCache && acIdxCache.map === map) return acIdxCache;
    const par = new Map(), byId = new Map(), names = new Set();
    const walk = (list, parent) => { for (const n of (list || [])) { if (!n || typeof n !== 'object') continue; par.set(n, parent); if (n.id != null) byId.set(n.id, n); if (n.name) names.add(n.name); if (n.c) walk(n.c, n); } };
    for (const rk of ['workspace', 'startergui', 'serverscriptservice', 'replicatedstorage', 'serverstorage']) walk(map[rk], rk);
    acIdxCache = { map, par, byId, names };
    return acIdxCache;
  }
  const AC_CHILD_METHODS = /^(WaitForChild|waitForChild|FindFirstChild|findFirstChild)$/;
  const AC_CLASS_METHODS = /^(FindFirstChildOfClass|findFirstChildOfClass)$/;
  function acEvalRecv(expr, d, idx) {                                 // mottagare => {node} | {list} | null (workspace, game.Workspace, script.Parent, workspace.Part, game:GetService("Workspace"))
    const toks = String(expr).match(/[A-Za-z_]\w*|[.:]\s*[A-Za-z_]\w*|[.:]\s*GetService\s*\(\s*["'][\w]+["']\s*\)|[.:]\s*FindFirstChild\s*\(\s*["'][\w]+["']\s*\)/g);
    if (!toks || !toks.length) return null;
    let cur = null;
    const first = toks[0];
    if (first === 'workspace' || first === 'Workspace') cur = { list: (idx.map.workspace || []) };
    else if (first === 'script') cur = d && d.node ? { node: d.node } : null;
    else if (first === 'game') cur = { game: true };
    else { const t = resolveBase(first, localVars(d.ta.value)); if (t && t.indexOf('service:') === 0) { const s = t.slice(8); cur = s === 'Workspace' ? { list: (idx.map.workspace || []) } : { svc: s }; } else return null; }
    for (let i = 1; i < toks.length; i++) {
      const t = toks[i].trim(); let g;
      if (t[0] === ':' && (g = t.match(/GetService\s*\(\s*["'](\w+)["']\s*\)/))) {
        if (!cur || !cur.game) return null;
        const s = g[1]; cur = s === 'Workspace' ? { list: (idx.map.workspace || []) } : { svc: s }; continue;
      }
      if (t[0] === ':' && (g = t.match(/FindFirstChild\s*\(\s*["'](\w+)["']\s*\)/))) {
        const nm = g[1]; const kids = cur && cur.node ? (cur.node.c || []) : (cur && cur.list ? cur.list : []);
        const hit = kids.find(c => c.name === nm); cur = hit ? { node: hit } : null; continue;
      }
      if (t[0] !== '.') return null;
      const prop = t.slice(1).trim();
      if (prop === 'Parent') {
        if (cur && cur.node) { const par = idx.par.get(cur.node); cur = typeof par === 'string' ? { list: idx.map[par] || [] } : (par ? { node: par } : null); }
        else cur = null;
        if (!cur) return null;
        continue;
      }
      if (prop === 'Name' || prop === 'ClassName') return null;      // blir en strang – inga barn att foresla
      if (cur && cur.game && (prop === 'Workspace' || prop === 'workspace')) { cur = { list: idx.map.workspace || [] }; continue; }
      const kids = cur && cur.node ? (cur.node.c || []) : (cur && cur.list ? cur.list : []);
      const hit = kids.find(c => c.name === prop);
      if (!hit) return null;
      cur = { node: hit };
    }
    if (cur && cur.game) return { list: [] };
    return cur;
  }
  function acChildSuggestions(d) {                                    // null om caret inte aer inuti ett strang-argument foer barnsokning
    const ta = d.ta, p = ta.selectionStart, before = ta.value.slice(0, p);
    const m = before.match(/[:.]\s*(\w+)\s*\(\s*(["'])((?:[^"']|\\.)*)$/);
    if (!m) return null;
    const method = m[1], q = m[2], typed = m[3];
    const short = SIGS[method] !== undefined ? method : method.split(/[.:]/).pop();
    if (SIGS[short] === undefined) return null;                       // bara kanda barnsokande-metoder
    if (/,[^"']*$/.test(typed)) return null;                          // andra argumentet (t.ex. timeout) => ingen barnlista
    const idx = acIndex(); if (!idx) return null;
    let pool;
    if (AC_CLASS_METHODS.test(method)) { const s = new Set(); for (const [, n] of idx.byId) s.add(n.cls); pool = [...s]; }
    else {
      const target = acEvalRecv(before.slice(0, m.index), d, idx);
      if (target && target.node) pool = (target.node.c || []).map(c => c.name).filter(Boolean);
      else if (target && target.list) pool = target.list.map(c => c.name).filter(Boolean);
      else pool = [...idx.names];                                     // okand mottagare (t.ex. character): foresla alla namn i tradet
    }
    let list = pool.filter(n => !typed || n.toLowerCase().startsWith(typed.toLowerCase()));
    if (!list.length) list = pool.filter(n => !typed || n.toLowerCase().includes(typed.toLowerCase()));
    if (!list.length) return null;
    const items = list.slice(0, 30).map(n => ({ name: n, kind: 's', doc: 'Objekt i Explorer-trädet.', suffix: q }));
    return { items, wordStart: p - typed.length };
  }

  // forslag: meddelande-mottagare + lokala + globals + keywords
  function collectSuggestions(d, force) {
    const ta = d.ta, p = ta.selectionStart;
    const before = ta.value.slice(0, p);
    // 1) strang-argument till barnsokning: WaitForChild("..." foresler Explorer-objekt (som Roblox Studio)
    const sm = acChildSuggestions(d);
    if (sm) { buildAC(d, sm.items, sm.wordStart); return; }
    const wmatch = before.match(/[A-Za-z_][A-Za-z0-9_]*$/);
    const word = wmatch ? wmatch[0] : '';
    const lineStart = before.lastIndexOf('\n') + 1;
    const lineTo = before.slice(lineStart);
    let items = null, wordStart = p - word.length;
    const dotCh = lineTo.length > word.length ? lineTo[lineTo.length - word.length - 1] : '';
    if (dotCh === '.' || dotCh === ':') {
      const prefix = lineTo.slice(0, lineTo.length - word.length - 1);
      let recv = null;
      let m;
      if ((m = prefix.match(/(?:[A-Za-z_]\w*)?\s*[:.]?\s*GetService\s*\(\s*["'](\w+)["']\s*\)\s*$/))) recv = 'service:' + m[1];
      else if ((m = prefix.match(/([A-Za-z_]\w*)\s*:\s*GetService\s*\(\s*["'](\w+)["']\s*\)\s*$/))) recv = 'service:' + m[2];
      else if (/game\s*$/.test(prefix)) recv = 'game';
      else if (/workspace\s*$/.test(prefix)) recv = 'workspace';
      else if (/script\s*$/.test(prefix)) recv = 'script';
      else if (/Enum\s*$/.test(prefix)) recv = 'enum';
      else if ((m = prefix.match(/Enum\s*\.\s*(\w+)\s*$/))) recv = 'enumitem:' + m[1];
      else if ((m = prefix.match(/([A-Za-z_]\w*)\s*\.\s*([A-Za-z_]\w*)\s*$/))) { const t1 = resolveBase(m[1], localVars(ta.value)); const ms = t1 ? membersOf(t1) : null; const mm = ms && ms.find(x => x.name === m[2] && x.t && x.t !== 'u'); if (mm) recv = mm.t; }
      else if ((m = prefix.match(/([A-Za-z_]\w*)\s*$/))) recv = resolveBase(m[1], localVars(ta.value));
      if (recv) { const ms = membersOf(recv); if (ms) items = ms.filter(x => !word || x.name.toLowerCase().startsWith(word.toLowerCase()) || x.name.toLowerCase().includes(word.toLowerCase())); }
    } else if (word.length >= 2 || force) {
      const vars = localVars(ta.value);
      items = [];
      if (word) for (const [name, info] of vars) if (name.toLowerCase().startsWith(word.toLowerCase())) items.push({ name, kind: info.t === 'func' ? 'f' : 'v', doc: info.doc || 'Lokal variabel.' });
      for (const g of Object.keys(GLOBAL_DOC)) if (!word || g.toLowerCase().startsWith(word.toLowerCase())) items.push({ name: g, kind: 'g', doc: GLOBAL_DOC[g] });
      for (const k of KW) if (!word || k.startsWith(word)) items.push({ name: k, kind: 'k', doc: 'Luau-nyckelord.' });
      items = items.slice(0, 60);
    }
    if (items && items.length && dotCh === ':') items = items.filter(x => x.kind === 'f');
    if (items && items.length) buildAC(d, items, wordStart); else closeAC();
  }

  function maybeShowAC(d) { if (acItems.length) return; const ta = d.ta; if (document.activeElement === ta) { /* visa bara vid tangenter/Ctrl+Space */ } }

  // ---- signaturhjalp: funktion + parametrar medan man skriver inuti anropet ----
  function enclosingCall(src, pos) {
    let depth = 0, i = pos - 1;
    while (i >= 0) {
      const ch = src[i];
      if (ch === ')') depth++;
      else if (ch === '(') { if (depth === 0) break; depth--; }
      i--;
    }
    if (i < 0) return null;
    let j = i - 1; while (j >= 0 && /\s/.test(src[j])) j--;
    const end = j + 1;
    while (j >= 0 && /[\w.:]/.test(src[j])) j--;
    const name = src.slice(j + 1, end);
    if (!/[A-Za-z_]/.test(name)) return null;
    let depth2 = 0, arg = 0;
    for (let k = i + 1; k < pos; k++) { const c = src[k]; if (c === '(' || c === '{' || c === '[') depth2++; else if (c === ')' || c === '}' || c === ']') depth2--; else if (c === ',' && depth2 === 0) arg++; }
    return { name, arg };
  }
  const SIGS = {
    'Instance.new': 'className, parent',
    'Vector3.new': 'x, y, z', 'Vector2.new': 'x, y', 'CFrame.new': 'position | x, y, z', 'Color3.new': 'red, green, blue',
    'Color3.fromRGB': 'red, green, blue', 'Color3.fromHSV': 'hue, saturation, value', 'UDim2.new': 'xScale, xOffset, yScale, yOffset',
    'UDim2.fromScale': 'xScale, yScale', 'UDim2.fromOffset': 'xOffset, yOffset', 'UDim.new': 'scale, offset',
    'TweenInfo.new': 'time, easingStyle, easingDirection, repeatCount, reverses, delayTime', 'Ray.new': 'origin, direction',
    'Random.new': 'seed', 'BrickColor.new': 'color', 'NumberRange.new': 'min, max', 'CFrame.lookAt': 'from, to', 'CFrame.Angles': 'rx, ry, rz',
    GetService: 'serviceName', WaitForChild: 'childName, timeout', FindFirstChild: 'childName, recursive', FindFirstChildOfClass: 'className',
    GetChildren: '', GetDescendants: '', Destroy: '', Clone: '', IsA: 'className', IsAncestorOf: 'descendant',
    GetPropertyChangedSignal: 'property', GetUserThumbnailAsync: 'userId, thumbnailType, thumbnailSize',
    GetPlayers: '', GetPlayerFromCharacter: 'character', Kick: 'message', PlayerAdded: '', CharacterAdded: '',
    FireServer: '...', FireClient: 'player, ...', FireAllClients: '...', Connect: 'callback',
    Play: '', Stop: '', Emit: 'particleCount', PivotTo: 'cframe', GetPivot: '', MoveTo: 'position', ScaleTo: 'scale',
    Raycast: 'origin, direction, raycastParams', Create: 'instance, tweenInfo, propertyTable',
    IsKeyDown: 'keyCode', GetMouseLocation: '', InputBegan: '', RenderStepped: '', Heartbeat: '',
    GetAsync: 'key', SetAsync: 'key, value', JSONEncode: 'table', JSONDecode: 'jsonString',
    NextNumber: 'min, max', NextInteger: 'min, max', AddItem: 'instance, lifetime', AddTag: 'instance, tag', GetTagged: 'tag',
    BindAction: 'actionName, handler, touchEnabled, ...keyCodes', UnbindAction: 'actionName',
    wait: 'seconds', spawn: 'function', delay: 'seconds, function', defer: 'function',
    format: 'formatString, ...', sub: 'text, start, end', split: 'text, separator', insert: 'table, position, value',
    remove: 'table, position', find: 'table, value', sort: 'table, compareFunc', concat: 'table, separator',
    random: 'min, max', clamp: 'value, min, max', floor: 'value', ceil: 'value', abs: 'value', sqrt: 'value',
    sin: 'radians', cos: 'radians', rad: 'degrees', deg: 'radians', min: '...', max: '...', atan2: 'y, x',
    WorldToViewportPoint: 'worldPoint', GetTouchingParts: '', ChangeState: 'state', GetState: '', Move: 'direction',
  };
  function updateSignature(d) {
    if (acItems.length) return;                    // helpbar visar doktext foer autocomplete
    const c = enclosingCall(d.ta.value, d.ta.selectionStart);
    if (c) {
      const sig = SIGS[c.name] !== undefined ? SIGS[c.name] : SIGS[c.name.split(/[.:]/).pop()];
      if (sig !== undefined) {
        const parts = sig === '' ? [] : sig.split(', ');
        const shown = parts.length ? parts.map((p, i) => i === c.arg ? '<b>' + escHtml(p) + '</b>' : escHtml(p)).join(', ') : '';
        helpEl.innerHTML = escHtml(c.name) + '(' + shown + ')';
        helpEl.style.display = 'block';
        return;
      }
    }
    helpEl.style.display = 'none';
  }

  function onInput(d) { render(d); dirtyCheck(d); collectSuggestions(d, false); updateSignature(d); statusUpdate(d); }

  // ---- redigeringskommandon (Roblox Studio-liknande) ----
  const PAIRS = { '(': ')', '[': ']', '{': '}', '"': '"', "'": "'" };
  const CLOSERS = { ')': 1, ']': 1, '}': 1 };

  function lineBounds(ta, p) {
    const v = ta.value;
    let a = v.lastIndexOf('\n', p - 1) + 1;
    let b = v.indexOf('\n', p); if (b < 0) b = v.length;
    return [a, b];
  }

  function doIndent(ta, delta) {
    const a = lineBounds(ta, ta.selectionStart)[0];
    const eEnd = lineBounds(ta, ta.selectionEnd)[1];
    const lines = ta.value.slice(a, eEnd).split('\n');
    for (let i = 0; i < lines.length; i++) {
      if (delta > 0) lines[i] = '  ' + lines[i]; else lines[i] = lines[i].replace(/^ {1,2}|^\t/, '');
    }
    ta.setRangeText(lines.join('\n'), a, eEnd, 'preserve');
  }

  function onEnter(ta) {
    const p = ta.selectionStart, [a, b] = lineBounds(ta, p);
    const line = ta.value.slice(a, p);
    const ind = (line.match(/^[ \t]*/) || [''])[0];
    const trim = line.trim();
    const opens = /(^|\s)(then|do|else|repeat|function)(\s|$|\()/.test(trim) || /\{\s*$/.test(trim) || /\bfunction\s*\([^)]*\)\s*$/.test(trim);
    const eol = ta.value.slice(p, b);
    const closes = /^\s*(else|elseif|end|until|\})\b/.test(eol.trim());
    if (opens && !/^\s*(end|until)\b/.test(eol.trim())) {
      ta.setRangeText('\n' + ind + '  ', p, ta.selectionEnd, 'end');
      ta.setRangeText('\n' + ind + (trim.endsWith('{') ? '}' : 'end'), ta.selectionStart, ta.selectionEnd, 'end');
      const np = ta.selectionStart - (ind.length + (trim.endsWith('{') ? 1 : 3)) - 1;
      ta.selectionStart = ta.selectionEnd = np;
    } else if (opens && closes) {
      ta.setRangeText('\n' + ind + '  \n' + ind, p, ta.selectionEnd, 'end');
      ta.selectionStart = ta.selectionEnd = p + 1 + ind.length + 2;
    } else {
      ta.setRangeText('\n' + ind, p, ta.selectionEnd, 'end');
    }
  }

  function toggleComment(ta) {
    const a = lineBounds(ta, ta.selectionStart)[0], b = lineBounds(ta, ta.selectionEnd)[1];
    const text = ta.value.slice(a, b), lines = text.split('\n');
    const all = lines.every(l => !l.trim() || /^--/.test(l.trim()));
    for (let i = 0; i < lines.length; i++) lines[i] = all ? lines[i].replace(/^(\s*)-- ?/, '$1') : lines[i].replace(/^(\s*)/, '$1-- ');
    ta.setRangeText(lines.join('\n'), a, b, 'preserve');
  }

  function duplicateLine(ta) {
    const [a, b] = lineBounds(ta, ta.selectionEnd);
    const text = ta.selectionStart !== ta.selectionEnd ? ta.value.slice(ta.selectionStart, ta.selectionEnd) : ta.value.slice(a, b);
    if (ta.selectionStart !== ta.selectionEnd) ta.setRangeText(text, ta.selectionEnd, ta.selectionEnd, 'end');
    else ta.setRangeText('\n' + text, b, b, 'end');
  }

  function moveLine(ta, dir) {
    const [a, b] = lineBounds(ta, ta.selectionStart);
    const [a2, b2] = lineBounds(ta, ta.selectionEnd);
    const text = ta.value.slice(a, b2);
    if (dir < 0) {
      if (a === 0) return;
      const [pa, pb] = lineBounds(ta, a - 1);
      const prev = ta.value.slice(pa, pb);
      ta.setRangeText(text + '\n' + prev, pa, pb, 'end');
      ta.selectionStart = ta.selectionEnd = pa;
    } else {
      if (b2 >= ta.value.length) return;
      const nb = ta.value.indexOf('\n', b2 + 1); const next = ta.value.slice(b2 + 1, nb < 0 ? ta.value.length : nb);
      ta.setRangeText(next + '\n' + text, a, nb < 0 ? ta.value.length : nb, 'end');
      ta.selectionStart = ta.selectionEnd = a + next.length + 1;
    }
  }

  function typeChar(ta, ch) {
    const p = ta.selectionStart, e = ta.selectionEnd;
    const next = ta.value[p] || '';
    if (PAIRS[ch]) {
      if (p !== e) { const sel = ta.value.slice(p, e); ta.setRangeText(ch + sel + PAIRS[ch], p, e, 'end'); ta.selectionStart = p + 1; ta.selectionEnd = p + 1 + sel.length; }
      else if ((ch === '"' || ch === "'") && next === ch) { ta.selectionStart = ta.selectionEnd = p + 1; }
      else ta.setRangeText(ch + PAIRS[ch], p, e, 'end'), ta.selectionStart = ta.selectionEnd = p + 1;
      return;
    }
    if (CLOSERS[ch] && next === ch && p === e) { ta.selectionStart = ta.selectionEnd = p + 1; return; }
    ta.setRangeText(ch, p, e, 'end');
  }

  function backspacePair(ta) {
    const p = ta.selectionStart, e = ta.selectionEnd;
    if (p !== e) { ta.setRangeText('', p, e, 'end'); return; }
    if (p === 0) return;
    const prev = ta.value[p - 1], next = ta.value[p];
    if (PAIRS[prev] && PAIRS[prev] === next) ta.setRangeText('', p - 1, p + 1, 'end');
    else if (ta.value.slice(p - 4, p) === '    ') ta.setRangeText('', p - 4, p, 'end');
    else if (ta.value.slice(p - 2, p) === '  ') ta.setRangeText('', p - 2, p, 'end');
    else ta.setRangeText('', p - 1, p, 'end');
  }

  // ---- find/replace ----
  let findPos = 0, findCount = 0, findIdx = 0;
  function findMatches(d) {
    const q = fqEl.value.toLowerCase(); const src = d.ta.value.toLowerCase();
    const ms = []; if (q) { let i = 0; while ((i = src.indexOf(q, i)) >= 0 && ms.length < 9999) { ms.push(i); i += Math.max(1, q.length); } }
    return ms;
  }
  function findNext(d, back) {
    const ms = findMatches(d);
    if (!ms.length) { cntEl.textContent = '0 tr\u00e4ffar'; return; }
    const p = d.ta.selectionStart;
    let idx;
    if (back) { const before = ms.filter(x => x < p); idx = before.length ? before.length - 1 : ms.length - 1; }
    else { idx = ms.findIndex(x => x >= p); if (idx < 0) idx = 0; }
    findIdx = idx; findCount = ms.length;
    const at = ms[idx];
    d.ta.selectionStart = at; d.ta.selectionEnd = at + fqEl.value.length;
    d.ta.scrollTop = Math.max(0, 8 + (d.ta.value.slice(0, at).split('\n').length - 1) * LH - (docsEl.clientHeight || 400) / 2);
    d.pre.scrollTop = d.ta.scrollTop; gutterEl.scrollTop = d.ta.scrollTop;
    cntEl.textContent = (idx + 1) + '/' + ms.length;
    statusUpdate(d);
  }
  function replaceOne(d) {
    const ta = d.ta, q = fqEl.value;
    if (!q) return;
    if (ta.value.slice(ta.selectionStart, ta.selectionEnd).toLowerCase() !== q.toLowerCase()) { findNext(d, false); return; }
    ta.setRangeText(rqEl.value, ta.selectionStart, ta.selectionEnd, 'end');
    onInput(d); findNext(d, false);
  }
  function replaceAll(d) {
    const q = fqEl.value, r = rqEl.value;
    if (!q) return;
    const re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
    let n = 0; const v = d.ta.value.replace(re, () => { n++; return r; });
    d.ta.value = v; onInput(d);
    cntEl.textContent = n + ' ersatta';
  }

  // ---- tangenter ----
  function onKey(e) {
    const d = cur(); if (!d) return;
    const ta = d.ta, ctrl = e.ctrlKey || e.metaKey;
    e.stopPropagation();
    if (ctrl && e.key.toLowerCase() === 's') { e.preventDefault(); saveDoc(d); return; }
    if (ctrl && e.key === 'Tab') { e.preventDefault(); if (docs.length > 1) switchTo((active + (e.shiftKey ? docs.length - 1 : 1)) % docs.length); return; }
    if (ctrl && e.key === ' ') { e.preventDefault(); collectSuggestions(d, true); return; }
    if (ctrl && (e.key === '=' || e.key === '+')) { e.preventDefault(); fontSize = Math.min(28, fontSize + 1); applyFont(); return; }
    if (ctrl && e.key === '-') { e.preventDefault(); fontSize = Math.max(10, fontSize - 1); applyFont(); return; }
    if (ctrl && e.key === '0') { e.preventDefault(); fontSize = 13; applyFont(); return; }
    if (ctrl && e.key.toLowerCase() === 'f') { e.preventDefault(); findEl.classList.add('on'); rqEl.style.display = 'none'; se.querySelector('[data-a="rep"]').style.display = se.querySelector('[data-a="replall"]').style.display = 'none'; fqEl.focus(); fqEl.select(); return; }
    if (ctrl && e.key.toLowerCase() === 'h') { e.preventDefault(); findEl.classList.add('on'); rqEl.style.display = ''; se.querySelector('[data-a="rep"]').style.display = se.querySelector('[data-a="replall"]').style.display = ''; fqEl.focus(); fqEl.select(); return; }
    if (ctrl && e.key === '/') { e.preventDefault(); toggleComment(ta); onInput(d); return; }
    if (ctrl && e.key.toLowerCase() === 'd') { e.preventDefault(); duplicateLine(ta); onInput(d); return; }
    if (e.altKey && e.key === 'ArrowUp') { e.preventDefault(); moveLine(ta, -1); onInput(d); return; }
    if (e.altKey && e.key === 'ArrowDown') { e.preventDefault(); moveLine(ta, 1); onInput(d); return; }
    if (acItems.length) {
      if (e.key === 'ArrowDown') { e.preventDefault(); acMove(d, 1); return; }
      if (e.key === 'ArrowUp') { e.preventDefault(); acMove(d, -1); return; }
      if (e.key === 'PageDown') { e.preventDefault(); acMove(d, 5); return; }
      if (e.key === 'PageUp') { e.preventDefault(); acMove(d, -5); return; }
      if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); acceptAC(d); return; }
      if (e.key === 'Escape') { e.preventDefault(); closeAC(); return; }
    }
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); onEnter(ta); onInput(d); return; }
    if (e.key === 'Tab') { e.preventDefault(); if (e.shiftKey) doIndent(ta, -1); else doIndent(ta, 1); onInput(d); return; }
    if (e.key === 'Backspace') { e.preventDefault(); backspacePair(ta); onInput(d); return; }
    if (e.key === 'Escape') { e.preventDefault(); if (findEl.classList.contains('on')) { findEl.classList.remove('on'); ta.focus(); } else worldView(); return; }
    if (e.key.length === 1 && !ctrl && !e.altKey) { e.preventDefault(); typeChar(ta, e.key); onInput(d); return; }
    setTimeout(() => { statusUpdate(d); collectSuggestions(d, false); }, 0);
  }

  // ---- UI-klick ----
  tabsEl.addEventListener('click', e => {
    const x = e.target.closest('.x');
    if (x) { e.stopPropagation(); closeDoc(+x.dataset.x); return; }
    const tab = e.target.closest('.tab');
    if (!tab) return;
    if (tab.dataset.i === '-1') { worldView(); return; }
    const i = +tab.dataset.i;
    if (se.style.display !== 'flex' || worldOn) showScript(i); else switchTo(i);
  });
  se.addEventListener('click', e => {
    const a = e.target.dataset.a;
    const d = cur(); if (!d) return;
    if (a === 'save') saveDoc(d);
    else if (a === 'close') { if (d.ta.value !== d.saved) saveDoc(d); worldView(); }
    else if (a === 'next') findNext(d, false);
    else if (a === 'prev') findNext(d, true);
    else if (a === 'rep') replaceOne(d);
    else if (a === 'replall') replaceAll(d);
    else if (a === 'findx') { findEl.classList.remove('on'); d.ta.focus(); }
  });
  acEl.addEventListener('mousedown', e => {
    e.preventDefault();
    const it = e.target.closest('.it'); const d = cur();
    if (it && d) { acIdx = +it.dataset.i; acceptAC(d); }
  });
  fqEl.addEventListener('input', () => { const d = cur(); if (d) findNext(d, false); });
  fqEl.addEventListener('keydown', e => { e.stopPropagation(); const d = cur(); if (!d) return; if (e.key === 'Enter') { e.preventDefault(); findNext(d, e.shiftKey); } if (e.key === 'Escape') { findEl.classList.remove('on'); d.ta.focus(); } });
  rqEl.addEventListener('keydown', e => { e.stopPropagation(); const d = cur(); if (!d) return; if (e.key === 'Enter') { e.preventDefault(); replaceOne(d); } if (e.key === 'Escape') { findEl.classList.remove('on'); d.ta.focus(); } });

  // ---- Team Create: andras cursorer/urval i det oppna scriptet ----
  let peers = [];
  const lineCol = (v, off) => { const before = v.slice(0, off), lines = before.split('\n'); return [lines.length - 1, lines[lines.length - 1].length]; };
  function renderPeers() {
    const d = cur();
    if (!d || active < 0 || se.style.display === 'none') { peersEl.innerHTML = ''; return; }
    const ta = d.ta, v = ta.value;
    let h = '';
    for (const p of peers) {
      const c = p.cur;
      if (!c || c.id !== d.node.id) continue;
      const col = p.c || '#e05656';
      const off = Math.max(0, Math.min(v.length, c.a !== undefined && c.a >= 0 ? c.a : 0));
      const end = Math.max(0, Math.min(v.length, c.b !== undefined && c.b >= 0 ? c.b : off));
      const [sl, sc] = lineCol(v, off), [el2, ec] = lineCol(v, end);
      if (off !== end) {                       // urval: faerga rader (Roblox-lik: markera texten personen arbetar med)
        const s0 = lineCol(v, Math.min(off, end)), s1 = lineCol(v, Math.max(off, end));
        for (let ln = s0[0]; ln <= s1[0]; ln++) {
          const from = ln === s0[0] ? s0[1] : 0;
          const to = ln === s1[0] ? s1[1] : (v.split('\n')[ln] || '').length;
          h += `<div class="rsel" style="left:${8 + from * charW - ta.scrollLeft}px;top:${8 + ln * LH - ta.scrollTop}px;width:${Math.max(2, (to - from) * charW)}px;height:${LH}px;background:${col}"></div>`;
        }
      }
      h += `<div class="rcur" style="left:${8 + ec * charW - ta.scrollLeft}px;top:${8 + el2 * LH - ta.scrollTop}px;height:${LH}px;background:${col}"><b style="background:${col}">${escHtml(p.n)}</b></div>`;
    }
    peersEl.innerHTML = h;
  }
  function setPeers(list) { peers = list || []; renderPeers(); }
  function cursorState() {
    const d = cur();
    if (!d || active < 0 || se.style.display === 'none' || worldOn) return null;
    const a = d.ta.selectionStart, b = d.ta.selectionEnd;
    const [l, c0] = lineCol(d.ta.value, a), [, c1] = lineCol(d.ta.value, Math.min(a, b));
    return { id: d.node.id, l, c0, c1, a, b };
  }
  function refreshSource(node, src) {        // ALLTID synka (anvaendaren ska aldrig behoeva refresh): koas bara om jag aktivt skriver just nu
    src = String(src == null ? '' : src).slice(0, 40000);
    const d = docs.find(x => x.node === node);
    if (!d) { node.p.Source = src; return 'closed'; }   // stangt dokument: oppna det senare => faersk koden
    const apply = () => {
      const ta = d.ta;
      const clean = ta.value === d.saved;             // bevara caret bara nar jag inte har egna osparade andringar mitt i
      const keepA = clean ? ta.selectionStart : -1, keepB = clean ? ta.selectionEnd : -1;
      ta.value = src; d.saved = src; d.node.p.Source = src;
      if (keepA >= 0) { const s = Math.min(keepA, src.length), e = Math.min(Math.max(keepB, s), src.length); try { ta.setSelectionRange(s, e); } catch (err) { } }
      checkDoc(d);
      if (cur() === d) { placeErrline(d); render(d); }
      renderTabs();
    };
    if (Date.now() - (d.lastType || 0) < 1500) {      // aktivt skrivande: koa tills tangenterna är stilla – andringen kommer LIKEFULLT (ingen refresh)
      d.pendSrc = src;
      clearTimeout(d.pendT);
      d.pendT = setTimeout(() => { const s = d.pendSrc; d.pendSrc = null; if (s != null) apply(); }, 1600);
      return 'queued';
    }
    apply();
    return 'ok';
  }

  // ---- publikt API ----
  function open(node) { openDoc(node); }
  function closeAll() { while (docs.length) { const d = docs.pop(); d.doc.remove(); } se.style.display = 'none'; active = -1; }
  applyFont();
  return { open, closeAll, isOpen, bar: barEl, get docs() { return docs; }, get active() { return active; }, saveDoc, setPeers, cursorState, refreshSource, openIds: () => docs.map(d => d.node.id) };
}

export { createScriptEditor, highlight, localVars, membersOf, resolveBase, ENUMS, MEMBERS, GLOBAL_DOC, DATA_TYPES, SERVICES, KW };
