/*
 * ROAD RUMBLE — REPAIR FLOW (the repair shop)
 * ============================================================================
 * Drive into the red garage on the west side of the map, through one of its two big bays and between the blue posts of the
 * hydraulic lift: the upgrade screen opens. The menus are on the left, your car is on the right (turn it with the mouse).
 * You can upgrade five things: ENGINE (more top speed), PAINT (free), NITRO (a speed burst on Shift), a SPECIAL ability that depends on
 * the vehicle (jump jets / sky hop / auto-loader) and GUNS (two guns on the front, like a spy car).
 * When you leave you reappear outside the first bay, pointing away from the garage.
 *
 * HOW AN UPGRADE WORKS
 *   Every vehicle in vehicles.js is the "stock" version. What you bought is a tune: { engine 0-3, nitro 0-3, special 0-3, guns 0-1 }, saved with the car in
 *   your garage (see dealership.js). tunedVehicle() turns a stock vehicle + a tune into a vehicle with new numbers, and the rest of the game just uses it.
 *   The tune travels as part of the vehicle id ("roadster~e2n1s0g1"), so rooms, snapshots and the host's rules need nothing extra:
 *   in a match the host still decides damage and fire rate, from the numbers of that vehicle.
 *
 * WHERE TO CHANGE WHAT
 *   Prices, what each stage gives (speed, nitro, special, guns) ..... R1 (just below)
 *   How a tune changes a vehicle (the maths) ............................ R2
 *   The extra parts on the 3D car (exhausts, bottles, guns ...) .......... R3
 *   The upgrade screen's behaviour (menus, camera, buying) ................ R4
 *   The garage building in the 3D city and its ground .................... R5
 *   The two small HUD chips for Shift / F in the open world .............. R6
 *   The layout (bays, lift, shelves, cars, border) and where you reappear .. world.js, WORLD.repair (section W1)
 *   The screen's colours and layout ........................................ styles.css (block "Repair flow")
 *
 * LOADED: after dealership.js, before arena.js and game.js. Only data and functions are defined here.
 *
 * SECTIONS
 *   R1  The catalogue (data)
 *   R2  Tunes and tuned vehicles
 *   R3  Extra parts on the 3D car
 *   R4  The upgrade screen
 *   R5  The repair shop (3D)
 *   R6  The open-world ability chips
 */

// ============================================================================
// R1 · THE CATALOGUE (data)
// ============================================================================
const TUNE_MAX = Object.freeze({ engine: 3, nitro: 3, special: 3, guns: 1 });
// What each stage costs. Index 0 = stage 1. Stages are bought in order. (Paint is free, like at the dealership.)
const REPAIR_PRICES = Object.freeze({ engine: [6000, 14000, 28000], nitro: [9000, 16000, 26000], special: [10000, 20000, 34000], guns: [22000] });
// ENGINE: top speed multiplier per stage (stage 0 = stock).
const ENGINE_SPEED = Object.freeze([1, 1.07, 1.14, 1.22]);
// NITRO for a vehicle that has none of its own (the car and the tank): the boost it gets at each stage. A vehicle that already has a boost (the roadster)
// keeps it and the stages improve it instead: longer, more often and stronger (the three lists below, per stage).
const NITRO_INSTALL = Object.freeze([{ durationMs: 1200, cooldownMs: 9000, speedMultiplier: 1.4 }, { durationMs: 1400, cooldownMs: 7800, speedMultiplier: 1.5 }, { durationMs: 1600, cooldownMs: 6500, speedMultiplier: 1.6 }]);
const NITRO_BETTER = Object.freeze({ duration: [1, 1.15, 1.3, 1.45], cooldown: [1, .85, .72, .6], speed: [0, .06, .12, .18] });
// SPECIAL ABILITY, which depends on the vehicle. car: JUMP JETS (it gets a jump, F). roadster: SKY HOP (its jump comes back sooner and goes higher).
// tank: AUTO-LOADER (it reloads faster). Index 0 = stage 1.
const SPECIALS = Object.freeze(shareWith130({
  car: { name: 'JUMP JETS', blurb: 'Rocket hop (F). Shells pass underneath you in the air.', jump: [{ cooldownMs: 13000, height: 2.2 }, { cooldownMs: 11000, height: 2.6 }, { cooldownMs: 9000, height: 3.0 }] },
  roadster: { name: 'SKY HOP', blurb: 'Your jump (F) comes back sooner and goes higher.', cooldown: [.88, .76, .64], height: [.3, .6, .9] },
  tank: { name: 'AUTO-LOADER', blurb: 'The cannon reloads faster.', reload: [.9, .8, .7] },
  car130: { name: 'JUMP JETS', blurb: 'Rocket hop (F). Shells pass underneath you in the air.', jump: [{ cooldownMs: 13000, height: 2.2 }, { cooldownMs: 11000, height: 2.6 }, { cooldownMs: 9000, height: 3.0 }] },
}));
// GUNS: one option for now. Two guns on the front (like a spy car): the vehicle shoots faster, but each shell does less damage (a little more in total if both land).
const GUNS = Object.freeze({ name: 'TWIN FRONT GUNS', damage: .6, cooldown: .55, shell: .8, blurb: 'Two guns behind the headlights. Fires faster; each shell does 60% damage.' });
const STAGE_NAMES = Object.freeze(['STOCK', 'STAGE 1', 'STAGE 2', 'STAGE 3']);

// ============================================================================
// R2 · TUNES AND TUNED VEHICLES
// ============================================================================
const EMPTY_TUNE = Object.freeze({ engine: 0, nitro: 0, special: 0, guns: 0 });
function cleanTune(raw) { // anything saved or received, turned into a tune that is safe to use
  const tune = { ...EMPTY_TUNE };
  if (raw && typeof raw === 'object') for (const key of Object.keys(TUNE_MAX)) { const n = Math.floor(Number(raw[key])); if (Number.isFinite(n)) tune[key] = Math.max(0, Math.min(TUNE_MAX[key], n)); }
  return tune;
}
const tuneIsSet = tune => Object.keys(TUNE_MAX).some(key => tune[key] > 0);
const tunedId = (baseId, tune) => (tuneIsSet(tune) ? `${baseId}~e${tune.engine}n${tune.nitro}s${tune.special}g${tune.guns}` : baseId);
const baseVehicleId = id => String(id || '').split('~')[0];
const tunedCache = new Map();
// "roadster~e2n1s0g1" -> the roadster with that tune. Anything that is not a valid tuned id gives null (the game then falls back to its first vehicle).
function tunedVehicle(id) {
  id = String(id);
  const match = /^([a-z0-9]+)~e([0-3])n([0-3])s([0-3])g([01])$/.exec(id); if (!match) return null;
  const base = VEHICLES.find(vehicle => vehicle.id === match[1]); if (!base) return null;
  if (!tunedCache.has(id)) tunedCache.set(id, applyTune(base, { engine: +match[2], nitro: +match[3], special: +match[4], guns: +match[5] }, id));
  return tunedCache.get(id);
}
function applyTune(base, tune, id = tunedId(base.id, tune)) {
  const v = { ...base, id, baseId: base.id, tune: { ...tune } };
  v.topSpeed = +(base.topSpeed * ENGINE_SPEED[tune.engine]).toFixed(2);
  if (tune.nitro > 0) {
    v.boost = base.boost
      ? { durationMs: Math.round(base.boost.durationMs * NITRO_BETTER.duration[tune.nitro]), cooldownMs: Math.round(base.boost.cooldownMs * NITRO_BETTER.cooldown[tune.nitro]), speedMultiplier: +(base.boost.speedMultiplier + NITRO_BETTER.speed[tune.nitro]).toFixed(2) }
      : { ...NITRO_INSTALL[tune.nitro - 1] };
  }
  const special = SPECIALS[base.id], stage = tune.special - 1;
  if (special && stage >= 0) {
    if (special.jump) v.jump = { durationMs: 800, cooldownMs: special.jump[stage].cooldownMs, height: special.jump[stage].height, leapSpeed: 1.25, dodgesShots: true };
    if (special.cooldown && base.jump) v.jump = { ...base.jump, cooldownMs: Math.round(base.jump.cooldownMs * special.cooldown[stage]), height: +(base.jump.height + special.height[stage]).toFixed(2) };
    if (special.reload) v.fireCooldownMs = Math.round(base.fireCooldownMs * special.reload[stage]);
  }
  if (tune.guns) { v.guns = true; v.damage = Math.round(v.damage * GUNS.damage); v.fireCooldownMs = Math.round(v.fireCooldownMs * GUNS.cooldown); v.shellScale = +(v.shellScale * GUNS.shell).toFixed(2); }
  return Object.freeze(v);
}
// What a player owns, and the vehicle id to drive with (the garage itself is in dealership.js).
const garageTuneOf = id => cleanTune(typeof garage !== 'undefined' && garage?.owned?.[id]?.tune);
const garageEquippedId = () => { const id = garageEquipped(); return tunedId(id, garageTuneOf(id)); };
// The vehicle id a room uses: the car picked in the menu, with its upgrades if it is the one equipped in the garage.
function matchVehicleId() {
  const base = selectedCar().id;
  return typeof garage !== 'undefined' && garage && garage.equipped === base && garage.owned?.[base] ? tunedId(base, garageTuneOf(base)) : base;
}

// ============================================================================
// R3 · EXTRA PARTS ON THE 3D CAR

