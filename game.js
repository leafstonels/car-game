/*
 * Road Rumble — a static, Firebase-relayed 1v1 prototype.
 * The room host simulates combat; a production anti-cheat build needs a real
 * server (for example Node + Colyseus) to move this simulation off the host.
 */

const CONFIG = Object.freeze({
  maxHealth: 100,
  damagePerHit: 25,
  fireCooldownMs: 1000,
  projectileSpeed: 42,
  projectileLifetimeMs: 1700,
  // Firebase REST is not a low-latency socket. Keep a modest cadence so
  // state and input requests do not starve one another.
  stateSendMs: 100,
  guestInputSendMs: 100,
  countdownMs: 3600,
  arena: { halfWidth: 36, halfDepth: 21 },
});

const CARS = Object.freeze([
  { id: 'roadster', name: 'RUMBLE ROADSTER', description: 'Balanced speed, handling, and armor.', color: '#38a6d8', accent: '#c9efff', maxSpeed: 25, acceleration: 20 },
]);

const $ = selector => document.querySelector(selector);
const ui = {
  menu: $('#main-menu'), join: $('#join-screen'), game: $('#game-panel'),
  username: $('#username'), firebase: $('#firebase-url'), menuStatus: $('#menu-status'), joinStatus: $('#join-status'),
  roomCode: $('#room-code'), roomList: $('#room-list'), hostSearch: $('#host-search'),
  carName: $('#car-name'), carDescription: $('#car-description'), selectCar: $('#select-car'),
  roomDisplay: $('#room-display'), matchStatus: $('#match-status'), connection: $('#connection-status'),
  p1Name: $('#p1-name'), p2Name: $('#p2-name'), p1Health: $('#p1-health'), p2Health: $('#p2-health'),
  p1HealthText: $('#p1-health-text'), p2HealthText: $('#p2-health-text'), speed: $('#speed'),
  countdown: $('#countdown'), result: $('#result-panel'), resultTitle: $('#result-title'), resultMessage: $('#result-message'),
};

const keys = Object.create(null);
let fireHeld = false;
let selectedCarIndex = 0;
let role = null;
let room = '';
let databaseUrl = '';
let roomMeta = null;
let state = createRoundState('waiting');
let remoteInput = blankInput();
let guestPrediction = null;
let roomTimer = null;
let roomPollInFlight = false;
let stateWriteInFlight = false;
let inputWriteInFlight = false;
let lastPresencePoll = 0;
let lastGuestMetaPoll = 0;
let inputStream = null;
let stateStream = null;
let roomListCache = [];
let lastFrame = performance.now();
let lastStateSent = 0;
let lastInputSent = 0;
let lastHeartbeatSent = 0;

function blankInput() { return { up: false, down: false, left: false, right: false, fire: false, sentAt: 0 }; }
function makeCar(id, x, z, angle, vehicle) {
  return { id, x, z, angle, speed: 0, health: CONFIG.maxHealth, cooldownUntil: 0, eliminated: false, vehicle: vehicle.id };
}
function createRoundState(status = 'waiting') {
  const p1Car = vehicleById(roomMeta?.hostVehicle || selectedCar().id);
  const p2Car = vehicleById(roomMeta?.guestVehicle || selectedCar().id);
  return {
    version: 1,
    match: { status, countdownEndsAt: 0, winner: null, finishedAt: 0 },
    cars: {
      p1: makeCar('p1', 0, -15, 0, p1Car),
      p2: makeCar('p2', 0, 15, Math.PI, p2Car),
    },
    projectiles: [],
  };
}
function selectedCar() { return CARS[selectedCarIndex]; }
function vehicleById(id) { return CARS.find(car => car.id === id) || CARS[0]; }
function cleanName(value) { return value.replace(/[^a-zA-Z0-9 _-]/g, '').trim().slice(0, 16); }
function cleanCode(value) { return value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6); }
function normalizeUrl(value) { return value.trim().replace(/\/$/, ''); }
function randomId(prefix = 'id') { return `${prefix}-${Math.random().toString(36).slice(2, 10)}`; }
function randomRoom() { return Math.random().toString(36).slice(2, 8).toUpperCase(); }
function ownPlayerKey() { return role === 'host' ? 'p1' : 'p2'; }
function opponentKey(key) { return key === 'p1' ? 'p2' : 'p1'; }
function currentName() { return cleanName(ui.username.value); }
function setMenuStatus(text) { ui.menuStatus.textContent = text; }
function setJoinStatus(text) { ui.joinStatus.textContent = text; }

