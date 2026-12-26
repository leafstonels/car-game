/*
 * ROAD RUMBLE - game logic
 * ============================================================================
 * A 1v1 vehicle-combat game. It runs in the browser (three.js) and is played
 * over the internet through a Firebase Realtime Database.
 *
 * FILES
 *   index.html .... the page          styles.css .... how it looks
 *   vehicles.js ... every vehicle's stats and abilities (edit this to rebalance the game)
 *   licence.js .... the driver licence start screen (sign-up, sign-in with licence number + PIN)
 *   world.js ...... the open world: the map (roads, parking lot, blocks) as editable data, and driving around it
 *   dealership.js . the dealership: its building, the shop screen, prices and paint colours, and what the player owns (the garage)
 *   arena.js ...... the arena building, its Host / Join / Leaderboard screen, the list of 1v1 arenas (and how to add one), and bets
 *   game.js ....... this file: everything else
 *
 * WHERE TO CHANGE WHAT
 *   Vehicle health, damage, speed, fire rate, boost, jump ... vehicles.js
 *   Firebase API key, default database, arena size, update rates ... section 01
 *   What a vehicle looks like (3D shapes) ... section 09
 *   How driving, boost, jump, shooting and damage work ... section 13
 *   Health bars, cooldown rings, countdown, result screen ... section 16
 *   The driver licence screen (fields, weight range, helmet colours, ages) ... licence.js
 *   The map: roads, parking lot, building plots, entrances, spawn point ... world.js (section W1)
 *   Car prices, paint colours, starting money, the shop screen ... dealership.js (section D1)
 *   The 1v1 arenas (what they look like, how to add a new one) ... arena.js (A1 and A2). The match code itself: sections 08-16.
 *   Bets, the arena screen, the stadium building ... arena.js. (Open the page with #arena on the end to get the old plain menu.)
 *   Hosting, joining, rematch (PLAY AGAIN), leaving the room ... section 11
 *   Keyboard and mouse controls ... section 18
 *
 * HOW THE MULTIPLAYER WORKS
 *   - Each player drives their OWN car locally, so controls never wait on the network,
 *     and sends its position (and a shot, when it fires) to the other side.
 *   - The other player's car and shells are drawn slightly in the past from a small
 *     buffer and smoothed (section 04), so 15-20 updates per second still look fluid.
 *   - The room HOST is the referee: it decides hits, damage, health and the winner,
 *     using the guest's vehicle stats from vehicles.js, never numbers sent by the guest.
 *   - One exception: a vehicle that can JUMP (the roadster), when it is the guest, judges the host's
 *     shells itself, from what its own screen shows. The host sees the guest a moment late, so it
 *     could not tell fairly whether a jump came in time. (See checkIncomingShells in section 13.)
 *   - PLAY AGAIN needs both players: each press is remembered and the round restarts when both have pressed.
 *   - The host is still trusted. A cheat-proof game would need a real server.
 *
 * SECTIONS
 *   01  SETTINGS
 *   02  PAGE ELEMENTS
 *   03  SMALL HELPERS
 *   04  NETCODE HELPERS
 *   05  GAME STATE
 *   06  FIREBASE REST RELAY
 *   07  ACCOUNTS, UNIQUE DRIVER NAMES AND THE LEADERBOARD
 *   08  3D ARENA
 *   09  3D VEHICLE MODELS
 *   10  MENU SCREENS
 *   11  ROOM LIFECYCLE
 *   12  SNAPSHOTS
 *   13  SIMULATION
 *   14  NETWORK WRITES
 *   15  DRAWING THE WORLD
 *   16  HUD
 *   17  MAIN LOOP
 *   18  INPUT, EVENTS AND STARTUP
 */

// ============================================================================
// 01 · SETTINGS
// The numbers and keys you are most likely to edit.
// ============================================================================
// Firebase Web API key: needed for unique driver names and the leaderboard (public by design - it only
// identifies your project; the database rules are what protect the data).
// Find it in Firebase console -> Project settings -> General -> "Web API key". Leave '' to play without them.
const FIREBASE_API_KEY = 'AIzaSyCDKjVC0V8l3yd3Lpgl97OCSzjeCv9WfFE';

// The database new players connect to by default (they can still change it under Network Settings in the menu).
const DEFAULT_DATABASE_URL = 'https://database-speed-test-397bf-default-rtdb.asia-southeast1.firebasedatabase.app';
const OLD_DEFAULT_URLS = ['https://game-test-db8dd-default-rtdb.firebaseio.com']; // browsers that saved these switch to the new default

// What the game saves in each player's browser (localStorage). Change a name only if you want everyone to start fresh.
const NAME_KEY = 'road-rumble-driver-name', URL_KEY = 'road-rumble-database-url', VEHICLE_KEY = 'road-rumble-vehicle';
const AUTH_KEY = 'road-rumble-auth', CLAIM_KEY = 'road-rumble-claimed-name';

// Gameplay and network numbers. (Per-vehicle numbers - health, damage, speed, abilities - are in vehicles.js.)
const CONFIG = Object.freeze({
  // --- combat (health, damage and fire rate belong to each vehicle: see vehicles.js) ---
  projectileSpeed: 42,
  projectileLifetimeMs: 1700,
  guestJudgeGraceMs: 1800, // extra time the host keeps a shell alive while a jumping guest decides whether it was hit (covers slow connections)
  airborneSafeHeight: 1, // a vehicle higher than this counts as "in the air" (no car collisions, and shells can pass under)
  // --- physics ---
  drag: .14, // share of speed left after one second of coasting (lower = stops faster)
  // Firebase REST is still one HTTPS request per update, so these are the
  // *attempted* rates. Writes are coalesced: if a request is still in flight,
  // the newest data goes out the moment it finishes (never a stale queue).
  stateSendMs: 66, // host -> guest snapshots (~15 Hz)
  guestPoseSendMs: 50, // guest -> host pose (~20 Hz)
  // The opponent is drawn this far in the past; it adapts to the update rate.
  interpDelayMinMs: 100,
  interpDelayMaxMs: 260,
  maxExtrapolationMs: 250,
  countdownMs: 3600,
  arena: { halfWidth: 36, halfDepth: 21 },
});

// ============================================================================
// 02 · PAGE ELEMENTS
// Every element of index.html the game needs, looked up once.
// ============================================================================
const $ = selector => document.querySelector(selector);
const ui = {
  menu: $('#main-menu'), join: $('#join-screen'), game: $('#game-panel'),
  username: $('#username'), firebase: $('#firebase-url'), menuStatus: $('#menu-status'), joinStatus: $('#join-status'),
  roomCode: $('#room-code'), roomList: $('#room-list'), hostSearch: $('#host-search'),
  carName: $('#car-name'), carDescription: $('#car-description'), selectCar: $('#select-car'), carStats: $('#car-stats'), carAbilities: $('#car-abilities'),
  roomDisplay: $('#room-display'), matchStatus: $('#match-status'), connection: $('#connection-status'),
  p1Name: $('#p1-name'), p2Name: $('#p2-name'), p1Health: $('#p1-health'), p2Health: $('#p2-health'),
  p1HealthText: $('#p1-health-text'), p2HealthText: $('#p2-health-text'), speed: $('#speed'),
  countdown: $('#countdown'), cooldown: $('#cooldown'), cooldownLabel: $('#cooldown-label'),
  boostRing: $('#boost-ring'), boostLabel: $('#boost-label'), jumpRing: $('#jump-ring'), jumpLabel: $('#jump-label'), hintBoost: $('#hint-boost'), hintJump: $('#hint-jump'),
  result: $('#result-panel'),
  licenceScreen: $('#licence-screen'),
  leaderboardScreen: $('#leaderboard-screen'), leaderboardList: $('#leaderboard-list'), leaderboardStatus: $('#leaderboard-status'),
  nameHint: $('#name-hint'), myStats: $('#my-stats'), resultStats: $('#result-stats'), resultRematch: $('#result-rematch'), playAgain: $('#play-again'),
  bet: $('#bet-display'), resultBet: $('#result-bet'),
  leaveButton: $('#leave-button'), notice: $('#game-notice'), resultTitle: $('#result-title'), resultMessage: $('#result-message'),
};

// ============================================================================
// 03 · SMALL HELPERS
// Saving to the browser, cleaning names and codes, ids.
// ============================================================================
// localStorage can throw (blocked cookies, some private modes). The game must still run then, it just forgets.
function storageGet(key) { try { return localStorage.getItem(key); } catch { return null; } }
function storageSet(key, value) { try { localStorage.setItem(key, value); } catch { /* ignore */ } }
function storageRemove(key) { try { localStorage.removeItem(key); } catch { /* ignore */ } }
function saveDriverName(name) { if (name.length >= 2) storageSet(NAME_KEY, name); }
// Letters, numbers, _ and - only (spaces become _). Names are unique case-insensitively, so "Joe" and "joe" are the same driver.
function cleanName(value) { return String(value || '').trim().replace(/\s+/g, '_').replace(/[^a-zA-Z0-9_-]/g, '').replace(/^[_-]+/, '').slice(0, 16); }
function cleanCode(value) { return value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6); }
function normalizeUrl(value) { return value.trim().replace(/\/$/, ''); }
function randomId(prefix = 'id') { return `${prefix}-${Math.random().toString(36).slice(2, 10)}`; }
function randomRoom() { return Math.random().toString(36).slice(2, 8).toUpperCase(); }
function ownPlayerKey() { return role === 'host' ? 'p1' : 'p2'; }
function opponentKey(key) { return key === 'p1' ? 'p2' : 'p1'; }
function currentName() { return cleanName(ui.username.value); }
function setMenuStatus(text) { ui.menuStatus.textContent = text; }
function setJoinStatus(text) { ui.joinStatus.textContent = text; }

// ============================================================================
// 04 · NETCODE HELPERS
// Reads Firebase's event stream, and smooths the other player's movement (RemoteTrack).
// ============================================================================
// netcode-helpers:start
const r2 = value => Math.round(value * 100) / 100;
const r3 = value => Math.round(value * 1000) / 1000;
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const wrapAngle = angle => Math.atan2(Math.sin(angle), Math.cos(angle));
function poseOf(car) { return { x: car.x, y: car.y || 0, z: car.z, angle: car.angle, speed: car.speed, j: car.jumpStartedAt || 0 }; }
function clampPose(pose) {
  return {
    x: clamp(pose.x, -CONFIG.arena.halfWidth + 2, CONFIG.arena.halfWidth - 2),
    z: clamp(pose.z, -CONFIG.arena.halfDepth + 2, CONFIG.arena.halfDepth - 2),
    y: clamp(Number(pose.y) || 0, 0, 8),
    angle: pose.angle,
    speed: clamp(pose.speed, -10, 30),
  };
}
// Firebase turns arrays into index-keyed objects and drops empty ones.
function asArray(value) {
  if (!value) return [];
  if (Array.isArray(value)) return value.filter(Boolean);
  return Object.keys(value).sort((a, b) => a - b).map(key => value[key]).filter(Boolean);
}

// Firebase REST streams send `put` (replace at path) and `patch` (merge at path)
// events whose paths are relative to the URL being listened to. Keeping a local
// copy and applying each event correctly means partial updates can never be
// mistaken for a complete document.
function cloneContainer(value) {
  if (!value || typeof value !== 'object') return {};
  return Array.isArray(value) ? Object.assign({}, value) : { ...value };
}
function applyStreamPacket(type, cache, packet) {
  const path = String(packet.path || '/').split('/').filter(Boolean);
  const data = packet.data;
  const merge = (target, patch) => {
    for (const [key, value] of Object.entries(patch || {})) { if (value === null) delete target[key]; else target[key] = value; }
    return target;
  };
  if (!path.length) return type === 'patch' ? merge(cloneContainer(cache), data) : data;
  const root = cloneContainer(cache);
  let node = root;
  for (let i = 0; i < path.length - 1; i++) { node[path[i]] = cloneContainer(node[path[i]]); node = node[path[i]]; }
  const leaf = path[path.length - 1];
  if (type === 'patch') node[leaf] = merge(cloneContainer(node[leaf]), data);
  else if (data === null) delete node[leaf];
  else node[leaf] = data;
  return root;
}

