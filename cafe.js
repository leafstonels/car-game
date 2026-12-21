/* ROAD RUMBLE: Hidden Gems cafe, delivery job and map. Loaded BEFORE world.js (only declares things used later). */
const CAFE_WINDOW = { x: 302, z: 73, r: 5.5 };
const CAFE_LEVELS = [ // time = road distance / your top speed x slack + spare seconds; pay and penalty scale with mult
  { name: 'EASY', slack: 3, spare: 20, mult: .6 }, { name: 'NORMAL', slack: 1.8, spare: 8, mult: 1.6 }, { name: 'HARD', slack: 1.25, spare: 3, mult: 3 }];
const CAFE_PLACES = [['Arena road', 193, 24], ['East road', 413, 26], ['Repair Flow corner', 152, 112], ['West avenue', 152, 268], ['Dealership street', 420, 235], ['East avenue', 322, 205], ['South street', 46, 235], ['Arena front', 46, 111]];
const CAFE_ORDERS = ['2 iced lattes + cinnamon roll', 'Flat white + banana bread', '3 cappuccinos', 'Matcha latte + croissant', 'Mocha + 4 cookies'];
const CAFE_TABLES = [[266, 49], [283, 49], [321, 49], [338, 49], [265, 12], [341, 12]];
const CAFE_CARS = [214, 235, 371, 392].flatMap((x, c) => [0, 1, 2, 3, 4, 5, 6, 7, 8].map(i => ({ x, z: 8 + i * 6.5, full: (i + c) % 3 !== 0, colour: ['#e0b83a', '#4aa36a', '#7a5ac8', '#d9d9d9', '#303a46', '#e07a3a', '#3a7ad9', '#c24d6a'][(i * 3 + c) % 8] })));
function cafeSolids() {
  const b = (x0, x1, z0, z1, kind = 'building') => ({ x0, x1, z0, z1, kind });
  return [b(255, 352, 5, 6), b(255, 256, 6, 20), b(255, 256, 38, 65), b(351, 352, 6, 20), b(351, 352, 38, 65), b(256, 351, 64, 65), b(278, 328, 6, 14),
    b(210, 239, 64, 65), b(368, 396, 64, 65), b(210, 396, 87, 92), ...CAFE_TABLES.map(([x, z]) => b(x - 4, x + 4, z - 1.2, z + 1.2)),
    ...CAFE_CARS.filter(c => c.full).map(c => b(c.x - 2.85, c.x + 2.85, c.z - 1.75, c.z + 1.75, 'parked-car'))];
}
let cafeJob = null, cafeMenu = null, cafeLock = false, cafeMark = null, cafeArrow = null, cafeUi = null;
const cafeOpen = () => !!cafeMenu;

