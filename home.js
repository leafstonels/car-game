/* ROAD RUMBLE — home screen and multiplayer rooms (6 drivers each). Loaded after worldnet.js, before mobile.js. */
const ROOM_MAX = 6;
const home = { open: false, leaving: 0, busy: false };
net.room = ''; net.joined = 0;

document.head.insertAdjacentHTML('beforeend', `<style>
#home,#home-pop{--ink:#f4efe8;--amber:#ffb62e;--ember:#e5483f;--dark:#0c0b0f;color:var(--ink);font-family:"Instrument Sans",Arial,sans-serif}
#home{position:absolute;inset:0;z-index:4;pointer-events:none;background:linear-gradient(0deg,#0c0b0fee,#0c0b0f00 38%);transition:opacity .45s}
#home.gone{opacity:0;visibility:hidden}
#home h1{position:absolute;top:70px;width:100%;margin:0;text-align:center;font:400 clamp(2.6rem,8vw,6rem)/1 Anton,Impact,sans-serif;letter-spacing:.04em;text-shadow:0 4px 0 #0c0b0f}
#home nav,#home .play{position:absolute;bottom:calc(20px + env(safe-area-inset-bottom));display:flex;gap:10px;pointer-events:auto}
#home nav{left:20px}#home .play{right:20px;flex-direction:column;width:min(300px,42vw)}
#home button,#home-pop button{font:700 1rem "Instrument Sans",Arial,sans-serif;cursor:pointer;border:2px solid #ffffff2e;border-radius:10px;padding:12px 20px;background:#0c0b0fd9;color:var(--ink)}
#home button:hover,#home-pop button:hover,#home button:focus-visible{border-color:var(--amber)}
#home .play button{font:400 clamp(1.2rem,3vw,2rem) Anton,Impact,sans-serif;letter-spacing:.06em;padding:14px}
#home .play button:first-child,#home-pop button.go{background:var(--amber);border-color:var(--amber);color:var(--dark)}
#home-pop{position:fixed;inset:0;z-index:55;display:flex;align-items:center;justify-content:center;padding:16px;background:#0c0b0fcc}
#home-pop[hidden]{display:none}
#home-pop section{width:min(560px,100%);max-height:88vh;overflow:auto;background:var(--dark);border:2px solid #ffffff24;border-top:4px solid var(--amber);border-radius:12px;padding:22px}
#home-pop h2{margin:0 0 14px;font:400 2rem Anton,Impact,sans-serif;letter-spacing:.08em}
#home-pop p,#home-pop li{line-height:1.55;color:#f4efe8b0}#home-pop b{color:var(--ink)}
#home-pop .room{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:10px 0;border-bottom:1px solid #ffffff24}
#home-pop button:disabled{opacity:.4;cursor:default}#home-pop .row{display:flex;gap:10px;flex-wrap:wrap;margin-top:16px}
#home-back{position:absolute;top:16px;left:50%;transform:translateX(-50%);z-index:3;padding:8px 18px;border:2px solid #ffffff55;border-radius:99px;background:#0c0b0fd9;color:#f4efe8;font-weight:800;cursor:pointer}
.game-panel:not(.world-mode) #home-back,.home-open #home-back{display:none}
.speed-hud,.world-abilities,.world-hint,.touch{transition:opacity .6s}
.game-panel.home-open .speed-hud,.game-panel.home-open .world-abilities,.game-panel.home-open .world-hint,.game-panel.home-open .touch{opacity:0;pointer-events:none;visibility:hidden}
@media(max-width:620px){#home nav{flex-direction:column;left:10px}#home .play{right:10px}#home button{padding:10px 14px}}
</style>`);
ui.game.querySelector('.canvas-wrap').insertAdjacentHTML('beforeend', `<div id="home" class="gone"><h1>ROAD RUMBLE</h1>
<nav><button data-home="garage">Garage</button><button data-home="options">Options</button><button data-home="about">About</button></nav>
<div class="play"><button data-home="single">SINGLEPLAYER</button><button data-home="multi">MULTIPLAYER</button></div></div>
<button id="home-back" type="button">Home</button>`);
document.body.insertAdjacentHTML('beforeend', '<div id="home-pop" hidden role="dialog" aria-modal="true"><section></section></div>');
const homeEl = document.querySelector('#home'), pop = document.querySelector('#home-pop');
const popClose = () => { pop.hidden = true; };
function popShow(title, html) {
  pop.firstChild.innerHTML = `<h2>${title}</h2>${html}<div class="row"><button data-pop="close">Back</button></div>`; pop.hidden = false;
}