// ============================================================================
// Where the parts go on each model (x, y, z; the car faces +z). Called by makeVehicleModel (game.js) for a vehicle that has a tune.
const UPGRADE_MOUNTS = Object.freeze(shareWith130({
  car: { pipe: [.75, .42, -2.78], scoop: [0, 1.27, 1.45, .9, .16, .8], glow: [1.66, .4, 4.3], bottle: { y: 1.34, zs: [-1.75, -2.1, -2.45], len: 1.5 }, gun: { x: .95, y: .72, z: 3.0 }, jets: [[1.05, .3, -2.4], [-1.05, .3, -2.4], [1.05, .3, 2.3], [-1.05, .3, 2.3]] },
  roadster: { pipe: [.72, .46, -2.85], scoop: [0, 1.0, 1.7, .8, .14, .7], glow: [1.58, .36, 4.4], bottle: { y: 1.18, zs: [-1.75, -2.05, -2.35], len: 1.4 }, gun: { x: .9, y: .6, z: 3.3 }, fins: true },
  car130: { pipe: [.8, .6, -3.1], scoop: [0, 1.5, 2.1, 1, .18, 1], glow: [1.7, .45, 6], bottle: { y: 1.4, zs: [-2.2, -2.6, -3.0], len: 1.2 }, gun: { x: 1, y: .8, z: 3.2 }, jets: [[1.2, .4, -3.4], [-1.2, .4, -3.4], [1.2, .4, 3.2], [-1.2, .4, 3.2]] },
  tank: { pipe: [.9, 1.05, -2.6], scoop: [0, 1.84, -2.2, 1.5, .14, .8], glow: [2.55, .3, 4.8], bottle: { y: 1.95, zs: [-2.05, -2.35, -2.65], len: 1.3 }, gun: { x: 1.05, y: 1.45, z: 3.4 }, ammo: true },
}));
let upgradeMats = null;
function upgradeMaterials() {
  return upgradeMats || (upgradeMats = {
    chrome: new THREE.MeshStandardMaterial({ color: '#dfe5ec', metalness: .9, roughness: .18 }), dark: new THREE.MeshStandardMaterial({ color: '#12171d', metalness: .4, roughness: .5 }),
    bottle: new THREE.MeshStandardMaterial({ color: '#2f6bff', metalness: .6, roughness: .25 }), cap: new THREE.MeshStandardMaterial({ color: '#ffc21a', metalness: .4, roughness: .4 }),
    glow: new THREE.MeshBasicMaterial({ color: '#4aa8ff' }), jet: new THREE.MeshBasicMaterial({ color: '#ff9a2e' }), tip: new THREE.MeshBasicMaterial({ color: '#ff5a3c' }),
  });
}
function addUpgradeParts(group, vehicle, spec, paint) {
  const t = vehicle.tune, m = UPGRADE_MOUNTS[vehicle.model]; if (!t || !m || spec.glb) return;   // 3D-model cars get the upgrades' effects only, no bolt-on parts
  const mat = upgradeMaterials(), part = (geometry, material, x, y, z, rotation = [0, 0, 0]) => { const mesh = new THREE.Mesh(geometry, material); mesh.position.set(x, y, z); mesh.rotation.set(...rotation); mesh.castShadow = true; group.add(mesh); return mesh; };
  if (t.engine >= 1) for (const side of [-1, 1]) part(new THREE.CylinderGeometry(.17, .17, .55, 14), mat.chrome, side * m.pipe[0], m.pipe[1], m.pipe[2], [Math.PI / 2, 0, 0]);      // chrome tailpipes
  if (t.engine >= 2) part(new THREE.BoxGeometry(m.scoop[3], m.scoop[4], m.scoop[5]), new THREE.MeshStandardMaterial({ color: paint.body, metalness: .3, roughness: .3 }), m.scoop[0], m.scoop[1], m.scoop[2]); // bonnet scoop
  if (t.engine >= 3) for (const side of [-1, 1]) part(new THREE.BoxGeometry(.07, .08, m.glow[2]), mat.glow, side * m.glow[0], m.glow[1], 0);                                  // blue underglow
  if (t.nitro >= 1) m.bottle.zs.slice(0, t.nitro).forEach(z => { part(new THREE.CylinderGeometry(.2, .2, m.bottle.len, 14), mat.bottle, 0, m.bottle.y, z, [0, 0, Math.PI / 2]); for (const side of [-1, 1]) part(new THREE.CylinderGeometry(.13, .13, .16, 10), mat.cap, side * (m.bottle.len / 2 + .05), m.bottle.y, z, [0, 0, Math.PI / 2]); });
  if (t.special >= 1) {
    if (m.jets) m.jets.slice(0, t.special >= 2 ? 4 : 2).forEach(([x, y, z]) => { part(new THREE.CylinderGeometry(.26, .2, .34, 12), mat.dark, x, y, z); part(new THREE.CylinderGeometry(.17, .17, .05, 12), mat.jet, x, y - .18, z); });
    if (m.fins) for (const side of [-1, 1]) part(new THREE.BoxGeometry(.9, .06, .5), mat.chrome, side * 1.55, .6, 2.15, [0, side * .25, 0]);
    if (m.ammo) { part(new THREE.BoxGeometry(.7, .55, .9), mat.dark, 1.3, 2.25, -.8); part(new THREE.BoxGeometry(.72, .1, .92), mat.cap, 1.3, 2.55, -.8); }
  }
  if (vehicle.guns) {
    const gun = group.userData.guns = [];
    for (const side of [-1, 1]) {
      part(new THREE.CylinderGeometry(.19, .19, .22, 14), mat.chrome, side * m.gun.x, m.gun.y, m.gun.z - .55, [Math.PI / 2, 0, 0]);               // the housing behind the headlight
      part(new THREE.CylinderGeometry(.075, .075, 1.25, 10), mat.dark, side * m.gun.x, m.gun.y, m.gun.z, [Math.PI / 2, 0, 0]);                      // the barrel
      gun.push(part(new THREE.SphereGeometry(.09, 8, 8), mat.tip, side * m.gun.x, m.gun.y, m.gun.z + .66));                                         // glowing tip
    }
  }
}

// ============================================================================
// R4 · THE UPGRADE SCREEN
// ============================================================================
// A second three.js scene with its own canvas (only drawn while the screen is open): your car on a two-post lift, with a camera that moves to
// the part you are looking at. Menus on the left. The car you see is what you would get: highlighting an option previews it before you buy.
let rp = null, repairIsOpen = false, repairWired = false, rpRaf = 0, rpLast = 0, rpMsg = '', rpMsgTimer = 0, rpPointerType = 'mouse', rpMoneyShown = 0;
const repairOpen = () => repairIsOpen;
const rpEl = id => document.getElementById(id);
const rpEase = t => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);
const rpView = { name: 'root', index: 0 };   // which menu is showing and which row is highlighted

const rpCategories = id => [
  { key: 'engine', name: 'ENGINE', sub: level => (level ? STAGE_NAMES[level] : 'STOCK'), max: 3 },
  { key: 'paint', name: 'PAINT', sub: () => rpPaintName(), max: 0 },
  { key: 'nitro', name: 'NITRO', sub: level => (level ? STAGE_NAMES[level] : vehicleById(id).boost ? 'BUILT IN' : 'NONE'), max: 3 },
  { key: 'special', name: SPECIALS[id].name, sub: level => (level ? STAGE_NAMES[level] : id === 'roadster' ? 'BUILT IN' : id === 'car' || ['car130', 'pantera', 'e46', 'whiplash', 'lfa', 'gullwing'].includes(id) ? 'NONE' : 'STOCK'), max: 3 },
  { key: 'guns', name: 'GUNS', sub: level => (level ? 'INSTALLED' : 'NONE'), max: 1 },
  ...extraCategories(id),
];
const rpCar = () => garage.equipped;
const rpTune = () => garageTuneOf(rpCar());
function rpColour() { return rp.paintPreview || garage.owned[rpCar()].colour; }
function rpPaintName() { return paintName(rpCar(), garage.owned[rpCar()].colour).toUpperCase(); }
const rpOwned = () => SHOP_CARS.filter(item => garage.owned[item.id]).map(item => item.id);

// The options of the menu that is showing. Each: { label, detail, state: 'on' | 'buy' | 'locked' | 'free', price, tune (what the car would have) , colour }
function rpOptions() {
  const id = rpCar(), tune = rpTune(), name = rpView.name, out = [];
  if (name === 'root') return rpCategories(id).map(cat => ({ cat: cat.key, label: cat.name, detail: cat.sub(cat.level ?? (cat.key === 'paint' ? 0 : tune[cat.key])), level: cat.level ?? (cat.key === 'paint' ? -1 : tune[cat.key]), max: cat.max, tune }));
  const extra = extraOptions(name); if (extra) return extra;
  if (name === 'paint') return shopPaintsFor(id).map(paint => ({ label: paint.name.toUpperCase(), colour: paint.hex, state: garage.owned[id].colour === paint.hex ? 'on' : 'free', detail: garage.owned[id].colour === paint.hex ? 'APPLIED' : 'FREE', tune }));
  if (name === 'guns') return [{ label: 'NO GUNS', state: tune.guns ? 'locked' : 'on', detail: tune.guns ? '' : 'FITTED', tune: { ...tune, guns: 0 }, level: 0 }, { label: GUNS.name, state: tune.guns ? 'on' : 'buy', detail: tune.guns ? 'INSTALLED' : '', price: REPAIR_PRICES.guns[0], level: 1, tune: { ...tune, guns: 1 }, text: GUNS.blurb }];
  const key = name, base = vehicleById(id), special = key === 'special';
  const stock = key === 'engine' ? 'STOCK ENGINE' : key === 'nitro' ? (base.boost ? 'FACTORY NITRO' : 'NO NITRO') : (id === 'roadster' ? 'FACTORY HOP' : id === 'car' || ['car130', 'pantera', 'e46', 'whiplash', 'lfa', 'gullwing'].includes(id) ? 'NO JETS' : 'FACTORY LOADER');
  out.push({ label: stock, state: tune[key] === 0 ? 'on' : 'locked', detail: tune[key] === 0 ? 'FITTED' : '', level: 0, tune: { ...tune, [key]: 0 } });
  for (let level = 1; level <= TUNE_MAX[key]; level++) {
    const state = tune[key] >= level ? 'on' : tune[key] === level - 1 ? 'buy' : 'locked';
    out.push({ label: key === 'engine' ? `ENGINE ${STAGE_NAMES[level]}` : key === 'nitro' ? `NITRO ${STAGE_NAMES[level]}` : `${SPECIALS[id].name} ${STAGE_NAMES[level]}`, state, price: REPAIR_PRICES[key][level - 1], level,
      detail: state === 'on' ? (tune[key] === level ? 'INSTALLED' : 'FITTED') : state === 'locked' ? `NEEDS ${STAGE_NAMES[level - 1]}` : '', tune: { ...tune, [key]: level }, text: special ? SPECIALS[id].blurb : '' });
  }
  return out;
}

// ---- the stat bars (what the car does now, and what the highlighted option would change) ----
function rpMetrics(vehicle) {
  const base = vehicleById(baseVehicleId(vehicle.id));
  const specialValue = vehicle.baseId === 'tank' || vehicle.id.startsWith('tank') ? { label: 'RELOAD', text: `${(vehicle.fireCooldownMs / 1000).toFixed(1)}s`, value: Math.max(0, 1 - (vehicle.fireCooldownMs - 1000) / 5000) }
    : vehicle.jump ? { label: 'JUMP', text: `${(vehicle.jump.cooldownMs / 1000).toFixed(1)}s · ${vehicle.jump.height.toFixed(1)} high`, value: Math.max(.04, Math.min(1, 1 - (vehicle.jump.cooldownMs - 4000) / 12000)) } : { label: 'JUMP', text: 'NONE', value: 0 };
  const dps = vehicle.damage / (vehicle.fireCooldownMs / 1000), boost = vehicle.boost;
  return [
    { label: 'TOP SPEED', text: `${Math.round(vehicle.topSpeed * 10)} km/h`, value: Math.min(1, vehicle.topSpeed * 10 / 240) },
    { label: 'NITRO', text: boost ? `+${Math.round((boost.speedMultiplier - 1) * 100)}% · ${(boost.durationMs / 1000).toFixed(1)}s` : 'NONE', value: boost ? Math.min(1, (boost.speedMultiplier - 1) * boost.durationMs / 1000 / 1.6) : 0 },
    specialValue,
    { label: 'FIREPOWER', text: `${dps.toFixed(1)}/s${vehicle.guns ? ' · twin' : ''}`, value: Math.min(1, dps / 34) },
  ];
}
function rpRenderStats(previewTune) {
  const id = rpCar(), now = rpMetrics(vehicleById(tunedId(id, rpTune()))), next = rpMetrics(vehicleById(tunedId(id, previewTune || rpTune())));
  rpEl('rp-stats').innerHTML = now.map((metric, i) => {
    const after = next[i], better = after.value > metric.value + .004, worse = after.value < metric.value - .004;
    const shownText = (better || worse) ? `${metric.text} → ${after.text}` : metric.text;
    const base = Math.min(metric.value, after.value) * 100, extra = Math.abs(after.value - metric.value) * 100;
    return `<div class="rp-stat"><div class="rp-stat-top"><span>${metric.label}</span><b>${shownText}</b></div><div class="rp-bar"><i style="width:${base}%"></i>${better ? `<i class="gain" style="left:${base}%;width:${extra}%"></i>` : ''}${worse ? `<i class="loss" style="left:${base}%;width:${extra}%"></i>` : ''}</div></div>`;
  }).join('');
}