function buildCafe(g) {
  const box = (x0, x1, z0, z1, y, h, c) => worldBox(g, [x1 - x0, h, z1 - z0], c, [(x0 + x1) / 2, y + h / 2, (z0 + z1) / 2], { cast: false });
  const mat = c => new THREE.MeshStandardMaterial({ color: c, roughness: .9, flatShading: true, side: THREE.DoubleSide });
  const mesh = (geo, c, x, y, z) => { const m = new THREE.Mesh(geo, mat(c)); m.position.set(x, y, z); g.add(m); return m; };
  const round = (r, h, c, x, y, z, top = r) => mesh(new THREE.CylinderGeometry(top, r, h, 10), c, x, y, z);
  const bush = (x, z, r) => { round(r * .5, r * .8, '#b5654a', x, r * .4, z, r * .65); round(r, r * 1.3, '#4f8f55', x, r * 1.4, z, r * .2); };
  const wall = '#e9d8be', wood = '#6b4329', walk = '#d9c3a5';
  // ground: sidewalk all round the property, one lane, a garden, the street sidewalk
  box(206, 400, 0, 5, 0, .14, walk); box(206, 210, 5, 74, 0, .14, walk); box(396, 400, 5, 74, 0, .14, walk); box(206, 400, 93, 98, 0, .14, walk);
  for (const [a, c] of [[210, 239], [255, 290], [314, 352], [368, 396]]) box(a, c, 65, 74, 0, .14, walk);
  box(206, 400, 74, 86, 0, .04, '#3a4047'); box(206, 400, 86, 93, 0, .08, '#6fae52');
  for (let x = 214; x < 394; x += 6) { bush(x, 88, .8); round(.7, .6, ['#e88aa0', '#ffd166', '#b497e8'][x % 3], x + 3, .35, 91); }
  for (const x of [225, 262, 302, 342, 380]) { round(.35, 3, '#6b4a2b', x, 1.5, 90); round(2.4, 3, '#5a9e58', x, 4, 90, 1.4); box(x + 6, x + 11, 89, 90.5, .7, .3, wood); }
  // parking bays with customers' cars
  for (const [a, c] of [[210, 239], [368, 396]]) { box(a, c, 5, 64, 0, .03, '#565a60'); box(a, c, 64, 65, 0, .9, '#c9b79c'); }
  for (const car of CAFE_CARS) { for (const e of [-3.25, 3.25]) box(car.x - 3, car.x + 3, car.z + e - .1, car.z + e + .1, .04, .01, '#f4f4f0');
    if (car.full) { const m = makeVehicleModel(vehicleById('car'), 'p1', '', car.colour); m.position.set(car.x, 0, car.z); m.rotation.y = car.x < 300 ? Math.PI / 2 : -Math.PI / 2; g.add(m); } }
  // the cafe: walls with drive-through doorways on both sides, plank floor, glazed front
  box(255, 352, 5, 65, 0, .1, '#a9774f'); for (let z = 8; z < 64; z += 4) box(255, 352, z, z + .12, .11, .01, '#8a5d3c');
  box(255, 352, 5, 6, 0, 8, wall);
  for (const x of [255, 351]) { box(x, x + 1, 6, 20, 0, 8, wall); box(x, x + 1, 38, 65, 0, 8, wall); box(x, x + 1, 20, 38, 7, 1, wood); for (const z of [18, 40]) bush(x < 300 ? 253.5 : 353.5, z, .9); }
  for (const [a, c] of [[255, 292], [312, 352]]) { box(a, c, 64, 65, 0, 1.6, '#b86b4b'); for (let x = a; x <= c; x += (c - a) / 4) box(x - .25, x + .25, 64, 65, 1.6, 6, wood); box(a, c, 64, 65, 7.4, .6, wood); }
  box(292, 312, 63, 65, 0, 1.8, wood); box(292, 312, 64, 65, 5, 3, wall); box(291, 313, 63, 67.5, 5, .4, '#2f5d50');
  box(278, 328, 10, 14, 0, 2.4, wood); box(277, 329, 9.5, 14.5, 2.4, .3, '#e8dccb'); box(283, 289, 10.5, 13, 2.7, 1.5, '#b9bec6');
  for (const y of [3.6, 5.6]) { box(276, 330, 6, 7.4, y, .3, wood); for (let x = 279; x < 329; x += 5) round(.55, 1.2, ['#d99a5b', '#7a9e7e', '#c96f63'][x % 3], x, y + .9, 6.7); }
  for (const [x, z] of CAFE_TABLES) { box(x - 5, x + 5, z - 4, z + 4, .12, .04, '#c4785a'); round(.3, 1.6, wood, x, .9, z); round(2.2, .25, '#f3e9d2', x, 1.8, z);
    for (const s of [-1, 1]) { box(x + s * 3 - .9, x + s * 3 + .9, z - .9, z + .9, .9, .35, '#2f5d50'); box(x + s * 3.9 - .2, x + s * 3.9 + .2, z - .9, z + .9, 1.2, 1.7, '#2f5d50'); } }
  for (const [x, z] of [[259, 9], [348, 9], [259, 60], [348, 60]]) bush(x, z, 1.6);
  for (const z of [17, 43, 56]) { box(256, 351, z, z + .08, 7.4, .08, '#3b2a20'); for (let x = 260; x < 350; x += 7) box(x, x + .5, z - .2, z + .3, 6.8, .6, '#ffd98a').material.emissive.set('#ffb545'); }
  // pitched tile roof with gable ends (casts no shadow, so the inside stays bright)
  const tilt = Math.atan2(12, 30), slope = Math.hypot(30, 12) + 2;
  for (const s of [1, -1]) { const roof = mesh(new THREE.BoxGeometry(101, .7, slope), '#b4513a', 303.5, 14, 35 + s * 15); roof.rotation.x = s * tilt;
    for (let i = -15; i <= 15; i += 5) { const rib = new THREE.Mesh(new THREE.BoxGeometry(101, .3, .5), mat('#8f3c2b')); rib.position.set(0, .45, i); roof.add(rib); } }
  box(253, 354, 34.3, 35.7, 19.9, .8, wood); box(322, 328, 16, 22, 13, 8, '#a5553f');
  const gable = new THREE.Shape(); gable.moveTo(-30, 0); gable.lineTo(30, 0); gable.lineTo(0, 12);
  for (const x of [255.5, 351.5]) mesh(new THREE.ShapeGeometry(gable), wall, x, 8, 35).rotation.y = Math.PI / 2;
  // takeout pointers: orange chevrons, a stop line and a bouncing arrow at the window
  const chevron = (x, z, turn) => { const v = new THREE.Group(); v.position.set(x, .2, z); v.rotation.y = turn;
    for (const s of [-1, 1]) { const bar = new THREE.Mesh(new THREE.BoxGeometry(.7, .05, 3.2), new THREE.MeshBasicMaterial({ color: '#ff8a1f' })); bar.position.x = s * 1.1; bar.rotation.y = -s * .75; v.add(bar); } g.add(v); };
  for (const x of [262, 272, 282]) { chevron(x, 80, Math.PI / 2); chevron(604 - x, 80, -Math.PI / 2); }
  for (const z of [78, 72.5]) chevron(302, z, Math.PI);
  for (let x = 293; x < 311; x += 3) box(x, x + 1.8, 67.8, 68.4, .16, .02, '#f4f4f0');
  cafeArrow = mesh(new THREE.ConeGeometry(1.2, 2.2, 4), '#ffb347', 302, 5.5, 71); cafeArrow.rotation.x = Math.PI; cafeArrow.material.emissive.set('#ff8a1f');
  const sign = makeSign('HIDDEN GEMS', 'CAFE · TAKEOUT'); sign.scale.set(20, 6.6, 1); sign.position.set(302, 12, 70); g.add(sign);
  cafeMark = new THREE.Group(); const gold = new THREE.MeshBasicMaterial({ color: '#ffd23f', transparent: true, opacity: .45, side: THREE.DoubleSide, depthWrite: false });
  const ring = new THREE.Mesh(new THREE.CylinderGeometry(6, 6, 2.5, 32, 1, true), gold), disc = new THREE.Mesh(new THREE.CircleGeometry(6, 32), gold); ring.position.y = 1.25; disc.rotation.x = -Math.PI / 2; disc.position.y = .2; cafeMark.add(ring, disc); cafeMark.visible = false; g.add(cafeMark);
}

