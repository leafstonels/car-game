/*
 * ROAD RUMBLE — THE DEALERSHIP
 * ============================================================================
 * Drive into the dealership on the east side of the map, onto its gold platform, and the shop opens. You can buy cars, repaint them and choose
 * which one you drive. When you leave, you reappear outside the door, pointing away from the building.
 *
 * The shop is a full-screen page that opens on top of the game (it is not a different web address). That way you stay
 * signed in, nothing reloads, and your money and cars cannot get lost on the way.
 *
 * WHERE TO CHANGE WHAT
 *   What each car costs, the starting money, the paint colours ... D1 (just below)
 *   What you own and how it is saved ............................. D2
 *   How the spinning 3D car looks .................................. D3
 *   The shop screen's behaviour (buttons, arrows, paint picker) ..... D4
 *   The dealership building in the 3D city .......................... D5
 *   The shop's colours, fonts and layout ............................ styles.css (block "Dealership")
 *   The layout (buildings, reception entrance, border, cars for sale) and where you reappear ... world.js, WORLD.dealership (section W1)
 *   Car stats shown in the shop (speed, handling, armour) ........... vehicles.js
 *
 * SAVING
 *   What you own is saved in your browser AND in the database, under  road-rumble/garage/<your user id>.
 *   Only you can read or write it (see database.rules.json: publish the new rules or online saving is refused;
 *   the game still works and keeps your garage in this browser).
 *
 * LOADED: after world.js, before repair.js, arena.js, licence.js and game.js. Only data and functions are defined here; nothing touches
 * the 3D scene or the page until the player enters the world.
 *
 * SECTIONS
 *   D1  The catalogue (data)
 *   D2  The garage: what the player owns
 *   D3  The showroom: the spinning 3D car
 *   D4  The shop screen
 *   D5  The dealership (3D)
 */

// ============================================================================
// D1 · THE CATALOGUE (data)
// ============================================================================
// Everyone starts with this much money. (Temporary: it changes once the cafe job exists. The database rules cap a
// new player's money at this number, so change it in database.rules.json too.)
const STARTING_MONEY = 100000;
// Money can only go UP by this much in one save (the database rules allow nothing more), and never above the cap. Winning bets in the arena
// is the way money goes up, so MONEY_STEP must be at least twice the biggest bet (ARENA_BET.max in arena.js). Keep both numbers in
// database.rules.json too (100000 and 10000000).
const MONEY_STEP = 100000, MONEY_CAP = 10000000;

// What the shop sells. `id` is a vehicle from vehicles.js; `title` is the big word behind the car; `blurb` is the line under it;
// `price` 0 = you start with it.
// (Upgrades - engine, nitro, special abilities, guns - are not sold here: they are at the repair shop, repair.js.)
const SHOP_CARS = Object.freeze([
  { id: 'car', title: 'RUMBLE', price: 0, blurb: 'Balanced and easy to drive. The one you start with.' },
  { id: 'roadster', title: 'ROADSTER', price: 45000, blurb: 'Low, light and quick on its feet.' },
  { id: 'tank', title: 'TANK', price: 85000, blurb: 'Slow, wide and heavy. Nothing on the road pushes it around.' },
  { id: 'car130', title: 'RUMBLE 130', price: 150000, blurb: 'A sharp, quick coupe. Comes with its own nitro.' },
  { id: 'pantera', title: 'PANTERA', price: 175000, blurb: 'Italian wedge, American muscle.' },
  { id: 'e46', title: 'E46 SEDAN', price: 90000, blurb: 'The sedan that loves corners.' },
  { id: 'whiplash', title: 'WHIPLASH', price: 200000, blurb: 'Very fast. Do not get hit.' },
  { id: 'lfa', title: 'LEXUS LFA', price: 250000, blurb: 'Ten cylinders, one glorious noise.' },
  { id: 'gullwing', title: 'GULLWING', price: 220000, blurb: 'The 300 SL. An old legend that still runs.' },
]);

// The paint colours. Every car also gets its own factory colour as the first circle ("Stock").
const SHOP_PAINTS = Object.freeze([
  { name: 'Signal Red', hex: '#d62f2f' },
  { name: 'Tangerine', hex: '#f07a28' },
  { name: 'Sunburst', hex: '#f2b630' },
  { name: 'Forest', hex: '#2f8f55' },
  { name: 'Cobalt', hex: '#2c6fe0' },
  { name: 'Violet', hex: '#7a4fd1' },
  { name: 'Pearl', hex: '#ecebe6' },
  { name: 'Steel', hex: '#8a949f' },
  { name: 'Onyx', hex: '#1b1e24' },
]);

const HEX_COLOUR = /^#[0-9a-f]{6}$/i;
const shopItem = id => SHOP_CARS.find(item => item.id === id);
const stockPaint = id => vehicleById(id).paint.p1.body;
function shopPaintsFor(id) { const stock = stockPaint(id).toLowerCase(); return [{ name: 'Stock', hex: stock }, ...SHOP_PAINTS.filter(paint => paint.hex !== stock)]; }
function paintName(id, hex) { return shopPaintsFor(id).find(paint => paint.hex === String(hex).toLowerCase())?.name || 'Custom'; }

// ============================================================================
// D2 · THE GARAGE: WHAT THE PLAYER OWNS
// ============================================================================
// garage = { money, equipped: 'car', owned: { car: { colour: '#38a6d8' }, roadster: { colour: ... } } }
const GARAGE_KEY = 'road-rumble-garage'; // saved in this browser as  road-rumble-garage:<user id>
let garageRemote, garage = null, garageUid = '', garageDirty = false, garageNote = '', garageSyncSeq = 0, garagePushing = false, garagePushAgain = false;

function cleanGarage(raw) { // whatever was saved or downloaded, turned into a garage that is safe to use
  const clean = { money: STARTING_MONEY, equipped: 'car', owned: {} };
  if (raw?.owned?.hoonicorn) raw = { ...raw, equipped: raw.equipped === 'hoonicorn' ? 'car130' : raw.equipped, owned: { ...raw.owned, car130: raw.owned.hoonicorn } };   // the removed Hoonicorn is swapped for the 130
  if (raw && typeof raw === 'object') {
    if (Number.isFinite(raw.money)) clean.money = Math.min(MONEY_CAP, Math.max(0, Math.floor(raw.money)));
    for (const item of SHOP_CARS) { const entry = raw.owned?.[item.id]; if (entry) { clean.owned[item.id] = { colour: HEX_COLOUR.test(entry.colour) ? entry.colour.toLowerCase() : stockPaint(item.id) }; const tune = cleanTune(entry.tune); if (tuneIsSet(tune)) clean.owned[item.id].tune = tune; } } // (the upgrades bought at the repair shop: repair.js)
    if (typeof raw.equipped === 'string' && clean.owned[raw.equipped]) clean.equipped = raw.equipped;
  }
  if (!clean.owned.car) clean.owned.car = { colour: stockPaint('car') };
  if (!clean.owned[clean.equipped]) clean.equipped = 'car';
  return clean;
}
const garageEquipped = () => (garage ? garage.equipped : 'car');
const garagePaintFor = id => garage?.owned?.[baseVehicleId(id)]?.colour || '';   // the player's colour for a car they own ('' = factory colour)