// ---- the 3D preview ----
function rpFloorTexture() {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 512; const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#4a4f57'; ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 2600; i++) { ctx.fillStyle = Math.random() < .5 ? 'rgba(255,255,255,.05)' : 'rgba(0,0,0,.09)'; ctx.fillRect(Math.random() * 512, Math.random() * 512, 2 + Math.random() * 3, 2 + Math.random() * 3); }
  ctx.strokeStyle = 'rgba(15,18,22,.7)'; ctx.lineWidth = 3; ctx.strokeRect(0, 0, 512, 512); ctx.beginPath(); ctx.moveTo(256, 0); ctx.lineTo(256, 512); ctx.moveTo(0, 256); ctx.lineTo(512, 256); ctx.stroke();
  const texture = new THREE.CanvasTexture(canvas); texture.wrapS = texture.wrapT = THREE.RepeatWrapping; texture.repeat.set(5, 5); texture.colorSpace = THREE.SRGBColorSpace; return texture;
}
function rpFadeTexture() { // a round fade for the edge of the floor
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 256; const ctx = canvas.getContext('2d'), g = ctx.createRadialGradient(128, 128, 20, 128, 128, 128);
  g.addColorStop(0, '#fff'); g.addColorStop(.55, '#fff'); g.addColorStop(1, '#000'); ctx.fillStyle = g; ctx.fillRect(0, 0, 256, 256); return new THREE.CanvasTexture(canvas);
}
function rpCreate() {
  const canvas = rpEl('rp-canvas'), renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2)); renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(30, 1.6, .1, 160);
  scene.add(new THREE.HemisphereLight('#dfe8ff', '#20242b', 1.5));
  const key = new THREE.DirectionalLight('#ffffff', 2.6); key.position.set(7, 11, 8); scene.add(key);
  const fill = new THREE.DirectionalLight('#8fb3ff', 1.1); fill.position.set(-9, 4, 6); scene.add(fill);
  const rim = new THREE.DirectionalLight('#ffc21a', 1.9); rim.position.set(-6, 5, -9); scene.add(rim);
  const stage = new THREE.Group(); scene.add(stage);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(15, 64), new THREE.MeshStandardMaterial({ map: rpFloorTexture(), alphaMap: rpFadeTexture(), transparent: true, roughness: .85, metalness: .1 }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -.02; stage.add(floor);
  const steel = new THREE.MeshStandardMaterial({ color: '#2f55c4', metalness: .45, roughness: .42 }), yellow = new THREE.MeshStandardMaterial({ color: '#ffc21a', metalness: .3, roughness: .45 }), dark = new THREE.MeshStandardMaterial({ color: '#1a1f27', metalness: .5, roughness: .5 });
  const lift = new THREE.Group(); stage.add(lift);
  for (const side of [-1, 1]) {                                                          // the two blue posts of the lift, with yellow arms that reach under the car
    const post = new THREE.Mesh(new THREE.BoxGeometry(1.1, 9, .9), steel); post.position.set(side * 6.6, 4.5, 0); lift.add(post);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(1.3, .3, 1.1), dark); cap.position.set(side * 6.6, 9.1, 0); lift.add(cap);
    const plate = new THREE.Mesh(new THREE.BoxGeometry(2.6, .14, 2.2), dark); plate.position.set(side * 6.6, .07, 0); lift.add(plate);
    for (const z of [-1.6, 1.6]) { const arm = new THREE.Mesh(new THREE.BoxGeometry(4.9, .3, .5), yellow); arm.position.set(side * 4.05, .9, z); lift.add(arm); const pad = new THREE.Mesh(new THREE.CylinderGeometry(.3, .3, .12, 14), dark); pad.position.set(side * 1.6, 1.1, z); lift.add(pad); }
    const carriage = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.2, 1.3), dark); carriage.position.set(side * 6.6, .9, 0); lift.add(carriage);
  }
  const ring = new THREE.Mesh(new THREE.TorusGeometry(4.3, .05, 8, 100), new THREE.MeshBasicMaterial({ color: '#ffc21a' })); ring.rotation.x = Math.PI / 2; ring.position.y = .03; stage.add(ring);
  const wave = new THREE.Mesh(new THREE.TorusGeometry(1, .06, 8, 80), new THREE.MeshBasicMaterial({ color: '#7fb0ff', transparent: true, opacity: 0 })); wave.rotation.x = Math.PI / 2; wave.position.y = .05; stage.add(wave);
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), new THREE.MeshBasicMaterial({ map: srPoolTexture(), color: '#6f9cff', transparent: true, opacity: .32, blending: THREE.AdditiveBlending, depthWrite: false })); pool.rotation.x = -Math.PI / 2; pool.position.y = .01; stage.add(pool);
  rp = { canvas, renderer, scene, camera, stage, wave, ring, car: null, carId: '', carColour: '', model: null, slot: null, lift,
    cam: { yaw: .62, elev: .18, dist: 14, ty: .9, userYaw: 0 }, goal: { yaw: .62, elev: .18, dist: 14, ty: .9 }, drag: null, paintPreview: '', fx: null, lastMoveAt: 0, size: 5.5 };
  canvas.addEventListener('pointerdown', event => { rp.drag = { x: event.clientX }; canvas.setPointerCapture?.(event.pointerId); canvas.classList.add('grabbing'); });
  canvas.addEventListener('pointermove', event => { if (!rp.drag) return; rp.cam.userYaw -= (event.clientX - rp.drag.x) * .008; rp.drag.x = event.clientX; rp.lastMoveAt = performance.now(); });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(type, () => { rp.drag = null; canvas.classList.remove('grabbing'); });
  window.addEventListener('resize', () => { if (repairIsOpen) rpResize(); });
}
function rpResize() {
  const box = rp.canvas.getBoundingClientRect(); if (!box.width || !box.height) return;
  rp.renderer.setSize(box.width, box.height, false); rp.camera.aspect = box.width / box.height; rp.camera.updateProjectionMatrix();
  const narrow = box.width < 760, menu = rpEl('rp-menu').getBoundingClientRect();   // the menu covers the left side (or the bottom half on a phone): shift the picture into the free part
  if (narrow) rp.camera.setViewOffset(box.width, box.height, 0, box.height * .14, box.width, box.height); else rp.camera.setViewOffset(box.width, box.height, -menu.width * .46, 0, box.width, box.height);
}
// Puts the car (with the options currently previewed) on the lift. Rebuilt only when what it looks like changes.
function rpShowCar(vehicleId, colour) {
  if (rp.model && rp.carId === vehicleId && rp.carColour === colour) return;
  if (rp.slot && rp.carId === vehicleId && rp.carColour !== colour) { // only the paint changed: recolour in place (smoothly)
    rp.paintFrom = new THREE.Color(rp.carColour); rp.paintTo = new THREE.Color(colour); rp.paintT0 = performance.now(); rp.carColour = colour; return;
  }
  if (rp.slot) { rp.stage.remove(rp.slot); rp.slot.traverse(part => { part.geometry?.dispose?.(); }); }
  const vehicle = vehicleById(vehicleId), model = makeVehicleModel(vehicle, 'p1', '', colour), slot = new THREE.Group(); slot.add(model); rp.stage.add(slot);
  const bodyHex = new THREE.Color(colour).getHex(); rp.bodyMaterials = []; model.traverse(part => { if (part.isMesh && part.material.color && part.material.color.getHex() === bodyHex) rp.bodyMaterials.push(part.material); });
  const box = new THREE.Box3().setFromObject(model), size = box.getSize(new THREE.Vector3()), scale = Math.min(1.1, 7 / Math.max(size.x, size.z));
  slot.scale.setScalar(scale); slot.position.y = 1.2; rp.slot = slot; rp.model = model; rp.carId = vehicleId; rp.carColour = colour; rp.size = Math.max(size.x, size.z) * scale; rp.paintTo = null;
  rp.carBase = baseVehicleId(vehicleId);
}
// Where the camera goes for each menu (yaw 0 = looking at the front of the car, PI = the back, PI/2 = its side)
function rpCameraFor(view) {
  const id = rpCar(), s = rp.size / 5.5, side = id === 'tank' ? 1.3 : id === 'roadster' ? .95 : 1.2;
  const presets = { root: { yaw: .62, elev: .18, dist: 19, ty: 1.4 }, engine: { yaw: .42, elev: .26, dist: 14.5, ty: 1.6 }, paint: { yaw: 1.5, elev: .12, dist: 18.5, ty: 1.5 },
    nitro: { yaw: Math.PI - .55, elev: .2, dist: 14.5, ty: 1.7 }, special: { yaw: id === 'car' ? Math.PI - .95 : side, elev: .22, dist: id === 'car' ? 15 : 16.5, ty: 1.7 }, guns: { yaw: -.38, elev: .1, dist: 11.5, ty: 1.55 } };
  const p = presets[view] || presets.root; return { ...p, dist: p.dist * Math.max(.8, s) };
}
function rpFrame(now) {
  rpRaf = requestAnimationFrame(rpFrame);
  const dt = Math.max(0, Math.min(.05, (now - rpLast) / 1000)); rpLast = now; const c = rp.cam, g = rp.goal, k = 1 - Math.exp(-dt * 4.2);
  c.yaw += (g.yaw - c.yaw) * k; c.elev += (g.elev - c.elev) * k; c.dist += (g.dist - c.dist) * k; c.ty += (g.ty - c.ty) * k;
  const idle = now - rp.lastMoveAt > 1800 && !rp.drag, sway = idle ? Math.sin(now / 2600) * .06 : 0;
  const yaw = c.yaw + c.userYaw + sway, e = c.elev;
  const dist = c.dist * Math.max(1, Math.sqrt(1.5 / rp.camera.aspect));   // a tall (phone) screen needs the camera further back
  rp.camera.position.set(Math.sin(yaw) * Math.cos(e) * dist, Math.sin(e) * dist + c.ty + .6, Math.cos(yaw) * Math.cos(e) * dist); rp.camera.lookAt(0, c.ty, 0);
  if (rp.paintTo && rp.bodyMaterials) { const t = rpEase((now - rp.paintT0) / 380), col = rp.paintFrom.clone().lerp(rp.paintTo, t); for (const m of rp.bodyMaterials) m.color.copy(col); if (t >= 1) rp.paintTo = null; }
  const fx = rp.fx; let bounce = 0, shake = 0, flame = rpView.name === 'nitro';
  if (fx) { const t = (now - fx.t0) / 900; if (t >= 1) rp.fx = null; else { bounce = Math.sin(Math.min(1, t * 2) * Math.PI) * .35 * (1 - t); if (fx.type === 'engine') shake = Math.sin(now / 16) * .05 * (1 - t); if (fx.type === 'nitro') flame = true;
      rp.wave.material.opacity = (1 - t) * .8; rp.wave.scale.setScalar(1 + t * 9); } }
  if (!rp.fx) rp.wave.material.opacity = 0;
  if (rp.slot) { rp.slot.position.y = 1.2 + bounce; rp.slot.position.x = shake; rp.slot.rotation.y = 0; const f = rp.model?.userData.flame; if (f) { f.visible = flame; if (flame) f.scale.y = .9 + Math.random() * .5; } }
  rp.renderer.render(rp.scene, rp.camera);
}