// ----- Firebase REST relay -------------------------------------------------
function databaseReady(target = ui.menuStatus) {
  databaseUrl = normalizeUrl(ui.firebase.value);
  if (!/^https:\/\/.+\.(firebaseio\.com|firebasedatabase\.app)$/.test(databaseUrl)) {
    target.textContent = 'Enter a valid Firebase Realtime Database URL in Network Settings.';
    return false;
  }
  localStorage.setItem('road-rumble-database-url', databaseUrl);
  return true;
}
function roomUrl(part = '') {
  return `${databaseUrl}/road-rumble/rooms/${room}${part ? `/${part}` : ''}.json`;
}
async function roomRequest(part = '', method = 'GET', data) {
  const options = { method, headers: { 'Content-Type': 'application/json' } };
  if (data !== undefined) options.body = JSON.stringify(data);
  const response = await fetch(roomUrl(part), options);
  if (!response.ok) throw new Error(`Firebase request failed (${response.status})`);
  return method === 'GET' ? response.json() : null;
}
async function publicRoomsRequest() {
  const response = await fetch(`${databaseUrl}/road-rumble/rooms.json`);
  if (!response.ok) throw new Error(`Firebase request failed (${response.status})`);
  return response.json();
}
function playerRecord(name) {
  return { id: randomId('driver'), name, vehicle: selectedCar().id, joinedAt: Date.now(), lastSeenAt: Date.now() };
}

// ----- Three.js arena ------------------------------------------------------
const gameCanvas = $('#game');
const scene = new THREE.Scene();
scene.background = new THREE.Color('#9bdcff');
scene.fog = new THREE.Fog('#9bdcff', 37, 110);
const camera = new THREE.PerspectiveCamera(64, 1100 / 620, .1, 190);
const cameraTarget = new THREE.Vector3();
const renderer = new THREE.WebGLRenderer({ canvas: gameCanvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(1100, 620, false);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
scene.add(new THREE.HemisphereLight('#f4fcff', '#3d542b', 2.8));
const sun = new THREE.DirectionalLight('#fff2c9', 2.6);
sun.position.set(24, 35, 18); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); scene.add(sun);

function sceneMesh(shape, color, x = 0, y = 0, z = 0, materialOptions = {}) {
  const material = new THREE.MeshStandardMaterial({ color, roughness: .75, ...materialOptions });
  const mesh = new THREE.Mesh(shape, material);
  mesh.position.set(x, y, z); mesh.castShadow = true; mesh.receiveShadow = true; scene.add(mesh);
  return mesh;
}
const grass = sceneMesh(new THREE.PlaneGeometry(140, 100), '#72ae55'); grass.rotation.x = -Math.PI / 2;
const arenaFloor = sceneMesh(new THREE.BoxGeometry(76, .3, 46), '#303840', 0, -.12, 0);
const innerFloor = sceneMesh(new THREE.PlaneGeometry(72, 42), '#3c454e', 0, .04, 0); innerFloor.rotation.x = -Math.PI / 2;
for (let z = -18; z <= 18; z += 8) sceneMesh(new THREE.BoxGeometry(.25, .045, 4), '#ffd84f', 0, .09, z, { emissive: '#6a5100', emissiveIntensity: .25 });
function barrier(x, z, width, depth) { return sceneMesh(new THREE.BoxGeometry(width, 1.15, depth), '#e7e0d1', x, .55, z, { roughness: .9 }); }
barrier(0, -22.5, 76, 1); barrier(0, 22.5, 76, 1); barrier(-37.5, 0, 1, 46); barrier(37.5, 0, 1, 46);
for (const [x, z] of [[-32,-17],[32,-17],[-32,17],[32,17]]) sceneMesh(new THREE.ConeGeometry(.75, 2.5, 16), '#ff7748', x, 1.25, z);
for (const z of [-15, 15]) {
  const pad = sceneMesh(new THREE.CircleGeometry(3.4, 32), '#202a32', 0, .08, z); pad.rotation.x = -Math.PI / 2;
  const ring = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(Array.from({length:33}, (_,i) => new THREE.Vector3(Math.cos(i/32*Math.PI*2)*3.35,.11,z+Math.sin(i/32*Math.PI*2)*3.35))), new THREE.LineBasicMaterial({ color: z < 0 ? '#38a6d8' : '#fa5959' })); scene.add(ring);
}

