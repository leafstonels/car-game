/*
 * ROAD RUMBLE — THE DEALERSHIP
 * ============================================================================
 * Drive into the showroom on the east side of the map and the shop opens. You can buy cars, repaint them and choose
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
 *   Where the showroom door is, and where you reappear .............. world.js, WORLD.dealership (section W1)
 *   Car stats shown in the shop (speed, handling, armour) ........... vehicles.js
 *
 * SAVING
 *   What you own is saved in your browser AND in the database, under  road-rumble/garage/<your user id>.
 *   Only you can read or write it (see database.rules.json: publish the new rules or online saving is refused;
 *   the game still works and keeps your garage in this browser).
 *
 * LOADED: after world.js, before licence.js and game.js. Only data and functions are defined here; nothing touches
 * the 3D scene or the page until the player enters the world.
 *
 * SECTIONS
 *   D1  The catalogue (data)
 *   D2  The garage: what the player owns
 *   D3  The showroom: the spinning 3D car
 *   D4  The shop screen
 *   D5  The dealership building (3D)
 */

// ============================================================================
// D1 · THE CATALOGUE (data)
// ============================================================================
// Everyone starts with this much money. (Temporary: it changes once the cafe job exists. The database rules cap a
// new player's money at this number, so change it in database.rules.json too.)
const STARTING_MONEY = 100000;