// ---- the menu ----
function rpRenderMoney(animate) {
  const el = rpEl('rp-money'), target = garage.money; cancelAnimationFrame(rpRenderMoney.raf);
  if (!animate || rpMoneyShown === target) { rpMoneyShown = target; el.textContent = formatMoney(target); return; }
  const from = rpMoneyShown, t0 = performance.now(), step = now => { const t = Math.min(1, (now - t0) / 600); rpMoneyShown = Math.round(from + (target - from) * rpEase(t)); el.textContent = formatMoney(rpMoneyShown); if (t < 1) rpRenderMoney.raf = requestAnimationFrame(step); };
  rpRenderMoney.raf = requestAnimationFrame(step);
}
function rpNoteRefresh() {
  const el = rpEl('rp-note'); if (!el) return;
  const warning = garageNote === 'denied' ? 'Online saving was refused, so your garage is only saved on this device. Publish the new database rules (database.rules.json).' : garageNote === 'offline' ? 'Could not reach the database. Your garage is saved on this device and will upload when it can.' : '';
  el.textContent = rpMsg || warning; el.classList.toggle('warn', !rpMsg && !!warning);
}
function rpSay(text) { rpMsg = text; rpNoteRefresh(); clearTimeout(rpMsgTimer); rpMsgTimer = setTimeout(() => { rpMsg = ''; rpNoteRefresh(); }, 3400); }
const rpPips = (level, max) => max ? Array.from({ length: max }, (_, i) => `<i class="${i < level ? 'on' : ''}"></i>`).join('') : '';
function rpRender(animateMoney = false) { // the list, the heading, the stat bars and the car, for the menu and row that are showing
  const id = rpCar(), options = rpOptions(), root = rpView.name === 'root';
  rpView.index = Math.max(0, Math.min(options.length - 1, rpView.index));
  const item = SHOP_CARS.find(entry => entry.id === id), vehicle = vehicleById(id);
  rpEl('rp-car-name').textContent = vehicle.name; rpEl('rp-car-title').textContent = item.title;
  const crumb = rpEl('rp-crumb'); crumb.textContent = root ? 'Upgrades' : rpView.name === 'paint' ? 'PAINT' : rpView.name === 'special' ? SPECIALS[id].name : rpView.name.toUpperCase();
  crumb.classList.toggle('sub', !root);
  const list = rpEl('rp-list'); list.textContent = '';
  options.forEach((option, index) => {
    const row = document.createElement('li'); row.className = 'rp-row'; row.setAttribute('role', 'option'); row.dataset.index = index;
    if (index === rpView.index) row.classList.add('hi'); if (option.state) row.classList.add(`st-${option.state}`);
    const left = option.colour ? `<span class="rp-dot" style="--c:${option.colour}"></span>` : '';
    const right = root ? `<span class="rp-pips">${rpPips(option.level, option.max)}</span><span class="rp-chev">&rsaquo;</span>`
      : option.state === 'buy' ? `<span class="rp-price">${formatMoney(option.price)}</span>` : option.state === 'locked' ? `<span class="rp-lock">${option.detail}</span>` : option.state === 'on' ? `<span class="rp-tick">${option.detail}</span>` : `<span class="rp-free">${option.detail}</span>`;
    row.innerHTML = `${left}<span class="rp-label">${option.label}${root ? `<small>${option.detail}</small>` : ''}</span>${right}`;
    row.addEventListener('pointerenter', () => { if (rpPointerType !== 'touch' && rpView.index !== index) { rpView.index = index; rpHighlight(); } });
    row.addEventListener('click', () => { if (rpPointerType === 'touch' && rpView.index !== index) { rpView.index = index; rpHighlight(); } else { rpView.index = index; rpActivate(); } });
    list.appendChild(row);
  });
  rpRenderMoney(animateMoney); rpNoteRefresh(); rpHighlight(true);
}
function rpHighlight(initial = false) { // the row under the highlight: mark it, preview it on the car, update the bars and the big tag
  const options = rpOptions(), option = options[rpView.index]; if (!option) return;
  const rows = rpEl('rp-list').children; for (let i = 0; i < rows.length; i++) rows[i].classList.toggle('hi', i === rpView.index);
  rows[rpView.index]?.scrollIntoView?.({ block: 'nearest' });
  const id = rpCar(), tag = rpEl('rp-tag'), root = rpView.name === 'root';
  if (root) { rp.paintPreview = ''; rpShowCar(tunedId(id, rpTune()), garage.owned[id].colour); rpRenderStats(null); tag.innerHTML = `<b>${option.label}</b><span>${option.detail}</span>`; }
  else if (rpView.name === 'paint') { rp.paintPreview = option.colour; rpShowCar(tunedId(id, rpTune()), option.colour); rpRenderStats(null); tag.innerHTML = `<b>${option.label}</b><span>${option.state === 'on' ? 'APPLIED' : 'FREE'}</span>`; }
  else { rp.paintPreview = ''; rpShowCar(tunedId(id, option.tune), garage.owned[id].colour); rpRenderStats(option.tune);
    tag.innerHTML = `<b>${option.label}</b><span>${option.state === 'buy' ? formatMoney(option.price) : option.detail || ''}</span>${option.text ? `<em>${option.text}</em>` : ''}`; }
  const wantView = root ? option.cat : rpView.name; if (rpHighlight.view !== wantView) { rpHighlight.view = wantView; rp.goal = rpCameraFor(wantView); rp.cam.userYaw = 0; }
}
function rpOpenMenu(name) { // go into a menu, with the highlight on the colour you have (paint) or on the next thing you can buy
  rpView.name = name;
  if (name === 'paint') rpView.index = Math.max(0, shopPaintsFor(rpCar()).findIndex(paint => paint.hex === garage.owned[rpCar()].colour));
  else { const buy = rpOptions().findIndex(option => option.state === 'buy'); rpView.index = buy >= 0 ? buy : 0; }
  rpRender();
}
function rpBack() {
  if (rpView.name === 'root') { closeRepair(); return; }
  const cats = rpCategories(rpCar()).map(cat => cat.key), at = cats.indexOf(rpView.name); rpView.name = 'root'; rpView.index = Math.max(0, at); rpRender();
}
function rpActivate() {
  const options = rpOptions(), option = options[rpView.index]; if (!option) return;
  if (rpView.name === 'root') { rpOpenMenu(option.cat); return; }
  if (extraActivate(option)) return;
  const id = rpCar();
  if (rpView.name === 'paint') {
    if (option.state === 'on') return; garage.owned[id].colour = option.colour; garageCommit(); rp.paintPreview = ''; rpRender(); rpSay(`${option.label.charAt(0) + option.label.slice(1).toLowerCase()} applied.`); rp.fx = { type: 'paint', t0: performance.now() }; return;
  }
  if (option.state === 'on') return;
  if (option.state === 'locked') { rpSay(option.level === 0 ? 'Upgrades cannot be removed.' : `Install ${STAGE_NAMES[option.level - 1]} first.`); return; }
  if (garage.money < option.price) { rpSay(`Not enough money. You need ${formatMoney(option.price - garage.money)} more.`); rpEl('rp-menu').classList.remove('nope'); void rpEl('rp-menu').offsetWidth; rpEl('rp-menu').classList.add('nope'); return; }
  garage.money -= option.price; garage.owned[id].tune = { ...option.tune }; garageCommit();
  const key = rpView.name; rp.fx = { type: key, t0: performance.now() }; rp.carId = ''; // rebuild the car with the new part
  rpRender(true); rpSay(key === 'guns' ? 'Guns fitted. They fire from the front of the car in a match.' : `${options[rpView.index].label.charAt(0) + options[rpView.index].label.slice(1).toLowerCase()} installed.`);
  const row = rpEl('rp-list').children[rpView.index]; row?.classList.add('bought');
}
function rpSwitchCar(direction) { // arrows by the name: the car on the lift is the car you drive away in
  const owned = rpOwned(); if (owned.length < 2) { rpSay('Buy another car at the dealership to switch.'); return; }
  const next = owned[(owned.indexOf(rpCar()) + direction + owned.length) % owned.length]; garage.equipped = next; garageCommit(); rp.carId = ''; rpView.name = 'root'; rpView.index = 0; rpRender();
}
function repairWire() {
  if (repairWired) return; repairWired = true;
  rpEl('rp-back').addEventListener('click', () => rpBack()); rpEl('rp-leave').addEventListener('click', closeRepair);
  rpEl('rp-prev').addEventListener('click', () => rpSwitchCar(-1)); rpEl('rp-next').addEventListener('click', () => rpSwitchCar(1));
  window.addEventListener('pointerdown', event => { rpPointerType = event.pointerType || 'mouse'; }, true);
  window.addEventListener('keydown', event => {
    if (!repairIsOpen) return; const key = event.key, count = rpOptions().length;
    if (key === 'ArrowDown' || key === 's' || key === 'S') { event.preventDefault(); rpView.index = (rpView.index + 1) % count; rpHighlight(); }
    else if (key === 'ArrowUp' || key === 'w' || key === 'W') { event.preventDefault(); rpView.index = (rpView.index - 1 + count) % count; rpHighlight(); }
    else if (key === 'Enter' || key === ' ' || key === 'ArrowRight' || key === 'd' || key === 'D') { event.preventDefault(); if (key === 'ArrowRight' && rpView.name !== 'root') return; rpActivate(); }
    else if (key === 'Escape' || key === 'Backspace' || key === 'ArrowLeft' || key === 'a' || key === 'A') { event.preventDefault(); rpBack(); }
    else if (key === 'q' || key === 'Q') { event.preventDefault(); rpSwitchCar(-1); } else if (key === 'e' || key === 'E') { event.preventDefault(); rpSwitchCar(1); }
  });
}
function openRepair() {
  if (repairIsOpen || !garage) return;
  repairWire(); const root = rpEl('repair'); root.classList.remove('hidden');
  if (!rp) { try { rpCreate(); } catch (error) { console.error('The repair shop could not start its 3D view:', error); root.classList.add('hidden'); rp = null; return; } }
  const car = state?.cars?.p1; if (car) car.speed = 0; releaseControls();
  repairIsOpen = true; rpMsg = ''; rpView.name = 'root'; rpView.index = 0; rp.carId = ''; rp.fx = null;
  rpMoneyShown = garage.money; rpHighlight.view = ''; rpResize(); rpRender(); rp.cam = { ...rp.goal, userYaw: 0, yaw: rp.goal.yaw + .9, dist: rp.goal.dist * 1.15 };   // the camera swings in from the side
  void root.offsetWidth; root.classList.add('is-open'); rpLast = performance.now(); cancelAnimationFrame(rpRaf); rpRaf = requestAnimationFrame(rpFrame);
  setTimeout(() => { if (repairIsOpen) rpResize(); }, 60);
}
function closeRepair() {
  if (!repairIsOpen) return; repairIsOpen = false; cancelAnimationFrame(rpRaf);
  const root = rpEl('repair'); root.classList.remove('is-open'); root.classList.add('hidden'); releaseControls();
  if (worldMode) placePlayerCar(repairExitPose());                  // outside the first bay, nose pointing away from the garage, in the car you upgraded
}
function repairRefresh() { if (repairIsOpen && rp) { rpRender(false); } }   // the garage finished loading or changed while the screen is open