function cafeHud() {
  if (cafeUi) return cafeUi;
  const style = document.createElement('style'); style.textContent = `.cf-map,.cf-job{position:absolute;z-index:3;display:none;border:2px solid #10151f;background:#10151fe6;color:#fff3df}.world-mode .cf-map{display:block;left:16px;bottom:16px;width:180px!important;height:auto!important;border-radius:10px;cursor:pointer}.world-mode .cf-map.big{width:min(90%,640px)!important}@media(max-width:620px){.world-mode .cf-map:not(.big){width:120px!important}}.world-mode .cf-job{display:block;left:50%;top:76px;transform:translateX(-50%);padding:8px 16px;border-radius:99px;font-weight:800;white-space:nowrap}.world-mode .cf-job:empty{display:none}.world-mode .world-hint{bottom:146px}.world-mode .world-abilities{bottom:186px}
.cf-menu{position:fixed;inset:0;z-index:50;display:grid;place-content:center;gap:12px;padding:20px;background:#2b1b12f2;color:#fff3df;font-family:'Instrument Sans',sans-serif;text-align:center}.cf-menu h2{margin:0;font:2.4rem Anton,sans-serif}.cf-menu button{padding:12px 22px;border:2px solid #e8b56a;border-radius:12px;background:#4a2f1f;color:inherit;font:700 1rem inherit;cursor:pointer}`;
  document.head.append(style);
  const host = worldEl('world-hint').parentNode, map = document.createElement('canvas'), job = document.createElement('div');
  map.className = 'cf-map'; map.width = WORLD.width * 2; map.height = WORLD.depth * 2; job.className = 'cf-job'; host.append(map, job);
  map.onclick = () => map.classList.toggle('big');
  addEventListener('keydown', e => { if (e.target.tagName === 'INPUT') return; if (cafeMenu) { if (e.key === 'Escape') cafeClose(); if ('123'.includes(e.key)) cafeMenu.querySelectorAll('button')[e.key - 1]?.click(); } else if (e.code === 'KeyM' && worldMode) map.classList.toggle('big'); });
  return cafeUi = { map, job, note: '', until: 0 };
}
function cafeClose() { cafeMenu?.remove(); cafeMenu = null; }
function cafePay(amount) {
  if (typeof garage !== 'undefined' && garage) { garage.money = Math.min(MONEY_CAP, Math.max(0, garage.money + amount)); garageCommit(); } else setMoney(worldMoney + amount);
}
function openCafe(car) {
  const [place, x, z] = CAFE_PLACES[Math.random() * CAFE_PLACES.length | 0], order = CAFE_ORDERS[Math.random() * CAFE_ORDERS.length | 0];
  const dist = Math.abs(x - car.x) + Math.abs(z - car.z), speed = vehicleById(car.vehicle || garageEquippedId?.()).topSpeed;
  car.speed = 0; cafeMenu = document.createElement('div'); cafeMenu.className = 'cf-menu';
  cafeMenu.innerHTML = `<h2>TAKEOUT ORDER</h2><div>${order}<br>Deliver to <b>${place}</b></div>`;
  for (const level of CAFE_LEVELS) {
    const secs = Math.round(dist / speed * level.slack + level.spare), pay = Math.round((400 + dist * 4) * level.mult / 50) * 50, fine = Math.round(pay * .3 / 50) * 50;
    const button = document.createElement('button'); button.textContent = `${level.name} · ${secs}s · earn ${formatMoney(pay)} · fail −${formatMoney(fine)}`;
    button.onclick = () => { cafeJob = { place, x, z, pay, fine, end: Date.now() + secs * 1000 }; cafeClose(); }; cafeMenu.append(button);
  }
  const no = document.createElement('button'); no.textContent = 'Not now (Esc)'; no.onclick = cafeClose; cafeMenu.append(no); document.body.append(cafeMenu);
}
function cafeFrame(car) {
  const hud = cafeHud(), now = Date.now(), atWindow = Math.hypot(car.x - CAFE_WINDOW.x, car.z - CAFE_WINDOW.z) < CAFE_WINDOW.r;
  if (cafeJob) {
    const far = Math.hypot(car.x - cafeJob.x, car.z - cafeJob.z), left = Math.ceil((cafeJob.end - now) / 1000);
    if (left <= 0 || far < 6) { const won = left > 0; cafePay(won ? cafeJob.pay : -cafeJob.fine); hud.note = won ? `DELIVERED +${formatMoney(cafeJob.pay)}` : `TOO LATE −${formatMoney(cafeJob.fine)}`; hud.until = now + 4000; cafeJob = null; }
    else hud.job.textContent = `☕ ${cafeJob.place} · ${Math.round(far)} m · ${left}s`;
  }
  if (!cafeJob) hud.job.textContent = now < hud.until ? hud.note : '';
  cafeArrow.visible = !cafeJob; cafeArrow.position.y = 5.5 + Math.sin(now / 200) * .5;
  cafeMark.visible = !!cafeJob; if (cafeJob) cafeMark.position.set(cafeJob.x, 0, cafeJob.z);
  const c = hud.map.getContext('2d'); c.setTransform(2, 0, 0, 2, 0, 0); c.fillStyle = '#4c7a42'; c.fillRect(0, 0, WORLD.width, WORLD.depth);
  c.textAlign = 'center'; c.font = 'bold 18px sans-serif';
  for (const r of WORLD.roads) { c.fillStyle = '#3a4047'; c.fillRect(r.x, r.z, r.w, r.d); }
  for (const b of WORLD.blocks) { c.fillStyle = b.color || '#777d85'; c.fillRect(b.x, b.z, b.w, b.d); c.fillStyle = '#fff'; c.fillText(b.id === 'gems' ? 'CAFE' : b.label, b.x + b.w / 2, b.z + b.d / 2); }
  const dot = (x, z, colour) => { c.fillStyle = colour; c.beginPath(); c.arc(x, z, 6, 0, 7); c.fill(); };
  dot(CAFE_WINDOW.x, CAFE_WINDOW.z, '#ff9d42'); if (cafeJob) dot(cafeJob.x, cafeJob.z, '#ffd23f');
  c.translate(car.x, car.z); c.rotate(-car.angle); c.fillStyle = '#4fd1ff'; c.beginPath(); c.moveTo(0, 10); c.lineTo(-7, -7); c.lineTo(7, -7); c.fill();
  if (!atWindow) cafeLock = false; else if (!cafeLock && !cafeJob && !(typeof licenceOverlayOpen === 'function' && licenceOverlayOpen())) { cafeLock = true; openCafe(car); }
}