// Buffers poses from the other player and answers "where was the car at time T?"
// Samples are placed on the *sender's* timeline (sentAt) shifted by the smallest
// delay seen so far, so bursty network arrival does not turn into visible stutter
// and unsynchronised device clocks do not matter.
class RemoteTrack {
  constructor() { this.reset(); }
  reset() { this.samples = []; this.jumps = []; this.offset = null; this.lastSentAt = 0; this.interval = 66; this.renderTime = null; this.lastNow = 0; }
  // How far in the past the opponent is drawn: ~2 update intervals, clamped.
  get delay() { return clamp(this.interval * 1.8, CONFIG.interpDelayMinMs, CONFIG.interpDelayMaxMs); }
  // The time we are drawing. It always moves forward, and when the wanted delay changes it
  // speeds up or slows down by at most 15% instead of jumping (a jump back = a visible rewind).
  clock(now) {
    const target = now - this.delay;
    if (this.renderTime === null || Math.abs(target - this.renderTime) > 600) { this.renderTime = target; this.lastNow = now; return target; }
    const dt = Math.max(0, now - this.lastNow); this.lastNow = now;
    const next = this.renderTime + dt;
    this.renderTime = next + clamp(target - next, -dt * .15, dt * .15);
    return this.renderTime;
  }
  push(pose, sentAt) {
    const received = performance.now();
    if (!Number.isFinite(sentAt) || sentAt <= 0) sentAt = Date.now();
    const raw = received - sentAt;
    this.offset = this.offset === null ? raw : Math.min(this.offset + .5, raw);
    let t = sentAt + this.offset;
    const last = this.samples[this.samples.length - 1];
    if (last) {
      if (sentAt <= this.lastSentAt) return last.t; // duplicate or out of order
      t = Math.max(t, last.t + 1);
      this.interval += (Math.min(sentAt - this.lastSentAt, 600) - this.interval) * .1;
    }
    this.lastSentAt = sentAt;
    this.samples.push({ t, x: pose.x, y: pose.y || 0, z: pose.z, angle: pose.angle, speed: pose.speed });
    // A jump's start time is placed on our timeline ONCE, the first time we hear of it. (Re-placing it with every packet would
    // nudge the whole arc whenever the clock estimate wobbles.)
    if (pose.j && !this.jumps.some(jump => jump.raw === pose.j)) {
      // If the news is already late (the jump should be under way on the timeline we are drawing), start the arc from the
      // bottom NOW instead of popping the car into the middle of its jump.
      const drawing = this.renderTime ?? performance.now() - this.delay;
      this.jumps.push({ raw: pose.j, at: Math.max(pose.j + this.offset, drawing) }); if (this.jumps.length > 4) this.jumps.shift();
    }
    while (this.samples.length > 2 && (this.samples.length > 64 || this.samples[1].t < received - 1500)) this.samples.shift();
    return t;
  }
  // Where the car was at `time`. If the vehicle can jump, pass its jump spec: the height is then rebuilt from the
  // moment the jump started, so the arc is smooth however few packets arrived during the 0.9 s in the air.
  sample(time, jump) {
    const pose = this.samplePose(time);
    return pose && jump ? { ...pose, y: this.jumpHeight(time, jump) } : pose;
  }
  jumpHeight(time, jump) {
    let start = 0;
    for (const j of this.jumps) if (j.at <= time && j.at > start) start = j.at; // the latest jump that has started by `time`
    const t = start ? (time - start) / jump.durationMs : 2;
    return t >= 0 && t < 1 ? 4 * jump.height * t * (1 - t) : 0;
  }
  samplePose(time) {
    const s = this.samples;
    if (!s.length) return null;
    const first = s[0], last = s[s.length - 1];
    if (time <= first.t) return first;
    if (time >= last.t) { // ran out of data: coast briefly along the last heading
      const ahead = Math.min(time - last.t, CONFIG.maxExtrapolationMs) / 1000;
      return clampPose({ x: last.x + Math.sin(last.angle) * last.speed * ahead, y: last.y, z: last.z + Math.cos(last.angle) * last.speed * ahead, angle: last.angle, speed: last.speed });
    }
    let i = s.length - 1;
    while (i > 0 && s[i - 1].t > time) i--;
    const a = s[i - 1], b = s[i], k = (time - a.t) / (b.t - a.t || 1);
    return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k, angle: a.angle + wrapAngle(b.angle - a.angle) * k, speed: a.speed + (b.speed - a.speed) * k };
  }
}
// netcode-helpers:end

// ============================================================================
// 05 · GAME STATE
// The variables the game keeps track of while it runs, and how a car and a round are created.
// ============================================================================
const keys = Object.create(null);
let fireHeld = false;
// One-shot ability presses (Shift = boost, F = jump): queued by the keyboard handler, used by the next simulation step.
const pendingActions = { boost: false, jump: false };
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
let stateWriteQueued = false;
let inputWriteQueued = false;
let lastPresencePoll = 0;
let lastGuestMetaPoll = 0;
let inputStream = null;
let stateStream = null;
let roomListCache = [];
let lastFrame = performance.now();
let lastStateSent = 0;
let lastInputSent = 0;
let lastHeartbeatSent = 0;

// Netcode v2 state
const remoteTrack = new RemoteTrack(); // buffered poses of the *other* player
let remoteDisplay = null;     // that player's interpolated pose for this frame
let snapshotT = 0;            // guest: timeline position of the newest host snapshot
let guestShots = [];          // guest: own shots, spawned locally for instant feedback
let guestShotSeq = 0;         // guest: counts shots so the host can spot new ones
let guestCooldownUntil = 0;   // guest: local fire cooldown (guest clock)
let lastGuestShot = null;     // guest: spawn data re-sent with every pose packet
let lastGuestHeartbeat = 0;
let lastP2ShotSeq = 0;        // host: last guest shot already processed
let p2LastShotAt = 0;         // host: when that shot arrived (host clock)
let netMs = 0;                // smoothed Firebase write latency shown in the HUD
let lastNetworkError = -1e9;
let worldMode = false;        // true while the player is in the open world (world.js); false in the 1v1 arena
let guestReplay = false;      // guest: has pressed PLAY AGAIN this round
let reportedShells = new Set();   // guest: host shells already judged against our car (each is judged once)
let hiddenShells = new Set();     // guest: shells that hit us, so they stop being drawn
let guestHitSeq = 0, lastGuestHitId = '', lastJumpSent = 0; // guest: "this shell hit me" message, and the last jump we announced
let lastP2HitSeq = 0;             // host: last hit message from the guest already handled
let leaveArmedUntil = 0;      // LEAVE in the middle of a match needs a second click within 3 s
let hostClockOffset = 0;      // guest: host Unix clock minus guest Unix clock (devices are rarely in sync)
let hostClockKnown = false;
let lastShownStatus = '';     // for the one-shot "GO!" flash
let goUntil = 0;

// The guest's packet: its own car pose (it owns its movement) plus the latest shot it fired.
function blankInput() { return { pose: false, round: 0, replay: false, hitSeq: 0, hitId: '', j: 0, x: 0, z: 0, y: 0, angle: 0, speed: 0, shotSeq: 0, shotX: 0, shotZ: 0, shotAngle: 0, sentAt: 0 }; }
function makeCar(id, x, z, angle, vehicle) {
  return { id, x, y: 0, angle, z, speed: 0, health: vehicle.maxHealth, maxHealth: vehicle.maxHealth, cooldownUntil: 0, eliminated: false, vehicle: vehicle.id };
}
function createRoundState(status = 'waiting') {
  const own = typeof matchVehicleId === 'function' ? matchVehicleId() : selectedCar().id;
  const p1Car = vehicleById(roomMeta?.hostVehicle || own);
  const p2Car = vehicleById(roomMeta?.guestVehicle || own);
  return {
    version: 2,
    match: { status, countdownEndsAt: 0, winner: null, finishedAt: 0, round: 0, replay: { p1: false, p2: false } },
    cars: {
      p1: makeCar('p1', 0, -15, 0, p1Car),
      p2: makeCar('p2', 0, 15, Math.PI, p2Car),
    },
    projectiles: [],
  };
}
function selectedCar() { return VEHICLES[selectedCarIndex]; }
function vehicleById(id) { return VEHICLES.find(vehicle => vehicle.id === id) || (typeof tunedVehicle === 'function' && tunedVehicle(id)) || VEHICLES[0]; } // (a vehicle with upgrades has an id like "roadster~e2n1s0g1": repair.js)
function vehicleOf(car) { return vehicleById(car.vehicle); }
function ownCar() { return state.cars[ownPlayerKey()]; }