const garageCacheKey = uid => `${GARAGE_KEY}:${uid || 'local'}`;
function readGarageCache(uid) { try { const saved = JSON.parse(storageGet(garageCacheKey(uid)) || 'null'); return saved ? { garage: cleanGarage(saved.garage), dirty: !!saved.dirty } : null; } catch { return null; } }
function writeGarageCache() { storageSet(garageCacheKey(garageUid), JSON.stringify({ garage, dirty: garageDirty })); }

// Called when the player enters the world: show what this browser remembers at once, then check the database.
function garageBegin() {
  garageUid = (typeof authState !== 'undefined' && authState.uid) || '';
  const cached = readGarageCache(garageUid);
  garage = cached ? cached.garage : cleanGarage(null); garageDirty = cached ? cached.dirty : false; garageNote = '';
  setMoney(garage.money);
  if (RANKED) garageSync();
}
function garageChanged() { setMoney(garage.money); applyGarageToWorldCar(); if (dealershipOpen()) shopRender(false); if (typeof repairRefresh === 'function') repairRefresh(); if (typeof arenaHubRefresh === 'function') arenaHubRefresh(); }

async function garageSync() { // the database has the final word, unless this browser has changes it has not uploaded yet
  const seq = ++garageSyncSeq;
  try {
    const auth = await ensureAuth(); if (seq !== garageSyncSeq) return;
    if (garageUid !== auth.uid) { garageUid = auth.uid; const cached = readGarageCache(auth.uid); if (cached) { garage = cached.garage; garageDirty = cached.dirty; } }
    const response = await fetch(rankedUrl(`garage/${auth.uid}`, auth.idToken)), body = await response.json().catch(() => null); if (seq !== garageSyncSeq) return;
    if (!response.ok) { garageNote = isDenied(response, body) ? 'denied' : 'offline'; shopNoteRefresh(); return; }
    garageRemote = body && Number.isFinite(body.money) ? body.money : null;                  // what the database holds (null = nothing yet)
    if (body && !garageDirty) { garage = cleanGarage(body); writeGarageCache(); garageChanged(); }
    else garagePush(); // nothing online yet (a new player), or this browser has newer changes
  } catch { garageNote = 'offline'; shopNoteRefresh(); }
}
async function garagePush() { // upload the garage; one upload at a time, and again if it changed meanwhile
  if (!RANKED) { garageDirty = false; writeGarageCache(); return; }
  if (garagePushing) { garagePushAgain = true; return; }
  garagePushing = true;
  try {
    do {
      garagePushAgain = false;
      const auth = await ensureAuth(), snapshot = JSON.stringify(garage); garageUid = auth.uid;
      // The rules let money rise by MONEY_STEP per save (a new garage starts at STARTING_MONEY at most). If it has risen further than that since
      // the last save (several won bets, or a spell offline), it goes up in steps: each save is sent with the most the rules allow, and then the loop sends the next.
      const ceiling = garageRemote === undefined ? Infinity : garageRemote === null ? STARTING_MONEY : garageRemote + MONEY_STEP, sending = { ...garage, money: Math.min(garage.money, ceiling) };
      const response = await fetch(rankedUrl(`garage/${auth.uid}`, auth.idToken), { method: 'PUT', headers: JSON_HEADERS, body: JSON.stringify(sending) });
      const body = await response.json().catch(() => null);
      if (!response.ok) { garageNote = isDenied(response, body) ? 'denied' : 'offline'; break; }
      garageRemote = sending.money;
      if (sending.money < garage.money) garagePushAgain = true;
      if (!garagePushAgain && JSON.stringify(garage) === snapshot) { garageDirty = false; garageNote = ''; }
      writeGarageCache();
    } while (garagePushAgain);
  } catch { garageNote = 'offline'; }
  garagePushing = false; shopNoteRefresh();
}
function garageCommit() { garageDirty = true; writeGarageCache(); setMoney(garage.money); garagePush(); }

// ============================================================================
// D3 · THE SHOWROOM: THE SPINNING 3D CAR
// ============================================================================
// A second three.js scene with its own canvas. It only draws while the shop is open.
let sr = null;                                                        // the showroom (created the first time the shop opens)
const srEase = t => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3); // easeOutCubic
const dlEl = id => document.getElementById(id);