function makeLabel(text, color) {
  const labelCanvas = document.createElement('canvas'); labelCanvas.width = 256; labelCanvas.height = 72;
  const ctx = labelCanvas.getContext('2d'); ctx.clearRect(0, 0, 256, 72);
  ctx.fillStyle = '#10151f'; ctx.beginPath(); ctx.roundRect(4, 5, 248, 61, 18); ctx.fill();
  ctx.fillStyle = color; ctx.font = '800 30px Arial'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, 128, 36);
  const texture = new THREE.CanvasTexture(labelCanvas); const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true })); sprite.scale.set(3.8, 1.07, 1); return sprite;
}
function makeCarModel(color, accent, label) {
  const group = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(3.2, .75, 5.3), new THREE.MeshStandardMaterial({ color, metalness: .25, roughness: .28 }));
  body.position.y = .78; body.castShadow = true; group.add(body);
  const hood = new THREE.Mesh(new THREE.BoxGeometry(2.8, .2, 1.35), new THREE.MeshStandardMaterial({ color: '#151c24', roughness: .4 })); hood.position.set(0, 1.12, 1.35); group.add(hood);
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.46, .78, 2.32), new THREE.MeshStandardMaterial({ color: accent, metalness: .15, roughness: .08 })); cabin.position.set(0, 1.43, -.25); cabin.castShadow = true; group.add(cabin);
  const bumperMat = new THREE.MeshStandardMaterial({ color: '#111821', roughness: .7 });
  for (const z of [-2.68, 2.68]) { const bumper = new THREE.Mesh(new THREE.BoxGeometry(3.28, .26, .28), bumperMat); bumper.position.set(0, .48, z); group.add(bumper); }
  const tireMat = new THREE.MeshStandardMaterial({ color: '#0d1218', roughness: .9 });
  for (const [x, z] of [[-1.66,-1.62],[1.66,-1.62],[-1.66,1.62],[1.66,1.62]]) { const wheel = new THREE.Mesh(new THREE.CylinderGeometry(.55,.55,.42,14), tireMat); wheel.rotation.z = Math.PI / 2; wheel.position.set(x,.55,z); wheel.castShadow = true; group.add(wheel); }
  if (label) { const sprite = makeLabel(label, color); sprite.position.set(0, 3.25, 0); group.add(sprite); }
  return group;
}
const carModels = {};
function ensureCarModel(key, car) {
  if (carModels[key]?.userData.vehicle === car.vehicle) return;
  if (carModels[key]) scene.remove(carModels[key]);
  const vehicle = vehicleById(car.vehicle);
  const color = key === 'p2' && vehicle.id === 'roadster' ? '#fa5959' : vehicle.color;
  const accent = key === 'p2' && vehicle.id === 'roadster' ? '#ffd7d7' : vehicle.accent;
  carModels[key] = makeCarModel(color, accent, key.toUpperCase());
  carModels[key].userData.vehicle = car.vehicle;
  scene.add(carModels[key]);
}
ensureCarModel('p1', state.cars.p1); ensureCarModel('p2', state.cars.p2);
const projectileModels = new Map();

// A separate 3D preview uses the same reusable vehicle definition.
const previewCanvas = $('#car-preview');
const previewScene = new THREE.Scene();
previewScene.background = new THREE.Color('#b9ecff');
const previewCamera = new THREE.PerspectiveCamera(35, 460 / 205, .1, 50); previewCamera.position.set(7, 4.4, 8); previewCamera.lookAt(0, .8, 0);
const previewRenderer = new THREE.WebGLRenderer({ canvas: previewCanvas, antialias: true, alpha: true }); previewRenderer.setPixelRatio(Math.min(devicePixelRatio, 2)); previewRenderer.setSize(460, 205, false);
previewScene.add(new THREE.HemisphereLight('#ffffff', '#46602d', 3)); const previewSun = new THREE.DirectionalLight('#fff7d8', 2.5); previewSun.position.set(5,8,6); previewScene.add(previewSun);
let previewCar = makeCarModel(CARS[0].color, CARS[0].accent); previewScene.add(previewCar);
const previewGround = new THREE.Mesh(new THREE.CircleGeometry(5.3, 48), new THREE.MeshStandardMaterial({ color: '#71aa55', roughness: 1 })); previewGround.rotation.x = -Math.PI / 2; previewGround.position.y = -.04; previewScene.add(previewGround);
function animatePreview(time) { previewCar.rotation.y = time * .0007; previewRenderer.render(previewScene, previewCamera); requestAnimationFrame(animatePreview); }
requestAnimationFrame(animatePreview);

