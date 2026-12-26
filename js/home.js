/* ROAD RUMBLE — home screen and multiplayer rooms (6 drivers each). Loaded after worldnet.js, before mobile.js. */
const ROOM_MAX = 6;
const home = { open: false, leaving: 0, busy: false };
net.room = ''; net.joined = 0;

// Two looks for the home screen: dark (default) and light. Only one style sheet is on at a time.
const sheet = css => document.head.appendChild(Object.assign(document.createElement('style'), { textContent: css }));
const darkSheet = sheet(`#home,#home-pop,#home-back{--tx:#f4efe8;--amber:#ffb62e;--dark:#0c0b0f;color:var(--tx);font-family:"Instrument Sans",Arial,sans-serif}
#home{position:absolute;inset:0;z-index:4;pointer-events:none;background:linear-gradient(0deg,#0c0b0fee,#0c0b0f00 38%);transition:opacity .45s}
#home.gone{opacity:0;visibility:hidden}
#home header{position:absolute;top:70px;width:100%;text-align:center}
#home .eyebrow{color:var(--tx);text-shadow:0 2px 0 var(--dark)}
#home h1{margin:0;font:400 clamp(2.6rem,8vw,6rem)/1 Anton,Impact,sans-serif;letter-spacing:.04em;text-shadow:0 4px 0 var(--dark)}
#home nav,#home .play{position:absolute;bottom:calc(20px + env(safe-area-inset-bottom));display:flex;gap:10px;pointer-events:auto}
#home nav{left:20px}#home .play{right:20px;flex-direction:column;width:min(300px,42vw)}
#home button,#home-pop button,#home-back{font-weight:700;font-size:1rem;cursor:pointer;border:2px solid #ffffff2e;border-radius:10px;padding:12px 20px;background:#0c0b0fd9;color:var(--tx)}
#home button:hover,#home-pop button:not(:disabled):hover,#home button:focus-visible,#home-back:hover{border-color:var(--amber)}
#home .play button{font:400 clamp(1.2rem,3vw,2rem) Anton,Impact,sans-serif;letter-spacing:.06em;padding:14px}
#home .play small{display:block;font:700 .65rem Arial,sans-serif}
#home .play button:first-child,#home-pop button.go{background:var(--amber);border-color:var(--amber);color:var(--dark)}
#home-pop{position:fixed;inset:0;z-index:55;display:flex;align-items:center;justify-content:center;padding:16px;background:#0c0b0fcc}
#home-pop[hidden]{display:none}
#home-pop section{width:min(560px,100%);max-height:88vh;overflow:auto;background:var(--dark);border:2px solid #ffffff24;border-top:4px solid var(--amber);border-radius:12px;box-shadow:none;padding:22px}
#home-pop h2{margin:0 0 14px;font:400 2rem Anton,Impact,sans-serif;letter-spacing:.08em}
#home-pop p,#home-pop li{line-height:1.55;color:#f4efe8b0}#home-pop b{color:var(--tx)}
#home-pop .room{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:10px 0;border-bottom:1px solid #ffffff24}
#home-pop button:disabled{opacity:.4;cursor:default}#home-pop .row{display:flex;gap:10px;flex-wrap:wrap;margin-top:16px}
#home-back{position:absolute;top:16px;left:50%;transform:translateX(-50%);z-index:3;padding:8px 18px;border-radius:99px}
.game-panel:not(.world-mode) #home-back,.home-open #home-back{display:none}
.speed-hud,.world-abilities,.world-hint,.touch{transition:opacity .6s}
.home-open .speed-hud,.home-open .world-abilities,.home-open .world-hint,.home-open .touch,.home-open .cf-map,.home-open .cf-job{opacity:0;pointer-events:none;visibility:hidden}
@media(max-width:620px){#home nav{flex-direction:column;left:10px}#home .play{right:10px}#home button{padding:10px 14px}}
`), lightSheet = sheet(`#home,#home-pop,#home-back{color:var(--ink);font-family:Arial,Helvetica,sans-serif}
#home{position:absolute;inset:0;z-index:4;pointer-events:none;transition:opacity .45s}
#home.gone{opacity:0;visibility:hidden}
#home header{position:absolute;top:74px;width:100%;text-align:center}
#home .eyebrow{color:var(--ink);text-shadow:0 1px 0 var(--cream)}
#home h1{margin:0;font-size:clamp(2.8rem,8vw,6rem);font-style:italic;letter-spacing:-.08em;line-height:.9;text-shadow:3px 3px 0 var(--cream)}
#home h1 span{color:var(--red)}
#home nav,#home .play{position:absolute;bottom:calc(20px + env(safe-area-inset-bottom));display:flex;gap:12px;pointer-events:auto}
#home nav{left:20px}#home .play{right:24px;flex-direction:column;width:min(290px,42vw)}
#home button,#home-pop button,#home-back{cursor:pointer;border:2px solid var(--ink);border-radius:10px;background:var(--cream);color:var(--ink);font-weight:800;font-size:.95rem;padding:12px 20px;transition:transform .12s,box-shadow .12s}
#home button{box-shadow:3px 3px 0 var(--ink)}
#home button:hover,#home-pop button:not(:disabled):hover{transform:translate(-3px,-3px);box-shadow:5px 5px 0 var(--ink)}
#home .play button{min-height:72px;font-size:1.3rem;background:#c4edff}
#home .play button+button{background:#ffd2d2}
#home .play small{display:block;margin-top:4px;font-size:.65rem;font-weight:700}
#home-pop{position:fixed;inset:0;z-index:55;display:flex;align-items:center;justify-content:center;padding:16px;background:#f5f0e4b3}
#home-pop[hidden]{display:none}
#home-pop section{width:min(600px,100%);max-height:88vh;overflow:auto;padding:27px}
#home-pop h2{margin:0 0 18px;font-size:1.7rem}
#home-pop p,#home-pop li{line-height:1.55;color:#586271}#home-pop b{color:var(--ink)}
#home-pop #rooms{border:2px solid var(--ink);border-radius:10px;background:#fff;padding:0 14px}
#home-pop .room{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:11px 0;border-bottom:1px solid #eee7d9}
#home-pop button.go{background:var(--ink);color:#fff}#home-pop button:disabled{opacity:.45;cursor:default}
#home-pop .row{display:flex;gap:12px;flex-wrap:wrap;margin-top:18px}
#home-back{position:absolute;top:16px;left:50%;transform:translateX(-50%);z-index:3;padding:8px 18px;box-shadow:3px 3px 0 var(--ink)}
.game-panel:not(.world-mode) #home-back,.home-open #home-back{display:none}
.speed-hud,.world-abilities,.world-hint,.touch{transition:opacity .6s}
.home-open .speed-hud,.home-open .world-abilities,.home-open .world-hint,.home-open .touch,.home-open .cf-map,.home-open .cf-job{opacity:0;pointer-events:none;visibility:hidden}
/* the garage, in the same cream style */
.dealership.as-garage{background:var(--paper);color:var(--ink);font-family:Arial,Helvetica,sans-serif}
.as-garage .dl-bottom::before{background:none}
.as-garage .dl-back,.as-garage .dl-arrow,.as-garage .dl-paint-toggle,.as-garage .dl-buy{border:2px solid var(--ink);border-radius:10px;background:var(--cream);color:var(--ink);box-shadow:3px 3px 0 var(--ink);font-family:Arial,Helvetica,sans-serif;font-weight:800;opacity:1}
.as-garage .dl-back{padding:10px 16px}
.as-garage .dl-arrow{font-size:2rem;height:60px;width:44px}.as-garage .dl-arrow::before{display:none}
.as-garage .dl-prev::after{content:"‹"}.as-garage .dl-next::after{content:"›"}
.as-garage .dl-buy{background:#c4edff}.as-garage .dl-buy.is-equipped{background:var(--yellow)}
.as-garage .dl-spec dd,.as-garage .dl-desc,.as-garage .dl-note{color:var(--ink)}
.as-garage .dl-swatch.on{box-shadow:0 0 0 3px var(--paper),0 0 0 5px var(--ink)}
@media(max-width:620px){#home nav{flex-direction:column;left:10px}#home .play{right:14px}#home button{padding:10px 14px}}
`);
sheet('::view-transition-old(root),::view-transition-new(root){animation:none;mix-blend-mode:normal}');
let light = false; try { light = localStorage.getItem('rr-theme') === 'light'; } catch (error) {}
function applyTheme() { darkSheet.disabled = light; lightSheet.disabled = !light; }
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
ui.game.querySelector('.canvas-wrap').insertAdjacentHTML('beforeend', `<div id="home" class="gone"><header><p class="eyebrow">ONLINE VEHICLE COMBAT</p><h1>ROAD <span>RUMBLE</span></h1></header>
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
// The camera: facing the car's nose on the home screen, then swinging round to the chase view.
function homeCamera(t) {
  const car = state.cars.p1, e = t * t * (3 - 2 * t), turn = car.angle + Math.PI * e, mix = (a, b) => a + (b - a) * e;
  const far = mix(9 / Math.min(1, Math.max(.6, camera.aspect)), 8.2);
  camera.position.set(car.x + Math.sin(turn) * far, mix(2.8, 4.8), car.z + Math.cos(turn) * far);
  cameraTarget.set(car.x + Math.sin(car.angle) * 7 * e, mix(.6, 1.25), car.z + Math.cos(car.angle) * 7 * e); camera.lookAt(cameraTarget);
}
const driveFrame = worldFrame;
worldFrame = dt => {
  if (!home.open && !home.leaving) {
    // Two people can take the last place at once: whoever arrived last goes back.
    if (net.room && [...net.others.values()].filter(o => o.data.j < net.joined).length >= ROOM_MAX) { openHome(); popShow('Room full', '<p>Someone took the last place just before you.</p>'); return; }
    driveFrame(dt); return;
  }
  if (dealershipOpen()) return;
  if (home.leaving) { home.leaving = Math.min(1, home.leaving + dt / 1.6); }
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