function srLift(hex, minLuma = .44) { // a lighter version of a colour, so dark paint (Onyx) still shows up as text and glow
  const c = new THREE.Color(hex), r = c.r, g = c.g, b = c.b; // linear values are fine for a rough lift
  const sr8 = [r, g, b].map(v => Math.round(255 * (v <= .0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - .055)));
  const luma = (.299 * sr8[0] + .587 * sr8[1] + .114 * sr8[2]) / 255, t = luma < minLuma ? (minLuma - luma) / (1 - luma) : 0;
  return sr8.map(v => Math.round(v + (255 - v) * t));
}
function srApplyLook(colour) { // paints the page around the car (big name, glow, buttons) in the car's colour
  const [r, g, b] = srLift('#' + colour.getHexString()), root = dlEl('dealership');
  root.style.setProperty('--paint', '#' + colour.getHexString());
  root.style.setProperty('--hi', `rgb(${r}, ${g}, ${b})`); root.style.setProperty('--hi-rgb', `${r}, ${g}, ${b}`);
  if (sr) { sr.rim.color.setRGB(r / 255, g / 255, b / 255); sr.ring.material.color.setRGB(r / 255, g / 255, b / 255); sr.pool.material.color.setRGB(r / 255, g / 255, b / 255); }
}
function srPoolTexture() {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 256; const ctx = canvas.getContext('2d');
  const gradient = ctx.createRadialGradient(128, 128, 0, 128, 128, 128); gradient.addColorStop(0, 'rgba(255,255,255,.9)'); gradient.addColorStop(.55, 'rgba(255,255,255,.22)'); gradient.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gradient; ctx.fillRect(0, 0, 256, 256); return new THREE.CanvasTexture(canvas);
}
function showroomCreate() {
  const canvas = dlEl('dl-canvas'), renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2)); renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(26, 1.8, .1, 140);
  scene.add(new THREE.HemisphereLight('#ffffff', '#1b1016', 1.7));
  const key = new THREE.DirectionalLight('#ffffff', 2.8); key.position.set(6, 10, 8); scene.add(key);
  const fill = new THREE.DirectionalLight('#9fb6ff', .9); fill.position.set(-6, 3, 8); scene.add(fill);
  const rim = new THREE.DirectionalLight('#ff4040', 2.6); rim.position.set(-8, 5, -7); scene.add(rim);
  const stage = new THREE.Group(); scene.add(stage);
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(3.7, 3.9, .3, 72), new THREE.MeshStandardMaterial({ color: '#17151a', metalness: .55, roughness: .38 })); disc.position.y = -.16; stage.add(disc);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(3.7, .035, 8, 120), new THREE.MeshBasicMaterial({ color: '#ffffff' })); ring.rotation.x = Math.PI / 2; ring.position.y = .0; stage.add(ring);
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(13, 13), new THREE.MeshBasicMaterial({ map: srPoolTexture(), color: '#ffffff', transparent: true, opacity: .5, blending: THREE.AdditiveBlending, depthWrite: false }));
  pool.rotation.x = -Math.PI / 2; pool.position.y = -.31; stage.add(pool);
  sr = { canvas, renderer, scene, camera, stage, rim, ring, pool, car: null, leaving: [], enter: null, tint: null, look: null, lookColour: new THREE.Color('#ffffff'),
         yaw: -.35, spinVel: 0, drag: null, idleAt: 0, distance: 13, length: 5.5 };
  const pointers = { down: event => { sr.drag = { x: event.clientX, t: performance.now(), v: 0 }; canvas.setPointerCapture?.(event.pointerId); canvas.classList.add('grabbing'); dlEl('dl-hint').classList.add('gone'); },
    move: event => { const d = sr.drag; if (!d) return; const now = performance.now(), dx = event.clientX - d.x, dt = Math.max(.008, (now - d.t) / 1000); sr.yaw += dx * .009; d.v = d.v * .6 + (dx * .009 / dt) * .4; d.x = event.clientX; d.t = now; },
    up: () => { if (!sr.drag) return; sr.spinVel = Math.max(-7, Math.min(7, sr.drag.v)); sr.drag = null; sr.idleAt = performance.now(); canvas.classList.remove('grabbing'); } };
  canvas.addEventListener('pointerdown', pointers.down); canvas.addEventListener('pointermove', pointers.move);
  canvas.addEventListener('pointerup', pointers.up); canvas.addEventListener('pointercancel', pointers.up); canvas.addEventListener('lostpointercapture', pointers.up);
  window.addEventListener('resize', () => { if (shopOpen) showroomResize(); });
}
function showroomResize() {
  const box = sr.canvas.getBoundingClientRect(); if (!box.width || !box.height) return;
  sr.renderer.setSize(box.width, box.height, false); sr.camera.aspect = box.width / box.height; sr.camera.updateProjectionMatrix(); showroomFit();
}
function showroomFit() { // far enough back that the whole car fits the screen, whatever its shape
  const aspect = sr.camera.aspect, wide = Math.max(sr.length * 1.75 / (.462 * Math.min(aspect, 1.9)), 15);
  sr.distance = wide;
}
function showroomMakeCar(id, colour) {
  const vehicle = vehicleById(id), spec = VEHICLE_MODELS[vehicle.model] || VEHICLE_MODELS.car, car = new THREE.Group();
  spec.build(car, { body: colour, accent: vehicle.paint.p1.accent });
  const bodyHex = new THREE.Color(colour).getHex(), bodyMaterials = new Set();
  car.traverse(part => { if (part.isMesh && part.material.color && part.material.color.getHex() === bodyHex) bodyMaterials.add(part.material); }); // the parts that take the paint
  const slot = new THREE.Group(); slot.add(car); sr.stage.add(slot);
  const glb = !!spec.glb;
  const box = new THREE.Box3().setFromObject(car), size = box.getSize(new THREE.Vector3());
  const scale = Math.min(1.1, 6.0 / Math.max(size.x, size.z)); slot.scale.setScalar(scale);   // long cars (the tank, with its cannon) are shrunk so every car shows at a similar size
  return { glb, slot, car, bodyMaterials: [...bodyMaterials], colour: new THREE.Color(colour), length: Math.max(size.x, size.z) * scale };
}
// Shows a car on the turntable. dir = +1 / -1 slides the new car in from the right / left (and the old one out); 0 = no slide.
function showroomShow(id, colour, dir = 0) {
  const now = performance.now(), entry = showroomMakeCar(id, colour);
  if (sr.car) { const old = sr.car; sr.leaving.push({ entry: old, from: old.slot.position.x, to: -dir * 18, t0: now, dur: 520 }); }
  entry.slot.position.x = dir * 18; sr.enter = { entry, from: dir * 18, to: 0, t0: now, dur: dir ? 640 : 1 }; sr.tint = null;
  sr.car = entry; sr.length = entry.length; showroomFit(); showroomLook(colour);
}
function showroomLook(colour) { sr.look = { from: sr.lookColour.clone(), to: new THREE.Color(colour), t0: performance.now(), dur: 380 }; }
function showroomTint(colour) { // repaint the car on the turntable, smoothly
  sr.tint = { entry: sr.car, from: sr.car.colour.clone(), to: new THREE.Color(colour), t0: performance.now(), dur: 380 }; showroomLook(colour);
}
const srWarmed = new Set();
function showroomWarm() {   // send each model file to the graphics chip before it is first shown, one at a time
  if (!shopOpen) return;
  for (const item of SHOP_CARS) {
    const spec = VEHICLE_MODELS[vehicleById(item.id).model];
    if (!spec?.glb || srWarmed.has(item.id) || !spec.ready()) continue;
    const car = new THREE.Group(), maps = []; spec.build(car, { body: stockPaint(item.id) });
    car.traverse(part => { if (part.isMesh) { part.frustumCulled = false; if (part.material.map) maps.push(part.material.map); } });
    if (maps.some(map => !map.image?.complete)) continue;   // pictures still decoding: next time
    for (const map of maps) sr.renderer.initTexture(map);
    car.position.y = -60; sr.scene.add(car); sr.renderer.render(sr.scene, sr.camera); sr.scene.remove(car); srWarmed.add(item.id); break;
  }
  if (SHOP_CARS.some(item => VEHICLE_MODELS[vehicleById(item.id).model]?.glb && !srWarmed.has(item.id))) setTimeout(showroomWarm, 200);
}
function showroomDispose(entry) { entry.slot.parent?.remove(entry.slot); if (entry.glb) return;   // model files are kept ready
  entry.slot.traverse(part => { part.geometry?.dispose?.(); part.material?.dispose?.(); }); }
function showroomFrame(now) {
  shopRaf = requestAnimationFrame(showroomFrame);
  const dt = Math.min(.05, (now - shopLast) / 1000); shopLast = now;
  if (!sr.drag) { // slow spin, which a drag can interrupt; after letting go the car coasts and then goes back to its slow spin
    const idle = now - sr.idleAt > 1600, target = idle ? .32 : 0;
    sr.spinVel += (target - sr.spinVel) * (1 - Math.exp(-dt * (idle ? 1.6 : 2.4))); sr.yaw += sr.spinVel * dt;
  }
  if (sr.enter) { const e = sr.enter, t = (now - e.t0) / e.dur; e.entry.slot.position.x = e.from + (e.to - e.from) * srEase(t); if (t >= 1) sr.enter = null; }
  sr.leaving = sr.leaving.filter(item => { const t = (now - item.t0) / item.dur; item.entry.slot.position.x = item.from + (item.to - item.from) * srEase(t); if (t >= 1) { showroomDispose(item.entry); return false; } return true; });
  if (sr.tint) { const k = sr.tint, t = srEase((now - k.t0) / k.dur), c = k.from.clone().lerp(k.to, t); for (const m of k.entry.bodyMaterials) m.color.copy(c); k.entry.colour.copy(c); if (t >= 1) sr.tint = null; }
  if (sr.look) { const k = sr.look, t = srEase((now - k.t0) / k.dur); sr.lookColour.copy(k.from).lerp(k.to, t); srApplyLook(sr.lookColour); if (t >= 1) sr.look = null; }
  for (const entry of [sr.car, ...sr.leaving.map(item => item.entry)]) if (entry) entry.car.rotation.y = sr.yaw;
  const elevation = .24, d = sr.distance; sr.camera.position.set(Math.cos(elevation) * d, Math.sin(elevation) * d + .6, 0); sr.camera.lookAt(0, .7, 0);
  sr.renderer.render(sr.scene, sr.camera);
}