// ----- Menu and room browser ---------------------------------------------
function updateCarPicker() {
  const car = selectedCar(); ui.carName.textContent = car.name; ui.carDescription.textContent = car.description; ui.selectCar.textContent = '✓ SELECTED';
  if (previewCar?.userData.vehicle !== car.id) {
    previewScene.remove(previewCar); previewCar = makeCarModel(car.color, car.accent); previewCar.userData.vehicle = car.id; previewScene.add(previewCar);
  }
}
function validatePlayer(target) {
  const name = cleanName(ui.username.value); ui.username.value = name;
  if (name.length < 2) { target.textContent = 'Enter a driver name with at least two characters.'; return null; }
  return name;
}
function showMenu() { ui.join.classList.add('hidden'); ui.game.classList.add('hidden'); ui.menu.classList.remove('hidden'); }
function showJoin() { ui.menu.classList.add('hidden'); ui.join.classList.remove('hidden'); }
function showGame() { ui.menu.classList.add('hidden'); ui.join.classList.add('hidden'); ui.game.classList.remove('hidden'); ui.roomDisplay.textContent = room; fitRenderer(); }
function updateRoomList() {
  const query = cleanName(ui.hostSearch.value).toLowerCase();
  const filtered = roomListCache.filter(item => item.meta.hostName.toLowerCase().includes(query));
  ui.roomList.textContent = '';
  if (!filtered.length) { const empty = document.createElement('p'); empty.className = 'empty-rooms'; empty.textContent = query ? 'No open rooms match that driver.' : 'No public rooms are waiting right now.'; ui.roomList.append(empty); return; }
  for (const item of filtered) {
    const row = document.createElement('div'); row.className = 'room-row';
    const identity = document.createElement('div'); const name = document.createElement('strong'); const detail = document.createElement('small'); name.textContent = item.meta.hostName; detail.textContent = `ROOM ${item.code} · 1 / 2 DRIVERS`; identity.append(name, detail);
    const join = document.createElement('button'); join.type = 'button'; join.textContent = 'JOIN'; join.addEventListener('click', () => { ui.roomCode.value = item.code; joinRoom(); });
    row.append(identity, join); ui.roomList.append(row);
  }
}
async function refreshRooms() {
  if (!databaseReady(ui.joinStatus)) return;
  setJoinStatus('Looking for open rooms…');
  try {
    const data = await publicRoomsRequest();
    roomListCache = Object.entries(data || {}).map(([code, value]) => ({ code, ...value })).filter(item => item.meta?.status === 'waiting' && item.meta?.public && !item.players?.p2 && item.meta?.hostName);
    roomListCache.sort((a, b) => (b.meta.createdAt || 0) - (a.meta.createdAt || 0));
    updateRoomList(); setJoinStatus(roomListCache.length ? `${roomListCache.length} open room${roomListCache.length === 1 ? '' : 's'} found.` : '');
  } catch { setJoinStatus('Could not load rooms. Check your Firebase URL and rules.'); }
}