// What the shop sells. `id` is a vehicle from vehicles.js; `title` is the big word behind the car; `blurb` is the line under it;
// `price` 0 = you start with it.
// (The special abilities of the roadster and the tank are NOT sold here: they come later, from the repair shop.)
const SHOP_CARS = Object.freeze([
  { id: 'car', title: 'RUMBLE', price: 0, blurb: 'Balanced and easy to drive. The one you start with.' },
  { id: 'roadster', title: 'ROADSTER', price: 45000, blurb: 'Low, light and quick on its feet.' },
  { id: 'tank', title: 'TANK', price: 85000, blurb: 'Slow, wide and heavy. Nothing on the road pushes it around.' },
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
let garage = null, garageUid = '', garageDirty = false, garageNote = '', garageSyncSeq = 0, garagePushing = false, garagePushAgain = false;

function cleanGarage(raw) { // whatever was saved or downloaded, turned into a garage that is safe to use
  const clean = { money: STARTING_MONEY, equipped: 'car', owned: {} };
  if (raw && typeof raw === 'object') {
    if (Number.isFinite(raw.money)) clean.money = Math.max(0, Math.floor(raw.money));
    for (const item of SHOP_CARS) { const entry = raw.owned?.[item.id]; if (entry) clean.owned[item.id] = { colour: HEX_COLOUR.test(entry.colour) ? entry.colour.toLowerCase() : stockPaint(item.id) }; }
    if (typeof raw.equipped === 'string' && clean.owned[raw.equipped]) clean.equipped = raw.equipped;
  }
  if (!clean.owned.car) clean.owned.car = { colour: stockPaint('car') };
  if (!clean.owned[clean.equipped]) clean.equipped = 'car';
  return clean;
}
const garageEquipped = () => (garage ? garage.equipped : 'car');
const garagePaintFor = id => garage?.owned?.[id]?.colour || '';   // the player's colour for a car they own ('' = factory colour)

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
function garageChanged() { setMoney(garage.money); applyGarageToWorldCar(); if (dealershipOpen()) shopRender(false); }

async function garageSync() { // the database has the final word, unless this browser has changes it has not uploaded yet
  const seq = ++garageSyncSeq;
  try {
    const auth = await ensureAuth(); if (seq !== garageSyncSeq) return;
    if (garageUid !== auth.uid) { garageUid = auth.uid; const cached = readGarageCache(auth.uid); if (cached) { garage = cached.garage; garageDirty = cached.dirty; } }
    const response = await fetch(rankedUrl(`garage/${auth.uid}`, auth.idToken)), body = await response.json().catch(() => null); if (seq !== garageSyncSeq) return;
    if (!response.ok) { garageNote = isDenied(response, body) ? 'denied' : 'offline'; shopNoteRefresh(); return; }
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
      const response = await fetch(rankedUrl(`garage/${auth.uid}`, auth.idToken), { method: 'PUT', headers: JSON_HEADERS, body: snapshot });
      const body = await response.json().catch(() => null);
      if (!response.ok) { garageNote = isDenied(response, body) ? 'denied' : 'offline'; break; }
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
  const box = new THREE.Box3().setFromObject(car), size = box.getSize(new THREE.Vector3());
  const scale = Math.min(1.1, 6.0 / Math.max(size.x, size.z)); slot.scale.setScalar(scale);   // long cars (the tank, with its cannon) are shrunk so every car shows at a similar size
  return { slot, car, bodyMaterials: [...bodyMaterials], colour: new THREE.Color(colour), length: Math.max(size.x, size.z) * scale };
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
function showroomDispose(entry) { entry.slot.parent?.remove(entry.slot); entry.slot.traverse(part => { part.geometry?.dispose?.(); part.material?.dispose?.(); }); }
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
  shopMarkSwatch(colour); shopShowMoney(animateMoney); shopNoteRefresh();
}
function shopStep(direction) { // arrows: show the next / previous car
  const next = (shopIndex + direction + SHOP_CARS.length) % SHOP_CARS.length; if (next === shopIndex) return;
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
}
function closeDealership() {
  if (!shopOpen) return; shopOpen = false; cancelAnimationFrame(shopRaf); cancelAnimationFrame(shopMoneyRaf);
  const root = dlEl('dealership'); root.classList.remove('is-open'); root.classList.add('hidden');
  releaseControls();
  if (worldMode) placePlayerCar(dealershipExitPose());                   // outside the door, facing away from the building, in the car you equipped
}

// ============================================================================
// D5 · THE DEALERSHIP BUILDING (3D)
// ============================================================================
// Replaces the plain placeholder block. Dark-blue walls, silver trim, big glass, a drive-in showroom bay, a tower sign
// and a car turning on the roof. The walls are exactly the solid parts the car collides with (world.js, dealershipGeometry).
let dealershipRoofCar = null;
function animateDealership(dt) { if (dealershipRoofCar) dealershipRoofCar.rotation.y += dt * .5; }

function dlTextTexture(width, height, draw) { // paints a small canvas and turns it into a texture
  const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height; draw(canvas.getContext('2d'), width, height);
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = 4; return texture;
}
function buildDealershipBuilding(group, block, geo) {
  const r = geo.rect, bay = geo.bay, h = block.height, navy = block.color, trim = '#c8ced8', cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2, gz = (bay.z0 + bay.z1) / 2;
  const glass = new THREE.MeshStandardMaterial({ color: '#7fb4e6', roughness: .08, metalness: .5, emissive: '#2a5a96', emissiveIntensity: .55 });
  const lamp = new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#fff6d8', emissiveIntensity: 1.4 });
  // the walls (the same three pieces as the collision boxes), a silver band round each, and a band of glass
  for (const s of geo.solids) {
    const w = s.x1 - s.x0, d = s.z1 - s.z0, mx = (s.x0 + s.x1) / 2, mz = (s.z0 + s.z1) / 2;
    worldBox(group, [w, h, d], navy, [mx, h / 2, mz]);
    worldBox(group, [w + .5, .35, d + .5], trim, [mx, h * .36, mz], { metalness: .6, roughness: .3, cast: false });
    worldBox(group, [w + .5, .35, d + .5], trim, [mx, h - .6, mz], { metalness: .6, roughness: .3, cast: false });
    const band = new THREE.Mesh(new THREE.BoxGeometry(w + .3, 4.2, d + .3), glass); band.position.set(mx, 2.9, mz); band.receiveShadow = true; group.add(band);
  }
  worldBox(group, [r.x1 - r.x0 + 1.2, 1.2, r.z1 - r.z0 + 1.2], block.roof, [cx, h + .6, cz]);                                 // the roof (it also covers the bay)
  // the doorway: a beam over the opening, a yellow canopy, and the showroom's polished floor, lights and back wall
  const beamTop = 6.6; worldBox(group, [.9, h - beamTop, bay.z1 - bay.z0], navy, [r.x0 + .45, beamTop + (h - beamTop) / 2, gz]);
  worldBox(group, [1.4, .7, bay.z1 - bay.z0 + 2.4], '#ffd64c', [r.x0 - .55, beamTop - .2, gz], { metalness: .2, roughness: .4 });
  worldBox(group, [bay.x1 - bay.x0, .06, bay.z1 - bay.z0], '#d9dee4', [(bay.x0 + bay.x1) / 2, .03, gz], { metalness: .25, roughness: .2, cast: false });
  const lining = [[.1, h - .2, bay.z1 - bay.z0, bay.x1 - .05, gz], [bay.x1 - bay.x0, h - .2, .1, (bay.x0 + bay.x1) / 2, bay.z0 + .05], [bay.x1 - bay.x0, h - .2, .1, (bay.x0 + bay.x1) / 2, bay.z1 - .05]];
  for (const [w, hh, dd, x, z] of lining) worldBox(group, [w, hh, dd], '#e9edf2', [x, hh / 2, z], { cast: false, roughness: .5 });      // bright walls inside the showroom
  for (const dz of [-3.2, 3.2]) worldBox(group, [bay.x1 - bay.x0 - 2, .08, .5], '#ffd64c', [(bay.x0 + bay.x1) / 2, .08, gz + dz], { cast: false });
  for (let x = bay.x0 + 2.5; x < bay.x1; x += 3.5) { const light = new THREE.Mesh(new THREE.BoxGeometry(.6, .12, bay.z1 - bay.z0 - 3), lamp); light.position.set(x, h - .08, gz); group.add(light); }
  const board = new THREE.Mesh(new THREE.PlaneGeometry(bay.z1 - bay.z0 - 1.4, 2.6), new THREE.MeshBasicMaterial({ map: dlTextTexture(512, 128, (ctx, w, hh) => {
    ctx.fillStyle = '#10151f'; ctx.fillRect(0, 0, w, hh); ctx.strokeStyle = '#ffd64c'; ctx.lineWidth = 8; ctx.strokeRect(6, 6, w - 12, hh - 12);
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = '800 54px Arial'; ctx.fillText('SHOWROOM', w / 2, 48); ctx.fillStyle = '#ffd64c'; ctx.font = '700 30px Arial'; ctx.fillText('KEEP DRIVING IN', w / 2, 94); }) }));
  board.rotation.y = -Math.PI / 2; board.position.set(bay.x1 - .08, 4.3, gz); group.add(board);
  // a tower sign on the roof, with the name running down it
  const tower = new THREE.MeshStandardMaterial({ map: dlTextTexture(128, 640, (ctx, w, hh) => {
    ctx.fillStyle = '#10151f'; ctx.fillRect(0, 0, w, hh); ctx.strokeStyle = '#ffd64c'; ctx.lineWidth = 8; ctx.strokeRect(5, 5, w - 10, hh - 10);
    ctx.fillStyle = '#ffffff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = '800 56px Arial'; [...'DEALERSHIP'].forEach((ch, i) => ctx.fillText(ch, w / 2, 40 + i * 56)); }), emissive: '#ffffff', emissiveIntensity: .12 });
  const plain = new THREE.MeshStandardMaterial({ color: '#10151f', roughness: .6 });
  const pylon = new THREE.Mesh(new THREE.BoxGeometry(1.6, 15, 4.2), [tower, tower, plain, plain, plain, plain]); pylon.position.set(r.x0 + 2.4, h + 1.2 + 7.5, bay.z0 - 8); pylon.castShadow = true; group.add(pylon);
  // a car turning on a platform on the roof (the only thing here that moves)
  const platform = new THREE.Mesh(new THREE.CylinderGeometry(4.6, 4.8, .7, 40), new THREE.MeshStandardMaterial({ color: '#e8ecf2', metalness: .4, roughness: .35 })); platform.position.set(r.x0 + 14, h + 1.55, gz + 6); platform.castShadow = true; group.add(platform);
  dealershipRoofCar = new THREE.Group(); const display = makeVehicleModel(vehicleById('roadster'), 'p1', '', '#d62f2f'); display.scale.setScalar(1.35); dealershipRoofCar.add(display);
  dealershipRoofCar.position.copy(platform.position).y += .35; group.add(dealershipRoofCar);
  const sign = makeSign(block.label, 'DRIVE IN'), width = 26; sign.scale.set(width, width * 168 / 512, 1); sign.position.set(cx + 8, h + 8, cz); group.add(sign);
}