// ============================================================================
// D4 · THE SHOP SCREEN
// ============================================================================
let shopOpen = false, shopIndex = 0, shopMode = 'details', shopRaf = 0, shopLast = 0, shopWired = false, shopMoneyShown = 0, shopMoneyRaf = 0, shopMessage = '', shopMessageTimer = 0;
const shopPaintChoice = {};                    // the colour currently shown for each car (what you would get if you buy it)
const dealershipOpen = () => shopOpen;
let shopOwnedOnly = false;   // true when opened as the home screen's garage

function shopCurrent() {
  const item = SHOP_CARS[shopIndex], vehicle = vehicleById(item.id), owned = !!garage.owned[item.id];
  return { item, vehicle, owned, colour: shopPaintChoice[item.id] || (owned ? garage.owned[item.id].colour : stockPaint(item.id)) };
}
function shopSetMode(mode) {
  shopMode = mode; dlEl('dl-dock').dataset.mode = mode;
  const toggle = dlEl('dl-paint-toggle'); toggle.setAttribute('aria-pressed', String(mode === 'colours')); toggle.querySelector('span').textContent = mode === 'colours' ? 'Details' : 'Paint';
  for (const swatch of dlEl('dl-paints').querySelectorAll('button')) swatch.tabIndex = mode === 'colours' ? 0 : -1;
}
function shopRenderSwatches() { // the paint circles (different for each car, because the first one is its factory colour)
  const { item, colour } = shopCurrent(), holder = dlEl('dl-paints'); holder.textContent = '';
  shopPaintsFor(item.id).forEach((paint, index) => {
    const button = document.createElement('button'); button.type = 'button'; button.className = 'dl-swatch'; button.style.setProperty('--c', paint.hex); button.style.setProperty('--i', index);
    button.setAttribute('role', 'radio'); button.setAttribute('aria-label', paint.name); button.title = paint.name; button.dataset.hex = paint.hex; button.tabIndex = shopMode === 'colours' ? 0 : -1;
    button.addEventListener('click', () => shopPickPaint(paint.hex)); holder.appendChild(button);
  });
  const label = document.createElement('span'); label.className = 'dl-paint-name'; label.id = 'dl-paint-name'; holder.appendChild(label); shopMarkSwatch(colour);
}
function shopMarkSwatch(colour) {
  const { item } = shopCurrent();
  for (const swatch of dlEl('dl-paints').querySelectorAll('.dl-swatch')) { const on = swatch.dataset.hex === String(colour).toLowerCase(); swatch.classList.toggle('on', on); swatch.setAttribute('aria-checked', String(on)); }
  const name = dlEl('dl-paint-name'); if (name) name.textContent = paintName(item.id, colour);
}
function shopShowMoney(animate) {
  cancelAnimationFrame(shopMoneyRaf); const el = dlEl('dl-money'), target = garage.money;
  if (!animate || shopMoneyShown === target) { shopMoneyShown = target; el.textContent = formatMoney(target); return; }
  const from = shopMoneyShown, t0 = performance.now();
  const step = now => { const t = Math.min(1, (now - t0) / 650); shopMoneyShown = Math.round(from + (target - from) * srEase(t)); el.textContent = formatMoney(shopMoneyShown); if (t < 1) shopMoneyRaf = requestAnimationFrame(step); };
  shopMoneyRaf = requestAnimationFrame(step);
}
function shopNoteRefresh() {
  const el = dlEl('dl-note'); if (!el) return;
  const warning = garageNote === 'denied' ? 'Online saving was refused, so this garage is only saved on this device. Publish the new database rules (database.rules.json) to fix it.'
    : garageNote === 'offline' ? 'Could not reach the database. Your garage is saved on this device and will upload when it can.' : '';
  el.textContent = shopMessage || warning; el.classList.toggle('warn', !shopMessage && !!warning);
}
function shopSay(text) { shopMessage = text; shopNoteRefresh(); clearTimeout(shopMessageTimer); shopMessageTimer = setTimeout(() => { shopMessage = ''; shopNoteRefresh(); }, 3600); }
function shopRender(animateMoney = true) { // everything on the screen that depends on the car shown or on what the player owns
  const { item, vehicle, owned, colour } = shopCurrent();
  dlEl('dl-name').textContent = item.title; dlEl('dl-model').textContent = vehicle.name; dlEl('dl-desc').textContent = item.blurb;
  const specs = [['top speed', `${Math.round(vehicle.topSpeed * 10)} km/h`], ['handling', `${Math.round(vehicle.turnRate * 57.3)}°/s`], ['armour', `${vehicle.maxHealth} hp`], ['price', owned ? 'Owned' : item.price ? formatMoney(item.price) : 'Free']];
  dlEl('dl-specs').innerHTML = specs.map(([label, value], index) => `<div class="dl-spec" style="--i:${index}"><dt>${label}</dt><dd>${value}</dd></div>`).join('');
  const buy = dlEl('dl-buy'); buy.classList.remove('is-equipped', 'is-owned');
  if (!owned) { const short = garage.money < item.price; buy.dataset.action = 'buy'; buy.disabled = short; buy.textContent = short ? 'Not enough money' : `Buy for ${formatMoney(item.price)}`; }
  else if (garage.equipped === item.id) { buy.dataset.action = ''; buy.disabled = true; buy.textContent = 'Equipped'; buy.classList.add('is-equipped'); }
  else { buy.dataset.action = 'equip'; buy.disabled = false; buy.textContent = 'Equip'; buy.classList.add('is-owned'); }
  const paintable = VEHICLE_MODELS[vehicle.model]?.paintable !== false, toggle = dlEl('dl-paint-toggle');
  toggle.classList.toggle('gone', !paintable); toggle.tabIndex = paintable ? 0 : -1;
  if (!paintable && shopMode === 'colours') shopSetMode('details');
  shopMarkSwatch(colour); shopShowMoney(animateMoney); shopNoteRefresh();
}
function shopStep(direction) { // arrows: show the next / previous car
  let next = shopIndex; do next = (next + direction + SHOP_CARS.length) % SHOP_CARS.length; while (shopOwnedOnly && next !== shopIndex && !garage.owned[SHOP_CARS[next].id]); if (next === shopIndex) return;
  shopIndex = next; const { item, colour } = shopCurrent();
  showroomShow(item.id, colour, direction); shopRenderSwatches(); shopRender(false);
  const name = dlEl('dl-name'); name.classList.remove('swap'); void name.offsetWidth; name.classList.add('swap');
}
function shopPickPaint(hex) {
  const { item, owned } = shopCurrent(); shopPaintChoice[item.id] = hex;
  if (owned) { garage.owned[item.id].colour = hex; garageCommit(); }  // repainting a car you own is free and saved straight away
  showroomTint(hex); shopMarkSwatch(hex);
}
function shopAction() {
  const { item, owned, colour } = shopCurrent(), buy = dlEl('dl-buy'), action = buy.dataset.action;
  if (action === 'buy' && !owned && garage.money >= item.price) {
    garage.money -= item.price; garage.owned[item.id] = { colour }; garageCommit(); shopRender(true);
    shopSay(`${vehicleById(item.id).name} is yours. Press Equip to drive it.`); buy.classList.add('bought'); setTimeout(() => buy.classList.remove('bought'), 700);
  } else if (action === 'equip' && owned) {
    garage.equipped = item.id; garageCommit(); shopRender(false); shopSay(`${vehicleById(item.id).name} equipped. It is waiting outside.`);
  }
}
function shopWire() {
  if (shopWired) return; shopWired = true;
  dlEl('dl-back').addEventListener('click', closeDealership);
  dlEl('dl-prev').addEventListener('click', () => shopStep(-1)); dlEl('dl-next').addEventListener('click', () => shopStep(1));
  dlEl('dl-buy').addEventListener('click', shopAction);
  dlEl('dl-paint-toggle').addEventListener('click', () => shopSetMode(shopMode === 'colours' ? 'details' : 'colours'));
  window.addEventListener('keydown', event => {
    if (!shopOpen) return;
    if (event.key === 'Escape') { event.preventDefault(); closeDealership(); }
    else if (event.key === 'ArrowLeft') { event.preventDefault(); shopStep(-1); }
    else if (event.key === 'ArrowRight') { event.preventDefault(); shopStep(1); }
  });
}
function openDealership() {
  if (shopOpen || !garage) return;
  dlEl('dl-back').textContent = 'Back';
  shopWire(); if (!sr) { try { showroomCreate(); } catch (error) { console.error('The dealership could not start its 3D view:', error); sr = null; return; } }
  const car = state?.cars?.p1; if (car) car.speed = 0; releaseControls();
  shopOpen = true; shopMessage = ''; shopIndex = Math.max(0, SHOP_CARS.findIndex(item => item.id === garage.equipped));
  for (const key of Object.keys(shopPaintChoice)) delete shopPaintChoice[key];
  const root = dlEl('dealership'); root.classList.remove('hidden'); dlEl('dl-hint').classList.remove('gone'); shopSetMode('details');
  if (sr.car) { showroomDispose(sr.car); sr.car = null; } for (const item of sr.leaving) showroomDispose(item.entry); sr.leaving = [];
  showroomResize(); const { item, colour } = shopCurrent();
  shopMoneyShown = garage.money; showroomShow(item.id, colour, 0); sr.lookColour.set(colour); srApplyLook(sr.lookColour); sr.look = null; sr.idleAt = performance.now();
  shopRenderSwatches(); shopRender(false);
  void root.offsetWidth; root.classList.add('is-open');                 // the entrance animation
  shopLast = performance.now(); cancelAnimationFrame(shopRaf); shopRaf = requestAnimationFrame(showroomFrame);
  setTimeout(showroomWarm, 100);
}
function closeDealership() {
  if (!shopOpen) return; shopOpen = false; cancelAnimationFrame(shopRaf); cancelAnimationFrame(shopMoneyRaf);
  const root = dlEl('dealership'); root.classList.remove('is-open'); root.classList.add('hidden');
  releaseControls();
  if (worldMode) placePlayerCar(dealershipExitPose());                   // outside the door, facing away from the building, in the car you equipped
}