// ----- Multiplayer room lifecycle ----------------------------------------
async function hostRoom() {
  const name = validatePlayer(ui.menuStatus); if (!name || !databaseReady(ui.menuStatus)) return;
  role = 'host'; room = randomRoom(); roomMeta = { hostName: name, hostVehicle: selectedCar().id, guestName: '', guestVehicle: '', public: true, status: 'waiting', createdAt: Date.now(), hostSeenAt: Date.now() }; state = createRoundState('waiting');
  setMenuStatus('Creating your public room…');
  const record = { meta: roomMeta, players: { p1: playerRecord(name) }, inputs: { p1: blankInput(), p2: blankInput() }, state, requests: {} };
  try {
    await roomRequest('', 'PUT', record); showGame(); updateHud(); ui.connection.textContent = 'ROOM ONLINE — WAITING FOR RIVAL'; startHostPolling();
  } catch { setMenuStatus('Could not reach Firebase. Check the database URL and rules.'); role = null; }
}
async function joinRoom() {
  const name = validatePlayer(ui.joinStatus); if (!name || !databaseReady(ui.joinStatus)) return;
  room = cleanCode(ui.roomCode.value); ui.roomCode.value = room;
  if (room.length < 4) { setJoinStatus('Enter the host’s room code.'); return; }
  role = 'guest'; guestPrediction = null; setJoinStatus('Joining the room…');
  try {
    const existing = await roomRequest();
    if (!existing?.meta || existing.meta.status !== 'waiting' || existing.players?.p2) throw new Error('Unavailable room');
    await Promise.all([roomRequest('players/p2', 'PUT', playerRecord(name)), roomRequest('inputs/p2', 'PUT', blankInput())]);
    await roomRequest('meta', 'PATCH', { guestName: name, guestSeenAt: Date.now() });
    state = existing.state || createRoundState('waiting'); roomMeta = { ...existing.meta, guestName: name }; showGame(); updateHud(); ui.connection.textContent = 'JOINED — WAITING FOR HOST'; startGuestPolling();
  } catch { setJoinStatus('That room is unavailable. Refresh the list or check the room code.'); role = null; }
}
function closeRealtimeStreams() {
  if (inputStream) inputStream.close();
  if (stateStream) stateStream.close();
  inputStream = null; stateStream = null;
}
function bindFirebaseStream(stream, handler) {
  // Firebase REST emits named SSE events (`put` and `patch`), not only the
  // browser's default `message` event.
  stream.addEventListener('put', handler);
  stream.addEventListener('patch', handler);
  stream.onmessage = handler;
}
function openHostInputStream() {
  if (!window.EventSource || !room) return;
  if (inputStream) inputStream.close();
  inputStream = new EventSource(roomUrl('inputs/p2'));
  const handleInputEvent = event => {
    try {
      const packet = JSON.parse(event.data);
      if (packet.data) remoteInput = packet.data;
    } catch { /* keep the previous input until the next event */ }
  };
  bindFirebaseStream(inputStream, handleInputEvent);
  inputStream.onerror = () => {
    inputStream?.close(); inputStream = null;
    ui.connection.textContent = 'INPUT STREAM RECONNECTING…';
  };
}
function openGuestStateStream() {
  if (!window.EventSource || !room) return;
  if (stateStream) stateStream.close();
  stateStream = new EventSource(roomUrl('state'));
  const handleStateEvent = event => {
    try {
      const packet = JSON.parse(event.data);
      if (packet.data) applyGuestSnapshot(packet.data);
    } catch { /* keep the last valid snapshot */ }
  };
  bindFirebaseStream(stateStream, handleStateEvent);
  stateStream.onerror = () => {
    stateStream?.close(); stateStream = null;
    ui.connection.textContent = 'STATE STREAM RECONNECTING…';
  };
}
function startHostPolling() { closeRealtimeStreams(); openHostInputStream(); clearInterval(roomTimer); lastPresencePoll = 0; roomTimer = setInterval(hostPoll, 600); hostPoll(); }
function startGuestPolling() { closeRealtimeStreams(); openGuestStateStream(); clearInterval(roomTimer); lastGuestMetaPoll = 0; roomTimer = setInterval(guestPoll, 600); guestPoll(); }
async function hostPoll() {
  if (roomPollInFlight || !room) return; roomPollInFlight = true;
  try {
    // Live input arrives through Firebase's event stream. REST is only used
    // for low-frequency presence and room lifecycle metadata.
    if (!inputStream) { remoteInput = await roomRequest('inputs/p2') || blankInput(); openHostInputStream(); }
    const currentTime = Date.now();
    if (currentTime - lastPresencePoll > 600) {
      lastPresencePoll = currentTime;
      const [meta, guest, requests] = await Promise.all([roomRequest('meta'), roomRequest('players/p2'), roomRequest('requests')]);
      roomMeta = { ...roomMeta, ...(meta || {}), guestName: meta?.guestName || roomMeta?.guestName || '', guestVehicle: guest?.vehicle || roomMeta?.guestVehicle || '', guestSeenAt: guest?.lastSeenAt || roomMeta?.guestSeenAt || 0 };
      if (roomMeta.guestName && state.match.status === 'waiting') startCountdown();
      if (state.match.status === 'finished' && requests?.replayP2) startCountdown();
    }
    const lastGuestSeen = roomMeta?.guestSeenAt || 0;
    if (state.match.status === 'match' && lastGuestSeen && Date.now() - lastGuestSeen > 12000) ui.connection.textContent = 'OPPONENT CONNECTION LOST';
  } catch { ui.connection.textContent = 'NETWORK ERROR — CHECK FIREBASE'; }
  roomPollInFlight = false;
}
async function guestPoll() {
  if (roomPollInFlight || !room) return; roomPollInFlight = true;
  try {
    // Live state arrives through Firebase's event stream. Keep a REST fallback
    // for browsers/networks that do not keep EventSource connected.
    if (!stateStream) {
      const nextState = await roomRequest('state');
      if (!nextState) { ui.connection.textContent = 'HOST ENDED THE ROOM'; roomPollInFlight = false; return; }
      applyGuestSnapshot(nextState); openGuestStateStream();
    }
    const currentTime = Date.now();
    if (currentTime - lastGuestMetaPoll > 600) { lastGuestMetaPoll = currentTime; roomMeta = { ...roomMeta, ...(await roomRequest('meta') || {}) }; }
    updateHud();
    const hostSeen = roomMeta?.hostSeenAt || 0;
    if (state.match.status === 'match' && hostSeen && Date.now() - hostSeen > 12000) ui.connection.textContent = 'HOST CONNECTION LOST';
  } catch { ui.connection.textContent = 'NETWORK ERROR — CHECK FIREBASE'; }
  roomPollInFlight = false;
}
function startCountdown() {
  if (role !== 'host') return;
  state = createRoundState('countdown'); state.match.countdownEndsAt = Date.now() + CONFIG.countdownMs;
  roomMeta = { ...roomMeta, status: 'countdown' };
  roomRequest('state', 'PUT', state).catch(networkError);
  roomRequest('meta', 'PATCH', { status: 'countdown', hostSeenAt: Date.now() }).catch(networkError);
  roomRequest('requests', 'PUT', {}).catch(networkError);
}
function networkError() { ui.connection.textContent = 'NETWORK ERROR — CHECK FIREBASE'; }
function applyGuestSnapshot(nextState) {
  const authoritativeCar = nextState.cars?.p2;
  if (!authoritativeCar) { state = nextState; return; }
  const isLiveMatch = nextState.match?.status === 'match';
  const wasLiveMatch = state.match?.status === 'match';
  if (!guestPrediction || !isLiveMatch || !wasLiveMatch) {
    guestPrediction = { ...authoritativeCar };
  } else {
    // Reconcile gently instead of snapping the locally predicted car back to
    // the last REST snapshot. Health/elimination remain fully authoritative.
    const positionError = Math.hypot(authoritativeCar.x - guestPrediction.x, authoritativeCar.z - guestPrediction.z);
    // Small drift is smoothed; a large correction snaps immediately so the
    // guest never spends seconds visibly travelling toward an old position.
    const correction = positionError > 4 ? 1 : .55;
    guestPrediction.x += (authoritativeCar.x - guestPrediction.x) * correction;
    guestPrediction.z += (authoritativeCar.z - guestPrediction.z) * correction;
    guestPrediction.speed += (authoritativeCar.speed - guestPrediction.speed) * correction;
    const angleError = Math.atan2(Math.sin(authoritativeCar.angle - guestPrediction.angle), Math.cos(authoritativeCar.angle - guestPrediction.angle));
    guestPrediction.angle += angleError * correction;
    guestPrediction.health = authoritativeCar.health;
    guestPrediction.cooldownUntil = authoritativeCar.cooldownUntil;
    guestPrediction.eliminated = authoritativeCar.eliminated;
    guestPrediction.vehicle = authoritativeCar.vehicle;
  }
  nextState.cars.p2 = guestPrediction;
  state = nextState;
}
function closeRoomAndReturn() {
  if (role === 'host' && room) roomRequest('meta', 'PATCH', { status: 'closed', hostSeenAt: Date.now() }).catch(() => {});
  if (role === 'guest' && room) roomRequest('players/p2', 'PATCH', { leftAt: Date.now() }).catch(() => {});
  closeRealtimeStreams(); clearInterval(roomTimer); roomTimer = null; room = ''; role = null; roomMeta = null; remoteInput = blankInput(); guestPrediction = null; state = createRoundState('waiting'); hideResult(); showMenu();
}

