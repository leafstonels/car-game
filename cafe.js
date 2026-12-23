/* ROAD RUMBLE: Hidden Gems cafe, delivery job and map. Loaded BEFORE world.js (only declares things used later). */
const CAFE_WINDOW = { x: 302, z: 73, r: 5.5 };
const CAFE_LEVELS = [ // time = road distance / your top speed x slack + spare seconds; pay and penalty scale with mult
  { name: 'EASY', slack: 3, spare: 20, mult: .6 }, { name: 'NORMAL', slack: 1.8, spare: 8, mult: 1.6 }, { name: 'HARD', slack: 1.25, spare: 3, mult: 3 }];
const CAFE_PLACES = [['Arena road', 193, 24], ['East road', 413, 26], ['Repair Flow corner', 152, 112], ['West avenue', 152, 268], ['Dealership street', 420, 235], ['East avenue', 322, 205], ['South street', 46, 235], ['Arena front', 46, 111]];
const CAFE_ORDERS = ['2 iced lattes + cinnamon roll', 'Flat white + banana bread', '3 cappuccinos', 'Matcha latte + croissant', 'Mocha + 4 cookies'];
const CAFE_TABLES = [[266, 49], [283, 49], [321, 49], [338, 49], [265, 12], [341, 12]];
const CAFE_CARS = [214, 235, 371, 392].flatMap((x, c) => [0, 1, 2, 3, 4, 5, 6, 7, 8].filter(i => !((x === 235 || x === 371) && (i === 3 || i === 4))).map(i => ({ x, z: 8 + i * 6.5, full: (i + c) % 3 !== 0, colour: ['#e0b83a', '#4aa36a', '#7a5ac8', '#d9d9d9', '#303a46', '#e07a3a', '#3a7ad9', '#c24d6a'][(i * 3 + c) % 8] })));
const CAFE_FENCES = [[210, 239, 64, 65], [368, 396, 64, 65]];
const CAFE_CURBS = [[217, 389, 92, 93], [209, 210, 5, 74], [396, 397, 5, 74], [209, 397, 4, 5]];   // straight kerbs: the front (garden), the two sides, the back (all end exactly on each other's corners)
const CAFE_BEND = [[206, 1], [400, -1]].map(([edge, dir]) => Array.from({ length: 13 }, (_, i) => { const t = i / 12, u = 3.5 + 7.5 * t * t; return [edge + dir * u, 86 + 6.5 * t * (2 - t)]; }));   // the curved kerb at each end of the garden (outer edge x 206 / 400): points along its centre line
function cafeSolids() {
  const b = (x0, x1, z0, z1, kind = 'building') => ({ x0, x1, z0, z1, kind });
  return [b(255, 352, 5, 6), b(255, 256, 6, 20), b(255, 256, 38, 64), b(351, 352, 6, 20), b(351, 352, 38, 64), b(256, 351, 64, 65), b(278, 328, 6, 14),
    ...CAFE_FENCES.map(f => b(...f)), ...CAFE_CURBS.map(f => b(...f, 'curb')), ...CAFE_BEND.flatMap(pts => pts.slice(1).map((q, i) => { const p = pts[i]; return b(Math.min(p[0], q[0]) - .5, Math.max(p[0], q[0]) + .5, Math.min(p[1], q[1]) - .5, Math.max(p[1], q[1]) + .5, 'curb'); })), b(217, 389, 87, 92), b(290, 314, 57, 64), ...CAFE_TABLES.map(([x, z]) => b(x - 4, x + 4, z - 1.2, z + 1.2)),
    ...CAFE_PATIO.map(x => b(x - 2.6, x + 2.6, 68, 71)),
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
  const wall = '#e9d8be', wood = '#6b4329', walk = '#d9c3a5', city = '#cfd1d4';
  // ground: sidewalk all round the property, one lane, a garden, the street sidewalk
  box(206, 400, 0, 5, 0, .14, city); box(206, 210, 5, 74, 0, .14, city); box(396, 400, 5, 74, 0, .14, city); box(217, 389, 93, 98, 0, .14, city);
  for (const [a, c, d, e] of CAFE_CURBS) box(a, c, d, e, 0, .5, '#e4e0d4');
  for (const [a, c] of [[210, 239], [255, 290], [314, 352], [368, 396]]) box(a, c, 65, 74, 0, .14, walk);
  box(206, 400, 74, 86, 0, .04, '#3a4047'); box(208, 398, 86, 93, 0, .08, '#6fae52');
  for (let x = 220; x < 381; x += 6) { bush(x, 88, .8); for (const d of [-.7, 0, .7]) { round(.06, .7, '#3f7a3a', x + 3 + d, .4, 91); round(.28, .2, ['#e88aa0', '#f4f4f0', '#b497e8'][x % 3], x + 3 + d, .82, 91); } }
  for (const x of [225, 262, 342, 374]) { round(.35, 3, '#6b4a2b', x, 1.5, 90); round(2.4, 3, '#5a9e58', x, 4, 90, 1.4); box(x + 6, x + 10, 89.4, 90.6, .46, .18, '#8a5a2b'); box(x + 6, x + 10, 89.43, 89.57, .65, .7, '#8a5a2b'); for (const l of [x + 6.3, x + 9.7]) box(l - .07, l + .07, 89.45, 90.55, 0, .5, '#2a2e34'); }
  // parking bays with customers' cars
  for (const [a, c] of [[210, 239], [368, 396]]) { box(a, c, 5, 64, 0, .03, '#565a60'); }
  for (const [a, c, d, e] of CAFE_FENCES) { box(a, c, d - .3, e + .3, 0, 1, '#3f7a3a'); for (let x = a + .8; x < c; x += 1.5) round(1, 1.1, x % 3 < 1.5 ? '#4f8f55' : '#5a9e58', x, 1.5, 64.5, .35); }
  for (const [edge, dir] of [[206, 1], [400, -1]]) { const at = (u, z) => [edge + dir * u, z], shape = new THREE.Shape();
    shape.moveTo(...at(0, 86)); shape.lineTo(...at(3.5, 86)); shape.quadraticCurveTo(...at(3.5, 92.5), ...at(11, 92.5)); shape.lineTo(...at(11, 98)); shape.lineTo(...at(0, 98));
    mesh(new THREE.ExtrudeGeometry(shape, { depth: .14, bevelEnabled: false }), city, 0, .14, 0).rotation.x = Math.PI / 2;
    const bend = new THREE.QuadraticBezierCurve(new THREE.Vector2(...at(3.5, 86)), new THREE.Vector2(...at(3.5, 92.5)), new THREE.Vector2(...at(11, 92.5)));
    const pts = bend.getPoints(10); for (let i = 0; i < 10; i++) { const p = pts[i], q = pts[i + 1], kerb = worldBox(g, [p.distanceTo(q) + .2, .5, 1], '#e4e0d4', [(p.x + q.x) / 2, .25, (p.y + q.y) / 2], { cast: false }); kerb.rotation.y = -Math.atan2(q.y - p.y, q.x - p.x); } }
  for (const car of CAFE_CARS) { for (const e of [-3.25, 3.25]) box(car.x - 3, car.x + 3, car.z + e - .1, car.z + e + .1, .04, .01, '#f4f4f0');
    if (car.full) { const m = makeVehicleModel(vehicleById('car'), 'p1', '', car.colour); m.position.set(car.x, 0, car.z); m.rotation.y = car.x < 300 ? Math.PI / 2 : -Math.PI / 2; g.add(m); } }
  // the cafe: walls with drive-through doorways on both sides, plank floor, glazed front
  box(254.5, 352.5, 5.5, 64.5, 0, .1, '#a9774f'); for (let z = 8; z < 64; z += 4) box(256, 351, z, z + .12, .1, .01, '#8a5d3c');
  box(255, 352, 5, 6, 0, 8, wall);
  for (const x of [255, 351]) { box(x, x + 1, 6, 20, 0, 8, wall); box(x, x + 1, 38, 64, 0, 8, wall); box(x, x + 1, 20, 38, 7, 1, wood); for (const z of [18, 40]) bush(x < 300 ? 253.5 : 353.5, z, .9); }
  for (const [a, c] of [[255, 292], [312, 352]]) { box(a, c, 64, 65, 0, 1.6, '#b86b4b'); for (let x = a; x <= c; x += (c - a) / 4) box(x - .25, x + .25, 64.05, 64.95, 1.6, 5.8, wood); box(a, c, 64, 65, 7.4, .6, wood); }
  box(292, 312, 63, 65, 0, 1.8, wood); box(292, 312, 64, 65, 5, 3, wall); box(291, 313, 63, 67.5, 5, .4, '#2f5d50');
  box(278, 328, 10, 14, 0, 2.4, wood); box(277, 329, 9.5, 14.5, 2.4, .3, '#e8dccb'); box(283, 289, 10.5, 13, 2.7, 1.5, '#b9bec6');
  for (const y of [3.6, 5.6]) { box(276, 330, 6, 7.4, y, .3, wood); for (let x = 279; x < 329; x += 5) round(.55, 1.2, ['#d99a5b', '#7a9e7e', '#c96f63'][x % 3], x, y + .9, 6.7); }
  for (const [x, z] of CAFE_TABLES) { box(x - 5, x + 5, z - 4, z + 4, .12, .04, '#c4785a'); round(.3, 1.6, wood, x, .9, z); round(2.2, .25, '#f3e9d2', x, 1.8, z);
    for (const s of [-1, 1]) { box(x + s * 3 - .9, x + s * 3 + .9, z - .9, z + .9, .9, .35, '#2f5d50'); for (const u of [-.7, .7]) for (const v of [-.7, .7]) box(x + s * 3 + u - .12, x + s * 3 + u + .12, z + v - .12, z + v + .12, .1, .8, wood); box(x + s * 3.9 - .2, x + s * 3.9 + .2, z - .9, z + .9, 1.2, 1.7, '#2f5d50'); } }
  for (const [x, z] of [[259, 9], [348, 9], [259, 60], [348, 60]]) bush(x, z, 1.6);
  for (let z = 9; z <= 62; z += 6.5) { const y = 8 + 12 * (1 - Math.abs(z - 35) / 30) - 1.3; box(256, 351, z, z + .08, y + .6, .08, '#3b2a20'); for (let x = 260; x < 350; x += 7) box(x, x + .5, z - .2, z + .3, y, .6, '#ffd98a').material.emissive.set('#ffb545'); }
  box(290, 314, 57, 60, 0, 2.2, wood); box(289.5, 314.5, 56.6, 60.4, 2.2, .25, '#e8dccb');
  box(295, 297, 57.5, 59, 2.45, .9, '#2a2e34'); for (const x of [303, 305, 307]) round(.4, .7, '#f3e9d2', x, 2.8, 58.5);
  for (const x of [290, 311]) { box(x, x + 3, 60.4, 63.8, 0, 2.2, '#b9bec6'); box(x, x + 3, 60.4, 63.8, 2.2, .15, '#2a2e34'); }
  box(290.7, 292.3, 61, 63, 2.35, 1.5, '#c96f63'); for (const z of [61.3, 62.9]) round(.6, .3, '#777d85', 312.5, 2.5, z);
  // pitched tile roof with gable ends (casts no shadow, so the inside stays bright)
  const tilt = Math.atan2(12, 30), slope = Math.hypot(30, 12) + 2;
  for (const s of [1, -1]) { const roof = mesh(new THREE.BoxGeometry(101, .7, slope), '#b4513a', 303.5, 14, 35 + s * 15); roof.rotation.x = s * tilt;
    for (let i = -15; i <= 15; i += 5) { const rib = new THREE.Mesh(new THREE.BoxGeometry(101, .3, .5), mat('#8f3c2b')); rib.position.set(0, .45, i); roof.add(rib); } }
  box(253, 354, 34.3, 35.7, 19.9, .8, wood);
  const gable = new THREE.Shape(); gable.moveTo(-30, 0); gable.lineTo(30, 0); gable.lineTo(0, 12);
  for (const x of [255.5, 351.5]) mesh(new THREE.ShapeGeometry(gable), wall, x, 8, 35).rotation.y = Math.PI / 2;
  cafeDecor(g);
  // takeout pointers: orange chevrons, a stop line and a bouncing arrow at the window
  const chevron = (x, z, turn) => { const v = new THREE.Group(); v.position.set(x, .2, z); v.rotation.y = turn;
    for (const s of [-1, 1]) { const bar = new THREE.Mesh(new THREE.BoxGeometry(.7, .05, 3.2), new THREE.MeshBasicMaterial({ color: '#ff8a1f' })); bar.position.x = s * 1.1; bar.rotation.y = -s * .75; v.add(bar); } g.add(v); };
  for (const x of [262, 272, 282]) { chevron(x, 80, Math.PI / 2); chevron(604 - x, 80, -Math.PI / 2); }
  for (const z of [78, 72.5]) chevron(302, z, Math.PI);
  for (let x = 293; x < 311; x += 3) box(x, x + 1.8, 67.8, 68.4, .16, .02, '#f4f4f0');
  cafeArrow = mesh(new THREE.ConeGeometry(1.2, 2.2, 4), '#ffb347', 302, 5.5, 71); cafeArrow.rotation.x = Math.PI; cafeArrow.material.emissive.set('#ff8a1f');
  const art = document.createElement('canvas'); art.width = 640; art.height = 160; const a = art.getContext('2d');
  a.fillStyle = '#2b1b12'; a.fillRect(0, 0, 640, 160); a.strokeStyle = '#ffb62e'; a.lineWidth = 8; a.strokeRect(12, 12, 616, 136); a.fillStyle = '#fff3df'; a.font = '80px Anton, Impact, sans-serif'; a.textAlign = 'center'; a.textBaseline = 'middle'; a.fillText('HIDDEN GEMS', 320, 84);
  box(294, 310, 89.6, 90.4, 2, 4, wood); for (const x of [296, 308]) box(x - .35, x + .35, 89.65, 90.35, 0, 2, '#2a2e34');
  const face = new THREE.Mesh(new THREE.PlaneGeometry(15.6, 3.9), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(art) })); face.position.set(302, 4, 90.42); g.add(face);
  cafeMark = new THREE.Group(); const gold = new THREE.MeshBasicMaterial({ color: '#ffd23f', transparent: true, opacity: .45, side: THREE.DoubleSide, depthWrite: false });
  const ring = new THREE.Mesh(new THREE.CylinderGeometry(6, 6, 2.5, 32, 1, true), gold), disc = new THREE.Mesh(new THREE.CircleGeometry(6, 32), gold); ring.position.y = 1.25; disc.rotation.x = -Math.PI / 2; disc.position.y = .2; cafeMark.add(ring, disc); cafeMark.visible = false; g.add(cafeMark);
}