function openHome() {
  home.open = true; home.leaving = 0; net.room = ''; releaseControls(); popClose();
  placePlayerCar(worldSpawn()); showroomLock = arenaLock = repairLock = false;
  homeEl.classList.remove('gone'); ui.game.classList.add('home-open');
}
function play(room) {
  if (!home.open) return; popClose(); releaseControls(); clearActions();
  net.room = room; net.joined = Date.now();
  home.open = false; home.leaving = .001; homeEl.classList.add('gone'); ui.game.classList.remove('home-open');
}
// The camera: facing the car's nose on the home screen, then swinging round to the chase view.
function homeCamera(t) {
  const car = state.cars.p1, e = t * t * (3 - 2 * t), turn = car.angle + Math.PI * e, mix = (a, b) => a + (b - a) * e;
  const far = mix(9 / Math.min(1, Math.max(.6, camera.aspect)), 10.5);
  camera.position.set(car.x + Math.sin(turn) * far, mix(2.8, 6.5), car.z + Math.cos(turn) * far);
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
    const room = rooms.get(p.r) || { id: p.r, count: 0, names: [] };
    room.count++; if (uid === p.r) room.names.unshift(cleanName(String(p.n))); else room.names.push(cleanName(String(p.n))); rooms.set(p.r, room);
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
    else { const room = (await findRooms()).find(r => r.id === id); if (pop.hidden) return; if (room && room.count < ROOM_MAX) play(id); else showRooms(room ? 'That room is full now.' : 'That room has closed.'); }
  } catch (error) { console.warn(error); showRooms('Could not join. Try again.'); } finally { home.busy = false; }
}

const ABOUT = `<p>Road Rumble is a car combat game set in an open town.</p><ul>
<li><b>Drive:</b> W A S D. <b>Fire:</b> hold the right mouse button. <b>Boost:</b> Shift. <b>Jump:</b> F (cars that have them). On phones, use the on-screen buttons.</li>
<li>Drive onto the <b>gold platform</b> at the dealership to buy cars.</li><li>Drive onto the <b>lift</b> at the repair shop to upgrade them.</li>
<li>Drive onto the <b>red disc</b> at the arena for 1v1 matches and bets. The last car standing wins.</li>
<li><b>Singleplayer</b> is your own town. <b>Multiplayer</b> shares it with up to ${ROOM_MAX} drivers; you can see each other, but not shoot or collide.</li></ul>
<p style="font-size:.75rem">Car models: “130” and “Pan” by mononofu, “BMW E46” by ROH3D (all CC BY 4.0), “Whiplash” by Tryc. All from Sketchfab.</p>`;
homeEl.addEventListener('click', event => {
  const what = event.target.dataset.home; if (!what) return; event.target.blur();
  if (what === 'garage') { shopOwnedOnly = true; openDealership(); }
  else if (what === 'options') popShow('Options', '<p>Options are coming soon.</p>');
  else if (what === 'about') popShow('About', ABOUT);
  else if (what === 'single') play('');
  else showRooms();
});
pop.addEventListener('click', event => {
  const { pop: action, room } = event.target.dataset;
  if (action === 'close' || event.target === pop) popClose(); else if (action === 'refresh') showRooms(); else if (action === 'create') enterRoom(''); else if (room) enterRoom(decodeURIComponent(room));
});
document.querySelector('#home-back').addEventListener('click', event => { event.target.blur(); openHome(); });

// Closing the garage keeps you on the home screen, showing the car you equipped.
const leaveShop = closeDealership;
closeDealership = () => { leaveShop(); shopOwnedOnly = false; if (home.open) placePlayerCar(worldSpawn()); };

startPlaying = () => { if (location.hash === '#arena') { showMenu(); return; } enterWorld(); openHome(); };
// Signing in goes straight to the home screen, with no "start driving" step.
const welcome = showLicenceWelcome;
showLicenceWelcome = (licence, how) => { welcome(licence, how); if (how !== 'view') continueFromLicence(); };
if (!ui.licenceScreen.classList.contains('hidden') && !document.querySelector('#lic-welcome').classList.contains('hidden')) continueFromLicence();