// ============================================================================
// D5 · THE DEALERSHIP (3D): a small building on an open forecourt
// ============================================================================
// Like the reference photo: a glass SHOWROOM on the left with cars on show behind the glass, and a RECEPTION wing on the right.
// You drive in through the reception doorway, across the lobby and into the showroom, up to the gold platform in the middle: that opens the shop. Around it: a low border, a sidewalk, a hedge, trees and cars for sale.
// The layout is data in world.js (WORLD.dealership); this code only draws it. The collision boxes come from the same data.
// Things that light up after dark: daynight.js blends each one from `day` to `night`.
const NIGHT_LIGHTS = [];
const nightLight = (m, key, day, night) => { NIGHT_LIGHTS.push({ m, key, day, night }); m[key] = day; return m; };
const nightGlowMaterial = extra => nightLight(new THREE.MeshBasicMaterial({ map: srPoolTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, ...extra }), 'opacity', 0, .5);
function nightPlane(group, w, h, x, y, z, rotY, colour = '#ffd98a') { const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), nightGlowMaterial({ color: colour })); p.position.set(x, y, z); if (rotY === null) p.rotation.x = -Math.PI / 2; else p.rotation.y = rotY; group.add(p); }
function nightSign(material, night) { material.emissive.set('#ffffff'); material.emissiveMap = material.map; return nightLight(material, 'emissiveIntensity', material.emissiveIntensity > .5 ? 0 : .1, night); }
let dealerArrow = null;
let dealershipRoofCar = null, dealerGold = null, dealerClock = 0;
function animateDealership(dt) { // the roof car turns, and the gold platform glows softly
  if (dealershipRoofCar) dealershipRoofCar.rotation.y += dt * .5;
  if (dealerGold) { dealerClock += dt; dealerGold.emissiveIntensity = .75 + .3 * Math.sin(dealerClock * 2.4); }
  if (dealerArrow) dealerArrow.position.y = 4.2 + Math.sin(dealerClock * 2.2) * .25;
}