function cafeHud() {
  if (cafeUi) return cafeUi;
  const style = document.createElement('style'); style.textContent = `.cf-map,.cf-job{position:absolute;z-index:3;display:none;border:2px solid #10151f;background:#10151fe6;color:#fff3df}.world-mode .cf-map{display:block;left:16px;bottom:16px;width:260px!important;height:auto!important;border-radius:10px;cursor:pointer}.world-mode .cf-map.big{width:min(90%,640px)!important}@media(max-width:620px){.world-mode .cf-map:not(.big){width:160px!important}}.world-mode .cf-job{display:block;left:50%;top:76px;transform:translateX(-50%);padding:8px 16px;border-radius:99px;font-weight:800;white-space:nowrap}.world-mode .cf-job:empty{display:none}.world-mode .world-hint{bottom:200px}.world-mode .world-abilities{bottom:240px}
.cf-menu{position:fixed;inset:0;z-index:50;color:#f4efe8;font-family:'Instrument Sans',sans-serif}.cf-menu button{border:2px solid rgba(255,255,255,.14);border-radius:10px;background:rgba(0,0,0,.3);color:inherit;font:inherit;cursor:pointer;padding:9px 20px;transition:transform .15s,border-color .15s,background .2s}.cf-menu button:hover:enabled{border-color:#ffb62e;transform:translateY(-3px)}.cf-menu button:disabled{opacity:.4;cursor:not-allowed}.cf-win{position:absolute;inset:0;box-sizing:border-box;display:flex;flex-direction:column;padding:24px clamp(14px,4vw,56px);background:radial-gradient(ellipse at 50% -10%,#e5483f55,transparent 60%),#0c0b0f}.cf-win.in{animation:cf-fade .35s}.cf-win>b{font:clamp(2rem,6vw,3.6rem) Anton,sans-serif;letter-spacing:.03em;text-transform:uppercase}.cf-menu .cf-x{position:absolute;right:18px;top:18px;color:#e5483f;border-color:#e5483f;padding:6px 14px}.cf-menu nav{display:flex;gap:8px;margin:14px 0}.cf-menu nav button{font:1.15rem Anton,sans-serif;letter-spacing:.08em}.cf-menu nav .on{background:#ffb62e;border-color:#ffb62e;color:#0c0b0f;animation:cf-pop .3s}.cf-grid{flex:1;overflow:auto;display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));align-content:start;gap:18px;padding:18px;border:2px solid rgba(255,255,255,.14);border-radius:12px;background:rgba(0,0,0,.3)}.cf-menu .cf-card{text-align:left;padding:16px;animation:cf-slide .35s backwards}.cf-items{border:1px solid rgba(255,255,255,.14);border-radius:10px;padding:10px;margin:10px 0;min-height:90px}.cf-items p,.cf-row{display:flex;justify-content:space-between;margin:3px 0}.cf-menu em{font-style:normal;color:#ffb62e;font-weight:800}.cf-menu i{font-style:normal;color:#e5483f}.cf-veil{position:fixed;inset:0;display:grid;place-items:center;background:#000b;animation:cf-fade .2s}.cf-pop{position:relative;width:min(92vw,420px);box-sizing:border-box;padding:22px;background:#0c0b0f;border:2px solid #ffb62e;border-radius:14px;text-align:center;animation:cf-pop .25s}.cf-pop .cf-x{right:10px;top:10px}.cf-pop .cf-items,.cf-row{text-align:left}.cf-menu .cf-go{width:100%;margin-top:14px;background:#ffb62e;border-color:#ffb62e;color:#0c0b0f;font-weight:800}@keyframes cf-fade{from{opacity:0}}@keyframes cf-slide{from{opacity:0;transform:translateX(60px)}}@keyframes cf-pop{from{opacity:0;transform:scale(.85)}}`;
  document.head.append(style);
  const host = worldEl('world-hint').parentNode, map = document.createElement('canvas'), job = document.createElement('div');
  map.className = 'cf-map'; map.width = 520; map.height = 340; job.className = 'cf-job'; host.append(map, job);
  map.onclick = () => map.classList.toggle('big');
  addEventListener('keydown', e => { if (e.target.tagName === 'INPUT') return; if (cafeMenu) { if (e.key === 'Escape') { const veil = cafeMenu.querySelector('.cf-veil'); if (veil) veil.remove(); else cafeClose(); } else if (['1', '2', '3'].includes(e.key)) cafeMenu.querySelectorAll('nav button')[e.key - 1]?.click(); } else if (e.code === 'KeyM' && worldMode) map.classList.toggle('big'); });
  return cafeUi = { map, job, note: '', until: 0 };
}
function cafeClose() { cafeMenu?.remove(); cafeMenu = null; }
function cafePay(amount) {
  if (typeof garage !== 'undefined' && garage) { garage.money = Math.min(MONEY_CAP, Math.max(0, garage.money + amount)); garageCommit(); } else setMoney(worldMoney + amount);
}
const CAFE_MENU = ['Mocha', 'Latte', 'Flat white', 'Cappuccino', 'Matcha', 'Cookies', 'Croissant', 'Cinnamon roll', 'Banana bread'];
const cafeMoney = () => (typeof garage !== 'undefined' && garage) ? garage.money : worldMoney;
const cafeBusy = () => !!cafeJob;   // shops stay shut during a delivery
const cafeBoard = {};
function cafeOrder(level, speed, starter) {
  const [place, x, z] = CAFE_PLACES[Math.random() * CAFE_PLACES.length | 0], dist = Math.abs(x - CAFE_WINDOW.x) + Math.abs(z - CAFE_WINDOW.z);
  const items = [...CAFE_MENU].sort(() => Math.random() - .5).slice(0, 1 + Math.random() * 3 | 0).map(n => [n, 1 + Math.random() * 4 | 0]);
  const round50 = v => Math.round(v / 50) * 50, pay = starter ? round50(100 + dist / 2) : round50((400 + dist * 4) * level.mult * (.9 + Math.random() * .2));
  return { no: String(Math.floor(1e11 + Math.random() * 9e11)), place, x, z, items, pay, fine: starter ? 0 : round50(pay * .35), secs: Math.round(dist / speed * level.slack + level.spare) };
}
function openCafe(car) {
  const speed = vehicleById(car.vehicle).topSpeed; car.speed = 0;
  CAFE_LEVELS.forEach((level, i) => cafeBoard[i] = Array.from({ length: 4 + Math.random() * 3 | 0 }, () => cafeOrder(level, speed)));
  const starters = cafeBoard[0].every(o => o.fine > cafeMoney()) ? Array.from({ length: 4 }, () => cafeOrder(CAFE_LEVELS[0], speed, true)) : [];
  cafeMenu = document.createElement('div'); cafeMenu.className = 'cf-menu'; document.body.append(cafeMenu);
  const list = o => o.items.map(([n, q]) => `<p><span>${n}</span><span>x${q}</span></p>`).join('');
  const el = (tag, cls, html, parent, click) => { const e = document.createElement(tag); e.className = cls; e.innerHTML = html; if (click) e.onclick = click; parent.append(e); return e; };
  const show = tab => {
    const first = !cafeMenu.firstChild; cafeMenu.innerHTML = '';
    const win = el('div', first ? 'cf-win in' : 'cf-win', '<b>HIDDEN GEMS</b>', cafeMenu); el('button', 'cf-x', 'X', win, cafeClose);
    const tabs = el('nav', '', '', win); CAFE_LEVELS.forEach((l, i) => el('button', i === tab ? 'on' : '', l.name, tabs, () => show(i)));
    const grid = el('div', 'cf-grid', '', win);
    for (const o of [...(tab === 0 ? starters : []), ...cafeBoard[tab]]) {
      const locked = o.fine > cafeMoney();
      const card = el('button', 'cf-card', `order no : ${o.no}<div class="cf-items">${list(o)}</div><em>${locked ? 'LOCKED · need ' + formatMoney(o.fine) : '+' + formatMoney(o.pay)}</em>`, grid, () => {
        const veil = el('div', 'cf-veil', '', cafeMenu), pop = el('div', 'cf-pop', `order no : ${o.no}<div class="cf-items">${list(o)}</div><div class="cf-row"><i>${o.place}<br>${o.secs}s</i><span><em>REWARD +${formatMoney(o.pay)}</em><br><i>PENALTY −${formatMoney(o.fine)}</i></span></div>`, veil);
        el('button', 'cf-x', 'X', pop, () => veil.remove());
        el('button', 'cf-go', 'ACCEPT', pop, () => { cafeJob = { ...o, end: Date.now() + o.secs * 1000 }; cafeClose(); });
      });
      card.disabled = locked; card.style.animationDelay = grid.childElementCount * 60 + 'ms';
    }
  };
  show(0);
}
let cafeTop = null;
function cafeSnapshot() {   // one real top-down render of the world, reused by the map
  const W = WORLD.width, D = WORLD.depth, cam = new THREE.OrthographicCamera(-W / 2, W / 2, D / 2, -D / 2, 1, 600);
  cam.position.set(W / 2, 300, D / 2); cam.up.set(0, 0, -1); cam.lookAt(W / 2, 0, D / 2);
  const hidden = [cafeMark, cafeArrow, carModels.p1].filter(o => o && o.visible), fog = scene.fog;
  hidden.forEach(o => o.visible = false); scene.fog = null; renderer.render(scene, cam);
  cafeTop = document.createElement('canvas'); cafeTop.width = W * 4; cafeTop.height = D * 4; cafeTop.getContext('2d').drawImage(renderer.domElement, 0, 0, W * 4, D * 4);
  hidden.forEach(o => o.visible = true); scene.fog = fog;
}
const CAFE_CELL = 4;
function cafeRoute(car, job) {   // shortest way along the middle of the roads
  const cols = Math.ceil(WORLD.width / CAFE_CELL), rows = Math.ceil(WORLD.depth / CAFE_CELL);
  const at = i => [(i % cols + .5) * CAFE_CELL, (Math.floor(i / cols) + .5) * CAFE_CELL];
  const road = (x, z) => WORLD.roads.some(r => x >= r.x && x <= r.x + r.w && z >= r.z && z <= r.z + r.d);
  const nearest = (x, z, ok) => { let best = -1, far = Infinity; for (let i = 0; i < cols * rows; i++) if (ok(i)) { const [a, b] = at(i), d = Math.hypot(a - x, b - z); if (d < far) { far = d; best = i; } } return best; };
  const next = i => [i % cols ? i - 1 : -1, i % cols < cols - 1 ? i + 1 : -1, i - cols, i + cols].filter(n => n >= 0 && n < cols * rows);
  if (!job.steps) {
    const open = Array.from({ length: cols * rows }, (_, i) => { const [x, z] = at(i); return [-6, 6].every(dx => [-6, 6].every(dz => road(x + dx, z + dz))); });
    const goal = nearest(job.x, job.z, i => open[i]); job.steps = Array(cols * rows).fill(-1); job.steps[goal] = 0;
    for (const queue = [goal]; queue.length;) { const i = queue.shift(); for (const n of next(i)) if (open[n] && job.steps[n] < 0) { job.steps[n] = job.steps[i] + 1; queue.push(n); } }
  }
  let i = nearest(car.x, car.z, n => job.steps[n] >= 0), turn = 0; const path = [[car.x, car.z]];
  while (i >= 0) { path.push(at(i)); if (!job.steps[i]) break; const lower = next(i).filter(n => job.steps[n] === job.steps[i] - 1), n = lower.find(n => n - i === turn) ?? lower[0]; turn = n - i; i = n; }
  path.push([job.x, job.z]); return path;
}
function cafeDrawMap(map, car) {
  if (!cafeTop) cafeSnapshot();
  const c = map.getContext('2d'), k = map.classList.contains('big') ? 1.8 : 4, cx = map.width / 2, cy = map.height * .6;
  c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#4c7a42'; c.fillRect(0, 0, map.width, map.height);
  c.translate(cx, cy); c.rotate(car.angle - Math.PI); c.scale(k, k); c.translate(-car.x, -car.z);
  c.drawImage(cafeTop, 0, 0, WORLD.width, WORLD.depth);
  if (cafeJob) { c.strokeStyle = '#ffb62e'; c.lineWidth = 10 / k; c.lineJoin = c.lineCap = 'round'; c.setLineDash([14 / k, 14 / k]); c.beginPath(); cafeRoute(car, cafeJob).forEach(p => c.lineTo(...p)); c.stroke(); c.setLineDash([]); }
  const m = c.getTransform(), pin = (x, z, colour) => { const p = m.transformPoint({ x, y: z }); c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = colour; c.strokeStyle = '#10151f'; c.lineWidth = 3; c.beginPath(); c.arc(Math.max(14, Math.min(map.width - 14, p.x)), Math.max(14, Math.min(map.height - 14, p.y)), 11, 0, 7); c.fill(); c.stroke(); };
  pin(CAFE_WINDOW.x, CAFE_WINDOW.z, '#e5483f'); if (cafeJob) pin(cafeJob.x, cafeJob.z, '#ffd23f');
  c.setTransform(1, 0, 0, 1, cx, cy); c.fillStyle = '#4fd1ff'; c.strokeStyle = '#10151f'; c.beginPath(); c.moveTo(0, -18); c.lineTo(13, 13); c.lineTo(0, 6); c.lineTo(-13, 13); c.closePath(); c.fill(); c.stroke();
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
  cafeDrawMap(hud.map, car);
  if (!atWindow) cafeLock = false; else if (!cafeLock && !cafeJob && !(typeof licenceOverlayOpen === 'function' && licenceOverlayOpen())) { cafeLock = true; openCafe(car); }
}