// ----- Simulation ----------------------------------------------------------
function localInput() { return { up: !!keys.w, down: !!keys.s, left: !!keys.a, right: !!keys.d, fire: fireHeld, sentAt: Date.now() }; }
function canControl() { return state.match.status === 'match'; }
function drive(car, input, dt) {
  if (car.eliminated) return;
  const vehicle = CARS.find(item => item.id === car.vehicle) || CARS[0];
  const acceleration = input.up ? vehicle.acceleration : input.down ? -15 : 0;
  car.speed += acceleration * dt; car.speed *= Math.pow(.14, dt); car.speed = Math.max(-8, Math.min(vehicle.maxSpeed, car.speed));
  // With this camera's forward axis, positive yaw appears screen-left. Invert
  // the yaw signs so A steers left and D steers right for the player.
  if (Math.abs(car.speed) > .25) car.angle += (input.left ? 1 : input.right ? -1 : 0) * 2.35 * dt * Math.sign(car.speed);
  car.x += Math.sin(car.angle) * car.speed * dt; car.z += Math.cos(car.angle) * car.speed * dt;
  car.x = Math.max(-CONFIG.arena.halfWidth + 2, Math.min(CONFIG.arena.halfWidth - 2, car.x));
  car.z = Math.max(-CONFIG.arena.halfDepth + 2, Math.min(CONFIG.arena.halfDepth - 2, car.z));
}
function resolveCarCollision(a, b) {
  const dx = b.x - a.x, dz = b.z - a.z, distance = Math.hypot(dx, dz), minDistance = 4.1;
  if (!distance || distance >= minDistance) return;
  const push = (minDistance - distance) / 2; a.x -= dx / distance * push; a.z -= dz / distance * push; b.x += dx / distance * push; b.z += dz / distance * push;
  [a.speed, b.speed] = [b.speed * .54, a.speed * .54];
}
function fireProjectile(owner, now) {
  const car = state.cars[owner]; if (car.eliminated || now < car.cooldownUntil) return;
  car.cooldownUntil = now + CONFIG.fireCooldownMs;
  state.projectiles.push({ id: randomId('shot'), owner, x: car.x + Math.sin(car.angle) * 3.2, z: car.z + Math.cos(car.angle) * 3.2, angle: car.angle, createdAt: now });
}
function updateProjectiles(dt, now) {
  const remaining = [];
  for (const projectile of state.projectiles) {
    projectile.x += Math.sin(projectile.angle) * CONFIG.projectileSpeed * dt; projectile.z += Math.cos(projectile.angle) * CONFIG.projectileSpeed * dt;
    const target = state.cars[opponentKey(projectile.owner)];
    const hit = !target.eliminated && Math.hypot(projectile.x - target.x, projectile.z - target.z) < 2.15;
    if (hit) {
      target.health = Math.max(0, target.health - CONFIG.damagePerHit);
      if (target.health === 0) { target.eliminated = true; target.speed = 0; finishMatch(projectile.owner, now); }
      continue;
    }
    const expired = now - projectile.createdAt > CONFIG.projectileLifetimeMs || Math.abs(projectile.x) > 39 || Math.abs(projectile.z) > 25;
    if (!expired) remaining.push(projectile);
  }
  state.projectiles = remaining;
}
function finishMatch(winner, now) {
  if (state.match.status === 'finished') return;
  state.match.status = 'finished'; state.match.winner = winner; state.match.finishedAt = now; roomMeta = { ...roomMeta, status: 'finished' };
  roomRequest('meta', 'PATCH', { status: 'finished', hostSeenAt: now }).catch(networkError);
}
function simulateHost(dt, now) {
  if (state.match.status === 'waiting') { drive(state.cars.p1, localInput(), dt); resolveCarCollision(state.cars.p1, state.cars.p2); return; }
  if (state.match.status === 'countdown') {
    // countdownEndsAt is stored as a Unix timestamp (Date.now()), so compare
    // it with the same clock instead of performance.now() from the render loop.
    const wallClockNow = Date.now();
    if (wallClockNow >= state.match.countdownEndsAt) { state.match.status = 'match'; roomMeta = { ...roomMeta, status: 'match' }; roomRequest('meta', 'PATCH', { status: 'match', hostSeenAt: wallClockNow }).catch(networkError); }
    return;
  }
  if (state.match.status !== 'match') return;
  const p1Input = localInput(), p2Input = remoteInput || blankInput();
  drive(state.cars.p1, p1Input, dt); drive(state.cars.p2, p2Input, dt); resolveCarCollision(state.cars.p1, state.cars.p2);
  if (p1Input.fire) fireProjectile('p1', now); if (p2Input.fire) fireProjectile('p2', now); updateProjectiles(dt, now);
}
async function sendState() {
  if (stateWriteInFlight) return;
  stateWriteInFlight = true;
  try { await roomRequest('state', 'PUT', state); } catch { networkError(); }
  stateWriteInFlight = false;
}
async function sendGuestInput(input) {
  if (inputWriteInFlight) return;
  inputWriteInFlight = true;
  try {
    await roomRequest('inputs/p2', 'PUT', input);
    if (Date.now() - lastHeartbeatSent > 1800) { lastHeartbeatSent = Date.now(); await roomRequest('players/p2', 'PATCH', { lastSeenAt: lastHeartbeatSent }); }
  } catch { networkError(); }
  inputWriteInFlight = false;
}