function dlTextTexture(width, height, draw) { // paints a small canvas and turns it into a texture
  const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height; draw(canvas.getContext('2d'), width, height);
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = 4; return texture;
}
// The ground of the plot: forecourt, sidewalk tiles, kerb, driveways, hedge strip. (Called by world.js while it paints the ground.)
function paintDealershipGround(ctx, X, Z, S, world) {
  const geo = dealershipGeometry(world), block = geo.block, f = geo.forecourt, inset = world.setback, cfg = world.dealership, gaps = cfg.border.gaps || {};
  const rect = (x0, z0, x1, z1, colour) => { ctx.fillStyle = colour; ctx.fillRect(X(x0), Z(z0), S(x1 - x0), S(z1 - z0)); };
  rect(f.x0, f.z0, f.x1, f.z1, '#a9aeb5');                                                                      // the forecourt: pale concrete
  ctx.fillStyle = 'rgba(70,76,84,.26)';
  for (let x = f.x0 + 9; x < f.x1; x += 9) ctx.fillRect(X(x - .06), Z(f.z0), S(.12), S(f.z1 - f.z0));        // slab joints
  for (let z = f.z0 + 9; z < f.z1; z += 9) ctx.fillRect(X(f.x0), Z(z - .06), S(f.x1 - f.x0), S(.12));
  ctx.fillStyle = 'rgba(120,124,130,.5)';                                                                       // sidewalk tiles
  for (let x = block.x; x < block.x + block.w; x += 2.4) { ctx.fillRect(X(x), Z(block.z), S(.09), S(inset)); ctx.fillRect(X(x), Z(f.z1), S(.09), S(inset)); }
  for (let z = block.z; z < block.z + block.d; z += 2.4) { ctx.fillRect(X(block.x), Z(z), S(inset), S(.09)); ctx.fillRect(X(f.x1), Z(z), S(inset), S(.09)); }
  rect(block.x, block.z, block.x + .35, block.z + block.d, '#7d838b'); rect(block.x, block.z, block.x + block.w, block.z + .35, '#7d838b'); // the kerb along the roads
  rect(block.x, block.z + block.d - .35, block.x + block.w, block.z + block.d, '#7d838b');
  for (const [a, b] of gaps.W || []) rect(block.x, a, f.x0 + 1, b, '#aeb3b9');                                  // driveways cut through the sidewalk
  for (const [a, b] of gaps.S || []) rect(a, f.z1 - 1, b, block.z + block.d, '#aeb3b9');
  const p = geo.planter; rect(p.x0 - .3, p.z0 - .3, p.x1 + .3, p.z1 + .3, '#8a8f98'); rect(p.x0, p.z0, p.x1, p.z1, '#6fae52');                  // the hedge strip
  const door = geo.door; rect(door.x - 7, door.z0, door.x, door.z1, '#b9bec5');                                  // a paved apron in front of the doorway
}
// A see-through cone of light: bright at the tip, fading to nothing at the wide end.
function cone(radius, length) {
  const geo = new THREE.ConeGeometry(radius, length, 20, 6, true).translate(0, -length / 2, 0), p = geo.attributes.position, shade = [];
  for (let i = 0; i < p.count; i++) { const v = Math.pow(Math.max(0, 1 + p.getY(i) / length), 2); shade.push(v, v, v); }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(shade, 3)); return geo;
}
function buildDealershipBuilding(group, block, geo) {
  const cfg = WORLD.dealership, S = geo.showroom, W = geo.reception, door = geo.door, L = geo.lobby, O = geo.office, P = geo.platform, I = geo.interior, T = DEALER_WALL, f = geo.forecourt, navy = block.color, roofColour = block.roof, trim = '#c8ced8';
  const rb = (r, y0, y1, colour, options) => worldBox(group, [r.x1 - r.x0, y1 - y0, r.z1 - r.z0], colour, [(r.x0 + r.x1) / 2, (y0 + y1) / 2, (r.z0 + r.z1) / 2], options);
  const grow = (r, n) => ({ x0: r.x0 - n, x1: r.x1 + n, z0: r.z0 - n, z1: r.z1 + n });
  const frame = (r, y0, y1, colour, thick, options) => { for (const strip of [{ x0: r.x0, x1: r.x1, z0: r.z0, z1: r.z0 + thick }, { x0: r.x0, x1: r.x1, z0: r.z1 - thick, z1: r.z1 }, { x0: r.x0, x1: r.x0 + thick, z0: r.z0, z1: r.z1 }, { x0: r.x1 - thick, x1: r.x1, z0: r.z0, z1: r.z1 }]) rb(strip, y0, y1, colour, options); };  // an outline only, so the ceiling stays clear
  const tinted = new THREE.MeshStandardMaterial({ color: '#7fb4e6', roughness: .08, metalness: .5, emissive: '#2a5a96', emissiveIntensity: .55 });
  const clear = new THREE.MeshStandardMaterial({ color: '#b6dcf7', roughness: .05, metalness: .3, transparent: true, opacity: .2, depthWrite: false });
  const lamp = new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#fff6d8', emissiveIntensity: 1.4 });
  const glassBox = (w, h, d, material, x, y, z) => { const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material); mesh.position.set(x, y, z); group.add(mesh); return mesh; };
  const pot = (x, z, size = 1) => { worldBox(group, [.9 * size, .8 * size, .9 * size], '#d9d4c7', [x, .4 * size, z], { cast: false }); const leaves = new THREE.Mesh(new THREE.IcosahedronGeometry(.9 * size, 1), new THREE.MeshStandardMaterial({ color: '#3f8f3a', roughness: 1, flatShading: true })); leaves.position.set(x, 1.5 * size, z); leaves.castShadow = true; group.add(leaves); };
  const bandSign = (text, width, height, x, y, z, letters) => { // a long black name board on a wall facing west, like "VALLEY MOTORS" in the photo
    const board = new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshBasicMaterial({ map: dlTextTexture(2048, Math.round(2048 * height / width), (ctx, w, h) => {
      ctx.fillStyle = '#0c1018'; ctx.fillRect(0, 0, w, h); ctx.fillStyle = '#ffffff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `800 ${Math.round(h * .62)}px Arial`; if ('letterSpacing' in ctx) ctx.letterSpacing = `${Math.round(h * .16)}px`; ctx.fillText(text, w / 2, h / 2 + 2); }) }));
    board.rotation.y = -Math.PI / 2; board.position.set(x, y, z); group.add(board);
  };

  // ---- the plot: sidewalk (slightly raised, with gaps for the driveways), low border, hedge, trees ----
  const gaps = cfg.border.gaps || {}, sidewalk = '#d9dbde', outer = { x0: block.x, x1: block.x + block.w, z0: block.z, z1: block.z + block.d };
  const slab = r => rb(r, 0, .14, sidewalk, { cast: false, roughness: .9 });
  slab({ x0: outer.x0, x1: outer.x1, z0: outer.z0, z1: f.z0 }); slab({ x0: outer.x1 - 4, x1: outer.x1, z0: f.z0, z1: f.z1 });
  for (const [a, b] of spanCuts(outer.x0, outer.x1, gaps.S)) slab({ x0: a, x1: b, z0: f.z1, z1: outer.z1 });
  for (const [a, b] of spanCuts(f.z0, f.z1, gaps.W)) slab({ x0: outer.x0, x1: f.x0, z0: a, z1: b });
  for (const r of geo.borders) rb(r, 0, cfg.border.height, '#e4e0d4');
  const p = geo.planter; rb(p, 0, .35, '#8a8f98'); rb({ x0: p.x0 + .35, x1: p.x1 - .35, z0: p.z0 + .35, z1: p.z1 - .35 }, .35, 1.25, '#3f8f3a', { roughness: 1 });
  const tree = (x, z) => { worldBox(group, [.5, 2.6, .5], '#6b4a2b', [x, 1.3, z], { cast: true }); const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(2, 1), new THREE.MeshStandardMaterial({ color: '#4f9d4a', roughness: .95, flatShading: true })); crown.position.set(x, 4.3, z); crown.castShadow = true; group.add(crown); };

  // ---- cars for sale on the forecourt ----
  for (const car of geo.cars) { const model = makeVehicleModel(vehicleById(car.vehicle), 'p1', '', car.colour); model.position.set(car.x, 0, car.z); model.rotation.y = car.angle; group.add(model); }

  // ---- the building: one big interior (showroom + lobby), a gold platform in the middle, display cars near the glass ----
  const sLen = S.z1 - S.z0, sMid = (S.z0 + S.z1) / 2, sH = S.height, wH = W.height, inner = '#eceff3';
  const tiles = (w, dd) => { const tex = dlTextTexture(128, 128, (ctx) => { ctx.fillStyle = '#eef1f4'; ctx.fillRect(0, 0, 128, 128); ctx.fillStyle = '#dde3ea'; ctx.fillRect(0, 0, 64, 64); ctx.fillRect(64, 64, 64, 64); });
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(w / 6, dd / 6); return new THREE.MeshStandardMaterial({ map: tex, roughness: .22, metalness: .15 }); };
  const floor = r => { const w = r.x1 - r.x0, dd = r.z1 - r.z0, mesh = new THREE.Mesh(new THREE.BoxGeometry(w, .12, dd), tiles(w, dd)); mesh.position.set((r.x0 + r.x1) / 2, .06, (r.z0 + r.z1) / 2); mesh.receiveShadow = true; group.add(mesh); };
  floor({ x0: S.x0 + .06, x1: S.x1 - .06, z0: S.z0 + .06, z1: S.z1 - .06 }); floor({ x0: L.x0 + .06, x1: L.x1 - .06, z0: L.z0 - .06, z1: L.z1 - .06 });   // tucked inside the walls, so no faces overlap (flicker)
  // outer walls
  rb({ x0: S.x1 - T, x1: S.x1, z0: S.z0, z1: S.z1 }, 0, sH, navy); rb({ x0: S.x1 - T, x1: S.x1, z0: L.z0, z1: L.z1 }, 0, wH, navy);                    // east wall
  rb({ x0: S.x0, x1: S.x1, z0: S.z0, z1: S.z0 + T }, 0, sH, navy);                                                                                  // north wall
  rb({ x0: S.x0, x1: W.x0, z0: S.z1 - T, z1: S.z1 }, 0, sH, navy);                                                                                  // south wall, west of the lobby
  rb({ x0: W.x0, x1: W.x1, z0: S.z1 - T, z1: S.z1 }, sH, wH, navy);                                                                                 // the wall above the opening between showroom and lobby
  rb(O, 0, wH, navy); glassBox(.3, 3, O.z1 - O.z0 - 2, tinted, W.x0 - .05, 2.3, (O.z0 + O.z1) / 2);                                                  // the office to the south
  // light inner lining, a dark stripe, and backlit panels
  rb({ x0: S.x0 + T, x1: S.x1 - T, z0: S.z0 + T, z1: S.z0 + T + .1 }, 0, sH - .2, inner, { cast: false, roughness: .5 });
  rb({ x0: S.x1 - T - .1, x1: S.x1 - T, z0: S.z0 + T, z1: S.z1 }, 0, sH - .2, inner, { cast: false, roughness: .5 }); rb({ x0: S.x1 - T - .1, x1: S.x1 - T, z0: L.z0, z1: L.z1 }, 0, wH - .2, inner, { cast: false, roughness: .5 });
  rb({ x0: L.x0 + T, x1: S.x1 - T, z0: L.z1 - .1, z1: L.z1 }, 0, wH - .2, inner, { cast: false, roughness: .5 });
  rb({ x0: S.x0 + T, x1: S.x1 - T, z0: S.z0 + T, z1: S.z0 + T + .14 }, .9, 1.3, navy, { cast: false }); rb({ x0: S.x1 - T - .14, x1: S.x1 - T, z0: S.z0 + T, z1: L.z1 }, .9, 1.3, navy, { cast: false });
  const backlight = new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#e8f2ff', emissiveIntensity: .85 });
  for (const z of [142, 156, 170]) { const panel = new THREE.Mesh(new THREE.BoxGeometry(.08, 3, 9), backlight); panel.position.set(S.x1 - T - .16, 3.6, z); group.add(panel); }
  { const panel = new THREE.Mesh(new THREE.BoxGeometry(.08, 2.6, 6), backlight); panel.position.set(S.x1 - T - .16, 3.4, (I.desk.z0 + I.desk.z1) / 2); group.add(panel); }  // behind the desk
  // the glass front of the showroom and the lounge
  rb({ x0: S.x0, x1: S.x0 + T, z0: S.z0, z1: S.z1 }, 0, .9, navy); rb({ x0: S.x0, x1: S.x0 + T, z0: S.z0, z1: S.z1 }, 5.4, sH, navy);                  // plinth and header
  glassBox(.15, 4.5, sLen - 1.6, clear, S.x0 + .4, 3.15, sMid);
  for (let z = S.z0 + 6; z < S.z1 - 1; z += 6) worldBox(group, [.35, 4.5, .35], trim, [S.x0 + .3, 3.15, z], { metalness: .6, roughness: .3, cast: false });
  rb({ x0: W.x0, x1: W.x0 + T, z0: L.z0, z1: door.z0 }, 0, .9, navy); rb({ x0: W.x0, x1: W.x0 + T, z0: L.z0, z1: door.z0 }, 5.4, wH, navy);        // lounge front: plinth, header
  glassBox(.15, 4.5, door.z0 - L.z0 - .4, clear, W.x0 + .4, 3.15, (L.z0 + door.z0) / 2);
  for (const z of [L.z0 + .3, door.z0 - .3]) worldBox(group, [.35, 4.5, .35], trim, [W.x0 + .3, 3.15, z], { metalness: .6, roughness: .3, cast: false });
  rb({ x0: W.x0, x1: W.x0 + .9, z0: door.z0, z1: door.z1 }, door.height, wH, navy);                                                                // the beam over the doorway
  worldBox(group, [.5, .3, door.z1 - door.z0 + .6], trim, [W.x0 - .05, door.height - .1, door.z], { metalness: .6, roughness: .3, cast: false });
  rb({ x0: door.x - .5, x1: door.x + 8, z0: door.z - 2, z1: door.z + 2 }, .12, .15, '#243a73', { cast: false });                                       // entrance mat
  // ceilings (white, seen from inside), roofs, silver edges, ceiling lights
  const ceiling = (r, top) => { const mesh = new THREE.Mesh(new THREE.BoxGeometry(r.x1 - r.x0, .12, r.z1 - r.z0), new THREE.MeshBasicMaterial({ color: '#e9ecf1' })); mesh.position.set((r.x0 + r.x1) / 2, top - .06, (r.z0 + r.z1) / 2); group.add(mesh); };   // (flat bright: sunlight cannot reach a ceiling)
  ceiling(grow({ x0: S.x0, x1: S.x1, z0: S.z0, z1: S.z1 }, -.08), sH); ceiling(grow(L, -.08), wH);
  rb(grow({ x0: S.x0, x1: S.x1, z0: S.z0, z1: S.z1 }, .6), sH, sH + .8, roofColour); frame(grow({ x0: S.x0, x1: S.x1, z0: S.z0, z1: S.z1 }, .3), sH - .35, sH, trim, .3, { metalness: .6, roughness: .3, cast: false });
  rb(grow(W, .6), wH, wH + .8, roofColour); frame(grow(L, .25), wH - .7, wH - .35, trim, .3, { metalness: .6, roughness: .3, cast: false });
  for (let z = S.z0 + 5; z < S.z1; z += 7) { const light = new THREE.Mesh(new THREE.BoxGeometry(S.x1 - S.x0 - 6, .1, .5), lamp); light.position.set((S.x0 + S.x1) / 2, sH - .08, z); group.add(light); }
  for (let z = L.z0 + 4; z < L.z1; z += 6) { const light = new THREE.Mesh(new THREE.BoxGeometry(S.x1 - W.x0 - 6, .1, .5), lamp); light.position.set((W.x0 + S.x1) / 2, wH - .08, z); group.add(light); }
  // the display cars on their stands, turned a little to show off their shape
  const onShow = [['pantera', '#f2b630'], ['car130', '#2c6fe0'], ['whiplash', '#c9302c']];
  I.stands.forEach((stand, i) => {
    const [id, colour] = onShow[i % onShow.length], disc = new THREE.Mesh(new THREE.CylinderGeometry(4.3, 4.5, .3, 40), new THREE.MeshStandardMaterial({ color: '#f2f4f7', metalness: .35, roughness: .35 }));
    disc.position.set(stand.x, .27, stand.z); disc.castShadow = true; group.add(disc);
    const model = makeVehicleModel(vehicleById(id), 'p1', '', colour); model.position.set(stand.x, .42, stand.z); model.rotation.y = -Math.PI / 2 + (i - 1) * .55; group.add(model);
    // a spotlight on each display car: a soft beam from the ceiling and a warm pool on the stand (no lamp shape)
    const beam = new THREE.Mesh(cone(3.8, sH - .65), new THREE.MeshBasicMaterial({ vertexColors: true, color: '#ffe2a8', transparent: true, opacity: .3, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })); beam.position.set(stand.x, sH - .2, stand.z); group.add(beam);
    const spotPool = new THREE.Mesh(new THREE.PlaneGeometry(9, 9), new THREE.MeshBasicMaterial({ map: srPoolTexture(), color: '#ffc466', transparent: true, opacity: .75, depthWrite: false })); spotPool.rotation.x = -Math.PI / 2; spotPool.position.set(stand.x, .44, stand.z); group.add(spotPool);
  });
  // the GOLD PLATFORM: drive onto it to open the shop
  dealerGold = new THREE.MeshStandardMaterial({ color: '#f2c14e', metalness: .3, roughness: .35, emissive: '#c99400', emissiveIntensity: .75 });
  const goldDisc = new THREE.Mesh(new THREE.CylinderGeometry(P.radius, P.radius + .15, .14, 56), dealerGold); goldDisc.position.set(P.x, .19, P.z); goldDisc.receiveShadow = true; group.add(goldDisc);
  const goldInner = new THREE.Mesh(new THREE.CylinderGeometry(P.radius - .8, P.radius - .8, .02, 56), new THREE.MeshStandardMaterial({ color: '#ffe08a', metalness: .3, roughness: .3, emissive: '#e0a800', emissiveIntensity: .6 })); goldInner.position.set(P.x, .275, P.z); group.add(goldInner);
  const goldRing = new THREE.Mesh(new THREE.TorusGeometry(P.radius + .1, .09, 8, 72), new THREE.MeshBasicMaterial({ color: '#ffe08a' })); goldRing.rotation.x = Math.PI / 2; goldRing.position.set(P.x, .28, P.z); group.add(goldRing);
  const glowFloor = new THREE.Mesh(new THREE.PlaneGeometry(P.radius * 3.4, P.radius * 3.4), new THREE.MeshBasicMaterial({ map: srPoolTexture(), color: '#ffcf5a', transparent: true, opacity: .4, blending: THREE.AdditiveBlending, depthWrite: false }));
  glowFloor.rotation.x = -Math.PI / 2; glowFloor.position.set(P.x, .16, P.z); group.add(glowFloor);
  dealerArrow = new THREE.Mesh(new THREE.ConeGeometry(.9, 1.5, 4), new THREE.MeshStandardMaterial({ color: '#ffb347', emissive: '#ffb347', emissiveIntensity: 1.2 })); dealerArrow.rotation.x = Math.PI; dealerArrow.position.set(P.x, 4.2, P.z); group.add(dealerArrow);
  // reception desk, lounge, plants
  const d = I.desk, deskMid = (d.z0 + d.z1) / 2;
  rb(d, 0, 1.1, '#243a73'); rb(grow(d, .25), 1.1, 1.22, '#f4f6f9', { metalness: .3, roughness: .25 });
  const glow = new THREE.Mesh(new THREE.BoxGeometry(.06, .1, d.z1 - d.z0 - .6), new THREE.MeshStandardMaterial({ color: '#ffd64c', emissive: '#ffd64c', emissiveIntensity: 1.2 })); glow.position.set(d.x0 - .03, .7, deskMid); group.add(glow);
  rb({ x0: 411.3, x1: 418.2, z0: L.z0 + 1.2, z1: door.z0 - .6 }, .12, .16, '#243a73', { cast: false });                                               // rug
  for (const s of I.sofas) { rb(s, 0, .8, '#c24d4d'); rb({ x0: s.x0, x1: s.x0 + .6, z0: s.z0, z1: s.z1 }, .8, 1.7, '#a63e3e'); rb({ x0: s.x0, x1: s.x1, z0: s.z0, z1: s.z0 + .4 }, .8, 1.2, '#a63e3e'); rb({ x0: s.x0, x1: s.x1, z0: s.z1 - .4, z1: s.z1 }, .8, 1.2, '#a63e3e'); }
  rb(I.table, 0, .45, '#2a3550'); rb(grow(I.table, .1), .45, .55, '#f4f6f9', { metalness: .3, roughness: .25 });
  for (const p of I.plants) pot(p.x, p.z, 1.2);
  bandSign('DEALERSHIP', sLen - 3, 1.5, S.x0 - .03, 6.2, sMid);                                                                                      // name board over the glass
  nightPlane(group, sLen + 3, 4.5, S.x0 - .12, 6.2, sMid, -Math.PI / 2);
  const tower = new THREE.MeshStandardMaterial({ map: dlTextTexture(128, 640, (ctx, w, hh) => {                                                    // the tower sign on the roof corner
    ctx.fillStyle = '#10151f'; ctx.fillRect(0, 0, w, hh); ctx.strokeStyle = '#ffd64c'; ctx.lineWidth = 8; ctx.strokeRect(5, 5, w - 10, hh - 10);
    ctx.fillStyle = '#ffffff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = '800 56px Arial'; [...'DEALERSHIP'].forEach((ch, i) => ctx.fillText(ch, w / 2, 40 + i * 56)); }), emissive: '#ffffff', emissiveIntensity: .12 });
  const plain = new THREE.MeshStandardMaterial({ color: '#10151f', roughness: .6 });
  nightSign(tower, 1.2); nightPlane(group, 8, 18, S.x0 + 1.7, sH + 8.3, S.z0 + 5, -Math.PI / 2);
  const pylon = new THREE.Mesh(new THREE.BoxGeometry(1.6, 15, 4.2), [tower, tower, plain, plain, plain, plain]); pylon.position.set(S.x0 + 2.6, sH + .8 + 7.5, S.z0 + 5); pylon.castShadow = true; group.add(pylon);
  const platform = new THREE.Mesh(new THREE.CylinderGeometry(4.6, 4.8, .7, 40), new THREE.MeshStandardMaterial({ color: '#e8ecf2', metalness: .4, roughness: .35 })); platform.position.set(W.x0 + 9, wH + 1.15, (L.z0 + L.z1) / 2); platform.castShadow = true; group.add(platform);
  dealershipRoofCar = new THREE.Group(); const display = makeVehicleModel(vehicleById('pantera'), 'p1', '', '#d62f2f'); display.scale.setScalar(1.35); dealershipRoofCar.add(display);
  dealershipRoofCar.position.copy(platform.position).y += .35; group.add(dealershipRoofCar);                   // a car turning on the roof (it and the gold platform are the only things here that move)
}