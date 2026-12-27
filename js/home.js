/* ROAD RUMBLE — home screen and multiplayer rooms (6 drivers each). Loaded after worldnet.js, before mobile.js. */
const ROOM_MAX = 6;
const home = { open: false, leaving: 0, busy: false };
net.room = ''; net.joined = 0;

// The home screen's styles are in css/home.css. The theme only changes its colour tokens.
const sheet = css => document.head.appendChild(Object.assign(document.createElement('style'), { textContent: css }));
let light = false; try { light = localStorage.getItem('rr-theme') === 'light'; } catch (error) {}
function applyTheme() { document.documentElement.dataset.look = light ? 'light' : 'dark'; }
applyTheme();
const themeLabel = () => light ? 'Switch to dark mode' : 'Switch to light mode';
function toggleTheme(button) {
  const swap = () => { light = !light; applyTheme(); button.textContent = themeLabel(); try { localStorage.setItem('rr-theme', light ? 'light' : 'dark'); } catch (error) {} };
  if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) { swap(); return; }
  const box = button.getBoundingClientRect(), x = box.left + box.width / 2, y = box.top + box.height / 2;
  const reach = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  // the new look spreads out in a circle from the button
  document.startViewTransition(swap).ready.then(() => document.documentElement.animate(
    { clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${reach}px at ${x}px ${y}px)`] },
    { duration: 650, easing: 'ease-in-out', pseudoElement: '::view-transition-new(root)' })).catch(() => {});
}
ui.game.querySelector('.canvas-wrap').insertAdjacentHTML('beforeend', `<div id="home" class="gone"><header><p class="eyebrow">ONLINE VEHICLE COMBAT</p><h1>ROAD <span>RUMBLE</span></h1></header><div id="home-stage"></div>
<nav><button data-home="garage">Garage</button><button data-home="options">Options</button><button data-home="about">About</button></nav>
<div class="play"><button data-home="single">SINGLEPLAYER<small>DRIVE ON YOUR OWN</small></button><button data-home="multi">MULTIPLAYER<small>UP TO 6 DRIVERS</small></button></div></div>
<button id="home-back" type="button">Home</button>`);
document.body.insertAdjacentHTML('beforeend', '<div id="home-pop" hidden role="dialog" aria-modal="true"><section class="panel"></section></div>');
const homeEl = document.querySelector('#home'), pop = document.querySelector('#home-pop');
const popClose = () => { pop.hidden = true; };
function popShow(title, html) {
  pop.firstChild.innerHTML = `<h2>${title}</h2>${html}<div class="row"><button data-pop="close">Back</button></div>`; pop.hidden = false;
}

function openHome() {
  home.open = true; home.leaving = 0; net.room = ''; releaseControls(); popClose(); document.querySelector('#full-map')?.classList.remove('open');
  placePlayerCar(worldSpawn()); showroomLock = arenaLock = repairLock = false;
  homeEl.classList.remove('gone'); ui.game.classList.add('home-open');
}
function play(room, others = []) {
  if (!home.open) return; popClose(); releaseControls(); clearActions();
  net.room = room; net.joined = Date.now();
  if (others.length) {   // joining: take a random bay that has no parked car and no driver in it
    const spot = worldSpawn(), taken = [...worldParkedCars(), ...others, spot];
    const free = lotBays().filter(b => taken.every(c => Math.hypot(c.x - b.cx, c.z - b.cz) > 3));
    const bay = free[Math.floor(Math.random() * free.length)];
    if (bay) placePlayerCar({ x: bay.cx, z: bay.cz, angle: (bay.open === 'S' ? 0 : Math.PI) + lotTilt(WORLD) });
  }
  home.open = false; home.leaving = .001; homeEl.classList.add('gone'); ui.game.classList.remove('home-open');
}
// Keeps the 3D picture inside the frame on the home screen, and full size otherwise.
let framed = '';
function frameScene(on) {
  const canvas = renderer.domElement, box = on && document.querySelector('#home-stage').getBoundingClientRect();
  const from = on && canvas.parentElement.getBoundingClientRect(), want = box ? [box.left - from.left + 2, box.top - from.top + 2, box.width - 4, box.height - 4].map(Math.round).join() : '';
  if (want === framed) return;
  framed = want;
  const values = want.split(',');
  ['left', 'top', 'width', 'height'].forEach((name, i) => want ? canvas.style.setProperty(name, `${values[i]}px`, 'important') : canvas.style.removeProperty(name));
  canvas.style.position = want ? 'absolute' : '';
  fitRenderer();
}
// The camera: a close three-quarter view of the car on the home screen, then swinging round to the chase view.
function homeCamera(t) {
  const car = state.cars.p1, e = t * t * (3 - 2 * t), turn = car.angle + .65 * (1 - e) + Math.PI * e, mix = (a, b) => a + (b - a) * e;
  const tan = Math.tan(20 * Math.PI / 180), near = Math.max(2.9 / tan, 4.0 / (tan * camera.aspect));   // far enough to fit the whole car
  const far = mix(near, 8.2);
  camera.fov = mix(40, 64); camera.updateProjectionMatrix();
  camera.position.set(car.x + Math.sin(turn) * far, mix(1 + near * .28, 4.8), car.z + Math.cos(turn) * far);
  cameraTarget.set(car.x + Math.sin(car.angle) * 7 * e, mix(.5, 1.25), car.z + Math.cos(car.angle) * 7 * e); camera.lookAt(cameraTarget);
}
const driveFrame = worldFrame;
worldFrame = dt => {
  if (!home.open) frameScene(false);
  if (!home.open && !home.leaving) {
    // Two people can take the last place at once: whoever arrived last goes back.
    if (net.room && [...net.others.values()].filter(o => o.data.j < net.joined).length >= ROOM_MAX) { openHome(); popShow('Room full', '<p>Someone took the last place just before you.</p>'); return; }
    driveFrame(dt); return;
  }
  if (dealershipOpen()) return;
  if (home.leaving) { home.leaving = Math.min(1, home.leaving + dt / 1.6); }
  if (home.open) frameScene(true);
  netOwnTag(false); homeCamera(home.leaving); followSun(state.cars.p1); animateDealership(dt); renderer.render(scene, camera);
  if (home.leaving === 1) home.leaving = 0;
};
// Only drivers in your room are shown.
const showDriver = netUpdate;
netUpdate = (uid, data) => { if (net.room && data.r === net.room) showDriver(uid, data); else netDrop(uid); };

// Rooms are worked out from who is online. Live drivers write every 3 s, so two looks 3.5 s apart drop anyone who has left.
async function findRooms() {
  const auth = await ensureAuth();
  const look = async () => { const r = await fetch(netUrl('', auth.idToken)); if (!r.ok) throw new Error(r.status); return await r.json() || {}; };
  const first = await look(); await new Promise(done => setTimeout(done, 3500)); const now = await look(), rooms = new Map();
  for (const [uid, p] of Object.entries(now)) {
    if (uid === auth.uid || !p.r || first[uid]?.t === p.t) continue;
    const room = rooms.get(p.r) || { id: p.r, count: 0, names: [], spots: [] };
    room.count++; room.spots.push({ x: p.x, z: p.z }); if (uid === p.r) room.names.unshift(cleanName(String(p.n))); else room.names.push(cleanName(String(p.n))); rooms.set(p.r, room);
  }
  return [...rooms.values()];
}
async function showRooms(notice = '') {
  popShow('Multiplayer', '<div id="rooms"><p>Looking for rooms…</p></div>');
  pop.querySelector('.row').insertAdjacentHTML('afterbegin', '<button class="go" data-pop="create">Create room</button><button data-pop="refresh">Refresh</button>');
  const list = pop.querySelector('#rooms');
  try {
    const rooms = await findRooms(); if (!list.isConnected) return;
    list.innerHTML = (notice && `<p>${notice}</p>`) + (rooms.map(r => `<div class="room"><span><b>${r.names[0]}’s room</b><br>${r.count}/${ROOM_MAX} drivers</span><button class="go" data-room="${encodeURIComponent(r.id)}" ${r.count >= ROOM_MAX ? 'disabled' : ''}>${r.count >= ROOM_MAX ? 'Full' : 'Join'}</button></div>`).join('') || '<p>No open rooms yet. Create one and your friends will see it here.</p>');
  } catch (error) { console.warn(error); list.innerHTML = '<p>Could not load rooms. Check your connection, then press Refresh.</p>'; }
}
async function enterRoom(id) {
  if (home.busy) return; home.busy = true;
  try {
    if (!id) play((await ensureAuth()).uid);
    else { const room = (await findRooms()).find(r => r.id === id); if (pop.hidden) return; if (room && room.count < ROOM_MAX) play(id, room.spots); else showRooms(room ? 'That room is full now.' : 'That room has closed.'); }
  } catch (error) { console.warn(error); showRooms('Could not join. Try again.'); } finally { home.busy = false; }
}

const ABOUT = `<p>Road Rumble is a car combat game set in an open town.</p><ul>
<li><b>Drive:</b> W A S D. <b>Fire:</b> hold the right mouse button. <b>Boost:</b> Shift. <b>Jump:</b> F (cars that have them). On phones, use the on-screen buttons.</li>
<li><b>Map:</b> M opens the whole town, Z enlarges the small map.</li><li>Drive onto the <b>gold platform</b> at the dealership to buy cars.</li><li>Drive onto the <b>lift</b> at the repair shop to upgrade them.</li>
<li>Drive onto the <b>red disc</b> at the arena for 1v1 matches and bets. The last car standing wins.</li>
<li><b>Singleplayer</b> is your own town. <b>Multiplayer</b> shares it with up to ${ROOM_MAX} drivers; you can see each other, but not shoot or collide.</li></ul>
<p style="font-size:.75rem">Car models: “130” and “Pan” by mononofu, “BMW E46” by ROH3D (all CC BY 4.0), “Whiplash” by Tryc. All from Sketchfab.</p><p><small>3D models (CC BY 4.0): <a href="https://sketchfab.com/3d-models/lexus-lfa-nurburgring-package-0e46dc9af8b1459c89bb59407d1aa86b" target="_blank" rel="noopener">Lexus LFA</a> by amogusstrikesback2 and <a href="https://sketchfab.com/3d-models/mercedes-benz-300-sl-gullwing-505241c829c540a4921533000736904e" target="_blank" rel="noopener">Mercedes-Benz 300 SL Gullwing</a> by Lexyc16.</small></p>`;
homeEl.addEventListener('click', event => {
  const what = event.target.closest('button')?.dataset.home; if (!what) return; event.target.closest('button').blur();
  if (what === 'garage') { shopOwnedOnly = true; document.querySelector('#dealership').classList.add('as-garage'); openDealership(); }
  else if (what === 'options') popShow('Options', `<p>Appearance</p><button data-pop="theme">${themeLabel()}</button>`);
  else if (what === 'about') popShow('About', ABOUT);
  else if (what === 'single') play('');
  else showRooms();
});
pop.addEventListener('click', event => {
  const { pop: action, room } = event.target.dataset;
  if (action === 'theme') toggleTheme(event.target); else if (action === 'close' || event.target === pop) popClose(); else if (action === 'refresh') showRooms(); else if (action === 'create') enterRoom(''); else if (room) enterRoom(decodeURIComponent(room));
});
document.querySelector('#home-back').addEventListener('click', event => { event.target.blur(); openHome(); });

// Closing the garage keeps you on the home screen, showing the car you equipped.
const leaveShop = closeDealership;
closeDealership = () => { leaveShop(); shopOwnedOnly = false; document.querySelector('#dealership').classList.remove('as-garage'); if (home.open) placePlayerCar(worldSpawn()); };

startPlaying = () => { if (location.hash === '#arena') { showMenu(); return; } enterWorld(); openHome(); };
// Signing in goes straight to the home screen, with no "start driving" step.
const welcome = showLicenceWelcome;
showLicenceWelcome = (licence, how) => { welcome(licence, how); if (how !== 'view') continueFromLicence(); };
if (!ui.licenceScreen.classList.contains('hidden') && !document.querySelector('#lic-welcome').classList.contains('hidden')) continueFromLicence();