// ----- Scene & UI synchronization -----------------------------------------
function syncProjectileModels() {
  const visible = new Set();
  for (const projectile of state.projectiles || []) {
    visible.add(projectile.id); let model = projectileModels.get(projectile.id);
    if (!model) { model = new THREE.Mesh(new THREE.SphereGeometry(.34, 12, 12), new THREE.MeshStandardMaterial({ color: projectile.owner === 'p1' ? '#b9f0ff' : '#ffd1d1', emissive: projectile.owner === 'p1' ? '#2482a6' : '#bd3737', emissiveIntensity: 1.2 })); model.castShadow = true; scene.add(model); projectileModels.set(projectile.id, model); }
    model.position.set(projectile.x, .78, projectile.z);
  }
  for (const [id, model] of projectileModels) if (!visible.has(id)) { scene.remove(model); projectileModels.delete(id); }
}
function followLocalCar() {
  const viewed = state.cars[role === 'guest' ? 'p2' : 'p1']; if (!viewed) return;
  const forwardX = Math.sin(viewed.angle), forwardZ = Math.cos(viewed.angle);
  const desired = new THREE.Vector3(viewed.x - forwardX * 10.5, 6.5, viewed.z - forwardZ * 10.5);
  camera.position.lerp(desired, .1); cameraTarget.set(viewed.x + forwardX * 7, 1.25, viewed.z + forwardZ * 7); camera.lookAt(cameraTarget);
}
function healthColor(value) { return value > 55 ? '' : value > 25 ? '#ffd64c' : '#fa5959'; }
function updateHud() {
  const p1 = state.cars.p1, p2 = state.cars.p2; if (!p1 || !p2) return;
  const p1Name = roomMeta?.hostName || 'PLAYER 1', p2Name = roomMeta?.guestName || 'WAITING…';
  ui.p1Name.textContent = p1Name; ui.p2Name.textContent = p2Name;
  ui.p1Health.style.width = `${p1.health}%`; ui.p2Health.style.width = `${p2.health}%`;
  ui.p1Health.style.background = healthColor(p1.health); ui.p2Health.style.background = healthColor(p2.health);
  ui.p1HealthText.textContent = `${p1.health} HP`; ui.p2HealthText.textContent = `${p2.health} HP`;
  const localCar = state.cars[role === 'guest' ? 'p2' : 'p1']; ui.speed.textContent = Math.round(Math.abs(localCar?.speed || 0) * 10);
  const labels = { waiting: 'WAITING FOR RIVAL', countdown: 'COUNTDOWN', match: 'LIVE MATCH', finished: 'MATCH COMPLETE' };
  ui.matchStatus.textContent = labels[state.match.status] || 'CONNECTING';
  if (state.match.status === 'match') ui.connection.textContent = 'LIVE — HOLD RMB TO FIRE';
  updateCountdown(); updateResult();
}
function updateCountdown() {
  if (state.match.status !== 'countdown') { ui.countdown.classList.add('hidden'); return; }
  const seconds = Math.ceil((state.match.countdownEndsAt - Date.now()) / 1000);
  ui.countdown.classList.remove('hidden'); ui.countdown.classList.toggle('go', seconds <= 0); ui.countdown.textContent = seconds > 0 ? seconds : 'GO!';
}
function updateResult() {
  if (state.match.status !== 'finished') { hideResult(); return; }
  const local = ownPlayerKey(), winner = state.match.winner, won = local === winner;
  ui.result.classList.remove('hidden'); ui.resultTitle.textContent = won ? 'WINNER!' : 'DEFEATED'; ui.resultMessage.textContent = won ? 'The arena is yours.' : `${winner === 'p1' ? roomMeta?.hostName || 'Player 1' : roomMeta?.guestName || 'Player 2'} takes this round.`;
}
function hideResult() { ui.result.classList.add('hidden'); }
function fitRenderer() { const box = gameCanvas.getBoundingClientRect(); if (box.width && box.height) { camera.aspect = box.width / box.height; camera.updateProjectionMatrix(); renderer.setSize(box.width, box.height, false); } }
function gameLoop(now) {
  const dt = Math.min(.04, (now - lastFrame) / 1000); lastFrame = now;
  if (role === 'host') {
    // Gameplay timestamps (countdown, cooldowns, projectile lifetime) use the
    // Unix wall clock. `now` is performance.now(), which has a different zero.
    simulateHost(dt, Date.now());
    if (room && now - lastStateSent > CONFIG.stateSendMs) { lastStateSent = now; sendState(); }
    if (room && now - lastHeartbeatSent > 1800) { lastHeartbeatSent = now; roomRequest('meta', 'PATCH', { hostSeenAt: lastHeartbeatSent }).catch(networkError); }
  } else if (role === 'guest') {
    // Predict only the guest's own car locally for immediate controls. The
    // next host snapshot gently corrects any drift above.
    if (state.match.status === 'match') drive(state.cars.p2, localInput(), dt);
    if (room && now - lastInputSent > CONFIG.guestInputSendMs) { lastInputSent = now; sendGuestInput(localInput()); }
  }
  for (const key of ['p1', 'p2']) { const car = state.cars[key]; if (car) { ensureCarModel(key, car); const model = carModels[key]; model.position.set(car.x, 0, car.z); model.rotation.y = car.angle; } }
  syncProjectileModels(); followLocalCar(); updateHud(); renderer.render(scene, camera); requestAnimationFrame(gameLoop);
}