// Extra dressing for the cafe, outside and in. Looks only, apart from the pavement tables (solid: see cafeSolids).
const CAFE_PATIO = [224, 274, 333, 382];   // x of each pavement table (z 69.5)
function cafeDecor(g) {
  const geos = {}, mats = {};
  const mat = (c, glow) => mats[c + glow] ||= glow ? new THREE.MeshBasicMaterial({ color: c }) : new THREE.MeshStandardMaterial({ color: c, roughness: .8, flatShading: true });
  const add = (geo, c, x, y, z, glow = false) => { const m = new THREE.Mesh(geo, mat(c, glow)); m.position.set(x, y, z); g.add(m); return m; };
  const box = (w, h, d, c, x, y, z, glow) => add(geos[[w, h, d]] ||= new THREE.BoxGeometry(w, h, d), c, x, y, z, glow);
  const cyl = (r, top, h, c, x, y, z, glow) => add(geos['c' + [r, top, h]] ||= new THREE.CylinderGeometry(top, r, h, 10), c, x, y, z, glow);
  const person = (x, z, shirt, y = 0) => { cyl(.8, .6, 2.2, shirt, x, y + 1.4, z); cyl(.55, .55, .9, '#d8a17a', x, y + 3, z); cyl(.6, .3, .35, '#3b2a20', x, y + 3.6, z); };
  const sign = (lines, w, h, x, y, z) => {
    const c = document.createElement('canvas'); c.width = 512; c.height = Math.round(512 * h / w); const a = c.getContext('2d');
    a.fillStyle = '#22301f'; a.fillRect(0, 0, c.width, c.height); a.fillStyle = '#f6efdc'; a.textAlign = 'center'; a.textBaseline = 'middle'; a.font = 'bold 46px sans-serif';
    lines.forEach((t, i) => a.fillText(t, 256, c.height * (i + .5) / lines.length));
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c) })); m.position.set(x, y, z); g.add(m);
  };
  // OUTSIDE: glazing, striped awnings, flower boxes, wall lanterns
  const glass = new THREE.MeshStandardMaterial({ color: '#bfe4ee', transparent: true, opacity: .28, roughness: .1, depthWrite: false });
  for (const [a, c] of [[255, 292], [312, 352]]) {
    const pane = new THREE.Mesh(new THREE.BoxGeometry(c - a, 5.8, .2), glass); pane.position.set((a + c) / 2, 4.5, 64.5); g.add(pane);
    for (let x = a + 1.5, i = 0; x < c - 1; x += 3, i++) box(3, .25, 3.4, i % 2 ? '#f4eede' : '#2f5d50', Math.min(x, c - 1.5), 6.9, 66.4).rotation.x = .38;
    box(c - a - 3, .7, .8, '#6b4329', (a + c) / 2, 1.5, 65.4);
    for (let x = a + 2.5; x < c - 2; x += 1.6) cyl(.55, .15, .8, ['#e88aa0', '#5a9e58', '#ffd23f', '#5a9e58'][Math.round(x) % 4], x, 2.2, 65.4);
    for (const x of [a + .6, c - .6]) box(.6, .9, .5, '#ffdf8e', x, 4.6, 65.3, true);
  }
  // pavement tables with umbrellas and a customer at each
  CAFE_PATIO.forEach((x, i) => {
    cyl(.2, .2, 5.4, '#6b4329', x, 2.7, 69.5); cyl(1.5, 1.5, .2, '#f3e9d2', x, 1.8, 69.5); cyl(3.2, .2, 1.3, i % 2 ? '#c96f63' : '#2f5d50', x, 5.7, 69.5);
    for (const s of [-2.2, 2.2]) box(1.2, 1, 1.2, '#8a5a2b', x + s, .65, 69.5);
    person(x - 2.2, 69.5, ['#3a7ad9', '#e07a2f', '#8a5bd0', '#c24d6a'][i], -.2);
  });
  // string lights across the front, a chimney and a giant steaming cup on the roof
  for (let x = 256; x <= 352; x += 3) { const y = 8.3 - Math.sin(((x - 256) % 24) / 24 * Math.PI) * .7; box(.45, .45, .45, '#ffe28a', x, y, 68.3, true); }
  box(4, 9, 4, '#9c5a45', 338, 17, 22); box(4.8, .8, 4.8, '#3b2a20', 338, 21.8, 22);
  cyl(5.5, 5.5, .7, '#e8dccb', 278, 19.2, 46); cyl(2.6, 3.8, 6, '#f4f4f0', 278, 22.5, 46); cyl(3.4, 3.4, .2, '#5b3620', 278, 25.55, 46);
  add(new THREE.TorusGeometry(1.8, .5, 8, 16), '#f4f4f0', 282, 22.8, 46);
  for (let i = 0; i < 4; i++) add(new THREE.IcosahedronGeometry(.7 + i * .25, 0), '#ffffff', 278 + (i % 2 ? .8 : -.8), 27 + i * 1.7, 46, true);
  // INSIDE: menu boards, pictures, pendant lamps, rugs
  sign(['COFFEE', 'Latte · Mocha', 'Flat white · Matcha'], 14, 6, 290, 7.6, 7.7); sign(['BAKES', 'Croissant · Cookies', 'Banana bread'], 14, 6, 316, 7.6, 7.7);
  for (const [x, s] of [[256.15, 1], [350.85, -1]]) for (const z of [45, 52, 59]) { box(.15, 3, 4, '#3b2a20', x, 4.5, z); box(.15, 2.3, 3.3, ['#d99a5b', '#7a9e7e', '#c96f63'][z % 3], x + s * .12, 4.5, z); }
  for (const [x, z] of CAFE_TABLES) { box(.08, 3, .08, '#2a2e34', x, 7.6, z); cyl(1.1, .35, .9, '#2f5d50', x, 5.8, z); cyl(.45, .45, .3, '#ffe9a8', x, 5.3, z, true); cyl(.3, .4, .6, '#f4f4f0', x + .8, 2.25, z); }
  // benches under the front windows, stools at the counter
  for (const x of [273, 334]) { box(28, 1, 1.8, '#2f5d50', x, .6, 62.8); box(28, 1.6, .4, '#3f7a68', x, 1.9, 63.7); }
  for (let x = 292; x <= 316; x += 6) { cyl(.2, .2, 1.4, '#2a2e34', x, .8, 16); cyl(.8, .8, .35, '#c4785a', x, 1.65, 16); }
  // on the counter: cake case, espresso machine, cups; baristas behind it
  box(12, .2, 3, '#ffffff', 314, 2.8, 12); for (let x = 309.5; x < 320; x += 2.1) { cyl(.75, .75, .6, ['#d99a5b', '#f2c6cf', '#6b4329'][Math.round(x) % 3], x, 3.2, 12); }
  const dome = new THREE.Mesh(new THREE.BoxGeometry(12, 1.8, 3), glass); dome.position.set(314, 3.7, 12); g.add(dome);
  box(5, 2, 2.4, '#c23b34', 299, 3.7, 11.6); for (const x of [297.8, 300.2]) cyl(.35, .35, .5, '#2a2e34', x, 3, 13);
  for (let x = 323; x < 327; x += 1.2) cyl(.35, .45, .9, '#f4f4f0', x, 3.15, 12);
  person(292, 8.4, '#2f5d50', 1); person(308, 8.4, '#c96f63', 1);
}