// ============================================================================
// R5 · THE REPAIR SHOP (3D)
// ============================================================================
let repairLiftMat = null, repairClock = 0, repairArrow = null;
function animateRepair(dt) { // the lift pad glows softly and the lift arrow bobs
  if (repairLiftMat) { repairClock += dt; repairLiftMat.emissiveIntensity = .7 + .35 * Math.sin(repairClock * 2.6); }
  if (repairArrow) repairArrow.position.y = 4.2 + Math.sin(repairClock * 2.2) * .25;
}
// The ground of the plot: forecourt, sidewalk, kerb, the service lane to the bays with its entry / exit mark, bays for the customer cars.
function paintRepairGround(ctx, X, Z, S, world) {
  const geo = repairGeometry(world), block = geo.block, f = geo.forecourt, inset = world.setback, cfg = world.repair, H = geo.hall, gaps = cfg.border.gaps || {};
  const rect = (x0, z0, x1, z1, colour) => { ctx.fillStyle = colour; ctx.fillRect(X(x0), Z(z0), S(x1 - x0), S(z1 - z0)); };
  rect(f.x0, f.z0, f.x1, f.z1, '#a3a8af');
  ctx.fillStyle = 'rgba(70,76,84,.26)';
  for (let x = f.x0 + 9; x < f.x1; x += 9) ctx.fillRect(X(x - .06), Z(f.z0), S(.12), S(f.z1 - f.z0));
  for (let z = f.z0 + 9; z < f.z1; z += 9) ctx.fillRect(X(f.x0), Z(z - .06), S(f.x1 - f.x0), S(.12));
  ctx.fillStyle = 'rgba(120,124,130,.5)';                                                                                                  // sidewalk tiles
  for (let x = block.x; x < block.x + block.w; x += 2.4) { ctx.fillRect(X(x), Z(block.z), S(.09), S(inset)); ctx.fillRect(X(x), Z(f.z1), S(.09), S(inset)); }
  for (let z = block.z; z < block.z + block.d; z += 2.4) ctx.fillRect(X(block.x), Z(z), S(inset), S(.09));
  const kerb = '#7d838b', asphalt = '#3a4047', roadX = block.x + block.w;   // asphalt = exactly the colour of the roads
  rect(block.x, block.z, block.x + .35, block.z + block.d, kerb); rect(block.x, block.z, roadX, block.z + .35, kerb); rect(block.x, block.z + block.d - .35, roadX, block.z + block.d, kerb);
  // the whole front side is paved like the road, flush with it (no kerb, no sidewalk between the road and the garage)
  rect(H.x1, f.z0, roadX, f.z1, asphalt);
  // the parking lot for fixed cars: a back line and a divider between the stalls of each row
  ctx.fillStyle = 'rgba(244,244,240,.85)';
  const rows = [...new Set(geo.cars.map(car => car.z0))];
  for (const z0 of rows) {
    const row = geo.cars.filter(car => car.z0 === z0).sort((p, q) => p.x0 - q.x0), north = row[0].angle === 0, pitch = row.length > 1 ? row[1].x - row[0].x : 4.4;
    const zA = z0 - .6, zB = row[0].z1 + .6, left = row[0].x - pitch / 2, right = row[row.length - 1].x + pitch / 2;
    for (let i = 0; i <= row.length; i++) rect(left + i * pitch - .08, zA, left + i * pitch + .08, zB, 'rgba(244,244,240,.85)');
    rect(left, north ? zA : zB - .16, right, north ? zA + .16 : zB, 'rgba(244,244,240,.85)');
  }
  // the lane to the bays: a dashed stop line in front of the bays and orange chevrons pointing at the garage
  const lane = { z0: geo.bays[0][0] - 2, z1: geo.bays[geo.bays.length - 1][1] + 2 }, laneMid = (lane.z0 + lane.z1) / 2;
  for (let z = lane.z0 + .4; z < lane.z1 - .4; z += 2) rect(H.x1 + 1, z, H.x1 + 1.4, z + 1, '#f4f4f0');
  ctx.strokeStyle = '#ff8a1f'; ctx.lineWidth = S(.6); ctx.lineJoin = 'miter';
  for (let x = f.x1 - 14; x > H.x1 + 6; x -= 6) { ctx.beginPath(); ctx.moveTo(X(x + 2.2), Z(laneMid - 4)); ctx.lineTo(X(x - 1.2), Z(laneMid)); ctx.lineTo(X(x + 2.2), Z(laneMid + 4)); ctx.stroke(); }
}
let rpRand = 1; const rpRandom = () => ((rpRand = (rpRand * 1664525 + 1013904223) >>> 0) / 4294967296);
function brickTexture(w, h, wainscot = 2.6) { // a brick wall painted at real size: pale bricks above, red bricks below (like the reference photo)
  const px = 28, canvas = document.createElement('canvas'); canvas.width = Math.ceil(w * px); canvas.height = Math.ceil(h * px); const ctx = canvas.getContext('2d');
  const bw = 1.3 * px, bh = .5 * px; ctx.fillStyle = '#8a8d90'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  for (let row = 0, y = canvas.height - bh; y > -bh; row++, y -= bh) {
    const red = (canvas.height - y) <= wainscot * px;
    for (let x = -(row % 2) * bw / 2; x < canvas.width; x += bw) { const v = Math.floor(rpRandom() * 18); ctx.fillStyle = red ? `rgb(${138 + v},${44 + v / 2},${40 + v / 2})` : `rgb(${212 + v},${210 + v},${204 + v})`; ctx.fillRect(x + 1, y + 1, bw - 2, bh - 2); }
  }
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = 4; return texture;
}
function concreteTexture(w, d) {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 512; const ctx = canvas.getContext('2d'); ctx.fillStyle = '#9ea2a8'; ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 3200; i++) { ctx.fillStyle = rpRandom() < .5 ? 'rgba(255,255,255,.07)' : 'rgba(0,0,0,.08)'; ctx.fillRect(rpRandom() * 512, rpRandom() * 512, 2 + rpRandom() * 4, 2 + rpRandom() * 4); }
  ctx.strokeStyle = 'rgba(30,34,40,.55)'; ctx.lineWidth = 4; ctx.strokeRect(0, 0, 512, 512);
  const texture = new THREE.CanvasTexture(canvas); texture.wrapS = texture.wrapT = THREE.RepeatWrapping; texture.repeat.set(w / 9, d / 9); texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = 4; return texture;
}
function corrugatedTexture(w, h, colour) { // red metal cladding: vertical ribs
  const px = 24, canvas = document.createElement('canvas'); canvas.width = Math.ceil(w * px); canvas.height = Math.ceil(h * px); const ctx = canvas.getContext('2d');
  ctx.fillStyle = colour; ctx.fillRect(0, 0, canvas.width, canvas.height);
  for (let x = 0; x < canvas.width; x += px * .6) { ctx.fillStyle = 'rgba(0,0,0,.16)'; ctx.fillRect(x, 0, px * .09, canvas.height); ctx.fillStyle = 'rgba(255,255,255,.07)'; ctx.fillRect(x + px * .09, 0, px * .06, canvas.height); }
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = 4; return texture;
}
function buildRepairBuilding(group, block, geo) {
  const cfg = geo.config, H = geo.hall, T = REPAIR_WALL, U = cfg.upper, A = geo.annex, L = geo.lift, I = cfg.interior, f = geo.forecourt;
  const red = block.color, dark = block.roof, trim = '#c8ced8', hh = H.height, roofTop = hh + .6, upperBase = roofTop, upperTop = upperBase + U.height;
  rpRand = 7;
  const rb = (r, y0, y1, colour, options) => worldBox(group, [r.x1 - r.x0, y1 - y0, r.z1 - r.z0], colour, [(r.x0 + r.x1) / 2, (y0 + y1) / 2, (r.z0 + r.z1) / 2], options);
  const grow = (r, n) => ({ x0: r.x0 - n, x1: r.x1 + n, z0: r.z0 - n, z1: r.z1 + n });
  const at = (mesh, x, y, z, rotY = 0) => { mesh.position.set(x, y, z); mesh.rotation.y = rotY; group.add(mesh); return mesh; };
  const std = (colour, props = {}) => new THREE.MeshStandardMaterial({ color: colour, roughness: .6, metalness: .1, ...props });
  const glowMat = (colour, k = 1.3) => new THREE.MeshStandardMaterial({ color: colour, emissive: colour, emissiveIntensity: k });
  const indoors = new THREE.Group(); indoors.position.y = .12; group.add(indoors);   // things standing on the garage floor (which is a little above the ground)
  let into = group;                                                                    // where part() puts things: the world, or the garage floor
  const part = (geometry, material, x, y, z, shadow = true) => { const mesh = new THREE.Mesh(geometry, material); mesh.position.set(x, y, z); mesh.castShadow = shadow; into.add(mesh); return mesh; };
  const board = (text, width, height, colour, ink, rotY, x, y, z, letters = .12) => { // a name board with text, facing east (rotY = PI/2)
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshBasicMaterial({ map: dlTextTexture(1024, Math.round(1024 * height / width), (ctx, w, h) => {
      ctx.fillStyle = colour; ctx.fillRect(0, 0, w, h); ctx.fillStyle = ink; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `800 ${Math.round(h * .6)}px Arial`; if ('letterSpacing' in ctx) ctx.letterSpacing = `${Math.round(h * letters)}px`; ctx.fillText(text, w / 2, h / 2 + 2); }) }));
    return at(mesh, x, y, z, rotY);
  };
  const EAST = Math.PI / 2;

  // ---- the plot: sidewalk (slightly raised, cut by the driveway), kerb wall, trees, lamps, the sign pylon, bollards ----
  const gaps = cfg.border.gaps || {}, outer = { x0: block.x, x1: block.x + block.w, z0: block.z, z1: block.z + block.d }, slab = r => rb(r, 0, .14, '#d9dbde', { cast: false, roughness: .9 });
  slab({ x0: outer.x0, x1: outer.x1, z0: outer.z0, z1: f.z0 }); slab({ x0: outer.x0, x1: outer.x1, z0: f.z1, z1: outer.z1 }); slab({ x0: outer.x0, x1: f.x0, z0: f.z0, z1: f.z1 });
  for (const [a, b] of spanCuts(f.z0, f.z1, cfg.frontGaps)) slab({ x0: f.x1, x1: outer.x1, z0: a, z1: b });   // the front sidewalk, with openings for the lot, the bays and the car wash
  for (const [a, b] of spanCuts(f.z0, f.z1, cfg.frontGaps)) rb({ x0: f.x1 - 1.2, x1: f.x1, z0: a, z1: b }, 0, cfg.border.height, '#e4e0d4');   // curb at the back of the front sidewalk
  for (const r of geo.borders) rb(r, 0, cfg.border.height, '#e4e0d4');
  const tree = (x, z) => { part(new THREE.CylinderGeometry(.26, .32, 2.6, 8), std('#6b4a2b', { roughness: 1 }), x, 1.3, z); const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(2, 1), std('#4f9d4a', { roughness: .95, flatShading: true })); crown.position.set(x, 4.3, z); crown.castShadow = true; group.add(crown); };
  for (const [x, z] of cfg.plaza.lamps) { part(new THREE.CylinderGeometry(.14, .2, 7, 8), std('#3a424d', { metalness: .5 }), x, 3.5, z); part(new THREE.BoxGeometry(1.6, .22, .5), glowMat('#fff3c4', 1.1), x - .5, 7.1, z, false);
    nightPlane(group, 16, 16, x - 1, .17, z, null); const halo = new THREE.Sprite(nightLight(new THREE.SpriteMaterial({ map: srPoolTexture(), color: '#ffe9b0', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), 'opacity', 0, .9)); halo.position.set(x - .5, 7, z); halo.scale.set(3.2, 3.2, 1); group.add(halo); }
  { const p = cfg.plaza.pylon, h = 9;                                                                                                       // the sign pylon by the lane
    part(new THREE.BoxGeometry(2.2, h, 1.2), std('#15181d'), p.x, h / 2, p.z);
    for (const sx of [-1, 1]) { const face = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 8.3), new THREE.MeshBasicMaterial({ map: dlTextTexture(128, 560, (ctx, w, hgt) => { ctx.fillStyle = '#b3261e'; ctx.fillRect(0, 0, w, hgt); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = '800 52px Arial'; ctx.fillStyle = '#fff'; [...'REPAIR'].forEach((ch, i) => ctx.fillText(ch, w / 2, 34 + i * 52)); ctx.fillStyle = '#ffd64c'; [...'FLOW'].forEach((ch, i) => ctx.fillText(ch, w / 2, 34 + (6 * 52) + 14 + i * 52)); }) })); at(face, p.x + sx * 1.12, h / 2 + .2, p.z, sx * EAST); nightPlane(group, 4.5, 12, p.x + sx * 1.2, h / 2 + .2, p.z, sx * EAST, '#ff8a70'); } }
  for (const z of [H.z0 + 5, geo.bays[0][1] + 1, geo.bays[1][0] - 1, H.z1 - 5]) { part(new THREE.CylinderGeometry(.22, .22, 1.2, 10), std('#ffc21a'), H.x1 + 1.2, .6, z, false); part(new THREE.CylinderGeometry(.23, .23, .22, 10), std('#15181d'), H.x1 + 1.2, .95, z, false); }   // yellow bollards at the piers

  { const sg = cfg.plaza.sign;                                                                                                       // a sign at the end of the lot's aisle
    for (const dz of [-1.6, 1.6]) part(new THREE.CylinderGeometry(.14, .14, 2.5, 8), std('#3a424d', { metalness: .5 }), sg.x - .1, 1.25, sg.z + dz, false); part(new THREE.BoxGeometry(.14, 2.1, 4.6), std('#15181d'), sg.x - .1, 3.4, sg.z, false);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 2.0), new THREE.MeshBasicMaterial({ map: dlTextTexture(512, 233, (ctx, w, hgt) => { ctx.fillStyle = '#1b4fc4'; ctx.fillRect(0, 0, w, hgt); ctx.strokeStyle = '#fff'; ctx.lineWidth = 8; ctx.strokeRect(10, 10, w - 20, hgt - 20); ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = '800 64px Arial'; ctx.fillText('READY FOR', w / 2, hgt * .32); ctx.font = '800 100px Arial'; ctx.fillText('PICKUP', w / 2, hgt * .70); }) })); at(face, sg.x - .02, 3.4, sg.z, EAST); }
  // ---- the parking lot: cars that are fixed and waiting to be collected ----
  for (const car of geo.cars) { const model = makeVehicleModel(vehicleById(car.model), 'p1', '', car.colour); model.position.set(car.x, 0, car.z); model.rotation.y = car.angle; group.add(model); }

  // ---- the work yard: a mechanic's forecourt, with cars being worked on ----
  const bit = (parent, geometry, material, x, y, z) => { const mesh = new THREE.Mesh(geometry, material); mesh.position.set(x, y, z); mesh.castShadow = true; parent.add(mesh); return mesh; };
  const person = (item, coverall = '#2b5fa8') => { // a low-poly mechanic in overalls (lean: bent over the work with both hands out; stand: arms down)
    const g = new THREE.Group(), skin = std('#e0b48c'), suit = std(coverall), boot = std('#1b1d22'), cap = std('#d63a2e');
    for (const side of [-1, 1]) { bit(g, new THREE.BoxGeometry(.32, .95, .34), suit, side * .2, .55, 0); bit(g, new THREE.BoxGeometry(.34, .16, .5), boot, side * .2, .08, .06); }
    const upper = new THREE.Group(); upper.position.set(0, 1.02, 0); g.add(upper); if (item.pose === 'lean') upper.rotation.x = .8;
    bit(upper, new THREE.BoxGeometry(.82, 1.0, .46), suit, 0, .5, 0); bit(upper, new THREE.BoxGeometry(.84, .1, .48), std('#caa23a'), 0, .22, 0);
    bit(upper, new THREE.SphereGeometry(.27, 12, 10), skin, 0, 1.3, 0); bit(upper, new THREE.CylinderGeometry(.29, .29, .12, 12), cap, 0, 1.5, 0); bit(upper, new THREE.BoxGeometry(.3, .05, .3), cap, 0, 1.46, .26);
    for (const side of [-1, 1]) { const arm = new THREE.Group(); arm.position.set(side * .54, .9, 0); arm.rotation.x = item.pose === 'lean' ? -1.35 : -.1; upper.add(arm); bit(arm, new THREE.BoxGeometry(.22, .85, .22), suit, 0, -.42, 0); bit(arm, new THREE.SphereGeometry(.13, 8, 8), skin, 0, -.9, 0); if (side === 1 && item.pose === 'lean') bit(arm, new THREE.BoxGeometry(.07, .07, .6), std('#c8ced8', { metalness: .8 }), 0, -.95, .2); }
    g.position.set(item.x, 0, item.z); g.rotation.y = item.angle || 0; into.add(g);
  };
  const hoodUp = (model, colour) => { // open the bonnet of a car model: an engine bay, an engine, a battery and a radiator, with the bonnet propped up
    const bay = new THREE.Group(); model.add(bay); const metal = std('#5b6270', { metalness: .6, roughness: .4 });
    bit(bay, new THREE.BoxGeometry(2.3, .14, 1.75), std('#0e1115'), 0, 1.2, 1.78); bit(bay, new THREE.BoxGeometry(1.15, .5, .95), metal, 0, 1.52, 1.8); bit(bay, new THREE.BoxGeometry(.95, .18, .5), std('#c0392b'), 0, 1.86, 1.8);
    for (const x of [-.36, -.12, .12, .36]) bit(bay, new THREE.CylinderGeometry(.05, .05, .35, 6), std('#dfe5ec', { metalness: .9 }), x, 2.0, 1.8);
    bit(bay, new THREE.BoxGeometry(.52, .4, .36), std('#15181d'), .82, 1.48, 1.25); bit(bay, new THREE.BoxGeometry(.4, .06, .24), std('#d63a2e'), .82, 1.7, 1.25); bit(bay, new THREE.BoxGeometry(1.9, .55, .12), std('#2a2f38'), 0, 1.5, 2.55);
    const hood = new THREE.Group(); hood.position.set(0, 1.2, .95); hood.rotation.x = -1.2; bay.add(hood);
    bit(hood, new THREE.BoxGeometry(2.55, .08, 1.75), new THREE.MeshStandardMaterial({ color: colour, metalness: .3, roughness: .4 }), 0, .04, .88); bit(hood, new THREE.BoxGeometry(2.35, .02, 1.55), std('#8a8f98'), 0, -.01, .88);
    { const from = new THREE.Vector3(1.0, 1.2, 2.25), to = new THREE.Vector3(1.0, 2.3, 1.45), dir = to.clone().sub(from);      // the prop rod: from the body up to the inside of the raised bonnet (it stays in front of the bonnet, never through it)
      const rod = bit(bay, new THREE.CylinderGeometry(.03, .03, dir.length(), 6), std('#c8ced8', { metalness: .8 }), (from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2); rod.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()); }
  };
  const yardCar = (item, kind) => {
    const model = makeVehicleModel(vehicleById('car'), 'p1', '', item.colour), holder = new THREE.Group(); holder.position.set(item.x, 0, item.z); holder.rotation.y = item.angle; holder.add(model); into.add(holder);
    if (kind === 'hood') hoodUp(model, item.colour);
    else { model.position.y = .6; for (const sx of [-1.15, 1.15]) for (const sz of [-1.7, 1.7]) bit(holder, new THREE.ConeGeometry(.34, .6, 4), std('#d63a2e'), sx, .3, sz); }
  };
  for (const item of geo.yard) {
    const { x, z } = item; into = item.x < H.x1 ? indoors : group;
    if (item.kind === 'hood-car' || item.kind === 'jack-car') { const mat = new THREE.Mesh(new THREE.PlaneGeometry(item.x1 - item.x0 + 2.6, item.z1 - item.z0 + 2.2), new THREE.MeshBasicMaterial({ color: '#15181d', transparent: true, opacity: .55 })); mat.rotation.x = -Math.PI / 2; mat.position.set(x, .03, z); into.add(mat); }   // a rubber mat under the car
    if (item.kind === 'hood-car') yardCar(item, 'hood'); else if (item.kind === 'jack-car') yardCar(item, 'jack'); else if (item.kind === 'mechanic') person(item);
    else if (item.kind === 'chest') { part(new THREE.BoxGeometry(2.4, 2.0, 1.1), std('#c0392b', { metalness: .3 }), x, 1.2, z); part(new THREE.BoxGeometry(2.5, .12, 1.2), std('#2a2f38'), x, 2.24, z, false);
      for (let i = 0; i < 4; i++) { part(new THREE.BoxGeometry(2.1, .06, .04), std('#1b1d22'), x, .55 + i * .45, z + .57, false); part(new THREE.BoxGeometry(.7, .08, .08), std('#c8ced8', { metalness: .8 }), x, .62 + i * .45, z + .62, false); }
      for (const sx of [-1, 1]) part(new THREE.CylinderGeometry(.2, .2, .14, 10), std('#15181d'), x + sx * 1, .2, z, false).rotation.x = Math.PI / 2;
      part(new THREE.BoxGeometry(.5, .35, .3), std('#e0b83a'), x - .6, 2.5, z, false); part(new THREE.BoxGeometry(.35, .08, .8), std('#c8ced8', { metalness: .8 }), x + .5, 2.34, z + .1, false); }   // a toolbox and a spanner on top
    else if (item.kind === 'charger') { part(new THREE.BoxGeometry(1.2, 1.3, .9), std('#ffc21a'), x, 1.0, z); part(new THREE.BoxGeometry(.8, .5, .05), std('#15181d'), x, 1.2, z + .47, false); part(new THREE.CylinderGeometry(.04, .04, 1.4, 6), std('#2a2f38'), x - .5, 2.0, z - .3, false);
      for (const sx of [-1, 1]) part(new THREE.CylinderGeometry(.24, .24, .12, 10), std('#15181d'), x + sx * .55, .24, z, false).rotation.x = Math.PI / 2; }
    else if (item.kind === 'tyres') { for (let i = 0; i < 3; i++) part(new THREE.CylinderGeometry(.62, .62, .48, 16), std('#101216', { roughness: .95 }), x, .26 + i * .5, z, true);
      part(new THREE.CylinderGeometry(.36, .36, .5, 12), std('#aeb4bd', { metalness: .8, roughness: .3 }), x, 1.78, z, false);
      const lean = part(new THREE.CylinderGeometry(.62, .62, .48, 16), std('#101216', { roughness: .95 }), x + .9, .75, z - .6); lean.rotation.z = Math.PI / 2 - .35; }
    else if (item.kind === 'drums') for (const dz of [-.8, .8]) { part(new THREE.CylinderGeometry(.75, .75, 1.8, 18), std('#2a4d8f', { metalness: .3 }), x, .9, z + dz); part(new THREE.CylinderGeometry(.77, .77, .22, 18), std('#e0e2e6'), x, .9, z + dz, false); }
    else if (item.kind === 'hoist') { const red = std('#c0392b', { metalness: .3 }), bx = x - 1.3;                                   // an engine hoist with an engine hung on its chain
      part(new THREE.BoxGeometry(.4, 3.6, .4), red, bx, 1.9, z); part(new THREE.BoxGeometry(.4, .3, 3.6), red, bx, .35, z); part(new THREE.BoxGeometry(2.9, .32, .34), red, bx + 1.4, 3.7, z);
      for (const sz of [-1.7, 1.7]) part(new THREE.CylinderGeometry(.2, .2, .14, 10), std('#15181d'), bx, .2, z + sz, false).rotation.x = Math.PI / 2;
      part(new THREE.CylinderGeometry(.03, .03, 1.2, 6), std('#2a2f38'), bx + 2.7, 3.0, z, false); part(new THREE.BoxGeometry(1.2, .75, .9), std('#5b6270', { metalness: .6 }), bx + 2.7, 2.1, z); part(new THREE.BoxGeometry(.9, .2, .5), std('#c0392b'), bx + 2.7, 2.6, z, false); }
  }
  into = group;

  // ---- the garage: floor, walls, bays, roof ----
  const floorMat = std('#ffffff', { roughness: .55, metalness: .08, map: concreteTexture(H.x1 - H.x0, H.z1 - H.z0), emissive: '#ffffff', emissiveIntensity: .32 }); floorMat.emissiveMap = floorMat.map;
  { const mesh = new THREE.Mesh(new THREE.BoxGeometry(H.x1 - H.x0 - .12, .12, H.z1 - H.z0 - .12), floorMat); mesh.position.set((H.x0 + H.x1) / 2, .06, (H.z0 + H.z1) / 2); mesh.receiveShadow = true; group.add(mesh); }
  for (const wall of geo.walls) rb(wall, 0, hh, red);                                                                                         // outer walls (the east ones are the piers and the pillar)
  rb({ x0: H.x1 - T, x1: H.x1 + .4, z0: geo.bays[0][0], z1: geo.bays[geo.bays.length - 1][1] }, 5.6, hh + .6, '#101216');                    // the black beam over the bays
  { // red cladding on the front piers and the pillar
    for (const [a, b] of spanCuts(H.z0, H.z1, geo.bays)) { const cw = b - a, plane = new THREE.Mesh(new THREE.PlaneGeometry(cw, 5.6), new THREE.MeshStandardMaterial({ map: corrugatedTexture(cw, 5.6, red), roughness: .6 })); at(plane, H.x1 + .02, 2.8, (a + b) / 2, EAST); } }
  board('REPAIR FLOW', 33.4, 1.6, '#101216', '#ffffff', EAST, H.x1 + .42, 6.6, (geo.bays[0][0] + geo.bays[geo.bays.length - 1][1]) / 2, .18);
  nightPlane(group, 38, 4, H.x1 + .6, 6.6, (geo.bays[0][0] + geo.bays[geo.bays.length - 1][1]) / 2, EAST);
  // lining of the garage: brick walls, a dark slatted ceiling, wooden beams, tube lights
  const lining = (w, h, x, y, z, rotY) => { const plane = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: brickTexture(w, h), roughness: .9, emissive: '#ffffff', emissiveIntensity: .42 })); plane.material.emissiveMap = plane.material.map; return at(plane, x, y, z, rotY); };
  const iz0 = H.z0 + T, iz1 = H.z1 - T, ix0 = H.x0 + T, ix1 = H.x1 - T;
  lining(iz1 - iz0, hh, ix0 + .02, hh / 2, (iz0 + iz1) / 2, EAST);                                                                            // west wall (faces east)
  for (const [a, b] of [[ix0, (ix0 + ix1) / 2], [(ix0 + ix1) / 2, ix1]]) { lining(b - a, hh, (a + b) / 2, hh / 2, iz0 + .02, 0); lining(b - a, hh, (a + b) / 2, hh / 2, iz1 - .02, Math.PI); }   // north and south walls
  for (const [a, b] of spanCuts(H.z0 + T, H.z1 - T, geo.bays)) lining(b - a, hh, ix1 - .02, hh / 2, (a + b) / 2, -EAST);                     // the inside of the east piers
  { const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(ix1 - ix0, iz1 - iz0), new THREE.MeshBasicMaterial({ map: dlTextTexture(256, 256, (ctx, w, hgt) => { ctx.fillStyle = '#1b1d22'; ctx.fillRect(0, 0, w, hgt); ctx.fillStyle = '#2c2f36'; for (let y = 0; y < hgt; y += 16) ctx.fillRect(0, y, w, 6); }), color: '#c9c9c9' }));
    ceiling.material.map.wrapS = ceiling.material.map.wrapT = THREE.RepeatWrapping; ceiling.material.map.repeat.set((ix1 - ix0) / 8, (iz1 - iz0) / 8); ceiling.rotation.x = Math.PI / 2; ceiling.position.set((ix0 + ix1) / 2, hh - .02, (iz0 + iz1) / 2); group.add(ceiling); }
  const wood = std('#6b3626', { roughness: .8 });
  for (let z = iz0 + 8; z < iz1; z += 11) part(new THREE.BoxGeometry(ix1 - ix0, .55, .5), wood, (ix0 + ix1) / 2, hh - .3, z, false);                // beams one way ...
  for (let x = ix0 + 6; x < ix1; x += 12) part(new THREE.BoxGeometry(.5, .45, iz1 - iz0), wood, x, hh - .55, (iz0 + iz1) / 2, false);              // ... and the other
  const tube = nightLight(glowMat('#ffffff', 1.5), 'emissiveIntensity', .7, 2.2);
  for (const x of [58, 78, 98]) for (const z of [160, 174, 188]) nightPlane(group, 17, 17, x, .18, z, null, '#fff0cf');
  nightLight(floorMat, 'emissiveIntensity', .32, .55);
  for (const x of [58, 78, 98]) for (const z of [160, 174, 188]) { part(new THREE.BoxGeometry(.28, .14, 4.6), tube, x, hh - 1.4, z, false); for (const dz of [-1.9, 1.9]) part(new THREE.CylinderGeometry(.02, .02, 1.0, 4), std('#222'), x, hh - .9, z + dz, false); }
  // roof of the garage (it is also the balcony floor), and the second storey set back from the front
  rb(grow({ x0: H.x0, x1: H.x1, z0: H.z0, z1: H.z1 }, .35), hh, roofTop, dark);
  rb({ x0: U.x0, x1: U.x1, z0: U.z0, z1: U.z1 }, upperBase, upperTop, red);
  rb(grow({ x0: U.x0, x1: U.x1, z0: U.z0, z1: U.z1 }, .6), upperTop, upperTop + .8, dark); rb(grow({ x0: U.x0, x1: U.x1, z0: U.z0, z1: U.z1 }, .6), upperTop + .8, upperTop + 1, '#3b3f46');
  { const w = U.z1 - U.z0, plane = new THREE.Mesh(new THREE.PlaneGeometry(w, U.height), new THREE.MeshStandardMaterial({ map: corrugatedTexture(w, U.height, red), roughness: .6 })); at(plane, U.x1 + .02, upperBase + U.height / 2, (U.z0 + U.z1) / 2, EAST); }
  { const windows = new THREE.MeshStandardMaterial({ color: '#cfe4f5', emissive: '#fff0c8', emissiveIntensity: .9, roughness: .1 }), wz0 = U.z0 + 8, wz1 = U.z1 - 8, y0 = upperBase + 1.8, y1 = upperBase + 5.2;                // the lit window band
    part(new THREE.BoxGeometry(.2, y1 - y0, wz1 - wz0), windows, U.x1 + .1, (y0 + y1) / 2, (wz0 + wz1) / 2, false);
    for (let z = wz0; z <= wz1 + .01; z += (wz1 - wz0) / 6) part(new THREE.BoxGeometry(.3, y1 - y0 + .2, .3), std('#1b1d22'), U.x1 + .15, (y0 + y1) / 2, z, false);
    part(new THREE.BoxGeometry(.3, .3, wz1 - wz0 + .4), std('#1b1d22'), U.x1 + .15, y0, (wz0 + wz1) / 2, false); part(new THREE.BoxGeometry(.3, .3, wz1 - wz0 + .4), std('#1b1d22'), U.x1 + .15, y1, (wz0 + wz1) / 2, false); }
  // the balcony railing (black, with two rails) and the white boards hung on it
  const rail = std('#15181d', { metalness: .5 }), rx = H.x1 - .5, ry = roofTop;
  for (let z = H.z0 + .5; z <= H.z1 - .5 + .01; z += 4) part(new THREE.BoxGeometry(.14, 1.2, .14), rail, rx, ry + .6, z, false);
  for (const y of [.65, 1.2]) part(new THREE.BoxGeometry(.12, .1, H.z1 - H.z0 - .8), rail, rx, ry + y, (H.z0 + H.z1) / 2, false);
  for (const z of [H.z0 + .5, H.z1 - .5]) { for (const y of [.65, 1.2]) part(new THREE.BoxGeometry(rx - U.x1, .1, .12), rail, (rx + U.x1) / 2, ry + y, z, false); for (let x = U.x1 + 2; x < rx; x += 4) part(new THREE.BoxGeometry(.14, 1.2, .14), rail, x, ry + .6, z, false); }
  { const sign = new THREE.Mesh(new THREE.PlaneGeometry(30, 3), new THREE.MeshStandardMaterial({ map: dlTextTexture(2048, 205, (ctx, w, hgt) => { ctx.clearRect(0, 0, w, hgt); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `800 ${Math.round(hgt * .82)}px Arial`; if ('letterSpacing' in ctx) ctx.letterSpacing = '14px';
      ctx.fillStyle = '#3d4148'; ctx.fillText('REPAIR FLOW', w / 2 + 6, hgt / 2 + 8); ctx.fillStyle = '#d3d7dc'; ctx.fillText('REPAIR FLOW', w / 2, hgt / 2); }), transparent: true, alphaTest: .15, side: THREE.DoubleSide, metalness: .6, roughness: .35 }));
    at(sign, U.x1 - .6, upperTop + 1 + 1.6, (U.z0 + U.z1) / 2, EAST);
    nightSign(sign.material, 1.1); nightPlane(group, 36, 7, U.x1 - .45, upperTop + 2.6, (U.z0 + U.z1) / 2, EAST);                                                                  // the big silver letters on the roof
    // ... standing on a steel rail, bolted to the roof with legs, side posts and braces behind, so the letters are held up
    const steel = std('#2f3339', { metalness: .6, roughness: .45 }), mid = (U.z0 + U.z1) / 2, sx = U.x1 - .6, roofTopY = upperTop + 1;
    part(new THREE.BoxGeometry(.7, .42, 30.8), steel, sx - .02, roofTopY + .21, mid, false);                                              // the rail the letters sit on
    part(new THREE.BoxGeometry(.18, .18, 30.4), steel, sx - .35, roofTopY + 3.0, mid, false);                                             // a top rail behind the letters
    for (let dz = -15; dz <= 15.01; dz += 5) {
      part(new THREE.BoxGeometry(.2, 3.1, .2), steel, sx - .35, roofTopY + 1.55, mid + dz, false);                                         // posts from the roof up behind the letters
      const brace = part(new THREE.BoxGeometry(3.78, .16, .16), steel, sx - 1.5, roofTopY + 1.5, mid + dz, false); brace.rotation.z = Math.atan2(3, 2.3);   // from the roof behind, up to the top of the post
      part(new THREE.BoxGeometry(.5, .08, .5), steel, sx - 2.65, roofTopY + .04, mid + dz, false);
      part(new THREE.BoxGeometry(.5, .08, .5), steel, sx - .35, roofTopY + .04, mid + dz, false);                                           // a foot plate bolted to the roof
    }
  }

  // ---- the car wash annex ----
  rb(A, 0, A.height, red); rb(grow(A, .4), A.height, A.height + .5, dark);
  { const cw = A.z1 - A.z0, plane = new THREE.Mesh(new THREE.PlaneGeometry(cw, A.height), new THREE.MeshStandardMaterial({ map: corrugatedTexture(cw, A.height, red), roughness: .6 })); at(plane, A.x1 + .02, A.height / 2, (A.z0 + A.z1) / 2, EAST);
    const mid = (A.z0 + A.z1) / 2; part(new THREE.BoxGeometry(.3, 4.2, 8.4), std('#2b2f36'), A.x1 + .08, 2.1, mid, false);                                // the tunnel: a dark frame with a black mouth
    part(new THREE.BoxGeometry(.34, 3.7, 7.4), std('#050607', { roughness: 1 }), A.x1 + .12, 1.85, mid, false);
    for (let i = 0; i < 6; i++) part(new THREE.BoxGeometry(.08, 3.4, .05), std('#5b8bd9', { roughness: .4 }), A.x1 + .32, 2.0, mid - 3 + i * 1.2, false); }                    // hanging brush strips
  board('CAR WASH', 11, 1.5, '#101216', '#ffffff', EAST, A.x1 + .06, A.height + .85, (A.z0 + A.z1) / 2, .1);

  // ---- the two hydraulic lifts, one in line with each bay: blue posts, yellow arms. Bay 1's lift is free (drive between the posts onto the glowing
  //      pad to upgrade); bay 2's lift already has a car up on it (scenery). ----
  const post = std('#2f55c4', { metalness: .45, roughness: .42 }), cap = std('#1a1f27', { metalness: .5 }), arm = std('#ffc21a', { metalness: .3, roughness: .45 }), steelRod = std('#c8ced8', { metalness: .8, roughness: .25 });
  const buildLift = (Lx, raised) => {  // raised: how high the carriage and arms have been wound up the posts (0 = on the floor)
    for (const side of [-1, 1]) {
      const pz = Lx.z + side * Lx.postOffset;
      part(new THREE.BoxGeometry(1.2, 6.8, 1.0), post, Lx.x, 3.4, pz); part(new THREE.BoxGeometry(1.4, .3, 1.2), cap, Lx.x, 6.95, pz); part(new THREE.BoxGeometry(2.8, .16, 2.4), cap, Lx.x, .2, pz, false);
      part(new THREE.BoxGeometry(1.5, 1.2, 1.3), cap, Lx.x, 1.0 + raised, pz);
      for (const dx of [-1.7, 1.7]) { const len = Lx.postOffset - 1.2; part(new THREE.BoxGeometry(.55, .3, len), arm, Lx.x + dx, .55 + raised, Lx.z + side * (1.2 + len / 2), false); part(new THREE.CylinderGeometry(.34, .34, .12, 14), cap, Lx.x + dx, .75 + raised, Lx.z + side * 1.2, false); }
      part(new THREE.CylinderGeometry(.1, .1, 3.2 + raised, 8), steelRod, Lx.x + .9, 1.6 + raised / 2, pz + side * .75, false);   // a hydraulic ram
    }
  };
  { // the free lift: a glowing pad to drive onto, a bobbing arrow and a label
    const padMat = repairLiftMat = new THREE.MeshStandardMaterial({ color: '#2a2f38', metalness: .5, roughness: .4, emissive: '#ff7a1a', emissiveIntensity: .8 });
    part(new THREE.CylinderGeometry(L.enterRadius + .7, L.enterRadius + .85, .14, 56), padMat, L.x, .19, L.z, false).receiveShadow = true;
    part(new THREE.CylinderGeometry(L.enterRadius - .5, L.enterRadius - .5, .03, 56), std('#161a21', { metalness: .6, roughness: .35 }), L.x, .275, L.z, false);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(L.enterRadius + .65, .09, 8, 72), new THREE.MeshBasicMaterial({ color: '#ffb347' })); ring.rotation.x = Math.PI / 2; ring.position.set(L.x, .29, L.z); group.add(ring);
    const chevrons = new THREE.Mesh(new THREE.PlaneGeometry(L.enterRadius * 1.6, L.enterRadius * 1.6), new THREE.MeshBasicMaterial({ map: dlTextTexture(256, 256, (ctx, w, hgt) => { ctx.clearRect(0, 0, w, hgt); ctx.strokeStyle = '#ffb347'; ctx.lineWidth = 22; ctx.lineJoin = 'miter'; for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(70 + i * 56, 60); ctx.lineTo(116 + i * 56 - 56, 128); ctx.lineTo(70 + i * 56, 196); ctx.stroke(); } }), transparent: true }));
    chevrons.rotation.x = -Math.PI / 2; chevrons.position.set(L.x, .3, L.z); group.add(chevrons);
    const glowFloor = new THREE.Mesh(new THREE.PlaneGeometry(L.enterRadius * 3.6, L.enterRadius * 3.6), new THREE.MeshBasicMaterial({ map: srPoolTexture(), color: '#ff9a3c', transparent: true, opacity: .42, blending: THREE.AdditiveBlending, depthWrite: false })); glowFloor.rotation.x = -Math.PI / 2; glowFloor.position.set(L.x, .17, L.z); group.add(glowFloor);
    buildLift(L, 0);
    repairArrow = part(new THREE.ConeGeometry(.9, 1.5, 4), glowMat('#ffb347', 1.2), L.x, 4.2, L.z, false); repairArrow.rotation.x = Math.PI;
    const label = new THREE.Mesh(new THREE.PlaneGeometry(7, 1.2), new THREE.MeshBasicMaterial({ map: dlTextTexture(512, 88, (ctx, w, hgt) => { ctx.clearRect(0, 0, w, hgt); ctx.fillStyle = 'rgba(16,18,22,.85)'; ctx.fillRect(0, 0, w, hgt); ctx.fillStyle = '#ffb347'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = '800 52px Arial'; ctx.fillText('UPGRADE LIFT', w / 2, hgt / 2 + 2); }), transparent: true }));
    at(label, L.x, 5.6, L.z, -EAST);
  }
  { // the busy lift: the carriage and arms wound up, a car in the air with its bonnet up, a mechanic beside it, a drip tray and creeper on the floor
    const LB = geo.liftBusy, up = 1.9;
    buildLift(LB, up);
    const model = makeVehicleModel(vehicleById(LB.car.model), 'p1', '', LB.car.colour); model.position.set(LB.x, up + .3, LB.z); model.rotation.y = -EAST; group.add(model);
    part(new THREE.BoxGeometry(3.4, .08, 1.6), std('#2c3036'), LB.x, .17, LB.z, false); part(new THREE.BoxGeometry(2.2, .1, .8), std('#e0b83a'), LB.x + 3.4, .18, LB.z + 2.4, false);
  }

  // ---- the workshop: shelves, tyre racks, workbench, tool carts, oil drums, work lights, cones ----
  const cardboard = ['#b98a55', '#a97b49', '#c89a64'], cans = ['#3a8fd9', '#d9a43a', '#c0392b', '#2f8f55'];
  const shelf = r => {
    const w = r.x1 - r.x0, d = r.z1 - r.z0, alongZ = d >= w, len = alongZ ? d : w, depth = alongZ ? w : d, cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2, frame = std('#233a73', { metalness: .4 }), board = std('#8a5a35', { roughness: .8 });
    const place = (along, across, y, geometry, material) => part(geometry, material, alongZ ? cx + across : cx + along, y, alongZ ? cz + along : cz + across, true);
    for (const a of [-1, 1]) for (const b of [-1, 1]) place(a * (len / 2 - .1), b * (depth / 2 - .1), 2.3, new THREE.BoxGeometry(.2, 4.6, .2), frame);
    for (const y of [.6, 1.8, 3.0, 4.2]) { place(0, 0, y, alongZ ? new THREE.BoxGeometry(depth, .14, len) : new THREE.BoxGeometry(len, .14, depth), board);
      for (let a = -len / 2 + .8; a < len / 2 - .6; a += 1.5 + rpRandom() * 1.2) { if (rpRandom() < .25) continue; const can = rpRandom() < .35; if (can) place(a, 0, y + .35, new THREE.CylinderGeometry(.28, .28, .6, 10), std(cans[Math.floor(rpRandom() * cans.length)])); else { const s = .7 + rpRandom() * .5; place(a, 0, y + .1 + s * .5, alongZ ? new THREE.BoxGeometry(depth * .8, s, 1 + rpRandom() * .4) : new THREE.BoxGeometry(1 + rpRandom() * .4, s, depth * .8), std(cardboard[Math.floor(rpRandom() * cardboard.length)])); } } }
  };
  I.shelves.forEach(shelf);
  for (const r of I.tyres) { const w = r.x1 - r.x0, d = r.z1 - r.z0, alongZ = d >= w, cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2;
    part(new THREE.BoxGeometry(alongZ ? w : d, .3, alongZ ? d : w), std('#c0392b'), cx, .2, cz);
    for (let row = 0; row < 2; row++) for (let i = 0; i < 3; i++) { const t = part(new THREE.CylinderGeometry(.62, .62, .5, 16), std('#101216', { roughness: .95 }), alongZ ? cx : r.x0 + .7 + i * .8, .85 + row * 1.2, alongZ ? r.z0 + .9 + i * (d - 1.4) / 2 : cz); t.rotation.z = alongZ ? Math.PI / 2 : 0; t.rotation.x = alongZ ? 0 : Math.PI / 2; } }
  for (const r of I.benches) { const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2; part(new THREE.BoxGeometry(r.x1 - r.x0, .18, r.z1 - r.z0), std('#2a4d8f'), cx, 1.55, cz);
    for (const sx of [-1, 1]) part(new THREE.BoxGeometry(.2, 1.5, r.z1 - r.z0 - .3), std('#3a424d', { metalness: .5 }), cx + sx * ((r.x1 - r.x0) / 2 - .4), .75, cz);
    part(new THREE.BoxGeometry(3.2, 1.1, 1.8), std('#c0392b'), r.x0 + 4, 2.2, cz); part(new THREE.BoxGeometry(.6, .6, .6), std('#3a424d', { metalness: .6 }), r.x1 - 3, 1.95, cz); }
  for (const r of I.carts) { const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2, w = r.x1 - r.x0, d = r.z1 - r.z0, cart = std('#c0392b', { metalness: .3, roughness: .5 });
    part(new THREE.BoxGeometry(w, 1.5, d), cart, cx, .95, cz); part(new THREE.BoxGeometry(w + .15, .12, d + .15), std('#2a2f38'), cx, 1.75, cz);
    for (let i = 0; i < 3; i++) part(new THREE.BoxGeometry(w * .9, .06, .04), std('#2a2f38'), cx, .5 + i * .45, r.z1 + .02, false);
    for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) part(new THREE.CylinderGeometry(.22, .22, .16, 10), std('#15181d'), cx + dx * (w / 2 - .3), .22, cz + dz * (d / 2 - .3), false).rotation.z = Math.PI / 2; }
  for (const drum of I.drums) { part(new THREE.CylinderGeometry(.75, .75, 1.8, 18), std('#1b1d22', { metalness: .3 }), drum.x, .9, drum.z); part(new THREE.CylinderGeometry(.77, .77, .5, 18), std('#ffc21a'), drum.x, .9, drum.z, false); }
  for (const l of I.lights) { part(new THREE.BoxGeometry(.9, .2, .9), std('#ffc21a'), l.x, .2, l.z, false); part(new THREE.CylinderGeometry(.06, .06, 1.8, 6), std('#2a2f38'), l.x, 1.1, l.z, false); part(new THREE.BoxGeometry(.9, .7, .2), glowMat('#ffffff', 1.6), l.x, 2.1, l.z, false); }
  into = indoors; for (const p of (I.people || [])) person(p, '#a8321f'); into = group;   // a mechanic in red overalls by the lifted car
  for (const [x, z] of [[58, 158], [71, 172.5], [58, 178], [71, 192], [104, 158], [104, 190]]) { part(new THREE.ConeGeometry(.42, .9, 12), std('#ff7a1a'), x, .55, z, false); part(new THREE.CylinderGeometry(.3, .34, .18, 12), std('#f4f4f0'), x, .6, z, false); part(new THREE.BoxGeometry(1, .08, 1), std('#15181d'), x, .17, z, false); }
  part(new THREE.BoxGeometry(2, 2.6, .35), std('#9aa0a8', { metalness: .6, roughness: .35 }), 86, 1.4, H.z0 + 1.3, false);                                                                // a step ladder by the north wall

}