// ============================================================================
// 06 · FIREBASE REST RELAY
// Plain web requests to your Realtime Database. Rooms live under road-rumble/rooms.
// ============================================================================
function databaseReady(target = ui.menuStatus) {
  databaseUrl = normalizeUrl(ui.firebase.value);
  if (!/^https:\/\/.+\.(firebaseio\.com|firebasedatabase\.app)$/.test(databaseUrl)) {
    target.textContent = 'Enter a valid Firebase Realtime Database URL in Network Settings.';
    return false;
  }
  storageSet(URL_KEY, databaseUrl);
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
// The colour of your car as you see it in town: your paint, or the factory colour.
function matchColour() {
  const vehicle = vehicleById(typeof matchVehicleId === 'function' ? matchVehicleId() : selectedCar().id);
  return (typeof garagePaintFor === 'function' && garagePaintFor(vehicle.id)) || vehicle.paint.p1.body;
}
// The colour to draw a match car in. It comes over the network, so anything that is not a colour is ignored.
function arenaColour(key, car) {
  const sent = key === 'p1' ? roomMeta?.hostColour : roomMeta?.guestColour;
  return /^#[0-9a-f]{6}$/i.test(sent) ? sent : vehicleOf(car).paint.p1.body;
}
function playerRecord(name) {
  return { id: randomId('driver'), name, vehicle: typeof matchVehicleId === 'function' ? matchVehicleId() : selectedCar().id, colour: matchColour(), joinedAt: Date.now(), lastSeenAt: Date.now() };
}
// ============================================================================
// 07 · ACCOUNTS, UNIQUE DRIVER NAMES AND THE LEADERBOARD
// Anonymous sign-in, claiming a name, the top-10 list. Needs FIREBASE_API_KEY (section 1).
// ============================================================================
// Every browser signs in anonymously with Firebase Authentication (REST), which gives it a stable user id.
//  - A driver name is claimed at  usernames/<lowercase name>  and can belong to one user id only.
//  - Each player's record lives at  leaderboard/<user id>  (wins + matches played).
// The database rules enforce both. With no FIREBASE_API_KEY set, none of this is active and the game
// plays as before (no unique names, no leaderboard).
const RANKED = !!FIREBASE_API_KEY;
let authState = loadAuth(), authPromise = null;
let claimedName = storageGet(CLAIM_KEY) || '';
let identityBusy = false, myStats = null, recordedMatch = '', hintTimer = 0, hintSeq = 0;

function nameKey(name) { return name.toLowerCase(); }
function dbBase() { return normalizeUrl(ui.firebase.value); }
function dbBaseValid() { return /^https:\/\/.+\.(firebaseio\.com|firebasedatabase\.app)$/.test(dbBase()); }
function rankedUrl(path, token = '', query = '') {
  const params = [token ? `auth=${encodeURIComponent(token)}` : '', query].filter(Boolean).join('&');
  return `${dbBase()}/road-rumble/${path}.json${params ? `?${params}` : ''}`;
}
const JSON_HEADERS = { 'Content-Type': 'application/json' };
const isDenied = (response, body) => response.status === 401 && /permission denied/i.test(String(body?.error || ''));

// --- sign-in -------------------------------------------------------------
function loadAuth() {
  try {
    const saved = JSON.parse(storageGet(AUTH_KEY) || 'null');
    if (saved?.uid && saved?.refreshToken) return { uid: saved.uid, refreshToken: saved.refreshToken, idToken: '', expiresAt: 0 };
  } catch { /* corrupt entry: start fresh */ }
  return { uid: '', refreshToken: '', idToken: '', expiresAt: 0 };
}
function setAuth(uid, idToken, refreshToken, expiresInSeconds) {
  authState = { uid, idToken, refreshToken, expiresAt: Date.now() + expiresInSeconds * 1000 };
  storageSet(AUTH_KEY, JSON.stringify({ uid, refreshToken })); // the refresh token is what keeps the same identity after a reload
}
function ensureAuth() {
  if (!RANKED) return Promise.reject(new Error('no Firebase API key set in game.js'));
  if (authState.idToken && Date.now() < authState.expiresAt - 60000) return Promise.resolve(authState);
  authPromise ||= (async () => {
    try {
      if (authState.refreshToken) {
        const refreshed = await fetch(`https://securetoken.googleapis.com/v1/token?key=${FIREBASE_API_KEY}`, {
          method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: `grant_type=refresh_token&refresh_token=${encodeURIComponent(authState.refreshToken)}`,
        });
        if (refreshed.ok) { const data = await refreshed.json(); setAuth(data.user_id, data.id_token, data.refresh_token, Number(data.expires_in) || 3600); return authState; }
        // Only a 400 means "this account no longer exists". Anything else (outage, rate limit) must NOT create a new identity.
        if (refreshed.status !== 400) throw new Error(`sign-in service unavailable (${refreshed.status})`);
        if (typeof hasLicence === 'function' && hasLicence()) throw new Error('your licence sign-in expired: open your licence again with your PIN');
      }
      const created = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${FIREBASE_API_KEY}`, {
        method: 'POST', headers: JSON_HEADERS, body: JSON.stringify({ returnSecureToken: true }),
      });
      const data = await created.json().catch(() => ({}));
      if (!created.ok) throw new Error(data.error?.message || `sign-in failed (${created.status})`);
      setAuth(data.localId, data.idToken, data.refreshToken, Number(data.expiresIn) || 3600);
      return authState;
    } finally { authPromise = null; }
  })();
  return authPromise;
}

// --- unique names --------------------------------------------------------
// Returns 'ok' or 'taken'. The database decides atomically, so two players can never both get the same name.
async function claimDriverName(name) {
  const auth = await ensureAuth();
  if (claimedName === name) return 'ok';
  const response = await fetch(rankedUrl(`usernames/${encodeURIComponent(nameKey(name))}`, auth.idToken), { method: 'PUT', headers: JSON_HEADERS, body: JSON.stringify({ uid: auth.uid, name }) });
  const body = await response.json().catch(() => null);
  if (isDenied(response, body)) return 'taken';
  if (!response.ok) throw new Error(body?.error || `claim failed (${response.status})`);
  const previous = claimedName; claimedName = name; storageSet(CLAIM_KEY, name);
  if (previous && nameKey(previous) !== nameKey(name)) { // renamed: free the old name for others
    fetch(rankedUrl(`usernames/${encodeURIComponent(nameKey(previous))}`, auth.idToken), { method: 'DELETE' }).catch(() => {});
  }
  syncLeaderboardName(auth, name);
  if (typeof syncLicenceName === 'function') syncLicenceName(auth, name); // keep the licence's name in step (licence.js)
  return 'ok';
}
async function syncLeaderboardName(auth, name) { // keep an existing leaderboard entry showing the current name
  try {
    const url = rankedUrl(`leaderboard/${auth.uid}`, auth.idToken);
    const entry = await (await fetch(url)).json();
    if (entry && entry.name !== name) await fetch(url, { method: 'PATCH', headers: JSON_HEADERS, body: JSON.stringify({ name }) });
    refreshMyStats();
  } catch { /* best effort */ }
}
// Used by HOST and JOIN: checks the format, then claims the name. Returns the name, or null (with the reason shown).
async function ensureDriver(target) {
  const name = cleanName(ui.username.value); ui.username.value = name;
  if (name.length < 2) { target.textContent = 'Enter a driver name with at least two characters.'; return null; }
  saveDriverName(name);
  if (!RANKED) return name;
  if (identityBusy) return null;
  identityBusy = true;
  try {
    target.textContent = 'Checking your driver name…';
    if ((await claimDriverName(name)) === 'taken') { target.textContent = `“${name}” is already taken by another driver. Pick a different name.`; scheduleNameHint(0); return null; }
    return name;
  } catch (error) {
    target.textContent = `Could not verify your driver name (${error.message}). Check the API key, Anonymous sign-in and database rules.`;
    return null;
  } finally { identityBusy = false; }
}
// Live "available / taken" hint under the name field.
function scheduleNameHint(delay = 450) {
  clearTimeout(hintTimer);
  if (!RANKED || !ui.nameHint) return;
  const name = cleanName(ui.username.value);
  if (name.length < 2 || !dbBaseValid()) { showNameHint('', ''); return; }
  hintTimer = setTimeout(() => checkNameHint(name), delay);
}
function showNameHint(text, tone) { if (ui.nameHint) { ui.nameHint.textContent = text; ui.nameHint.className = `name-hint ${tone}`.trim(); } }
async function checkNameHint(name) {
  const sequence = ++hintSeq;
  try {
    const response = await fetch(rankedUrl(`usernames/${encodeURIComponent(nameKey(name))}`));
    const entry = await response.json();
    if (sequence !== hintSeq) return; // a newer keystroke superseded this check
    if (!response.ok) { showNameHint('', ''); return; }
    if (!entry) showNameHint('✓ AVAILABLE', 'ok');
    else if (entry.uid && entry.uid === authState.uid) showNameHint('✓ THIS IS YOUR NAME', 'ok');
    else showNameHint('✗ TAKEN — CHOOSE ANOTHER', 'bad');
  } catch { if (sequence === hintSeq) showNameHint('', ''); }
}

// --- leaderboard ---------------------------------------------------------
const winRate = entry => entry.played ? Math.round(entry.wins / entry.played * 100) : 0;
function statsText(stats) { return stats ? `YOUR RECORD · ${stats.wins} WIN${stats.wins === 1 ? '' : 'S'} · ${stats.played} MATCH${stats.played === 1 ? '' : 'ES'} · ${winRate(stats)}%` : ''; }
function renderMyStats() { if (ui.myStats) ui.myStats.textContent = statsText(myStats); }
async function refreshMyStats() {
  if (!RANKED || !authState.uid || !dbBaseValid()) return;
  try {
    const response = await fetch(rankedUrl(`leaderboard/${authState.uid}`));
    if (!response.ok) return;
    const entry = await response.json();
    myStats = entry ? { wins: Number(entry.wins) || 0, played: Number(entry.played) || 0 } : null;
    renderMyStats();
  } catch { /* offline: keep what is shown */ }
}
// Top 10 by wins (fewer matches played breaks ties, then name). Firebase returns filtered data unordered, so sort here.
async function fetchLeaderboard() {
  const response = await fetch(rankedUrl('leaderboard', '', 'orderBy=%22wins%22&limitToLast=10'));
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error || `HTTP ${response.status}`);
  return Object.entries(data || {})
    .map(([uid, value]) => ({ uid, name: String(value?.name || '?'), wins: Number(value?.wins) || 0, played: Number(value?.played) || 0 }))
    .sort((a, b) => b.wins - a.wins || a.played - b.played || a.name.toLowerCase().localeCompare(b.name.toLowerCase()));
}
function leaderboardMessage(text) {
  if (!ui.leaderboardList) return;
  ui.leaderboardList.textContent = '';
  const note = document.createElement('p'); note.className = 'empty-rooms'; note.textContent = text; ui.leaderboardList.append(note);
}
function renderLeaderboard(rows) {
  if (!rows.length) { leaderboardMessage('No results yet. Win a match to claim the top spot!'); return; }
  const list = ui.leaderboardList; list.textContent = '';
  const cell = (row, text, className = '') => { const span = document.createElement('span'); span.textContent = text; if (className) span.className = className; row.append(span); };
  const head = document.createElement('div'); head.className = 'lb-row lb-head';
  ['#', 'DRIVER', 'WINS', 'MATCHES', 'WIN %'].forEach(label => cell(head, label)); list.append(head);
  rows.forEach((entry, index) => {
    const row = document.createElement('div'); row.className = `lb-row${entry.uid === authState.uid ? ' lb-me' : ''}`;
    cell(row, String(index + 1), `lb-rank rank-${index + 1}`); cell(row, entry.name, 'lb-name');
    cell(row, String(entry.wins)); cell(row, String(entry.played)); cell(row, `${winRate(entry)}%`);
    list.append(row);
  });
}
async function loadLeaderboard() {
  if (!ui.leaderboardList) return;
  if (!RANKED) { leaderboardMessage('The leaderboard is not set up yet. Add your Firebase Web API key to game.js.'); return; }
  if (!dbBaseValid()) { leaderboardMessage('Enter a valid Firebase Realtime Database URL in Network Settings.'); return; }
  ui.leaderboardStatus.textContent = 'Loading…';
  try {
    renderLeaderboard(await fetchLeaderboard());
    await refreshMyStats(); ui.leaderboardStatus.textContent = statsText(myStats);
  } catch (error) { leaderboardMessage(`Could not load the leaderboard (${error.message}).`); ui.leaderboardStatus.textContent = ''; }
}
// Both players record their own result when a match ends (once per match). The database rules only let a
// player change their own entry and only by +1 at a time. Note: results are still reported by the players' own
// browsers, so this is honour-system for friends, not tamper-proof (that would need server-side code).
async function recordResult(won) {
  if (!RANKED || !claimedName) return;
  const auth = await ensureAuth(), url = rankedUrl(`leaderboard/${auth.uid}`, auth.idToken);
  const read = await fetch(url);
  if (!read.ok) throw new Error(`read failed (${read.status})`);
  const current = await read.json();
  const wins = (Number(current?.wins) || 0) + (won ? 1 : 0), played = (Number(current?.played) || 0) + 1;
  const write = await fetch(url, { method: 'PUT', headers: JSON_HEADERS, body: JSON.stringify({ name: claimedName, wins, played }) });
  if (!write.ok) throw new Error(`write failed (${write.status})`);
  myStats = { wins, played }; renderMyStats();
  if (ui.resultStats) setText(ui.resultStats, `RANKED · ${won ? '+1 WIN · ' : ''}${wins} WIN${wins === 1 ? '' : 'S'} TOTAL`);
}
function checkMatchResult() {
  if (!RANKED || !room || state.match.status !== 'finished') return;
  const id = `${room}:${state.match.round}`;
  if (recordedMatch === id) return;
  recordedMatch = id;
  recordResult(state.match.winner === ownPlayerKey()).catch(error => {
    console.warn('Result not recorded:', error);
    if (ui.resultStats) setText(ui.resultStats, 'RESULT NOT RECORDED');
  });
}
function openLeaderboard() { showLeaderboard(); loadLeaderboard(); }

// ============================================================================
// 08 · 3D ARENA
// The scene, camera, lights, floor and walls.
// ============================================================================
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

const arenaGroup = new THREE.Group(); scene.add(arenaGroup); // everything that belongs to the 1v1 arena (hidden while in the open world)
// The arena's floor, walls and scenery are built by arena.js (a different set for each arena the host can pick); the classic one is shown until a room says otherwise.
if (typeof applyArena === 'function') applyArena('classic');

function makeLabel(text, color) {
  const labelCanvas = document.createElement('canvas'); labelCanvas.width = 256; labelCanvas.height = 72;
  const ctx = labelCanvas.getContext('2d'); ctx.clearRect(0, 0, 256, 72);
  ctx.fillStyle = '#10151f'; ctx.beginPath(); ctx.roundRect(4, 5, 248, 61, 18); ctx.fill();
  const shade = new THREE.Color(color), hsl = shade.getHSL({}, THREE.SRGBColorSpace);
  if (hsl.l < .55) shade.setHSL(hsl.h, hsl.s, .68, THREE.SRGBColorSpace);   // dark paint would not show on the dark tag
  ctx.fillStyle = `#${shade.getHexString()}`; ctx.font = '800 30px Arial'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, 128, 36, 236);
  const texture = new THREE.CanvasTexture(labelCanvas); const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true })); sprite.scale.set(3.8, 1.07, 1); return sprite;
}
// ============================================================================
// 09 · 3D VEHICLE MODELS
// What each vehicle looks like. Colours come from vehicles.js; shapes are built here.
// ============================================================================
// Each vehicle's `model` (set in vehicles.js) picks one of the builders below. A model is a group of simple
// boxes and cylinders, built facing +z (the front is +z, the rear is -z). Paint comes from vehicles.js.
const material = (color, props = {}) => new THREE.MeshStandardMaterial({ color, roughness: .5, ...props });
function addBox(group, size, mat, position, rotationX = 0) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), mat);
  mesh.position.set(...position); mesh.rotation.x = rotationX; mesh.castShadow = true; group.add(mesh); return mesh;
}
// Cylinders stand up by default; pass a rotation to lay them on their side (wheels, barrels).
function addCylinder(group, [radius, length, segments = 14], mat, position, rotation = [0, 0, 0]) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, length, segments), mat);
  mesh.position.set(...position); mesh.rotation.set(...rotation); mesh.castShadow = true; group.add(mesh); return mesh;
}
// A box-car wheel that can spin and steer (animated by glbCarAnimate). The five-sided hubcap makes the spin visible.
function addWheel(group, radius, width, mat, x, z) {
  const node = new THREE.Group(), spin = new THREE.Group(); node.position.set(x, radius, z); node.add(spin); group.add(node);
  addCylinder(spin, [radius, width], mat, [0, 0, 0], [0, 0, Math.PI / 2]);
  addCylinder(spin, [radius * .55, .08, 5], material('#c3ccd4', { metalness: .6, roughness: .35 }), [Math.sign(x) * (width / 2 + .03), 0, 0], [0, 0, Math.PI / 2]);
  (group.userData.wheels ||= { all: [], radius }).all.push({ node, spin, front: z > 0 });
}
const VEHICLE_MODELS = {
  car130: glbCarSpec({ url: 'models/130.glb', labelHeight: 3.4, rearZ: -3.1, bytes: 2879728, length: 6.2, paintName: 'body', wheelMaterials: ['tire', 'w_chrome', 'w_gold'] }),
  pantera: glbCarSpec({ url: 'models/pantera.glb', labelHeight: 3.4, rearZ: -3.1, bytes: 853964, length: 6.2, paintName: '2_-_Default', wheelMaterials: ['Material_39'], skip: ['Material_44'] }),
  e46: glbCarSpec({ url: 'models/e46.glb', labelHeight: 3.4, rearZ: -3.1, bytes: 10482404, length: 6.3, loose: true, solid: true }),
  lfa: glbCarSpec({ url: 'models/lexus_lfa_nurburgring_package.glb', labelHeight: 3.4, rearZ: -3.1, bytes: 4377376, length: 6.2, paintName: 'Material.001', wheelNodes: 'wheel', skip: ['Material.004'] }),
  gullwing: glbCarSpec({ url: 'models/mercedes-benz_300_sl_gullwing.glb', labelHeight: 3.4, rearZ: -3.1, bytes: 3492776, length: 6.2, paintName: 'main_color', loose: true }),
  whiplash: glbCarSpec({ url: 'models/whiplash.glb', labelHeight: 3.4, rearZ: -3.1, bytes: 5132500, length: 6, yaw: -Math.PI / 2, wheelNodes: 'Cylinder' }),   // a .glb model file (glbcar.js)
  car: {
    labelHeight: 3.25, rearZ: -2.65,
    build(group, paint) {
      const dark = material('#111821', { roughness: .7 }), tire = material('#0d1218', { roughness: .9 });
      addBox(group, [3.2, .75, 5.3], material(paint.body, { metalness: .25, roughness: .28 }), [0, .78, 0]);                  // body
      addBox(group, [2.8, .2, 1.35], material('#151c24', { roughness: .4 }), [0, 1.12, 1.35]);                                // hood
      addBox(group, [2.46, .78, 2.32], material(paint.accent, { metalness: .15, roughness: .08 }), [0, 1.43, -.25]);          // cabin
      for (const z of [-2.68, 2.68]) addBox(group, [3.28, .26, .28], dark, [0, .48, z]);                                      // bumpers
      for (const [x, z] of [[-1.66, -1.62], [1.66, -1.62], [-1.66, 1.62], [1.66, 1.62]]) addWheel(group, .55, .42, tire, x, z); // wheels
    },
  },
  tank: {
    labelHeight: 4.1, rearZ: -2.85,
    build(group, paint) {
      const hull = material(paint.body, { metalness: .3, roughness: .45 }), armor = material(paint.accent, { metalness: .25, roughness: .4 });
      const steel = material('#2a323b', { metalness: .4, roughness: .6 }), rubber = material('#10161d', { roughness: .9 });
      for (const side of [-1, 1]) {
        addBox(group, [1.05, .95, 5.7], rubber, [side * 1.95, .6, 0]);                                                         // track
        addBox(group, [1.3, .22, 5.9], steel, [side * 1.95, 1.15, 0]);                                                         // fender
        for (const z of [-2.1, -1.05, 0, 1.05, 2.1]) addCylinder(group, [.46, 1.12], steel, [side * 1.95, .55, z], [0, 0, Math.PI / 2]); // road wheels
      }
      addBox(group, [3.0, .9, 4.9], hull, [0, 1.3, 0]);                                                                        // hull
      addBox(group, [2.9, .55, 1.5], hull, [0, 1.15, 2.7], .35);                                                               // sloped front armour
      addBox(group, [2.2, .85, 2.5], hull, [0, 2.1, -.35]);                                                                    // turret
      addBox(group, [1.8, .3, 1.6], armor, [0, 2.65, -.35]);                                                                   // turret roof
      addCylinder(group, [.55, .35, 16], steel, [.6, 2.95, -.7]);                                                              // hatch
      addCylinder(group, [.26, 3.8], steel, [0, 2.15, 2.1], [Math.PI / 2, 0, 0]);                                              // cannon barrel
      addCylinder(group, [.38, .6], armor, [0, 2.15, 4.05], [Math.PI / 2, 0, 0]);                                              // muzzle brake
    },
  },
  roadster: {
    labelHeight: 3.0, rearZ: -2.75,
    build(group, paint) {
      const body = material(paint.body, { metalness: .35, roughness: .22 }), dark = material('#141b23', { roughness: .6 });
      const glass = material(paint.accent, { metalness: .1, roughness: .05, transparent: true, opacity: .75 }), trim = material('#f4f7fa', { metalness: .3, roughness: .3 });
      addBox(group, [3.0, .5, 5.5], body, [0, .62, 0]);                                                                        // low body
      addBox(group, [2.6, .32, 2.0], body, [0, .78, 2.3], .22);                                                                // long sloping nose
      addBox(group, [2.7, .4, 1.6], body, [0, .85, -2.0]);                                                                     // rear deck
      addBox(group, [1.9, .3, 1.7], dark, [0, .9, -.45]);                                                                      // open cockpit
      addBox(group, [2.3, .55, .12], glass, [0, 1.25, .5], -.5);                                                               // windshield, leaning back
      addBox(group, [2.6, .12, .7], trim, [0, 1.45, -2.45]);                                                                   // rear wing
      for (const x of [-.9, .9]) addBox(group, [.1, .55, .1], dark, [x, 1.15, -2.4]);                                          // wing struts
      for (const [x, z] of [[-1.58, -1.7], [1.58, -1.7], [-1.58, 1.7], [1.58, 1.7]]) addWheel(group, .58, .5, dark, x, z); // wheels
    },
  },
};
// Exhaust flame shown while a vehicle with a boost is boosting (also on the rival's screen: it is switched on by speed).
function makeFlame(rearZ) {
  const flame = new THREE.Mesh(new THREE.ConeGeometry(.55, 2.2, 12), new THREE.MeshBasicMaterial({ color: '#ff9a2e' }));
  flame.rotation.x = -Math.PI / 2; flame.position.set(0, .7, rearZ - 1.1); flame.visible = false; return flame;
}
// side is 'p1' or 'p2' (picks the paint); label is the floating name tag ('P1' / 'P2'), or nothing for the menu preview.
// bodyColour (optional) repaints the body: the open world uses it for the colour a player chose at the dealership.
function makeVehicleModel(vehicle, side, label, bodyColour) {
  const spec = VEHICLE_MODELS[vehicle.model] || VEHICLE_MODELS.car, paint = { ...(vehicle.paint[side] || vehicle.paint.p1), ...(bodyColour ? { body: bodyColour } : {}) };
  const group = new THREE.Group(); spec.build(group, paint);
  if (vehicle.tune && typeof addUpgradeParts === 'function') addUpgradeParts(group, vehicle, spec, paint); // exhausts, nitro bottles, guns ... (repair.js)
  if (vehicle.boost) { group.userData.flame = makeFlame(spec.rearZ); group.add(group.userData.flame); }
  if (label) { const sprite = makeLabel(label, paint.body); sprite.position.set(0, spec.labelHeight, 0); group.add(sprite); }
  return group;
}
const carModels = {};
const projectileMaterials = {
  p1: new THREE.MeshStandardMaterial({ color: '#b9f0ff', emissive: '#2482a6', emissiveIntensity: 1.2 }),
  p2: new THREE.MeshStandardMaterial({ color: '#ffd1d1', emissive: '#bd3737', emissiveIntensity: 1.2 }),
};
function ensureCarModel(key, car) {
  // in town: the owner's chosen paint (dealership.js). In a match: the colour each driver brought.
  const arena = !worldMode, paintKey = arena ? arenaColour(key, car) : key === 'p1' && typeof garagePaintFor === 'function' ? garagePaintFor(car.vehicle) : '';
  if (arena) paintMatchHud(key, paintKey);   // every frame: a new arena brings new start pads
  const now = carModels[key]?.userData;
  if (now && now.vehicle === car.vehicle && now.arena === arena && (now.paintKey || '') === paintKey) return;
  if (carModels[key]) scene.remove(carModels[key]);
  carModels[key] = makeVehicleModel(vehicleOf(car), 'p1', key.toUpperCase(), paintKey);
  Object.assign(carModels[key].userData, { vehicle: car.vehicle, paintKey, arena });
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
let previewCar = makeVehicleModel(VEHICLES[0], 'p1'); previewScene.add(previewCar);
const previewGround = new THREE.Mesh(new THREE.CircleGeometry(5.3, 48), new THREE.MeshStandardMaterial({ color: '#71aa55', roughness: 1 })); previewGround.rotation.x = -Math.PI / 2; previewGround.position.y = -.04; previewScene.add(previewGround);
// Only draw the menu preview while the menu is visible (it used to keep a second WebGL scene running during matches).
function animatePreview(time) { if (!ui.menu.classList.contains('hidden')) { previewCar.rotation.y = time * .0007; previewRenderer.render(previewScene, previewCamera); } requestAnimationFrame(animatePreview); }
requestAnimationFrame(animatePreview);

// ============================================================================
// 10 · MENU SCREENS
// Vehicle picker, room list, switching between menu / join / leaderboard / game.
// ============================================================================
// Shows the selected vehicle: name, description, stat bars (each bar is relative to the best vehicle in that stat) and abilities.
function updateCarPicker() {
  const vehicle = selectedCar();
  ui.carName.textContent = vehicle.name; ui.carDescription.textContent = vehicle.description; ui.selectCar.textContent = '✓ SELECTED';
  renderVehicleStats(vehicle); storageSet(VEHICLE_KEY, vehicle.id);
  if (previewCar?.userData.vehicle !== vehicle.id) {
    previewScene.remove(previewCar); previewCar = makeVehicleModel(vehicle, 'p1'); previewCar.userData.vehicle = vehicle.id; previewScene.add(previewCar);
  }
}
function renderVehicleStats(vehicle) {
  if (!ui.carStats) return;
  const best = measure => Math.max(...VEHICLES.map(measure));
  const rows = [
    ['HEALTH', vehicle.maxHealth / best(v => v.maxHealth), `${vehicle.maxHealth} HP`],
    ['SPEED', vehicle.topSpeed / best(v => v.topSpeed), `${Math.round(vehicle.topSpeed * 10)} KM/H`],
    ['DAMAGE', vehicle.damage / best(v => v.damage), `${vehicle.damage} PER HIT`],
    ['FIRE RATE', (1 / vehicle.fireCooldownMs) / best(v => 1 / v.fireCooldownMs), `1 SHOT / ${vehicle.fireCooldownMs / 1000}S`],
  ];
  ui.carStats.textContent = '';
  for (const [label, share, value] of rows) {
    const row = document.createElement('div'); row.className = 'stat-row';
    const name = document.createElement('span'); name.textContent = label;
    const bar = document.createElement('i'); bar.style.setProperty('--v', String(Math.round(share * 100) / 100));
    const number = document.createElement('b'); number.textContent = value;
    row.append(name, bar, number); ui.carStats.append(row);
  }
  if (ui.carAbilities) {
    const abilities = [];
    if (vehicle.boost) abilities.push(`SHIFT · BOOST — ${vehicle.boost.cooldownMs / 1000}S COOLDOWN`);
    if (vehicle.jump) abilities.push(`F · JUMP — ${vehicle.jump.cooldownMs / 1000}S COOLDOWN`);
    ui.carAbilities.textContent = abilities.join('\n') || 'NO SPECIAL ABILITIES';
  }
}
function validatePlayer(target) {
  const name = cleanName(ui.username.value); ui.username.value = name;
  if (name.length < 2) { target.textContent = 'Enter a driver name with at least two characters.'; return null; }
  saveDriverName(name);
  return name;
}
function releaseControls() { for (const key of Object.keys(keys)) keys[key] = false; fireHeld = false; clearActions(); }
// Leaving the open world (world.js) whenever one of the arena's screens is shown.
function exitWorldMode() { if (worldMode && typeof leaveWorld === 'function') leaveWorld(); }
function showLeaderboard() { exitWorldMode(); ui.licenceScreen?.classList.add('hidden'); ui.menu.classList.add('hidden'); ui.join.classList.add('hidden'); ui.leaderboardScreen?.classList.remove('hidden'); }
function showMenu() { exitWorldMode(); releaseControls(); ui.licenceScreen?.classList.add('hidden'); ui.leaderboardScreen?.classList.add('hidden'); refreshMyStats(); ui.join.classList.add('hidden'); ui.game.classList.add('hidden'); ui.menu.classList.remove('hidden'); }
function showJoin() { exitWorldMode(); ui.licenceScreen?.classList.add('hidden'); ui.menu.classList.add('hidden'); ui.join.classList.remove('hidden'); }
function showGame() { if (typeof closeArenaHub === 'function') closeArenaHub(true); exitWorldMode(); releaseControls(); ui.licenceScreen?.classList.add('hidden'); ui.menu.classList.add('hidden'); ui.join.classList.add('hidden'); ui.game.classList.remove('hidden'); ui.roomDisplay.textContent = room; fitRenderer(); }
function updateRoomList() {
  const query = cleanName(ui.hostSearch.value).toLowerCase();
  const filtered = roomListCache.filter(item => item.meta.hostName.toLowerCase().includes(query));
  ui.roomList.textContent = '';
  if (!filtered.length) { const empty = document.createElement('p'); empty.className = 'empty-rooms'; empty.textContent = query ? 'No open rooms match that driver.' : 'No public rooms are waiting right now.'; ui.roomList.append(empty); return; }
  for (const item of filtered) {
    const row = document.createElement('div'); row.className = 'room-row';
    const identity = document.createElement('div'); const name = document.createElement('strong'); const detail = document.createElement('small'); name.textContent = item.meta.hostName;
    const bet = roomBetOf(item), arenaName = arenaById(item.meta.arena).name; detail.textContent = `ROOM ${item.code} · ${arenaName}`; identity.append(name, detail);
    if (bet) { const tag = document.createElement('em'); tag.className = 'bet-tag'; tag.textContent = `${betMoney(bet)} BET`; identity.append(tag); }
    const join = document.createElement('button'); join.type = 'button'; join.textContent = 'JOIN'; const short = bet && !canAffordBet(bet); join.disabled = !!short; if (short) join.title = `You need ${betMoney(bet)}`;
    join.addEventListener('click', () => { ui.roomCode.value = item.code; joinRoom(); });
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

// ============================================================================
// 11 · ROOM LIFECYCLE
// Hosting, joining, polling, the countdown, and leaving.
// ============================================================================
// options (from the arena screen): { arena: which arena, bet: money each player puts in (0 = none), public: listed under JOIN }
async function hostRoom(options = {}) {
  if (!databaseReady(ui.menuStatus)) return;
  const arenaId = arenaById(options.arena).id, bet = typeof garage !== 'undefined' && garage ? arenaCleanBet(options.bet) : 0;
  if (bet && !canAffordBet(bet)) { setMenuStatus(`You need ${betMoney(bet)} to host this bet.`); return; }
  const name = await ensureDriver(ui.menuStatus); if (!name) return;
  role = 'host'; room = randomRoom(); roomMeta = { hostName: name, hostVehicle: typeof matchVehicleId === 'function' ? matchVehicleId() : selectedCar().id, guestName: '', guestVehicle: '', hostColour: matchColour(), guestColour: '', public: options.public !== false, arena: arenaId, bet, status: 'waiting', createdAt: Date.now(), hostSeenAt: Date.now() }; state = createRoundState('waiting'); applyArena(arenaId);
  remoteInput = blankInput(); remoteTrack.reset(); lastP2ShotSeq = 0; lastP2HitSeq = 0; p2LastShotAt = 0;
  setMenuStatus('Creating your public room…');
  const record = { meta: roomMeta, players: { p1: playerRecord(name) }, inputs: { p1: blankInput(), p2: blankInput() }, state: packState() };
  try {
    await roomRequest('', 'PUT', record); showGame(); updateHud(); ui.connection.textContent = 'ROOM ONLINE — WAITING FOR RIVAL'; startHostPolling();
  } catch { setMenuStatus('Could not reach Firebase. Check the database URL and rules.'); role = null; }
}
async function joinRoom() {
  if (!databaseReady(ui.joinStatus)) return;
  room = cleanCode(ui.roomCode.value); ui.roomCode.value = room;
  if (room.length < 4) { setJoinStatus('Enter the host’s room code.'); return; }
  const name = await ensureDriver(ui.joinStatus); if (!name) { room = ''; return; }
  role = 'guest'; guestPrediction = null; hostClockOffset = 0; hostClockKnown = false; setJoinStatus('Joining the room…');
  guestShots = []; guestShotSeq = 0; guestCooldownUntil = 0; lastGuestShot = null; remoteTrack.reset();
  guestHitSeq = 0; lastGuestHitId = ''; lastJumpSent = 0; reportedShells.clear(); hiddenShells.clear();
  try {
    const existing = await roomRequest();
    if (!existing?.meta || existing.meta.status !== 'waiting' || existing.players?.p2) throw new Error('Unavailable room');
    const bet = arenaCleanBet(existing.meta.bet);
    if (bet && !canAffordBet(bet)) throw new RoomRefused(`This room has a ${betMoney(bet)} bet. You need that much to join.`);
    applyArena(existing.meta.arena);   // the guest plays in the arena the host chose
    await Promise.all([roomRequest('players/p2', 'PUT', playerRecord(name)), roomRequest('inputs/p2', 'PUT', blankInput())]);
    await roomRequest('meta', 'PATCH', { guestName: name, guestColour: matchColour(), guestSeenAt: Date.now() });
    state = existing.state ? normalizeState(existing.state) : createRoundState('waiting'); roomMeta = { ...existing.meta, guestName: name, guestColour: matchColour() }; showGame(); updateHud(); ui.connection.textContent = 'JOINED — WAITING FOR HOST'; startGuestPolling();
  } catch (error) { setJoinStatus(error instanceof RoomRefused ? error.message : 'That room is unavailable. Refresh the list or check the room code.'); role = null; }
}
class RoomRefused extends Error {} // a room that exists but this player may not join (for example a bet they cannot afford)
function closeRealtimeStreams() {
  if (inputStream) inputStream.close();
  if (stateStream) stateStream.close();
  inputStream = null; stateStream = null;
}
function bindFirebaseStream(stream, onData) {
  // Firebase REST emits named SSE events (`put` and `patch`). Each one is applied
  // to a local copy of the listened-to node, and the *whole* node is handed on.
  let cache = null;
  const handle = event => {
    try {
      const packet = JSON.parse(event.data);
      if (!packet || typeof packet !== 'object') return; // keep-alive
      cache = applyStreamPacket(event.type, cache, packet);
      if (cache && typeof cache === 'object') onData(cache);
    } catch (error) { console.warn('Ignored a bad stream event:', error); }
  };
  stream.addEventListener('put', handle);
  stream.addEventListener('patch', handle);
}
function openHostInputStream() {
  if (!window.EventSource || !room) return;
  if (inputStream) inputStream.close();
  inputStream = new EventSource(roomUrl('inputs/p2'));
  bindFirebaseStream(inputStream, acceptGuestPacket);
  inputStream.onerror = () => {
    inputStream?.close(); inputStream = null;
    ui.connection.textContent = 'INPUT STREAM RECONNECTING…';
  };
}
function openGuestStateStream() {
  if (!window.EventSource || !room) return;
  if (stateStream) stateStream.close();
  stateStream = new EventSource(roomUrl('state'));
  bindFirebaseStream(stateStream, applyGuestSnapshot);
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
    // Live guest packets arrive through Firebase's event stream. REST is only used
    // for low-frequency presence and room lifecycle metadata.
    if (!inputStream) { acceptGuestPacket(await roomRequest('inputs/p2') || blankInput()); openHostInputStream(); }
    const currentTime = Date.now();
    if (currentTime - lastPresencePoll > 600) {
      lastPresencePoll = currentTime;
      const [meta, guest] = await Promise.all([roomRequest('meta'), roomRequest('players/p2')]);
      roomMeta = { ...roomMeta, ...(meta || {}), guestName: meta?.guestName || roomMeta?.guestName || '', guestVehicle: guest?.vehicle || roomMeta?.guestVehicle || '', guestColour: meta?.guestColour || guest?.colour || '', guestSeenAt: guest?.lastSeenAt || roomMeta?.guestSeenAt || 0, guestLeft: !!guest?.leftAt };
      if (roomMeta.guestName && state.match.status === 'waiting') startCountdown();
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
  const round = (state.match.round || 0) + 1; // lets both sides ignore packets from a previous round
  state = createRoundState('countdown'); state.match.round = round; state.match.countdownEndsAt = Date.now() + CONFIG.countdownMs;
  roomMeta = { ...roomMeta, status: 'countdown' };
  remoteTrack.reset(); p2LastShotAt = 0;
  sendState();
  roomRequest('meta', 'PATCH', { status: 'countdown', hostSeenAt: Date.now() }).catch(networkError);
}
function networkError() { lastNetworkError = performance.now(); ui.connection.textContent = 'NETWORK ERROR — CHECK FIREBASE'; }
// Time on the host's clock. The countdown deadline is a host timestamp, so the guest must compare it with this.
function syncedNow() { return Date.now() + (role === 'guest' ? hostClockOffset : 0); }
function noteLatency(ms) { netMs = netMs ? netMs * .8 + ms * .2 : ms; }

// ---- Rematch: the next round starts only when BOTH players have pressed PLAY AGAIN ----
// The host keeps the two "pressed" flags in state.match.replay (so both screens can show them).
// The guest's press travels in its next packet (it carries `replay: true` plus the round number).
function opponentHasLeft() { return role === 'host' ? !!roomMeta?.guestLeft : role === 'guest' ? roomMeta?.status === 'closed' : false; }
function rivalName() { return String((role === 'host' ? roomMeta?.guestName : roomMeta?.hostName) || 'OPPONENT').toUpperCase(); }
function rematchPressed() { return role === 'host' ? !!state.match.replay.p1 : (guestReplay || !!state.match.replay.p2); }
function rivalWantsRematch() { return role === 'host' ? !!state.match.replay.p2 : !!state.match.replay.p1; }
function requestRematch() {
  if (state.match.status !== 'finished' || rematchPressed() || opponentHasLeft() || !rematchAffordable()) return;
  if (role === 'host') { state.match.replay.p1 = true; lastStateSent = 0; maybeStartRematch(); }
  else if (role === 'guest') { guestReplay = true; sendGuestInput(); }
}
function maybeStartRematch() { if (role === 'host' && state.match.status === 'finished' && state.match.replay.p1 && state.match.replay.p2) startCountdown(); }

// ---- Leaving ----
function closeRoomAndReturn() {
  if (role === 'host' && room) roomRequest('meta', 'PATCH', { status: 'closed', hostSeenAt: Date.now() }).catch(() => {});
  if (role === 'guest' && room) roomRequest('players/p2', 'PATCH', { leftAt: Date.now() }).catch(() => {});
  closeRealtimeStreams(); clearInterval(roomTimer); roomTimer = null; room = ''; role = null; roomMeta = null; remoteInput = blankInput(); guestPrediction = null;
  guestShots = []; guestReplay = false; guestShotSeq = 0; guestCooldownUntil = 0; lastGuestShot = null; guestHitSeq = 0; lastGuestHitId = ''; lastJumpSent = 0; reportedShells.clear(); hiddenShells.clear(); remoteTrack.reset(); remoteDisplay = null; hostClockOffset = 0; hostClockKnown = false; stateWriteQueued = false; inputWriteQueued = false;
  state = createRoundState('waiting'); hideResult(); returnFromArena(); // arena.js: back outside the stadium (or the old menu with #arena)
}
// The LEAVE button. In the middle of a match the first click only arms it ("CLICK AGAIN TO LEAVE"), so a stray click can't throw a game away.
function handleLeaveClick() {
  const inMatch = state.match.status === 'countdown' || state.match.status === 'match';
  if (inMatch && performance.now() > leaveArmedUntil) { leaveArmedUntil = performance.now() + 3000; return; }
  leaveArmedUntil = 0; closeRoomAndReturn();
}

// ============================================================================
// 12 · SNAPSHOTS
// The host packs the game state for the guest; the guest applies it.
// ============================================================================
function packCar(car) {
  return { id: car.id, x: r2(car.x), y: r2(car.y || 0), z: r2(car.z), maxHealth: car.maxHealth, jumpStartedAt: car.jumpStartedAt || 0, angle: r3(car.angle), speed: r2(car.speed), health: car.health, cooldownUntil: car.cooldownUntil, eliminated: car.eliminated, vehicle: car.vehicle };
}
function packState() {
  return {
    version: 2, sentAt: Date.now(), match: state.match,
    cars: { p1: packCar(state.cars.p1), p2: packCar(state.cars.p2) },
    projectiles: state.projectiles.map(p => ({ id: p.id, owner: p.owner, x: r2(p.x), z: r2(p.z), angle: r3(p.angle), createdAt: p.createdAt })),
  };
}
function normalizeState(raw) {
  const base = createRoundState('waiting');
  return {
    ...base, ...raw,
    match: { ...base.match, ...(raw.match || {}) },
    cars: { p1: { ...base.cars.p1, ...(raw.cars?.p1 || {}) }, p2: { ...base.cars.p2, ...(raw.cars?.p2 || {}) } },
    projectiles: asArray(raw.projectiles),
  };
}
function applyGuestSnapshot(raw) {
  if (role !== 'guest' || !raw?.match || !raw?.cars) return; // (a late answer from a room the player has already left must not touch the game)
  const next = normalizeState(raw);
  if (Number.isFinite(next.sentAt)) { // best estimate of the clock difference = the snapshot that travelled fastest
    const difference = next.sentAt - Date.now();
    hostClockOffset = hostClockKnown ? Math.max(hostClockOffset - .5, difference) : difference; hostClockKnown = true;
  }
  const status = next.match.status, authoritative = next.cars.p2;
  const roundChanged = next.match.round !== state.match.round;
  if (!guestPrediction || roundChanged || status === 'waiting' || status === 'countdown') {
    // New round (or nothing live yet): start from the host's positions.
    guestPrediction = { ...authoritative }; guestShots = []; guestReplay = false; guestCooldownUntil = 0; remoteTrack.reset(); reportedShells.clear(); hiddenShells.clear();
  } else {
    // The guest owns its own movement, so the host's echo of it is ignored.
    // Only the things the host decides are taken from the snapshot.
    guestPrediction.health = authoritative.health; guestPrediction.maxHealth = authoritative.maxHealth;
    guestPrediction.eliminated = authoritative.eliminated;
    guestPrediction.vehicle = authoritative.vehicle;
  }
  next.cars.p2 = guestPrediction;
  snapshotT = status === 'match' ? remoteTrack.push(poseOf(next.cars.p1), next.sentAt) : performance.now();
  if (guestShots.length) { // a shot the host has confirmed and later dropped has hit or expired
    const hostIds = new Set(next.projectiles.map(p => p.id));
    for (const shot of guestShots) { if (hostIds.has(shot.id)) shot.seen = true; else if (shot.seen) shot.dead = true; }
  }
  state = next;
}

// ============================================================================
// 13 · SIMULATION
// How the game plays: driving, boost, jump, shooting, damage, and who decides what.
// ============================================================================
// ---- 13a · Reading the player's input -----------------------------------------
// What the local player is asking for this frame. Ability presses are "taken" (used up) once read.
function takeAction(name) { const pressed = pendingActions[name]; pendingActions[name] = false; return pressed; }
function clearActions() { pendingActions.boost = false; pendingActions.jump = false; }
function localInput() { return { up: !!keys.w, down: !!keys.s, left: !!keys.a, right: !!keys.d, fire: fireHeld, boost: takeAction('boost'), jump: takeAction('jump'), sentAt: Date.now() }; }
function canControl() { return state.match.status === 'match'; }
function clampToArena(car) {
  if (worldMode) return; // the open world has its own, much bigger boundary (world.js)
  car.x = clamp(car.x, -CONFIG.arena.halfWidth + 2, CONFIG.arena.halfWidth - 2);
  car.z = clamp(car.z, -CONFIG.arena.halfDepth + 2, CONFIG.arena.halfDepth - 2);
  if (typeof arenaPushOut === 'function') arenaPushOut(car); // some arenas have obstacles (arena.js)
}
// ---- 13b · Driving, boost and jump --------------------------------------------
// Boost (Shift) and jump (F), for vehicles that have them. Runs for the local player's own car only;
// other players see the result through the pose we send (speed and height).
function updateAbilities(car, vehicle, input, now) {
  const boost = vehicle.boost, jump = vehicle.jump;
  if (input.boost && boost && now >= (car.boostReadyAt || 0)) {
    car.boostUntil = now + boost.durationMs; car.boostReadyAt = now + boost.cooldownMs;
    car.speed = Math.max(car.speed, vehicle.topSpeed * 1.2); // instant kick, then it builds up to the boosted top speed
  }
  if (input.jump && jump && now >= (car.jumpReadyAt || 0) && !(car.y > 0)) {
    car.jumpStartedAt = now; car.jumpReadyAt = now + jump.cooldownMs;
    car.speed = Math.max(car.speed, vehicle.topSpeed * jump.leapSpeed); // leap forward
  }
  const age = now - (car.jumpStartedAt ?? -1e12), t = jump ? age / jump.durationMs : 2;
  car.y = jump && t >= 0 && t < 1 ? 4 * jump.height * t * (1 - t) : 0; // a smooth arc: 0 -> height -> 0
}
const WORLD_SPEED = 1.35;   // how much faster cars really move in the open world (the speedometer numbers stay the same)
const WORLD_PICKUP_SECONDS = 3.5;   // bigger = slower pick-up in the open world (time to top speed is about 1.4 times this)
function drive(car, input, dt, now) {
  if (car.eliminated) return;
  const base = vehicleOf(car), vehicle = worldMode ? { ...base, topSpeed: base.topSpeed * WORLD_SPEED } : base;
  updateAbilities(car, vehicle, input, now);
  const airborne = car.y > 0, boosting = now < (car.boostUntil || 0);
  const topSpeed = vehicle.topSpeed * (boosting ? vehicle.boost.speedMultiplier : 1);
  // Open world: speed builds up gradually (about 5 seconds to top speed; boost pulls 2.5 times harder).
  const buildingUp = worldMode && input.up && !input.down && car.speed >= 0 && car.speed < topSpeed;
  if (!airborne && buildingUp) {
    car.speed = Math.min(topSpeed, car.speed + topSpeed / WORLD_PICKUP_SECONDS * (1 - .5 * car.speed / topSpeed) * (boosting ? 2.5 : 1) * dt);
  } else if (!airborne) { // in the air you keep your momentum: no throttle, no friction
    const throttle = topSpeed * -Math.log(CONFIG.drag); // the push that settles at exactly topSpeed once friction balances it
    car.speed += (input.up ? throttle : input.down ? -throttle * .75 : 0) * dt;
    car.speed *= Math.pow(CONFIG.drag, dt);
    if ((input.down && car.speed > .5) || (input.up && car.speed < -.5)) car.speed -= Math.sign(car.speed) * vehicle.topSpeed * dt;   // brakes
  }
  const fastest = vehicle.topSpeed * Math.max(vehicle.boost?.speedMultiplier || 1, vehicle.jump?.leapSpeed || 1) * 1.1;
  car.speed = clamp(car.speed, -vehicle.topSpeed * .8, fastest);
  // With this camera's forward axis, positive yaw appears screen-left. Invert
  // the yaw signs so A steers left and D steers right for the player.
  car.steer = (car.steer || 0) + ((input.left ? 1 : input.right ? -1 : 0) - (car.steer || 0)) * Math.min(1, dt * 7);   // the wheel turns even when stopped
  car.angle += car.steer * clamp(car.speed / 4.5, -1, 1) * vehicle.turnRate * (airborne ? .6 : 1) * dt;   // but the car only turns as it rolls
  car.x += Math.sin(car.angle) * car.speed * dt; car.z += Math.cos(car.angle) * car.speed * dt;
  clampToArena(car);
}
// Each player only moves their own car out of an overlap (against the opponent as
// drawn on their screen), so the two sides never fight over one car's position.
function resolveOwnCollision(own, other, share = .5) {
  if (!other || own.eliminated) return;
  if ((own.y || 0) > CONFIG.airborneSafeHeight || (other.y || 0) > CONFIG.airborneSafeHeight) return; // someone is in the air: drive through
  const dx = other.x - own.x, dz = other.z - own.z, distance = Math.hypot(dx, dz), minDistance = 4.1;
  if (!distance || distance >= minDistance) return;
  const push = (minDistance - distance) * share;
  own.x -= dx / distance * push; own.z -= dz / distance * push;
  own.speed = (other.speed || 0) * .54;
  clampToArena(own);
}
// ---- 13c · Weapons and hits (the HOST decides all damage) ---------------------
// How far to the side a shell starts: 0 for a normal vehicle; a vehicle with twin guns alternates between its two barrels.
function gunSide(car, vehicle) { if (!vehicle.guns) return 0; car.gunSide = -(car.gunSide || -1); return car.gunSide * .95; }
function fireProjectile(owner, now) {
  const car = state.cars[owner]; if (car.eliminated || now < car.cooldownUntil) return;
  const vehicle = vehicleOf(car);
  car.cooldownUntil = now + vehicle.fireCooldownMs;
  const side = gunSide(car, vehicle); // twin guns fire from the left and right barrel in turn
  state.projectiles.push({ id: randomId('shot'), owner, damage: vehicle.damage, x: car.x + Math.sin(car.angle) * 3.2 + Math.cos(car.angle) * side, z: car.z + Math.cos(car.angle) * 3.2 - Math.sin(car.angle) * side, angle: car.angle, createdAt: now });
}
function updateProjectiles(dt, now) {
  const remaining = [];
  for (const projectile of state.projectiles) {
    projectile.x += Math.sin(projectile.angle) * CONFIG.projectileSpeed * dt; projectile.z += Math.cos(projectile.angle) * CONFIG.projectileSpeed * dt;
    if (typeof arenaBlocksShell === 'function' && arenaBlocksShell(projectile.x, projectile.z)) continue; // a shell that reaches an obstacle is gone
    const target = state.cars[opponentKey(projectile.owner)], targetVehicle = vehicleOf(target);
    if (projectile.owner === 'p1' && guestDecidesHits(target)) {
      // The guest decides whether this shell hit it (see checkIncomingShells), so we do not judge it here.
      // We only hide the shell on our own screen once it reaches the guest's car, unless that car is in the air.
      const shown = displayPose('p2');
      if (!projectile.spent && shown && (shown.y || 0) <= CONFIG.airborneSafeHeight && Math.hypot(projectile.x - shown.x, projectile.z - shown.z) < targetVehicle.hitRadius) projectile.spent = true;
    } else {
      const dodged = targetVehicle.jump?.dodgesShots && (target.y || 0) > CONFIG.airborneSafeHeight; // shells fly under a jumping car
      const hit = !target.eliminated && !dodged && Math.hypot(projectile.x - target.x, projectile.z - target.z) < targetVehicle.hitRadius;
      if (hit) { applyHit(target, projectile, now); continue; }
    }
    // A shell the guest judges is only SEEN by the guest a moment late, and its "it hit me" message takes a moment to come back,
    // so it must outlive the host's own view of it: it is kept for a fixed extra time and ignores the arena walls.
    const keptForGuest = projectile.owner === 'p1' && guestDecidesHits(target);
    const expired = keptForGuest ? now - projectile.createdAt > CONFIG.projectileLifetimeMs + CONFIG.guestJudgeGraceMs
      : now - projectile.createdAt > CONFIG.projectileLifetimeMs || Math.abs(projectile.x) > 39 || Math.abs(projectile.z) > 25;
    if (!expired) remaining.push(projectile);
  }
  state.projectiles = state.match.status === 'finished' ? [] : remaining;
}
// Take the shell's damage off the target; if that was the last of its health, the match is over.
function applyHit(target, projectile, now) {
  const damage = projectile.damage ?? vehicleOf(state.cars[projectile.owner]).damage;
  target.health = Math.max(0, target.health - damage);
  if (target.health === 0) { target.eliminated = true; target.speed = 0; target.y = 0; finishMatch(projectile.owner, now); }
}
// A vehicle that can jump dodges by timing, so whether it was hit is judged on ITS screen (the host sees it a moment late).
// Cars without a jump are still judged by the host, instantly.
function guestDecidesHits(car) { return !!vehicleOf(car).jump?.dodgesShots; }
function finishMatch(winner, now) {
  if (state.match.status === 'finished') return;
  state.match.status = 'finished'; state.match.winner = winner; state.match.finishedAt = now; roomMeta = { ...roomMeta, status: 'finished' };
  lastStateSent = 0; // push the result out immediately
  roomRequest('meta', 'PATCH', { status: 'finished', hostSeenAt: now }).catch(networkError);
}

// ---- 13d · Host side: receives the guest, runs the match ----------------------
// Host: the guest's pose packet arrives (from the event stream). The pose is
// sanity-clamped, stored for hit detection, and buffered for smooth drawing.
function acceptGuestPacket(packet) {
  if (role !== 'host') return;
  remoteInput = packet;
  if (state.match.status === 'finished' && packet.replay && packet.round === state.match.round && !state.match.replay.p2) { // the guest pressed PLAY AGAIN
    state.match.replay.p2 = true; lastStateSent = 0; maybeStartRematch(); return;
  }
  if (state.match.status === 'match' && packet.hitSeq > lastP2HitSeq) { // the guest says: "this shell hit me"
    lastP2HitSeq = packet.hitSeq;
    const shell = packet.round === state.match.round ? state.projectiles.find(p => p.id === packet.hitId && p.owner === 'p1') : null;
    if (shell && guestDecidesHits(state.cars.p2) && !state.cars.p2.eliminated) { state.projectiles = state.projectiles.filter(p => p !== shell); applyHit(state.cars.p2, shell, Date.now()); }
  }
  if (state.match.status !== 'match' || !packet.pose || packet.round !== state.match.round) return;
  const car = state.cars.p2;
  if (car.eliminated || ![packet.x, packet.z, packet.angle, packet.speed].every(Number.isFinite)) return;
  const pose = clampPose(packet);
  car.x = pose.x; car.y = pose.y; car.z = pose.z; car.angle = pose.angle; car.speed = pose.speed;
  remoteTrack.push(pose, packet.sentAt);
}
// Host: turn a *new* guest shot into a real projectile. Hits are still decided here.
function spawnGuestShot(now) {
  const input = remoteInput;
  if (!input || !(input.shotSeq > lastP2ShotSeq)) return;
  lastP2ShotSeq = input.shotSeq;
  const car = state.cars.p2;
  if (car.eliminated || input.round !== state.match.round) return;
  const vehicle = vehicleOf(car); // the HOST decides damage and fire rate from the guest's vehicle, never from the guest's message
  if (now - p2LastShotAt < vehicle.fireCooldownMs * .8) return; // small allowance for network jitter
  if (![input.shotX, input.shotZ, input.shotAngle].every(Number.isFinite)) return;
  p2LastShotAt = now;
  state.projectiles.push({ id: `p2-${input.shotSeq}`, owner: 'p2', damage: vehicle.damage, x: clamp(input.shotX, -39, 39), z: clamp(input.shotZ, -25, 25), angle: input.shotAngle, createdAt: now });
}
function simulateHost(dt, now) {
  if (state.match.status === 'waiting') { drive(state.cars.p1, localInput(), dt, now); resolveOwnCollision(state.cars.p1, state.cars.p2, 1); return; }
  if (state.match.status === 'countdown') {
    // countdownEndsAt is stored as a Unix timestamp (Date.now()), so compare
    // it with the same clock instead of performance.now() from the render loop.
    const wallClockNow = Date.now();
    if (wallClockNow >= state.match.countdownEndsAt) { state.match.status = 'match'; roomMeta = { ...roomMeta, status: 'match' }; lastStateSent = 0; roomRequest('meta', 'PATCH', { status: 'match', hostSeenAt: wallClockNow }).catch(networkError); }
    return;
  }
  if (state.match.status !== 'match') return;
  const p1Input = localInput();
  drive(state.cars.p1, p1Input, dt, now); // P2 is not simulated here: its owner streams its pose
  resolveOwnCollision(state.cars.p1, displayPose('p2'));
  if (p1Input.fire) fireProjectile('p1', now);
  spawnGuestShot(now); updateProjectiles(dt, now);
}

// ---- 13e · Guest side: drives its own car, fires its own shots ----------------
// Guest: drive and shoot locally, exactly like the host does for P1.
function guestFire(wall) {
  const car = state.cars.p2;
  if (!fireHeld || car.eliminated || wall < guestCooldownUntil) return;
  guestCooldownUntil = wall + vehicleOf(car).fireCooldownMs; guestShotSeq += 1;
  const side = gunSide(car, vehicleOf(car)), sx = car.x + Math.sin(car.angle) * 3.2 + Math.cos(car.angle) * side, sz = car.z + Math.cos(car.angle) * 3.2 - Math.sin(car.angle) * side;
  const shot = { id: `p2-${guestShotSeq}`, owner: 'p2', x: sx, z: sz, sx, sz, angle: car.angle, born: performance.now(), seen: false, dead: false };
  guestShots.push(shot); lastGuestShot = shot;
  sendGuestInput(); // tell the host now instead of waiting for the next tick
}
function updateGuestShots(dt) {
  if (!guestShots.length) return;
  const target = displayPose('p1'), targetVehicle = vehicleOf(state.cars.p1), now = performance.now();
  const dodged = targetVehicle.jump?.dodgesShots && (target?.y || 0) > CONFIG.airborneSafeHeight;
  guestShots = guestShots.filter(shot => {
    if (shot.dead) return false;
    shot.x += Math.sin(shot.angle) * CONFIG.projectileSpeed * dt; shot.z += Math.cos(shot.angle) * CONFIG.projectileSpeed * dt;
    if (now - shot.born > CONFIG.projectileLifetimeMs || Math.abs(shot.x) > 39 || Math.abs(shot.z) > 25) return false;
    if (typeof arenaBlocksShell === 'function' && arenaBlocksShell(shot.x, shot.z)) return false;
    // Cosmetic only: the shot disappears where the guest *sees* the rival. Damage is the host's call.
    return !(target && !dodged && Math.hypot(shot.x - target.x, shot.z - target.z) < targetVehicle.hitRadius);
  });
}
// If our vehicle can jump, WE decide whether the host's shells hit us, using what our own screen shows,
// so pressing F as a shell reaches you really does dodge it. A hit is reported to the host, which then applies the damage.
function checkIncomingShells() {
  const own = state.cars.p2, vehicle = vehicleOf(own);
  if (!guestDecidesHits(own) || own.eliminated) return;
  for (const shell of visibleProjectiles()) {
    if (shell.owner !== 'p1' || reportedShells.has(shell.id)) continue;
    if (Math.hypot(shell.x - own.x, shell.z - own.z) >= vehicle.hitRadius) continue;
    reportedShells.add(shell.id); // each shell is judged once
    if ((own.y || 0) > CONFIG.airborneSafeHeight) continue; // in the air: the shell flies underneath
    hiddenShells.add(shell.id); guestHitSeq += 1; lastGuestHitId = shell.id; sendGuestInput(); // it hit: stop drawing it, tell the host
  }
}
function simulateGuest(dt, wall) {
  const own = state.cars.p2; if (!own) return;
  if (state.match.status === 'match') {
    drive(own, localInput(), dt, wall);
    resolveOwnCollision(own, displayPose('p1'));
    guestFire(wall);
    checkIncomingShells();
    if (own.jumpStartedAt && own.jumpStartedAt !== lastJumpSent) { lastJumpSent = own.jumpStartedAt; sendGuestInput(); } // announce a jump immediately
  }
  updateGuestShots(dt);
}

// ============================================================================
// 14 · NETWORK WRITES
// Sends our data to Firebase: one request at a time, always the newest data.
// ============================================================================
async function sendState() {
  if (!room) return;
  if (stateWriteInFlight) { stateWriteQueued = true; return; }
  stateWriteInFlight = true;
  const startedAt = performance.now();
  try { await roomRequest('state', 'PUT', packState()); noteLatency(performance.now() - startedAt); } catch { networkError(); }
  stateWriteInFlight = false;
  if (stateWriteQueued) { stateWriteQueued = false; sendState(); }
}
function buildGuestPacket() {
  const car = state.cars.p2, shot = lastGuestShot;
  return {
    pose: true, round: state.match.round || 0, replay: guestReplay, hitSeq: guestHitSeq, hitId: lastGuestHitId, j: car.jumpStartedAt || 0,
    x: r2(car.x), y: r2(car.y || 0), z: r2(car.z), angle: r3(car.angle), speed: r2(car.speed),
    shotSeq: guestShotSeq, shotX: shot ? r2(shot.sx) : 0, shotZ: shot ? r2(shot.sz) : 0, shotAngle: shot ? r3(shot.angle) : 0,
    sentAt: Date.now(),
  };
}
async function sendGuestInput() {
  if (!room) return;
  if (inputWriteInFlight) { inputWriteQueued = true; return; }
  inputWriteInFlight = true;
  const startedAt = performance.now();
  try {
    await roomRequest('inputs/p2', 'PUT', buildGuestPacket()); noteLatency(performance.now() - startedAt);
    const stamp = Date.now(); // heartbeat no longer blocks the next pose packet
    if (stamp - lastGuestHeartbeat > 1800) { lastGuestHeartbeat = stamp; roomRequest('players/p2', 'PATCH', { lastSeenAt: stamp }).catch(() => {}); }
  } catch { networkError(); }
  inputWriteInFlight = false;
  if (inputWriteQueued) { inputWriteQueued = false; sendGuestInput(); }
}

// ============================================================================
// 15 · DRAWING THE WORLD
// Puts models, shells and the camera where they belong each frame.
// ============================================================================
function refreshRemoteDisplay() {
  remoteDisplay = role ? remoteTrack.sample(remoteTrack.clock(performance.now()), vehicleOf(state.cars[opponentKey(ownPlayerKey())]).jump) : null;
}
// What to draw for a car: your own car live, the opponent from the delayed buffer.
function displayPose(key) {
  if (role && key !== ownPlayerKey() && remoteDisplay) return remoteDisplay;
  return state.cars[key];
}
const inArena = p => Math.abs(p.x) <= 39 && Math.abs(p.z) <= 25; // shells kept alive past the walls are simply not drawn
function visibleProjectiles() {
  if (role !== 'guest') return (state.projectiles || []).filter(p => !p.spent && inArena(p)); // the host hides shells that reached the guest's car
  // Rival shots come from the newest snapshot, placed on the same delayed timeline as the rival's car.
  const age = clamp(((remoteTrack.renderTime ?? performance.now() - remoteTrack.delay) - snapshotT) / 1000, -.3, CONFIG.maxExtrapolationMs / 1000);
  const list = [];
  for (const p of state.projectiles || []) {
    if (p.owner === 'p2' || hiddenShells.has(p.id)) continue; // the guest's own shots are drawn from the local list
    const shown = { id: p.id, owner: p.owner, smooth: true, x: p.x + Math.sin(p.angle) * CONFIG.projectileSpeed * age, z: p.z + Math.cos(p.angle) * CONFIG.projectileSpeed * age };
    if (inArena(shown)) list.push(shown);
  }
  return list.concat(guestShots);
}
const projectileGeometry = new THREE.SphereGeometry(.34, 12, 12);
function syncProjectileModels(dt) {
  const visible = new Set(), blend = 1 - Math.exp(-dt * 22);
  for (const projectile of visibleProjectiles()) {
    visible.add(projectile.id); let model = projectileModels.get(projectile.id);
    if (!model) { model = new THREE.Mesh(projectileGeometry, projectileMaterials[projectile.owner]); model.castShadow = true; model.scale.setScalar(vehicleOf(state.cars[projectile.owner]).shellScale); model.position.set(projectile.x, .78, projectile.z); scene.add(model); projectileModels.set(projectile.id, model); }
    else if (projectile.smooth) { model.position.x += (projectile.x - model.position.x) * blend; model.position.z += (projectile.z - model.position.z) * blend; }
    else model.position.set(projectile.x, .78, projectile.z);
  }
  for (const [id, model] of projectileModels) if (!visible.has(id)) { scene.remove(model); projectileModels.delete(id); }
}
const desiredCamera = new THREE.Vector3();
function followLocalCar(dt) {
  const viewed = state.cars[role === 'guest' ? 'p2' : 'p1']; if (!viewed) return;
  const forwardX = Math.sin(viewed.angle), forwardZ = Math.cos(viewed.angle);
  // in the open world the camera drops closer and the view widens as you go faster
  const pace = worldMode ? Math.min(1.5, Math.abs(viewed.speed || 0) / (vehicleOf(viewed).topSpeed * WORLD_SPEED)) : 0;
  const back = 8.2 - 1.3 * Math.min(1, pace);
  desiredCamera.set(viewed.x - forwardX * back, 4.8 - .8 * Math.min(1, pace) + (viewed.y || 0) * .5, viewed.z - forwardZ * back);
  camera.position.lerp(desiredCamera, 1 - Math.exp(-dt * (6 + pace * 5))); // same feel at 60 fps, but frame-rate independent
  cameraTarget.set(viewed.x + forwardX * 7, 1.25 + (viewed.y || 0) * .6, viewed.z + forwardZ * 7); camera.lookAt(cameraTarget);
  const fov = camera.fov + (64 + pace * 17 - camera.fov) * Math.min(1, dt * 3);
  if (Math.abs(fov - camera.fov) > .01) { camera.fov = fov; camera.updateProjectionMatrix(); }
}
// Health bar, dot, shells and start ring in the same colour as the car.
function paintMatchHud(key, colour) {
  for (const part of document.querySelectorAll(`.${key}-dot, #${key}-health`)) part.style.background = colour;
  scene.getObjectByName(`pad-${key}`)?.material.color.set(colour);
  projectileMaterials[key].color.set(colour); projectileMaterials[key].emissive?.set(colour);
}
function healthPercent(car) { return Math.round(clamp(car.health / (car.maxHealth || vehicleOf(car).maxHealth), 0, 1) * 100); }
function healthColor(value) { return value > 55 ? '' : value > 25 ? '#ffd64c' : '#fa5959'; }

// ============================================================================
// 16 · HUD
// Health bars, countdown / GO!, the fire-boost-jump rings, the result screen.
// ============================================================================
// Only touch the DOM when a value actually changed (this used to rewrite it every frame).
const hudText = new Map(), hudStyle = new Map();
function setText(el, value) { value = String(value); if (hudText.get(el) !== value) { hudText.set(el, value); el.textContent = value; } }
function setStyle(el, prop, value) {
  let entry = hudStyle.get(el); if (!entry) hudStyle.set(el, entry = {});
  if (entry[prop] !== value) { entry[prop] = value; el.style[prop] = value; }
}
const hudClass = new Map();
function setClass(el, name, on) {
  let entry = hudClass.get(el); if (!entry) hudClass.set(el, entry = {});
  if (entry[name] !== on) { entry[name] = on; el.classList.toggle(name, on); }
}
function setVar(el, name, value) {
  let entry = hudStyle.get(el); if (!entry) hudStyle.set(el, entry = {});
  if (entry[name] !== value) { entry[name] = value; el.style.setProperty(name, value); }
}
// One cooldown ring: fills while the ability recharges, glows green when ready, turns orange while it is active.
function paintRing(ring, labelEl, { visible, totalMs, remainingMs, readyText, activeMs = 0, activeTotalMs = 1, activeText = '' }) {
  if (!ring) return; // older index.html without this ring
  setClass(ring, 'hidden', !visible); if (!visible) return;
  const active = activeMs > 0;
  setVar(ring, '--p', String(Math.round(clamp(active ? activeMs / activeTotalMs : 1 - remainingMs / totalMs, 0, 1) * 100)));
  setClass(ring, 'active', active); setClass(ring, 'ready', !active && remainingMs <= 0);
  setText(labelEl, active ? activeText : remainingMs > 0 ? (remainingMs / 1000).toFixed(1) : readyText);
}
// All times below are on the local player's own clock, so clock differences between players can't affect them.
function updateCooldown() {
  const status = state.match.status, show = (status === 'countdown' || status === 'match') && !!role, own = show ? ownCar() : null;
  const vehicle = own ? vehicleOf(own) : null, now = Date.now();
  const fireUntil = role === 'guest' ? guestCooldownUntil : (own?.cooldownUntil || 0);
  paintRing(ui.cooldown, ui.cooldownLabel, { visible: show, totalMs: vehicle?.fireCooldownMs || 1, remainingMs: Math.max(0, fireUntil - now), readyText: 'READY' });
  const boost = vehicle?.boost, jump = vehicle?.jump;
  paintRing(ui.boostRing, ui.boostLabel, { visible: !!boost, totalMs: boost?.cooldownMs || 1, remainingMs: Math.max(0, (own?.boostReadyAt || 0) - now), readyText: 'SHIFT',
    activeMs: Math.max(0, (own?.boostUntil || 0) - now), activeTotalMs: boost?.durationMs || 1, activeText: 'BOOST' });
  paintRing(ui.jumpRing, ui.jumpLabel, { visible: !!jump, totalMs: jump?.cooldownMs || 1, remainingMs: Math.max(0, (own?.jumpReadyAt || 0) - now), readyText: 'F',
    activeMs: jump && own?.jumpStartedAt ? Math.max(0, own.jumpStartedAt + jump.durationMs - now) : 0, activeTotalMs: jump?.durationMs || 1, activeText: 'AIR' });
  if (ui.hintBoost) setClass(ui.hintBoost, 'hidden', !boost); if (ui.hintJump) setClass(ui.hintJump, 'hidden', !jump);
}
const hudProp = new Map();
function setProp(el, prop, value) { let entry = hudProp.get(el); if (!entry) hudProp.set(el, entry = {}); if (entry[prop] !== value) { entry[prop] = value; el[prop] = value; } }
function setConnection(text) { if (ui.connection.textContent !== text) ui.connection.textContent = text; }
function updateHud() {
  const p1 = state.cars.p1, p2 = state.cars.p2; if (!p1 || !p2) return;
  setText(ui.p1Name, roomMeta?.hostName || 'PLAYER 1'); setText(ui.p2Name, roomMeta?.guestName || 'WAITING…');
  const p1Percent = healthPercent(p1), p2Percent = healthPercent(p2); // bars are relative to each vehicle's own maximum
  setStyle(ui.p1Health, 'width', `${p1Percent}%`); setStyle(ui.p2Health, 'width', `${p2Percent}%`);
  setStyle(ui.p1Health, 'background', healthColor(p1Percent)); setStyle(ui.p2Health, 'background', healthColor(p2Percent));
  setText(ui.p1HealthText, `${p1.health} HP`); setText(ui.p2HealthText, `${p2.health} HP`);
  const localCar = state.cars[role === 'guest' ? 'p2' : 'p1']; setText(ui.speed, Math.round(Math.abs(localCar?.speed || 0) * 10));
  const labels = { waiting: 'WAITING FOR RIVAL', countdown: 'COUNTDOWN', match: 'LIVE MATCH', finished: 'MATCH COMPLETE' };
  setText(ui.matchStatus, labels[state.match.status] || 'CONNECTING');
  if (state.match.status === 'match' && performance.now() - lastNetworkError > 3000) {
    setConnection(`LIVE — ${matchMedia('(pointer: coarse)').matches ? 'HOLD FIRE TO SHOOT' : 'HOLD RMB TO FIRE'}${netMs ? ` · NET ${Math.round(netMs / 5) * 5} MS` : ''}`);
  }
  betTick(); setText(ui.bet, betBadgeText());
  updateCountdown(); updateCooldown(); updateResult(); updateGameNotice(); checkMatchResult();
}
// A notice when the other player has left, and the LEAVE button's label.
function updateGameNotice() {
  const left = !!role && state.match.status !== 'waiting' && opponentHasLeft();
  if (ui.notice) { setClass(ui.notice, 'hidden', !left); if (left) setText(ui.notice, `${rivalName()} LEFT THE ROOM`); }
  if (ui.leaveButton) { const armed = performance.now() < leaveArmedUntil; setText(ui.leaveButton, armed ? 'CLICK AGAIN TO LEAVE' : 'LEAVE'); setClass(ui.leaveButton, 'armed', armed); }
}
// Numbers count down on the host's clock; "GO!" flashes the moment play actually begins on THIS screen.
// (It used to be driven by the clock alone, so the host skipped it and a guest with a fast clock saw it early.)
function updateCountdown() {
  const status = state.match.status, now = performance.now();
  if (status === 'match' && lastShownStatus === 'countdown') goUntil = now + 900;
  lastShownStatus = status;
  if (status === 'countdown') {
    const seconds = Math.max(1, Math.ceil((state.match.countdownEndsAt - syncedNow()) / 1000));
    ui.countdown.classList.remove('hidden'); ui.countdown.classList.remove('go'); setText(ui.countdown, seconds);
  } else if (status === 'match' && now < goUntil) {
    ui.countdown.classList.remove('hidden'); ui.countdown.classList.add('go'); setText(ui.countdown, 'GO!');
  } else ui.countdown.classList.add('hidden');
}
function updateResult() {
  if (state.match.status !== 'finished') { hideResult(); return; }
  const local = ownPlayerKey(), winner = state.match.winner, won = local === winner;
  ui.result.classList.remove('hidden'); setText(ui.resultTitle, won ? 'WINNER!' : 'DEFEATED'); setText(ui.resultMessage, won ? 'The arena is yours.' : `${winner === 'p1' ? roomMeta?.hostName || 'Player 1' : roomMeta?.guestName || 'Player 2'} takes this round.`);
  // PLAY AGAIN needs both players: show who has pressed, and stop offering it if the other player left.
  const pressed = rematchPressed(), left = opponentHasLeft();
  if (ui.resultRematch) setText(ui.resultRematch, left ? `${rivalName()} LEFT THE ROOM` : pressed ? `WAITING FOR ${rivalName()}…` : rivalWantsRematch() ? `${rivalName()} WANTS A REMATCH!` : '');
  if (ui.resultBet) setText(ui.resultBet, betResultText());
  const broke = !rematchAffordable();
  if (ui.playAgain) { setProp(ui.playAgain, 'disabled', pressed || left || broke); setText(ui.playAgain, pressed ? 'WAITING…' : 'PLAY AGAIN'); }
}
function hideResult() { ui.result.classList.add('hidden'); if (ui.resultBet) setText(ui.resultBet, ''); if (ui.resultStats) setText(ui.resultStats, ''); if (ui.resultRematch) setText(ui.resultRematch, ''); }
// ============================================================================
// 17 · MAIN LOOP
// Runs every frame: simulate -> send -> draw.
// ============================================================================
function fitRenderer() { const box = gameCanvas.getBoundingClientRect(); if (box.width && box.height) { camera.aspect = box.width / box.height; camera.updateProjectionMatrix(); renderer.setSize(box.width, box.height, false); } }
function gameLoop(now) {
  requestAnimationFrame(gameLoop); // scheduled first so one bad frame can never freeze the game
  const dt = Math.min(.04, (now - lastFrame) / 1000); lastFrame = now;
  if (worldMode) { worldFrame(dt); return; } // the open world (world.js)
  if (!role) return; // in the menu there is nothing to simulate or draw
  refreshRemoteDisplay();
  if (state.match.status !== 'match') clearActions(); // a Shift/F press during the countdown must not fire at 'GO!'
  const wallClock = Date.now();
  if (role === 'host') {
    // Gameplay timestamps (countdown, cooldowns, projectile lifetime) use the
    // Unix wall clock. `now` is performance.now(), which has a different zero.
    simulateHost(dt, wallClock);
    if (room && now - lastStateSent >= CONFIG.stateSendMs) { lastStateSent = now; sendState(); }
    if (room && wallClock - lastHeartbeatSent > 1800) { lastHeartbeatSent = wallClock; roomRequest('meta', 'PATCH', { hostSeenAt: wallClock }).catch(networkError); }
  } else {
    simulateGuest(dt, wallClock);
    if (room && now - lastInputSent >= CONFIG.guestPoseSendMs) { lastInputSent = now; sendGuestInput(); }
  }
  for (const key of ['p1', 'p2']) {
    const car = state.cars[key]; if (!car) continue;
    ensureCarModel(key, car);
    const pose = displayPose(key), model = carModels[key];
    model.position.set(pose.x, pose.y || 0, pose.z); model.rotation.y = pose.angle;
    if (model.userData.wheels) glbCarAnimate(model, pose.speed, dt);   // spinning and steering wheels (glbcar.js)
    const flame = model.userData.flame; // boosting is recognised by speed, so the rival's boost shows on your screen too
    if (flame) { const boosting = pose.speed > vehicleOf(car).topSpeed * 1.15; flame.visible = boosting; if (boosting) flame.scale.y = .8 + Math.random() * .4; }
  }
  syncProjectileModels(dt); followLocalCar(dt); updateHud(); renderer.render(scene, camera);
}

// ============================================================================
// 18 · INPUT, EVENTS AND STARTUP
// Keyboard, mouse, buttons, and the code that runs once when the page loads.
// ============================================================================
$('#previous-car').addEventListener('click', () => { selectedCarIndex = (selectedCarIndex - 1 + VEHICLES.length) % VEHICLES.length; updateCarPicker(); });
$('#next-car').addEventListener('click', () => { selectedCarIndex = (selectedCarIndex + 1) % VEHICLES.length; updateCarPicker(); });
$('#select-car').addEventListener('click', updateCarPicker);
$('#host-button').addEventListener('click', () => hostRoom());
$('#open-join').addEventListener('click', () => { if (validatePlayer(ui.menuStatus)) showJoin(); });
$('#back-to-menu').addEventListener('click', showMenu);
$('#refresh-rooms').addEventListener('click', refreshRooms);
$('#host-search').addEventListener('input', updateRoomList);
$('#room-code').addEventListener('input', event => { event.target.value = cleanCode(event.target.value); });
$('#room-code').addEventListener('keydown', event => { if (event.key === 'Enter') joinRoom(); });
$('#join-code').addEventListener('click', joinRoom);
$('#fullscreen-button').addEventListener('click', async () => { try { if (document.fullscreenElement) await document.exitFullscreen(); else await ui.game.requestFullscreen(); } catch {} });
$('#play-again').addEventListener('click', requestRematch);
$('#leave-button')?.addEventListener('click', handleLeaveClick);
$('#return-menu').addEventListener('click', closeRoomAndReturn);
// Driving controls only work on the game screen and never while typing in a text field
// (they used to swallow W/A/S/D everywhere, so those letters couldn't be typed into the name box).
const DRIVE_KEYS = ['w', 'a', 's', 'd'];
const gameScreenActive = () => !ui.game.classList.contains('hidden');
function isTyping(event) {
  const target = event.target;
  return !!target && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));
}
window.addEventListener('keydown', event => {
  if (isTyping(event) || !gameScreenActive() || (typeof licenceOverlayOpen === 'function' && licenceOverlayOpen()) || (typeof dealershipOpen === 'function' && dealershipOpen()) || (typeof arenaHubOpen === 'function' && arenaHubOpen())) return; // (the licence card, the dealership and the arena screen pause the controls)
  const key = String(event.key || '').toLowerCase();
  if (DRIVE_KEYS.includes(key)) { event.preventDefault(); keys[key] = true; }
  else if (key === 'shift' && !event.repeat) pendingActions.boost = true;                 // Left Shift: boost
  else if (key === 'f' && !event.repeat) { event.preventDefault(); pendingActions.jump = true; } // F: jump
});
window.addEventListener('keyup', event => { const key = String(event.key || '').toLowerCase(); if (DRIVE_KEYS.includes(key)) keys[key] = false; }); // always release, so a key can never stay stuck
window.addEventListener('mousedown', event => { if (event.button === 2 && gameScreenActive()) { event.preventDefault(); fireHeld = true; } });
window.addEventListener('mouseup', event => { if (event.button === 2) { if (gameScreenActive()) event.preventDefault(); fireHeld = false; } });
window.addEventListener('blur', () => { for (const key of Object.keys(keys)) keys[key] = false; fireHeld = false; clearActions(); });
window.addEventListener('contextmenu', event => { if (!ui.game.classList.contains('hidden')) event.preventDefault(); });
window.addEventListener('resize', fitRenderer); document.addEventListener('fullscreenchange', fitRenderer);

const savedDatabaseUrl = storageGet(URL_KEY);
const keepSavedUrl = savedDatabaseUrl && !savedDatabaseUrl.includes('your-project-default') && !OLD_DEFAULT_URLS.includes(savedDatabaseUrl.replace(/\/$/, ''));
ui.firebase.value = keepSavedUrl ? savedDatabaseUrl : DEFAULT_DATABASE_URL;
// Remember the driver name: restore it on load, save it as soon as it is typed.
const savedLicence = typeof loadLicence === 'function' ? loadLicence() : null; // licence.js
const savedName = cleanName(savedLicence?.name || storageGet(NAME_KEY) || '');
if (savedName) ui.username.value = savedName;
ui.username.addEventListener('input', () => { saveDriverName(cleanName(ui.username.value)); scheduleNameHint(); });
ui.username.addEventListener('change', () => { const name = cleanName(ui.username.value); ui.username.value = name; saveDriverName(name); scheduleNameHint(0); });
ui.firebase.addEventListener('change', () => { refreshMyStats(); scheduleNameHint(0); });
$('#open-leaderboard')?.addEventListener('click', openLeaderboard);
$('#back-from-leaderboard')?.addEventListener('click', showMenu);
$('#refresh-leaderboard')?.addEventListener('click', loadLeaderboard);
const savedVehicle = VEHICLES.findIndex(vehicle => vehicle.id === storageGet(VEHICLE_KEY)); if (savedVehicle >= 0) selectedCarIndex = savedVehicle;
updateCarPicker(); requestAnimationFrame(gameLoop);
refreshMyStats(); scheduleNameHint(0);
// Which screen first? The driver licence (licence.js). If that file is missing, straight to the menu.
if (typeof startupScreen === 'function') startupScreen(); else showMenu();