// ----- Events --------------------------------------------------------------
$('#previous-car').addEventListener('click', () => { selectedCarIndex = (selectedCarIndex - 1 + CARS.length) % CARS.length; updateCarPicker(); });
$('#next-car').addEventListener('click', () => { selectedCarIndex = (selectedCarIndex + 1) % CARS.length; updateCarPicker(); });
$('#select-car').addEventListener('click', updateCarPicker);
$('#host-button').addEventListener('click', hostRoom);
$('#open-join').addEventListener('click', () => { if (validatePlayer(ui.menuStatus)) showJoin(); });
$('#back-to-menu').addEventListener('click', showMenu);
$('#refresh-rooms').addEventListener('click', refreshRooms);
$('#host-search').addEventListener('input', updateRoomList);
$('#room-code').addEventListener('input', event => { event.target.value = cleanCode(event.target.value); });
$('#room-code').addEventListener('keydown', event => { if (event.key === 'Enter') joinRoom(); });
$('#join-code').addEventListener('click', joinRoom);
$('#fullscreen-button').addEventListener('click', async () => { try { if (document.fullscreenElement) await document.exitFullscreen(); else await ui.game.requestFullscreen(); } catch {} });
$('#play-again').addEventListener('click', () => { if (role === 'host') startCountdown(); else if (room) roomRequest('requests', 'PATCH', { replayP2: true }).catch(networkError); });
$('#return-menu').addEventListener('click', closeRoomAndReturn);
window.addEventListener('keydown', event => { if (['w','a','s','d','W','A','S','D'].includes(event.key)) { event.preventDefault(); keys[event.key.toLowerCase()] = true; } });
window.addEventListener('keyup', event => { if (['w','a','s','d','W','A','S','D'].includes(event.key)) keys[event.key.toLowerCase()] = false; });
window.addEventListener('mousedown', event => { if (event.button === 2) { event.preventDefault(); fireHeld = true; } });
window.addEventListener('mouseup', event => { if (event.button === 2) { event.preventDefault(); fireHeld = false; } });
window.addEventListener('blur', () => { for (const key of Object.keys(keys)) keys[key] = false; fireHeld = false; });
window.addEventListener('contextmenu', event => { if (!ui.game.classList.contains('hidden')) event.preventDefault(); });
window.addEventListener('resize', fitRenderer); document.addEventListener('fullscreenchange', fitRenderer);

const DEFAULT_DATABASE_URL = 'https://game-test-db8dd-default-rtdb.firebaseio.com';
const savedDatabaseUrl = localStorage.getItem('road-rumble-database-url');
ui.firebase.value = savedDatabaseUrl && !savedDatabaseUrl.includes('your-project-default') ? savedDatabaseUrl : DEFAULT_DATABASE_URL;
updateCarPicker(); requestAnimationFrame(gameLoop);