// ============================================================================
// R6 · THE OPEN-WORLD ABILITY CHIPS
// ============================================================================
// Two small chips by the speed readout while you drive in the open world: Shift (nitro / boost) and F (jump), only for a vehicle that has them.
function repairAbilityHud(car) {   // two bars above the speed: they refill while nitro and jump cool down
  const boost = rpEl('wa-boost'), jump = rpEl('wa-jump'); if (!boost || !jump) return;
  const box = boost.parentNode;
  if (!box.dataset.bars) {
    box.dataset.bars = 1; document.querySelector('.speed-hud').prepend(box);
    document.head.insertAdjacentHTML('beforeend', '<style>.game-panel.world-mode .speed-hud .world-abilities{position:absolute;left:auto;top:auto;right:0;bottom:calc(100% + 10px);transform:none;display:flex;flex-direction:column;gap:7px;width:100%;min-width:150px}.game-panel.world-mode .speed-hud .wa{display:flex;align-items:center;gap:6px;padding:0;margin:0;border:0;background:none;box-shadow:none;width:100%;height:14px}.speed-hud .wa::before{width:14px;text-align:center;font:900 14px Arial;color:var(--c);text-shadow:0 0 3px #000}.speed-hud .wa::after{content:"";flex:1;height:8px;border:1px solid #10151f;border-radius:9px;background:linear-gradient(90deg,var(--c) var(--f),#10151f99 var(--f))}.game-panel.world-mode .speed-hud .wa.hidden{display:none}#wa-boost{--c:#2f86ff}#wa-jump{--c:#5ed04a}#wa-boost::before{content:"⚡"}#wa-jump::before{content:"▲"}@media(pointer:coarse){.game-panel.world-mode .speed-hud .world-abilities{bottom:auto;top:calc(100% + 8px)}}</style>');
  }
  const vehicle = vehicleOf(car), now = Date.now();
  const bar = (el, ability, label, readyAt) => {
    el.classList.toggle('hidden', !ability); if (!ability) return;
    el.style.setProperty('--f', `${Math.round(100 * (1 - clamp((readyAt - now) / ability.cooldownMs, 0, 1)))}%`); if (el.title !== label) { el.textContent = ''; el.title = label; el.setAttribute('aria-label', label); }
  };
  bar(boost, vehicle.boost, '⚡ NITRO · SHIFT', car.boostReadyAt || 0); bar(jump, vehicle.jump, '⤒ JUMP · F', car.jumpReadyAt || 0);
}

// the other model cars use the 130's upgrades
function shareWith130(table) { for (const id of ['pantera', 'e46', 'whiplash', 'lfa', 'gullwing']) table[id] = table.car130; return table; }