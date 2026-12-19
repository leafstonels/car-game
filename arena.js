/*
 * ROAD RUMBLE — THE ARENA
 * ============================================================================
 * Drive into the stadium in the north-west corner of the map, onto the red start-line disc, and the arena screen opens:
 *   HOST         pick an arena, decide whether to play for money, and open a room
 *   JOIN         type a room code, or pick one of the open rooms
 *   LEADERBOARD  the top drivers
 * When a match ends (or you leave) you reappear outside the stadium gate, in the car you have equipped.
 *
 * WHERE TO CHANGE WHAT
 *   The list of arenas you can host in, and the bet limits ........ A1 (just below)
 *   What each 1v1 arena looks like, and what you cannot drive through ... A2
 *   How bets are paid in and paid out ................................. A3
 *   The arena screen (Host / Join / Leaderboard) ...................... A4
 *   The stadium building in the 3D city ............................... A5
 *   The screen's colours, fonts and layout ............................ styles.css (block "Arena")
 *   The stadium's layout (walls, gate, stands, plaza, border) ......... world.js, WORLD.arena (section W1)
 *
 * TO ADD A NEW ARENA (a new place to fight)
 *   1. Add an entry to ARENAS (A1): id, name, tagline, palette (for the little map), and `obstacles` (boxes nobody can drive or shoot through).
 *   2. Add a builder with the same id to ARENA_BUILDERS (A2) that draws it. The floor is always 72 x 42 (x -36..36, z -21..21): the two
 *      cars start at z = -15 and z = +15, so keep those spots and the straight line between them in mind.
 *   3. Reload the page and run arenaProblems() in the console: it must return []. (It checks the arena is fair: the same from both sides.)
 *   The host's choice is sent with the room, so the guest always sees the same arena. A guest whose page does not know the arena gets the classic one.
 *
 * MONEY
 *   A bet is paid by both players when a round starts and the winner gets both stakes. It is saved in the garage (dealership.js), so it
 *   follows the same rules. Like the leaderboard, this is an honour system between players' browsers: a server would be needed to make it cheat-proof.
 *
 * LOADED: after dealership.js, before licence.js and game.js. Only data and functions are defined here; nothing touches the 3D scene or the
 * page until game.js asks for an arena or the player enters the world.
 *
 * SECTIONS
 *   A1  The arenas and the bet limits (data)
 *   A2  The 1v1 arenas: building the scene, solid obstacles
 *   A3  Bets
 *   A4  The arena screen
 *   A5  The stadium (3D)
 */

// ============================================================================
// A1 · THE ARENAS AND THE BET LIMITS (data)
// ============================================================================
// `obstacles` are boxes in the arena: x0..x1 and z0..z1, `h` is how tall they are drawn, `colour` (optional) paints them.
// They are solid for cars and for shells. Keep them the same from both players' sides (turn the map half a turn and it must look the same):
// arenaProblems() checks that.
const ARENAS = Object.freeze([
  {
    id: 'classic', name: 'CLASSIC ARENA', tagline: 'Wide open tarmac. Nowhere to hide.',
    palette: { ground: '#72ae55', floor: '#3c454e', wall: '#e7e0d1', line: '#ffd84f' },
    obstacles: [],
  },
  {
    id: 'yard', name: 'CONTAINER YARD', tagline: 'Shipping containers for cover. Flank, or get flanked.',
    palette: { ground: '#5b6168', floor: '#565c63', wall: '#cfc9bb', line: '#f2b630' },
    obstacles: [
      { x0: -5, x1: 5, z0: -1.5, z1: 1.5, h: 2.7, colour: '#b8452f' },                                                   // the middle
      { x0: 12, x1: 15, z0: -11, z1: 1, h: 2.7, colour: '#2f6fa8' }, { x0: -15, x1: -12, z0: -1, z1: 11, h: 2.7, colour: '#2f6fa8' },
      { x0: -24, x1: -14, z0: -13, z1: -10, h: 2.7, colour: '#d9a42a' }, { x0: 14, x1: 24, z0: 10, z1: 13, h: 2.7, colour: '#d9a42a' },
      { x0: -27, x1: -24, z0: 3, z1: 13, h: 2.7, colour: '#3f8f6b' }, { x0: 24, x1: 27, z0: -13, z1: -3, h: 2.7, colour: '#3f8f6b' },
    ],
  },
]);
const DEFAULT_ARENA = 'classic';
const arenaById = id => ARENAS.find(arena => arena.id === id) || ARENAS[0];

// The bet limits. MAX_BET x 2 must not be more than MONEY_STEP in dealership.js (the database rules let money go up by that much in one save).
const ARENA_BET = Object.freeze({ min: 100, max: 50000, chips: [1000, 5000, 10000, 25000, 50000] });
const arenaCleanBet = value => { const n = Math.floor(Number(value) || 0); return n < ARENA_BET.min ? 0 : Math.min(ARENA_BET.max, n); };

// ============================================================================
// A2 · THE 1v1 ARENAS: BUILDING THE SCENE, SOLID OBSTACLES
// ============================================================================
let arenaThemeGroup = null, currentArenaId = '', arenaSolids = [];
const ARENA_FLOOR = Object.freeze({ halfWidth: 36, halfDepth: 21 }); // the drawn floor; cars are kept 2 inside it (CONFIG.arena in game.js)

function arenaMesh(group, shape, colour, x = 0, y = 0, z = 0, options = {}) {
  const material = options.material || new THREE.MeshStandardMaterial({ color: colour, roughness: .75, ...(options.props || {}) });
  const mesh = new THREE.Mesh(shape, material); mesh.position.set(x, y, z); mesh.castShadow = options.cast !== false; mesh.receiveShadow = true; group.add(mesh); return mesh;
}
function arenaTexture(width, height, draw, repeatX = 1, repeatY = 1) {
  const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height; draw(canvas.getContext('2d'), width, height);
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = 4;
  if (repeatX !== 1 || repeatY !== 1) { texture.wrapS = texture.wrapT = THREE.RepeatWrapping; texture.repeat.set(repeatX, repeatY); }
  return texture;
}
function arenaPads(group) { // the two start pads, blue for the host and red for the guest
  for (const z of [-15, 15]) {
    const pad = arenaMesh(group, new THREE.CircleGeometry(3.4, 32), '#202a32', 0, .08, z); pad.rotation.x = -Math.PI / 2;
    const ring = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(Array.from({ length: 33 }, (_, i) => new THREE.Vector3(Math.cos(i / 32 * Math.PI * 2) * 3.35, .11, z + Math.sin(i / 32 * Math.PI * 2) * 3.35))), new THREE.LineBasicMaterial({ color: z < 0 ? '#38a6d8' : '#fa5959' })); group.add(ring);
  }
}
function arenaBarriers(group, colour) { // the four low walls round the floor; returns them so a builder can dress them
  const wall = (x, z, w, d) => arenaMesh(group, new THREE.BoxGeometry(w, 1.15, d), colour, x, .55, z, { props: { roughness: .9 } });
  return [wall(0, -22.5, 76, 1), wall(0, 22.5, 76, 1), wall(-37.5, 0, 1, 46), wall(37.5, 0, 1, 46)];
}

const ARENA_BUILDERS = {
  // The first arena: open tarmac, yellow dashes, cones in the corners.
  classic(group) {
    const grass = arenaMesh(group, new THREE.PlaneGeometry(140, 100), '#72ae55'); grass.rotation.x = -Math.PI / 2;
    arenaMesh(group, new THREE.BoxGeometry(76, .3, 46), '#303840', 0, -.12, 0);
    const inner = arenaMesh(group, new THREE.PlaneGeometry(72, 42), '#3c454e', 0, .04, 0); inner.rotation.x = -Math.PI / 2;
    for (let z = -18; z <= 18; z += 8) arenaMesh(group, new THREE.BoxGeometry(.25, .045, 4), '#ffd84f', 0, .09, z, { props: { emissive: '#6a5100', emissiveIntensity: .25 } });
    arenaBarriers(group, '#e7e0d1');
    for (const [x, z] of [[-32, -17], [32, -17], [-32, 17], [32, 17]]) arenaMesh(group, new THREE.ConeGeometry(.75, 2.5, 16), '#ff7748', x, 1.25, z);
    arenaPads(group);
  },
  // The container yard: grey tarmac with painted lines, hazard-striped walls, shipping containers for cover, floodlights and tyre stacks.
  yard(group, arena) {
    const ground = arenaMesh(group, new THREE.PlaneGeometry(140, 100), '#5b6168', 0, 0, 0, { props: { roughness: 1 } }); ground.rotation.x = -Math.PI / 2;
    arenaMesh(group, new THREE.BoxGeometry(76, .3, 46), '#2f343a', 0, -.12, 0);
    const floor = arenaTexture(1152, 672, (ctx, w, h) => { // 16 pixels per unit
      const X = x => (x + 36) * 16, Z = z => (z + 21) * 16;
      ctx.fillStyle = '#565c63'; ctx.fillRect(0, 0, w, h);
      let seed = 4242; const random = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
      for (let i = 0; i < 9000; i++) { ctx.fillStyle = random() < .5 ? 'rgba(30,34,40,.28)' : 'rgba(150,156,164,.2)'; ctx.fillRect(random() * w, random() * h, 3, 3); }
      ctx.strokeStyle = 'rgba(244,244,240,.8)'; ctx.lineWidth = 5; ctx.strokeRect(X(-34.5), Z(-19.5), 69 * 16, 39 * 16);
      ctx.setLineDash([60, 44]); ctx.lineWidth = 5; for (const z of [-8, 8]) { ctx.beginPath(); ctx.moveTo(X(-34), Z(z)); ctx.lineTo(X(34), Z(z)); ctx.stroke(); } ctx.setLineDash([]);
      ctx.strokeStyle = 'rgba(242,182,48,.9)'; ctx.lineWidth = 6; for (const z of [-15, 15]) ctx.strokeRect(X(-5), Z(z - 5), 160, 160);       // a painted box round each start pad
      ctx.fillStyle = 'rgba(0,0,0,.18)'; for (const o of arena.obstacles) ctx.fillRect(X(o.x0) - 10, Z(o.z0) - 10, (o.x1 - o.x0) * 16 + 28, (o.z1 - o.z0) * 16 + 28); // a soft shadow under each container
    });
    const inner = arenaMesh(group, new THREE.PlaneGeometry(72, 42), '#ffffff', 0, .04, 0, { material: new THREE.MeshStandardMaterial({ map: floor, roughness: .95 }), cast: false }); inner.rotation.x = -Math.PI / 2;
    const walls = arenaBarriers(group, arena.palette.wall);
    const hazard = arenaTexture(128, 32, ctx => { ctx.fillStyle = '#f2b630'; ctx.fillRect(0, 0, 128, 32); ctx.fillStyle = '#1b1e24'; for (let x = -32; x < 160; x += 32) { ctx.beginPath(); ctx.moveTo(x, 32); ctx.lineTo(x + 16, 32); ctx.lineTo(x + 48, 0); ctx.lineTo(x + 32, 0); ctx.fill(); } });
    for (const wall of walls) { // a hazard stripe along the top of every wall
      const g = wall.geometry.parameters, long = Math.max(g.width, g.depth), stripe = hazard.clone(); stripe.needsUpdate = true; stripe.wrapS = stripe.wrapT = THREE.RepeatWrapping; stripe.repeat.set(long / 4, 1);
      arenaMesh(group, new THREE.BoxGeometry(g.width + .02, .16, g.depth + .02), '#ffffff', wall.position.x, 1.2, wall.position.z, { material: new THREE.MeshStandardMaterial({ map: stripe, roughness: .8 }), cast: false });
    }
    // containers: ribbed sides, a door on each end
    const ribbed = new Map(), doors = new Map();
    const ribTexture = colour => { if (!ribbed.has(colour)) ribbed.set(colour, arenaTexture(128, 64, (ctx, w, h) => { ctx.fillStyle = colour; ctx.fillRect(0, 0, w, h); ctx.fillStyle = 'rgba(0,0,0,.22)'; for (let x = 0; x < w; x += 16) ctx.fillRect(x, 0, 5, h); ctx.fillStyle = 'rgba(255,255,255,.18)'; for (let x = 5; x < w; x += 16) ctx.fillRect(x, 0, 2, h); ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(0, 0, w, 4); ctx.fillRect(0, h - 4, w, 4); })); return ribbed.get(colour); };
    const doorTexture = colour => { if (!doors.has(colour)) doors.set(colour, arenaTexture(64, 64, (ctx, w, h) => { ctx.fillStyle = colour; ctx.fillRect(0, 0, w, h); ctx.strokeStyle = 'rgba(0,0,0,.4)'; ctx.lineWidth = 4; ctx.strokeRect(3, 3, w - 6, h - 6); ctx.beginPath(); ctx.moveTo(w / 2, 4); ctx.lineTo(w / 2, h - 4); ctx.stroke(); ctx.fillStyle = 'rgba(230,230,230,.8)'; for (const x of [w / 2 - 10, w / 2 + 6]) ctx.fillRect(x, 10, 4, h - 20); })); return doors.get(colour); };
    for (const o of arena.obstacles) {
      const w = o.x1 - o.x0, d = o.z1 - o.z0, h = o.h || 2.7, alongX = w >= d, length = Math.max(w, d), colour = o.colour || '#b8452f';
      const side = ribTexture(colour).clone(); side.needsUpdate = true; side.wrapS = side.wrapT = THREE.RepeatWrapping; side.repeat.set(Math.max(1, Math.round(length / 3)), 1);
      const sideMat = new THREE.MeshStandardMaterial({ map: side, roughness: .6, metalness: .25 }), endMat = new THREE.MeshStandardMaterial({ map: doorTexture(colour), roughness: .6, metalness: .25 }), roofMat = new THREE.MeshStandardMaterial({ color: colour, roughness: .7, metalness: .2 });
      const materials = alongX ? [endMat, endMat, roofMat, roofMat, sideMat, sideMat] : [sideMat, sideMat, roofMat, roofMat, endMat, endMat]; // +x -x +y -y +z -z
      arenaMesh(group, new THREE.BoxGeometry(w, h, d), colour, (o.x0 + o.x1) / 2, h / 2 + .02, (o.z0 + o.z1) / 2, { material: materials });
    }
    for (const [x, z] of [[-32.5, -17.5], [32.5, -17.5], [-32.5, 17.5], [32.5, 17.5]]) { // tyre stacks in the corners (you can drive through them)
      for (let i = 0; i < 3; i++) arenaMesh(group, new THREE.TorusGeometry(.62, .28, 8, 18), '#15181d', x, .3 + i * .56, z).rotation.x = Math.PI / 2;
    }
    const lamp = new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#fff2c4', emissiveIntensity: 1.5 });
    for (const [x, z] of [[-41, -25], [41, -25], [-41, 25], [41, 25]]) { // floodlight masts outside the walls
      arenaMesh(group, new THREE.CylinderGeometry(.35, .5, 14, 10), '#6d747c', x, 7, z);
      const head = arenaMesh(group, new THREE.BoxGeometry(4, 1.6, .5), '#2a3037', x, 14.2, z, { material: lamp }); head.lookAt(0, 8, 0);
    }
  },
};

// Puts an arena on the stage (the host's choice, or the one in the room a guest joins). Cheap to call again with the same id.
function applyArena(id) {
  const arena = arenaById(id);
  if (currentArenaId === arena.id && arenaThemeGroup) return arena;
  if (arenaThemeGroup) {
    arenaGroup.remove(arenaThemeGroup);
    arenaThemeGroup.traverse(part => { part.geometry?.dispose?.(); for (const material of [].concat(part.material || [])) { material.map?.dispose?.(); material.dispose?.(); } });
  }
  arenaThemeGroup = new THREE.Group(); arenaGroup.add(arenaThemeGroup);
  (ARENA_BUILDERS[arena.id] || ARENA_BUILDERS.classic)(arenaThemeGroup, arena);
  currentArenaId = arena.id; arenaSolids = arena.obstacles.map(box => ({ x0: box.x0, x1: box.x1, z0: box.z0, z1: box.z1, kind: 'arena-obstacle' }));
  return arena;
}
// Called by game.js for the local car every time it moves (cars cannot drive through obstacles).
function arenaPushOut(car) {
  if (!arenaSolids.length) return;
  const saved = car.footprint; car.footprint = vehicleOf(car).worldFootprint || null;
  resolveWorldCollisions(car, arenaSolids);
  car.footprint = saved;
}
// True if a shell at this spot is inside an obstacle (the shell is then gone).
function arenaBlocksShell(x, z) {
  for (const box of arenaSolids) if (x >= box.x0 && x <= box.x1 && z >= box.z0 && z <= box.z1) return true;
  return false;
}
// Checks every arena for mistakes. An empty list means they are sound. (Run arenaProblems() in the browser console.)
function arenaProblems() {
  const problems = [], tank = { offset: .6, radius: 2.4 }, limit = { x: 34, z: 19 };
  const seen = new Set();
  for (const arena of ARENAS) {
    if (seen.has(arena.id)) problems.push(`two arenas share the id "${arena.id}"`); seen.add(arena.id);
    if (!ARENA_BUILDERS[arena.id]) problems.push(`arena "${arena.id}" has no builder in ARENA_BUILDERS`);
    const boxes = arena.obstacles.map(o => ({ ...o, kind: 'arena-obstacle' }));
    boxes.forEach((o, i) => {
      if (!(o.x0 < o.x1 && o.z0 < o.z1)) problems.push(`${arena.id}: obstacle #${i + 1} has no size`);
      if (o.x0 < -limit.x || o.x1 > limit.x || o.z0 < -limit.z || o.z1 > limit.z) problems.push(`${arena.id}: obstacle #${i + 1} reaches past where cars can go`);
      if (!boxes.some(p => Math.abs(p.x0 + o.x1) < 1e-6 && Math.abs(p.x1 + o.x0) < 1e-6 && Math.abs(p.z0 + o.z1) < 1e-6 && Math.abs(p.z1 + o.z0) < 1e-6)) problems.push(`${arena.id}: obstacle #${i + 1} has no twin on the other side (the arena would favour one player)`);
      if (Math.min(o.x1 - o.x0, o.z1 - o.z0) < 2.2) problems.push(`${arena.id}: obstacle #${i + 1} is thinner than 2.2 (a fast shell could fly through it)`);
    });
    for (const spawn of [{ x: 0, z: -15, angle: 0 }, { x: 0, z: 15, angle: Math.PI }]) if (carOverlapsWorld({ ...spawn, footprint: tank }, boxes)) problems.push(`${arena.id}: a start position is inside an obstacle`);
    // can a tank get from one start to the other? (flood fill in 1-unit steps)
    const free = (x, z) => !boxes.some(b => Math.hypot(x - worldClamp(x, b.x0, b.x1), z - worldClamp(z, b.z0, b.z1)) < 3.1);
    const key = (i, j) => i + ',' + j, reached = new Set([key(0, -15)]), queue = [[0, -15]];
    while (queue.length) { const [i, j] = queue.shift(); for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const ni = i + di, nj = j + dj; if (reached.has(key(ni, nj)) || Math.abs(ni) > limit.x || Math.abs(nj) > limit.z || !free(ni, nj)) continue; reached.add(key(ni, nj)); queue.push([ni, nj]); } }
    if (!reached.has(key(0, 15))) problems.push(`${arena.id}: a tank cannot get from one start to the other`);
  }
  return problems;
}

// ============================================================================
// A3 · BETS
// ============================================================================
// The host chooses a bet when opening the room (0 = none). It travels with the room (roomMeta.bet). Nothing is paid until a round actually
// starts: then BOTH players pay the stake, and when the round ends the winner receives both stakes. If the rival leaves while a round is
// running, the player who stays takes the pot. A rematch is a new round, so it is paid for again.
let arenaFromWorld = false;            // true while this room was opened from the arena building (so leaving brings you back outside it)
let betPaidRound = '', betSettledRound = '', betOutcome = '';
const betMoney = amount => (typeof formatMoney === 'function' ? formatMoney(amount) : '$' + amount);
const roomBet = () => (typeof garage !== 'undefined' && garage && roomMeta ? arenaCleanBet(roomMeta.bet) : 0);
const roomBetOf = item => arenaCleanBet(item?.meta?.bet);
const canAffordBet = bet => !bet || (typeof garage !== 'undefined' && !!garage && garage.money >= bet);
function betSpend(amount) { garage.money = Math.max(0, garage.money - amount); garageCommit(); }
function betEarn(amount) { garage.money = Math.min(MONEY_CAP, garage.money + amount); garageCommit(); }
function betTick() { // runs every frame while in a room (from updateHud in game.js)
  const bet = roomBet(); if (!bet || !role || !room) return;
  const status = state.match.status, round = state.match.round || 0, id = `${room}:${round}`, live = status === 'countdown' || status === 'match';
  if (live && round > 0 && betPaidRound !== id) { betPaidRound = id; betOutcome = ''; betSpend(bet); }   // the round has begun: pay in
  if (betPaidRound !== id || betSettledRound === id) return;
  if (status === 'finished') {
    betSettledRound = id;
    if (state.match.winner === ownPlayerKey()) { betEarn(bet * 2); betOutcome = `YOU WON ${betMoney(bet)}`; } else betOutcome = `YOU LOST ${betMoney(bet)}`;
  } else if (live && opponentHasLeft()) {
    betSettledRound = id; betEarn(bet * 2); betOutcome = `${rivalName()} LEFT · YOU TAKE THE POT (+${betMoney(bet)})`;
  }
}
const rematchAffordable = () => canAffordBet(roomBet());
function betBadgeText() { const bet = roomBet(); return bet ? `POT ${betMoney(bet * 2)}` : ''; }
function betResultText() { // the line under the result: what the bet did, or why a rematch is not possible
  if (!roomBet()) return '';
  if (state.match.status === 'finished' && !rematchAffordable() && !rematchPressed()) return `${betOutcome}${betOutcome ? ' · ' : ''}NOT ENOUGH MONEY FOR A REMATCH`;
  return betOutcome;
}

// ============================================================================
// A4 · THE ARENA SCREEN
// ============================================================================
// A full-screen page on top of the game, like the dealership's shop. Four views: the choice (Host / Join / Leaderboard), the host settings,
// the join list and the leaderboard. The join list and the leaderboard use the game's own code (game.js sections 07 and 10): while this screen
// is open the game's "ui" entries for those lists point at the elements in this screen (see HUB_BINDINGS), and are put back when it closes.
const hub = { open: false, view: 'choose', arena: DEFAULT_ARENA, betOn: false, bet: 5000, visibility: 'public', wired: false };
const ahEl = id => document.getElementById(id);
const arenaHubOpen = () => hub.open;
const HUB_BINDINGS = { roomCode: 'ah-code', roomList: 'ah-rooms', hostSearch: 'ah-search', joinStatus: 'ah-join-status', menuStatus: 'ah-host-status', leaderboardList: 'ah-lb', leaderboardStatus: 'ah-lb-status' };
const hubSaved = {};
function hubBind(on) {
  for (const [key, id] of Object.entries(HUB_BINDINGS)) {
    if (on) { if (!(key in hubSaved)) hubSaved[key] = ui[key]; ui[key] = ahEl(id); }
    else if (key in hubSaved) { ui[key] = hubSaved[key]; delete hubSaved[key]; }
  }
}
// A little top-down map of an arena, drawn from its data (floor, walls, obstacles, start pads).
function arenaPreview(canvas, arena) {
  const ctx = canvas.getContext('2d'), s = 4.5, cx = canvas.width / 2, cz = canvas.height / 2, P = arena.palette;
  ctx.fillStyle = P.ground; ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = 'rgba(0,0,0,.28)'; ctx.fillRect(cx - 38 * s, cz - 23 * s + 4, 76 * s, 46 * s);
  ctx.fillStyle = P.wall; ctx.fillRect(cx - 38 * s, cz - 23 * s, 76 * s, 46 * s);
  ctx.fillStyle = P.floor; ctx.fillRect(cx - 36 * s, cz - 21 * s, 72 * s, 42 * s);
  ctx.fillStyle = P.line; ctx.globalAlpha = .85; if (!arena.obstacles.length) for (let z = -18; z <= 18; z += 8) ctx.fillRect(cx - .12 * s, cz + (z - 2) * s, .25 * s, 4 * s); ctx.globalAlpha = 1;
  for (const o of arena.obstacles) { ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(cx + o.x0 * s + 2, cz + o.z0 * s + 3, (o.x1 - o.x0) * s, (o.z1 - o.z0) * s); ctx.fillStyle = o.colour || '#b8452f'; ctx.fillRect(cx + o.x0 * s, cz + o.z0 * s, (o.x1 - o.x0) * s, (o.z1 - o.z0) * s); }
  for (const [z, colour] of [[-15, '#38a6d8'], [15, '#fa5959']]) { ctx.strokeStyle = colour; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(cx, cz + z * s, 3.4 * s, 0, Math.PI * 2); ctx.stroke(); ctx.fillStyle = colour; ctx.beginPath(); ctx.arc(cx, cz + z * s, 1.1 * s, 0, Math.PI * 2); ctx.fill(); }
}
function hubArenaTiles() {
  const row = ahEl('ah-arenas'); row.textContent = '';
  for (const arena of ARENAS) {
    const tile = document.createElement('button'); tile.type = 'button'; tile.className = 'ah-tile'; tile.dataset.arena = arena.id; tile.setAttribute('role', 'radio');
    const canvas = document.createElement('canvas'); canvas.width = 360; canvas.height = 210; canvas.setAttribute('aria-hidden', 'true'); arenaPreview(canvas, arena);
    const name = document.createElement('strong'); name.textContent = arena.name;
    const line = document.createElement('span'); line.textContent = arena.tagline;
    tile.append(canvas, name, line); tile.addEventListener('click', () => { hub.arena = arena.id; hubRenderHost(); }); row.append(tile);
  }
}
function hubBetChips() {
  const holder = ahEl('ah-chips'); holder.textContent = '';
  for (const amount of ARENA_BET.chips) {
    const chip = document.createElement('button'); chip.type = 'button'; chip.className = 'ah-chip'; chip.dataset.amount = amount; chip.textContent = betMoney(amount);
    chip.addEventListener('click', () => { hub.bet = amount; ahEl('ah-bet-input').value = amount; hubRenderHost(); }); holder.append(chip);
  }
}
const hubBetNow = () => (hub.betOn ? arenaCleanBet(hub.bet) : 0);
function hubRenderHost() { // everything on the host page that depends on a choice
  for (const tile of ahEl('ah-arenas').children) { const on = tile.dataset.arena === hub.arena; tile.classList.toggle('on', on); tile.setAttribute('aria-checked', String(on)); }
  for (const button of document.querySelectorAll('[data-ah-bet]')) { const on = (button.dataset.ahBet === 'on') === hub.betOn; button.classList.toggle('on', on); button.setAttribute('aria-checked', String(on)); }
  for (const button of document.querySelectorAll('[data-ah-vis]')) { const on = button.dataset.ahVis === hub.visibility; button.classList.toggle('on', on); button.setAttribute('aria-checked', String(on)); }
  ahEl('ah-bet-panel').classList.toggle('open', hub.betOn);
  for (const chip of ahEl('ah-chips').children) chip.classList.toggle('on', Number(chip.dataset.amount) === hub.bet);
  const money = garage ? garage.money : 0, bet = hubBetNow(), short = hub.betOn && (!bet || bet > money);
  const note = ahEl('ah-bet-note'); note.classList.toggle('warn', short);
  note.textContent = !hub.betOn ? 'No money on the line. Just the win.'
    : !bet ? `Pick a bet between ${betMoney(ARENA_BET.min)} and ${betMoney(ARENA_BET.max)}.`
    : bet > money ? `You only have ${betMoney(money)}. Pick a smaller bet.`
    : `You each put in ${betMoney(bet)} when the round starts. The winner takes ${betMoney(bet * 2)}.`;
  ahEl('ah-vis-note').textContent = hub.visibility === 'public' ? 'Listed under Join, so anyone can find it.' : 'Hidden from the list. Only people with your room code can join.';
  ahEl('ah-vehicle').textContent = vehicleById(garageEquipped()).name;
  const create = ahEl('ah-create'); create.disabled = short; create.textContent = bet ? `Open room · ${betMoney(bet)} bet` : 'Open room';
}
function hubRenderMoney() { ahEl('ah-money').textContent = garage ? betMoney(garage.money) : '$0'; }
function arenaHubRefresh() { if (!hub.open) return; hubRenderMoney(); if (hub.view === 'host') hubRenderHost(); }
function hubSetView(view) {
  hub.view = view; const stage = ahEl('ah-stage'); stage.dataset.view = view;
  for (const section of stage.querySelectorAll('.ah-view')) { const on = section.dataset.view === view; section.hidden = !on; }
  ahEl('ah-back').textContent = view === 'choose' ? '‹ Back to the street' : '‹ Arena';
  const titles = { choose: 'Arena', host: 'Host a room', join: 'Join a room', ranks: 'Leaderboard' }; ahEl('ah-heading').textContent = titles[view] || 'Arena';
  stage.classList.remove('swap'); void stage.offsetWidth; stage.classList.add('swap');
  if (view === 'host') hubRenderHost();
  if (view === 'join') { ahEl('ah-join-status').textContent = ''; refreshRooms(); }
  if (view === 'ranks') loadLeaderboard();
  if (view !== 'choose') stage.querySelector(`.ah-view[data-view="${view}"] [data-ah-focus]`)?.focus({ preventScroll: true }); else if (document.activeElement?.blur) document.activeElement.blur();
}
function hubPrepare() { // the name and vehicle the game's host / join code will use
  const name = cleanName(worldDriver().name); if (name) { ui.username.value = name; saveDriverName(name); }
  const index = VEHICLES.findIndex(vehicle => vehicle.id === garageEquipped()); if (index >= 0) { selectedCarIndex = index; updateCarPicker(); }
}
async function hubCreateRoom() {
  const bet = hubBetNow();
  if (hub.betOn && (!bet || bet > garage.money)) { hubRenderHost(); return; }
  hubPrepare(); const create = ahEl('ah-create'); create.disabled = true;
  try { await hostRoom({ arena: hub.arena, bet, public: hub.visibility === 'public' }); } finally { if (hub.open) hubRenderHost(); }   // (on success the game screen takes over and this screen closes)
}
function hubJoinByCode() { joinRoom(); }
function hubWire() {
  if (hub.wired) return; hub.wired = true;
  hubArenaTiles(); hubBetChips();
  ahEl('ah-back').addEventListener('click', () => (hub.view === 'choose' ? closeArenaHub(false) : hubSetView('choose')));
  for (const button of document.querySelectorAll('[data-ah-go]')) button.addEventListener('click', () => hubSetView(button.dataset.ahGo));
  for (const button of document.querySelectorAll('[data-ah-bet]')) button.addEventListener('click', () => { hub.betOn = button.dataset.ahBet === 'on'; hubRenderHost(); });
  for (const button of document.querySelectorAll('[data-ah-vis]')) button.addEventListener('click', () => { hub.visibility = button.dataset.ahVis; hubRenderHost(); });
  ahEl('ah-bet-input').addEventListener('input', event => { const digits = event.target.value.replace(/[^0-9]/g, '').slice(0, 6); event.target.value = digits; hub.bet = Number(digits) || 0; hubRenderHost(); });
  ahEl('ah-create').addEventListener('click', hubCreateRoom);
  ahEl('ah-code').addEventListener('input', event => { event.target.value = cleanCode(event.target.value); });
  ahEl('ah-code').addEventListener('keydown', event => { if (event.key === 'Enter') hubJoinByCode(); });
  ahEl('ah-join-go').addEventListener('click', hubJoinByCode);
  ahEl('ah-refresh').addEventListener('click', () => refreshRooms());
  ahEl('ah-search').addEventListener('input', () => updateRoomList());
  ahEl('ah-lb-refresh').addEventListener('click', () => loadLeaderboard());
  window.addEventListener('keydown', event => {
    if (!hub.open || event.key !== 'Escape') return; event.preventDefault();
    if (hub.view === 'choose') closeArenaHub(false); else hubSetView('choose');
  });
}
function openArenaHub() {
  if (hub.open || typeof garage === 'undefined' || !garage) return;
  hubWire(); hubBind(true); hub.open = true; arenaFromWorld = true;
  const car = state?.cars?.p1; if (car) car.speed = 0; releaseControls();
  hub.betOn = false; hub.bet = Math.min(hub.bet || 5000, ARENA_BET.max); ahEl('ah-bet-input').value = hub.bet;
  hubPrepare(); hubRenderMoney();
  const root = ahEl('arena-hub'); root.classList.remove('hidden'); hubSetView('choose'); void root.offsetWidth; root.classList.add('is-open');
}
// silent = true when a match is starting (the game screen takes over); otherwise the player backed out and reappears outside the gate.
function closeArenaHub(silent = false) {
  if (!hub.open) return; hub.open = false; hubBind(false);
  const root = ahEl('arena-hub'); root.classList.remove('is-open'); root.classList.add('hidden');
  if (!silent) { arenaFromWorld = false; releaseControls(); if (worldMode) placePlayerCar(arenaExitPose()); }
}
// After a match (or LEAVE): back outside the stadium gate, or the old menu when the page was opened with #arena.
function returnFromArena() {
  if (arenaFromWorld && typeof enterWorld === 'function') { arenaFromWorld = false; enterWorld(arenaExitPose()); return; }
  arenaFromWorld = false; showMenu();
}

// ============================================================================
// A5 · THE STADIUM (3D): a walled stadium on a plaza
// ============================================================================
// Open to the sky, with seating on three sides under canopy roofs, a hanging screen, a red start-line disc in the middle of the floor and a big
// gate in the south wall. Around it: a plaza with a drive lane, flagpoles, kiosks, benches, lamps, sign pylons, gardens, a sidewalk and trees.
// The layout is data in world.js (WORLD.arena); this code only draws it. The collision boxes come from the same data.
let arenaTrophy = null, arenaDiscMaterial = null, arenaBeam = null, arenaFlags = [], arenaClock = 0;
function animateArena(dt) { // the trophy turns, the start-line disc and its light beam pulse, the flags wave
  arenaClock += dt;
  if (arenaTrophy) arenaTrophy.rotation.y += dt * .9;
  if (arenaDiscMaterial) arenaDiscMaterial.emissiveIntensity = .85 + .4 * Math.sin(arenaClock * 3);
  if (arenaBeam) arenaBeam.material.opacity = .11 + .05 * Math.sin(arenaClock * 2.2);
  for (let i = 0; i < arenaFlags.length; i++) arenaFlags[i].rotation.y = Math.sin(arenaClock * 2.4 + i * 1.3) * .3;
}

// The plaza ground: concrete with slab joints, the sidewalk ring with tiles and kerb, driveways, garden beds, the drive lane with chevrons and a chequered band.
// (Called by world.js while it paints the ground.)
function paintArenaGround(ctx, X, Z, S, world) {
  const geo = arenaGeometry(world), block = geo.block, f = geo.forecourt, inset = world.setback, cfg = geo.config, gaps = cfg.border.gaps || {}, g = geo.gate, H = geo.hall;
  const rect = (x0, z0, x1, z1, colour) => { ctx.fillStyle = colour; ctx.fillRect(X(x0), Z(z0), S(x1 - x0), S(z1 - z0)); };
  rect(f.x0, f.z0, f.x1, f.z1, '#a9aeb5');
  ctx.fillStyle = 'rgba(70,76,84,.26)';
  for (let x = f.x0 + 9; x < f.x1; x += 9) ctx.fillRect(X(x - .06), Z(f.z0), S(.12), S(f.z1 - f.z0));
  for (let z = f.z0 + 9; z < f.z1; z += 9) ctx.fillRect(X(f.x0), Z(z - .06), S(f.x1 - f.x0), S(.12));
  ctx.fillStyle = 'rgba(120,124,130,.5)';
  for (let x = block.x; x < block.x + block.w; x += 2.4) { ctx.fillRect(X(x), Z(block.z), S(.09), S(inset)); ctx.fillRect(X(x), Z(f.z1), S(.09), S(inset)); }
  for (let z = block.z; z < block.z + block.d; z += 2.4) { ctx.fillRect(X(block.x), Z(z), S(inset), S(.09)); ctx.fillRect(X(f.x1), Z(z), S(inset), S(.09)); }
  const kerb = '#7d838b';
  rect(block.x, block.z, block.x + .35, block.z + block.d, kerb); rect(block.x, block.z, block.x + block.w, block.z + .35, kerb);
  rect(block.x, block.z + block.d - .35, block.x + block.w, block.z + block.d, kerb); rect(block.x + block.w - .35, block.z, block.x + block.w, block.z + block.d, kerb);
  for (const [a, b] of gaps.S || []) rect(a, f.z1 - 1, b, block.z + block.d, '#aeb3b9');                       // driveways cut through the sidewalk
  for (const [a, b] of gaps.E || []) rect(f.x1 - 1, a, block.x + block.w, b, '#aeb3b9');
  for (const bed of geo.gardens) { rect(bed.x0 - .3, bed.z0 - .3, bed.x1 + .3, bed.z1 + .3, '#8a8f98'); rect(bed.x0, bed.z0, bed.x1, bed.z1, '#6fae52'); }
  // the drive lane from the road to the gate: dark tarmac, white edges, yellow chevrons pointing at the gate, a chequered band at the entrance
  const lane = { x0: g.x - 16, x1: g.x + 16 };
  rect(lane.x0, H.z1, lane.x1, f.z1, '#4a5058'); rect(lane.x0, H.z1, lane.x0 + .35, f.z1, '#f4f4f0'); rect(lane.x1 - .35, H.z1, lane.x1, f.z1, '#f4f4f0');
  ctx.strokeStyle = '#f2b630'; ctx.lineWidth = S(.55); ctx.lineJoin = 'miter';
  for (let z = f.z1 - 4; z > H.z1 + 10; z -= 6) { ctx.beginPath(); ctx.moveTo(X(g.x - 3.5), Z(z + 2.2)); ctx.lineTo(X(g.x), Z(z - 1.2)); ctx.lineTo(X(g.x + 3.5), Z(z + 2.2)); ctx.stroke(); }
  for (let i = 0; i < 16; i++) for (let j = 0; j < 2; j++) rect(lane.x0 + i * 2, H.z1 + 4 + j * 2, lane.x0 + i * 2 + 2, H.z1 + 6 + j * 2, (i + j) % 2 ? '#f4f4f0' : '#1b1e24');
  // the east lane (to the cafe-side entrance) and the spectators' car park
  const eg = geo.eastGate, bd = cfg.bay.depth, tarmac = '#353b41';
  rect(eg.x, eg.z0, f.x1, eg.z1, '#4a5058'); rect(eg.x, eg.z0, f.x1, eg.z0 + .35, '#f4f4f0'); rect(eg.x, eg.z1 - .35, f.x1, eg.z1, '#f4f4f0');
  ctx.strokeStyle = '#f2b630'; ctx.lineWidth = S(.55); ctx.lineJoin = 'miter';
  for (let x = f.x1 - 5; x > eg.x + 12; x -= 6) { ctx.beginPath(); ctx.moveTo(X(x + 2.2), Z(eg.z - 3.5)); ctx.lineTo(X(x - 1.2), Z(eg.z)); ctx.lineTo(X(x + 2.2), Z(eg.z + 3.5)); ctx.stroke(); }
  for (let i = 0; i < 8; i++) for (let j = 0; j < 2; j++) rect(eg.x + 4 + j * 2, eg.z0 + i * 2, eg.x + 6 + j * 2, eg.z0 + i * 2 + 2, (i + j) % 2 ? '#f4f4f0' : '#1b1e24');
  geo.lots.forEach((lot, index) => {
    rect(lot.x0 - .6, lot.z0 - .6, lot.x1 + .6, lot.z1 + .6, tarmac);
    const ax0 = lot.x0 + bd, ax1 = lot.x1 - bd;                                                    // the aisle between the two columns of bays
    if (index === 0) rect(ax0, lot.z1, ax1, eg.z0, tarmac); else rect(ax0, eg.z1, ax1, lot.z0, tarmac);
    ctx.strokeStyle = '#f4f4f0'; ctx.lineWidth = S(.14);
    for (const bay of geo.bays.filter(candidate => candidate.lot === index)) ctx.strokeRect(X(bay.x0), Z(bay.z0), S(bay.x1 - bay.x0), S(bay.z1 - bay.z0));
    ctx.strokeStyle = '#f2b630'; ctx.lineWidth = S(.16); ctx.setLineDash([S(1.6), S(1.6)]); ctx.beginPath(); ctx.moveTo(X((ax0 + ax1) / 2), Z(lot.z0)); ctx.lineTo(X((ax0 + ax1) / 2), Z(lot.z1)); ctx.stroke(); ctx.setLineDash([]);
  });
}

function buildArenaBuilding(group, block, geo) {
  const cfg = geo.config, H = geo.hall, T = ARENA_WALL, g = geo.gate, P = geo.platform, f = geo.forecourt, pl = cfg.plaza, towerCfg = cfg.towers, st = cfg.stands;
  const navy = block.color, roofColour = block.roof, trim = '#c8ced8', amber = '#ffbf3c', red = '#d9382c';
  const rb = (r, y0, y1, colour, options) => worldBox(group, [r.x1 - r.x0, y1 - y0, r.z1 - r.z0], colour, [(r.x0 + r.x1) / 2, (y0 + y1) / 2, (r.z0 + r.z1) / 2], options);
  const glow = (colour, intensity = 1.3) => new THREE.MeshStandardMaterial({ color: colour, emissive: colour, emissiveIntensity: intensity });
  const addBox = (w, h, d, material, x, y, z, shadow = true) => { const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material); mesh.position.set(x, y, z); mesh.castShadow = shadow; mesh.receiveShadow = true; group.add(mesh); return mesh; };
  const addPlane = (w, h, material, x, y, z, rotY = 0, rotX = 0) => { const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material); mesh.position.set(x, y, z); mesh.rotation.set(rotX, rotY, 0); group.add(mesh); return mesh; };
  const text = (width, height, draw) => arenaTexture(width, height, draw);
  const sign = (words, sub, bg, fg, accent, width = 1024, height = 256) => text(width, height, (ctx, w, h) => {
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h); ctx.fillStyle = accent; ctx.fillRect(0, 0, w, h * .07); ctx.fillRect(0, h * .93, w, h * .07);
    ctx.fillStyle = fg; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `800 ${Math.round(h * (sub ? .5 : .62))}px Arial`; if ('letterSpacing' in ctx) ctx.letterSpacing = `${Math.round(h * .05)}px`; ctx.fillText(words, w / 2, sub ? h * .4 : h / 2 + 3);
    if (sub) { ctx.fillStyle = accent; ctx.font = `700 ${Math.round(h * .16)}px Arial`; if ('letterSpacing' in ctx) ctx.letterSpacing = `${Math.round(h * .03)}px`; ctx.fillText(sub, w / 2, h * .79); }
  });
  const basic = map => new THREE.MeshBasicMaterial({ map });
  const tree = (x, z, scale = 1) => { worldBox(group, [.5 * scale, 2.6 * scale, .5 * scale], '#6b4a2b', [x, 1.3 * scale, z], { cast: true }); const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(2 * scale, 1), new THREE.MeshStandardMaterial({ color: '#4f9d4a', roughness: .95, flatShading: true })); crown.position.set(x, 4.3 * scale, z); crown.castShadow = true; group.add(crown); };

  // ---- the plot: raised sidewalk with gaps for the driveways, low border, garden beds, trees ----
  const gaps = cfg.border.gaps || {}, sidewalk = '#d9dbde', outer = { x0: block.x, x1: block.x + block.w, z0: block.z, z1: block.z + block.d };
  const slab = r => rb(r, 0, .14, sidewalk, { cast: false, roughness: .9 });
  slab({ x0: outer.x0, x1: outer.x1, z0: outer.z0, z1: f.z0 });
  for (const [a, b] of spanCuts(outer.x0, outer.x1, gaps.S)) slab({ x0: a, x1: b, z0: f.z1, z1: outer.z1 });
  for (const [a, b] of spanCuts(f.z0, f.z1, gaps.E)) slab({ x0: f.x1, x1: outer.x1, z0: a, z1: b });
  slab({ x0: outer.x0, x1: f.x0, z0: f.z0, z1: f.z1 });
  for (const r of geo.borders) rb(r, 0, cfg.border.height, '#e4e0d4');
  for (const bed of geo.gardens) {
    rb(bed, 0, .35, '#8a8f98'); rb({ x0: bed.x0 + .35, x1: bed.x1 - .35, z0: bed.z0 + .35, z1: bed.z1 - .35 }, .35, .9, '#3f8f3a', { roughness: 1 });
    const cx = (bed.x0 + bed.x1) / 2, cz = (bed.z0 + bed.z1) / 2, w = bed.x1 - bed.x0, d = bed.z1 - bed.z0, a = Math.min(2, d * .14), c = Math.min(3.5, d * .28);
    tree(cx - w * .25, cz - a, 1.1); tree(cx + w * .25, cz + a, 1.1); tree(cx, cz - c, .85);
    for (const [dx, dz] of [[-w * .38, c], [w * .38, -c], [0, c + .3]]) { const bush = new THREE.Mesh(new THREE.IcosahedronGeometry(1.1, 1), new THREE.MeshStandardMaterial({ color: '#357a35', roughness: 1, flatShading: true })); bush.position.set(cx + dx, 1.4, cz + dz); bush.castShadow = true; group.add(bush); }
  }
  const inGap = (list, v, pad = 3) => (list || []).some(([a, b]) => v > a - pad && v < b + pad);
  for (let x = 12; x < outer.x1; x += 16) { tree(x, outer.z0 + 2, .9); if (!inGap(gaps.S, x)) tree(x, outer.z1 - 2, .9); }
  for (let z = 14; z < outer.z1; z += 16) { tree(outer.x0 + 2, z, .9); if (!inGap(gaps.E, z)) tree(outer.x1 - 2, z, .9); }

  // ---- the stadium: walls, gate towers, lintel ----
  const wallH = H.height, towerH = towerCfg.height, hallRect = { x0: H.x0, x1: H.x1, z0: H.z0, z1: H.z1 };
  for (const wall of geo.walls) { rb(wall, 0, wallH, navy); rb({ x0: wall.x0 - .25, x1: wall.x1 + .25, z0: wall.z0 - .25, z1: wall.z1 + .25 }, wallH, wallH + .6, trim, { metalness: .5, roughness: .35, cast: false }); rb({ x0: wall.x0 - .06, x1: wall.x1 + .06, z0: wall.z0 - .06, z1: wall.z1 + .06 }, 10.4, 11, '#e0a526', { cast: false, roughness: .5 }); }
  rb({ x0: g.x0, x1: g.x1, z0: H.z1 - T, z1: H.z1 }, g.height, wallH, navy); rb({ x0: g.x0, x1: g.x1, z0: H.z1 - T - .1, z1: H.z1 + .2 }, wallH - .5, wallH + .6, trim, { metalness: .5, roughness: .35, cast: false });
  const checker = text(256, 32, (ctx, w, h) => { for (let i = 0; i < 16; i++) for (let j = 0; j < 2; j++) { ctx.fillStyle = (i + j) % 2 ? '#f4f4f0' : '#15171e'; ctx.fillRect(i * 16, j * 16, 16, 16); } });
  const bannerTex = text(256, 640, (ctx, w, h) => { ctx.fillStyle = red; ctx.fillRect(0, 0, w, h); ctx.fillStyle = amber; ctx.fillRect(0, 0, 22, h); ctx.fillRect(w - 22, 0, 22, h); ctx.strokeStyle = amber; ctx.lineWidth = 16; for (let y = 90; y < h - 60; y += 120) { ctx.beginPath(); ctx.moveTo(48, y); ctx.lineTo(w / 2, y + 50); ctx.lineTo(w - 48, y); ctx.stroke(); } });
  geo.towers.forEach((tower, i) => {
    rb(tower, 0, towerH, navy); rb({ x0: tower.x0 - .3, x1: tower.x1 + .3, z0: tower.z0 - .3, z1: tower.z1 + .3 }, towerH, towerH + .7, trim, { metalness: .5, roughness: .35, cast: false });
    rb({ x0: tower.x0 - .06, x1: tower.x1 + .06, z0: tower.z0 - .06, z1: tower.z1 + .06 }, 15.4, 16, '#e0a526', { cast: false, roughness: .5 });
    const cx = (tower.x0 + tower.x1) / 2, front = tower.z1 + .06;
    addPlane(tower.x1 - tower.x0 - 1.2, 1.4, basic(checker), cx, 17.6, front);
    addPlane(3.6, 9, new THREE.MeshStandardMaterial({ map: bannerTex, roughness: .9 }), cx, 9.4, front + .02);
    const lampCap = addBox(2.4, .5, 2.4, glow('#fff2c4', 1.6), cx, towerH + 1.1, (tower.z0 + tower.z1) / 2, false);
    addBox(.3, 1.2, .3, new THREE.MeshStandardMaterial({ color: '#6d747c' }), cx, towerH + .5, (tower.z0 + tower.z1) / 2, false);
  });
  const entrance = basic(sign('ARENA', 'ENTRANCE', '#0c1018', '#ffffff', amber));
  addPlane(g.width, 3.4, entrance, g.x, 11.1, H.z1 + .25);
  for (const x of [g.x0, g.x1]) rb({ x0: x - .35, x1: x + .35, z0: H.z1 - T, z1: H.z1 + .3 }, 0, g.height, trim, { metalness: .5, roughness: .35, cast: false }); // metal door posts
  rb({ x0: g.x0, x1: g.x1, z0: H.z1 - T - 3, z1: H.z1 + 3 }, .12, .16, '#4a5058', { cast: false });                                                            // the threshold
  { // the east (cafe side) entrance: a lintel over the opening, two posts and a sign facing the lane
    const eg = geo.eastGate, ex = H.x1;
    rb({ x0: ex - T, x1: ex, z0: eg.z0, z1: eg.z1 }, eg.height, wallH, navy); rb({ x0: ex - T - .1, x1: ex + .2, z0: eg.z0, z1: eg.z1 }, wallH - .5, wallH + .6, trim, { metalness: .5, roughness: .35, cast: false });
    for (const post of geo.pillars) {
      rb(post, 0, 11, navy); rb({ x0: post.x0 - .25, x1: post.x1 + .25, z0: post.z0 - .25, z1: post.z1 + .25 }, 11, 11.6, trim, { metalness: .5, roughness: .35, cast: false }); rb({ x0: post.x0 - .06, x1: post.x1 + .06, z0: post.z0 - .06, z1: post.z1 + .06 }, 5, 5.6, '#e0a526', { cast: false, roughness: .5 });
      addBox(1.2, .4, 1.2, glow('#fff2c4', 1.6), (post.x0 + post.x1) / 2 + .5, 11.8, (post.z0 + post.z1) / 2, false);
    }
    addPlane(eg.width, 3.4, entrance, ex + .25, 11.1, eg.z, Math.PI / 2);
    rb({ x0: ex - T - 3, x1: ex + 3, z0: eg.z0, z1: eg.z1 }, .12, .16, '#4a5058', { cast: false });
  }
  const goldMat = new THREE.MeshStandardMaterial({ color: '#f2c14e', metalness: .7, roughness: .28, emissive: '#7a5200', emissiveIntensity: .35 });
  arenaTrophy = new THREE.Group(); { // the spinning trophy over the gate
    const add = (geometry, x, y, z) => { const mesh = new THREE.Mesh(geometry, goldMat); mesh.position.set(x, y, z); mesh.castShadow = true; arenaTrophy.add(mesh); return mesh; };
    add(new THREE.CylinderGeometry(1.1, 1.3, .5, 20), 0, .25, 0); add(new THREE.CylinderGeometry(.22, .3, 1.5, 12), 0, 1.25, 0); add(new THREE.CylinderGeometry(1.25, .45, 1.9, 24), 0, 2.9, 0);
    for (const side of [-1, 1]) { const handle = add(new THREE.TorusGeometry(.6, .12, 8, 16, Math.PI), side * 1.25, 2.95, 0); handle.rotation.z = side * -Math.PI / 2; }
    arenaTrophy.position.set(g.x, wallH + .6, H.z1 - T / 2); arenaTrophy.scale.setScalar(1.35); group.add(arenaTrophy);
  }

  // ---- inside: the floor, with painted lines and the red/white kerb at the foot of the stands ----
  const fx0 = H.x0 + T, fx1 = H.x1 - T, fz0 = H.z0 + T, fz1 = H.z1 - T, fw = fx1 - fx0, fd = fz1 - fz0, ppu = 8;
  rb({ x0: fx0, x1: fx1, z0: fz0, z1: fz1 }, 0, .1, '#2a2e34', { cast: false });
  const floor = text(Math.round(fw * ppu), Math.round(fd * ppu), (ctx, w, h) => {
    const X = x => (x - fx0) * ppu, Z = z => (z - fz0) * ppu;
    ctx.fillStyle = '#3b4047'; ctx.fillRect(0, 0, w, h);
    let seed = 777; const random = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    for (let i = 0; i < 16000; i++) { ctx.fillStyle = random() < .5 ? 'rgba(20,24,30,.3)' : 'rgba(170,176,184,.16)'; ctx.fillRect(random() * w, random() * h, 3, 3); }
    for (const s of geo.stands) { // alternating red and white kerb along the front of each stand
      const alongX = s.side === 'N', length = alongX ? s.x1 - s.x0 : s.z1 - s.z0;
      for (let k = 0, p = 0; p < length; k++, p += 2) { ctx.fillStyle = k % 2 ? '#f4f4f0' : red; const run = Math.min(2, length - p); if (alongX) ctx.fillRect(X(s.x0 + p), Z(s.z1), run * ppu, ppu); else ctx.fillRect(X(s.side === 'W' ? s.x1 : s.x0 - 1), Z(s.z0 + p), ppu, run * ppu); }
    }
    ctx.strokeStyle = 'rgba(244,244,240,.8)'; ctx.lineWidth = 3; ctx.setLineDash([36, 28]);
    ctx.beginPath(); ctx.roundRect(X(fx0 + 16), Z(fz0 + 20), (fw - 32) * ppu, (fd - 26) * ppu, 14 * ppu); ctx.stroke();                              // the oval lane
    ctx.beginPath(); ctx.arc(X(P.x), Z(P.z), (P.radius + 4) * ppu, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);                            // dashes round the disc
    for (let i = 0; i < 16; i++) for (let j = 0; j < 2; j++) { ctx.fillStyle = (i + j) % 2 ? '#f4f4f0' : '#15171e'; ctx.fillRect(X(g.x0 + i), Z(fz1 - 4 + j * 1.5), ppu, 1.5 * ppu); } // the start / finish line across the gate
    for (let i = 0; i < 16; i++) for (let j = 0; j < 2; j++) { ctx.fillStyle = (i + j) % 2 ? '#f4f4f0' : '#15171e'; ctx.fillRect(X(fx1 - 4 + j * 1.5), Z(geo.eastGate.z0 + i), 1.5 * ppu, ppu); } // and across the east gate
  });
  const floorPlane = new THREE.Mesh(new THREE.PlaneGeometry(fw, fd), new THREE.MeshStandardMaterial({ map: floor, roughness: .9 })); floorPlane.rotation.x = -Math.PI / 2; floorPlane.position.set((fx0 + fx1) / 2, .11, (fz0 + fz1) / 2); floorPlane.receiveShadow = true; group.add(floorPlane);

  // ---- the stands: stepped crowds ----
  const crowd = text(256, 128, (ctx, w, h) => {
    ctx.fillStyle = '#20232b'; ctx.fillRect(0, 0, w, h); const palette = [red, amber, '#f4f4f0', '#3a7ad9', '#2f8f55', '#e8b79a', '#7a4fd1'];
    let seed = 99; const random = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    for (let y = 0; y < h; y += 16) { ctx.fillStyle = '#2c303a'; ctx.fillRect(0, y + 13, w, 3); for (let x = 2; x < w; x += 9) { const c = palette[Math.floor(random() * palette.length)]; ctx.fillStyle = c; ctx.fillRect(x, y + 6, 6, 7); ctx.fillStyle = random() < .5 ? '#e8b79a' : '#8a5a3a'; ctx.beginPath(); ctx.arc(x + 3, y + 4, 2.6, 0, Math.PI * 2); ctx.fill(); } }
  });
  const crowdMaterial = (rx, ry) => { const tex = crowd.clone(); tex.needsUpdate = true; tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(rx, ry); return new THREE.MeshStandardMaterial({ map: tex, roughness: .95 }); };
  const steps = 5;
  for (const s of geo.stands) {
    const depth = s.side === 'N' ? s.z1 - s.z0 : s.x1 - s.x0, d = depth / steps, along = s.side === 'N' ? s.x1 - s.x0 : s.z1 - s.z0;
    for (let i = 0; i < steps; i++) {
      const height = 1.6 * (i + 1) + (i === steps - 1 ? .4 : 0), mat = crowdMaterial(Math.max(1, along / 12), Math.max(1, height / 2.4));
      const r = s.side === 'N' ? { x0: s.x0, x1: s.x1, z0: s.z1 - d * (i + 1), z1: s.z1 - d * i } : s.side === 'W' ? { x0: s.x1 - d * (i + 1), x1: s.x1 - d * i, z0: s.z0, z1: s.z1 } : { x0: s.x0 + d * i, x1: s.x0 + d * (i + 1), z0: s.z0, z1: s.z1 };
      addBox(r.x1 - r.x0, height, r.z1 - r.z0, mat, (r.x0 + r.x1) / 2, height / 2, (r.z0 + r.z1) / 2);
    }
  }
  // advertising for the three places in town: the cafe, the repair shop and the dealership. Each strip is drawn at exactly the shape of the board it
  // goes on (so nothing is squashed or cut off at the ends) and every ad is fitted to its own panel.
  const fit = (ctx, words, maxWidth, size, weight = 800) => { ctx.font = `${weight} ${size}px Arial`; while (size > 8 && ctx.measureText(words).width > maxWidth) { size -= 1; ctx.font = `${weight} ${size}px Arial`; } return size; };
  const adIcons = {
    cup(ctx, x, y, r, colour) { ctx.fillStyle = colour; ctx.fillRect(x - r * .6, y - r * .1, r * 1.2, r * .9); ctx.lineWidth = r * .16; ctx.strokeStyle = colour; ctx.beginPath(); ctx.arc(x + r * .6, y + r * .3, r * .32, -Math.PI / 2, Math.PI / 2); ctx.stroke(); ctx.fillRect(x - r * .9, y + r * .85, r * 1.8, r * .14); for (const dx of [-.3, .1, .5]) { ctx.beginPath(); ctx.moveTo(x + dx * r, y - r * .25); ctx.quadraticCurveTo(x + dx * r + r * .2, y - r * .5, x + dx * r, y - r * .8); ctx.stroke(); } },
    gear(ctx, x, y, r, colour) { ctx.fillStyle = colour; for (let i = 0; i < 8; i++) { ctx.save(); ctx.translate(x, y); ctx.rotate(i / 8 * Math.PI * 2); ctx.fillRect(-r * .16, -r * .95, r * .32, r * .4); ctx.restore(); } ctx.beginPath(); ctx.arc(x, y, r * .7, 0, Math.PI * 2); ctx.fill(); ctx.globalCompositeOperation = 'destination-out'; ctx.beginPath(); ctx.arc(x, y, r * .3, 0, Math.PI * 2); ctx.fill(); ctx.globalCompositeOperation = 'source-over'; },
    car(ctx, x, y, r, colour) { ctx.fillStyle = colour; ctx.fillRect(x - r * .95, y - r * .05, r * 1.9, r * .5); ctx.beginPath(); ctx.moveTo(x - r * .55, y - .05 * r); ctx.lineTo(x - r * .3, y - r * .5); ctx.lineTo(x + r * .35, y - r * .5); ctx.lineTo(x + r * .65, y - r * .05); ctx.fill(); ctx.fillStyle = '#14110c'; for (const dx of [-.5, .5]) { ctx.beginPath(); ctx.arc(x + dx * r, y + r * .45, r * .22, 0, Math.PI * 2); ctx.fill(); } ctx.fillStyle = colour; for (const dx of [-.5, .5]) { ctx.beginPath(); ctx.arc(x + dx * r, y + r * .45, r * .09, 0, Math.PI * 2); ctx.fill(); } },
  };
  const ADS = [
    { title: 'HIDDEN GEMS', sub: 'CAFE · COFFEE & CAKE', bg: '#3b2416', fg: '#fff1dc', accent: '#e9a23b', icon: 'cup' },
    { title: 'REPAIR FLOW', sub: 'FIX IT. FAST.', bg: '#10243a', fg: '#ffffff', accent: '#ff7a1a', icon: 'gear' },
    { title: 'DEALERSHIP', sub: 'NEW CARS · NEW PAINT', bg: '#14110c', fg: '#f6e3a8', accent: '#f2c14e', icon: 'car' },
  ];
  const drawAd = (ctx, w, h, ad) => {
    ctx.fillStyle = ad.bg; ctx.fillRect(0, 0, w, h); ctx.strokeStyle = ad.accent; ctx.globalAlpha = .9; ctx.lineWidth = Math.max(2, h * .035); ctx.strokeRect(h * .06, h * .06, w - h * .12, h - h * .12); ctx.globalAlpha = 1;
    const iconR = h * .3, pad = h * .17, wide = w / h > 2.9, iconX = pad + iconR;
    ctx.save(); adIcons[ad.icon](ctx, iconX, h * .5, iconR, ad.accent); ctx.restore();
    const left = iconX + iconR + pad * .8, room = w - left - pad, centre = left + room / 2;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = ad.fg; const titleSize = fit(ctx, ad.title, room, h * (wide ? .36 : .3)); ctx.fillText(ad.title, centre, h * (wide ? .38 : .4));
    ctx.fillStyle = ad.accent; fit(ctx, ad.sub, room, Math.min(h * .17, titleSize * .5), 700); ctx.fillText(ad.sub, centre, h * (wide ? .68 : .68));
  };
  const adStrip = (width, height) => { // a material for a board `width` x `height` units: tiles of the three ads, repeated a whole number of times
    const tiles = Math.max(1, Math.round(width / (height * 12))), cellAspect = width / (tiles * 3 * height), ch = 128, cw = Math.round(ch * cellAspect);
    const tex = text(cw * 3, ch, ctx => ADS.forEach((ad, i) => { ctx.save(); ctx.translate(i * cw, 0); ctx.beginPath(); ctx.rect(0, 0, cw, ch); ctx.clip(); drawAd(ctx, cw, ch, ad); ctx.restore(); }));
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(tiles, 1); return new THREE.MeshBasicMaterial({ map: tex });
  };
  const N = geo.stands[0], W = geo.stands[1], E = geo.stands[2], boardH = 1.2, bannerH = 2.4, bannerY = 9.9;
  const floorSpan = { x0: W.x1, x1: E.x0 };                                                                          // (between the side stands, so the board is not buried in them)
  addPlane(floorSpan.x1 - floorSpan.x0, boardH, adStrip(floorSpan.x1 - floorSpan.x0, boardH), (floorSpan.x0 + floorSpan.x1) / 2, .75, N.z1 + .03);   // at the foot of the north stand, facing south
  addPlane(W.z1 - W.z0, boardH, adStrip(W.z1 - W.z0, boardH), W.x1 + .03, .75, (W.z0 + W.z1) / 2, Math.PI / 2);
  addPlane(E.z1 - E.z0, boardH, adStrip(E.z1 - E.z0, boardH), E.x0 - .03, .75, (E.z0 + E.z1) / 2, -Math.PI / 2);
  addPlane(N.x1 - N.x0, bannerH, adStrip(N.x1 - N.x0, bannerH), (N.x0 + N.x1) / 2, bannerY, fz0 + .03);                // high on the walls, above the crowd and under the canopy
  addPlane(W.z1 - W.z0, bannerH, adStrip(W.z1 - W.z0, bannerH), fx0 + .03, bannerY, (W.z0 + W.z1) / 2, Math.PI / 2);
  addPlane(E.z1 - E.z0, bannerH, adStrip(E.z1 - E.z0, bannerH), fx1 - .03, bannerY, (E.z0 + E.z1) / 2, -Math.PI / 2);
  addPlane(g.x0 - fx0 - 1, bannerH, adStrip(g.x0 - fx0 - 1, bannerH), (fx0 + g.x0 - 1) / 2 + .5, 4.4, fz1 - .03, Math.PI);   // beside the south gate, inside
  addPlane(fx1 - g.x1 - 1, bannerH, adStrip(fx1 - g.x1 - 1, bannerH), (fx1 + g.x1 + 1) / 2 - .5, 4.4, fz1 - .03, Math.PI);

  // ---- canopy roofs over the stands (flat, held up by girders under them), a row of lights under the edge, and the screen hung from the girders ----
  const canopy = new THREE.MeshStandardMaterial({ color: '#1d2028', roughness: .6, metalness: .3 }), canopyEdge = new THREE.MeshStandardMaterial({ color: amber, roughness: .5, emissive: '#7a5200', emissiveIntensity: .35 }), steel = new THREE.MeshStandardMaterial({ color: '#59616b', roughness: .45, metalness: .7 });
  const roofY = 11.9, roofDepth = 19, northFront = fz0 + roofDepth;
  addBox(fx1 - fx0, .5, roofDepth, canopy, (fx0 + fx1) / 2, roofY, fz0 + roofDepth / 2);
  addBox(14, .5, W.z1 - W.z0 + 4, canopy, fx0 + 7, roofY, (W.z0 + W.z1) / 2); addBox(14, .5, E.z1 - E.z0 + 4, canopy, fx1 - 7, roofY, (E.z0 + E.z1) / 2);
  addBox(fx1 - fx0, .35, .4, canopyEdge, (fx0 + fx1) / 2, 11.55, northFront - .2, false); addBox(.4, .35, W.z1 - W.z0 + 4, canopyEdge, fx0 + 13.8, 11.55, (W.z0 + W.z1) / 2, false); addBox(.4, .35, E.z1 - E.z0 + 4, canopyEdge, fx1 - 13.8, 11.55, (E.z0 + E.z1) / 2, false);
  for (let x = fx0 + 8; x < fx1 - 6; x += 14) addBox(.5, .55, roofDepth - 1.6, steel, x, roofY - .52, fz0 + (roofDepth - 1.6) / 2, false);   // girders under the north roof
  for (const [x0, rx] of [[fx0, 1], [fx1, -1]]) for (let z = W.z0 - 1; z < W.z1 + 2; z += 6) addBox(12.4, .5, .45, steel, x0 + rx * 6.4, roofY - .5, z, false);
  const lampMat = glow('#fff6d8', 1.5);
  for (let x = fx0 + 6; x < fx1 - 4; x += 9) addBox(2.4, .15, .5, lampMat, x, 11.45, northFront - .6, false);
  for (let z = W.z0; z < W.z1; z += 7) { addBox(.5, .15, 2.4, lampMat, fx0 + 13.2, 11.45, z + 2, false); addBox(.5, .15, 2.4, lampMat, fx1 - 13.2, 11.45, z + 2, false); }
  const screenTex = text(1024, 352, (ctx, w, h) => {
    const bg = ctx.createLinearGradient(0, 0, 0, h); bg.addColorStop(0, '#16181f'); bg.addColorStop(1, '#0a0b0f'); ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = red; ctx.fillRect(0, 0, w, 14); ctx.fillStyle = amber; ctx.fillRect(0, h - 14, w, 14);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#ffffff'; ctx.font = '800 118px Arial'; if ('letterSpacing' in ctx) ctx.letterSpacing = '10px'; ctx.fillText('ROAD RUMBLE', w / 2, 118);
    ctx.fillStyle = amber; ctx.font = '800 64px Arial'; if ('letterSpacing' in ctx) ctx.letterSpacing = '14px'; ctx.fillText('LAST CAR STANDING', w / 2, 220);
    ctx.fillStyle = '#9aa3ae'; ctx.font = '700 34px Arial'; if ('letterSpacing' in ctx) ctx.letterSpacing = '8px'; ctx.fillText('DRIVE ONTO THE RED DISC TO PLAY', w / 2, 292);
  });
  { // the hanging screen: a frame bolted to a cross-beam, which is bolted to two main girders, which are part of the roof
    const bx = (fx0 + fx1) / 2, bz = northFront - 3.2, screenW = 26, screenH = 5.4, top = 11.0, by = top - screenH / 2, frame = new THREE.MeshStandardMaterial({ color: '#0d0f14', roughness: .5, metalness: .4 });
    addBox(screenW, screenH, 1.4, frame, bx, by, bz);
    addPlane(screenW - 1, screenH - .7, basic(screenTex), bx, by, bz + .72);
    addBox(screenW + 2, .7, 2.2, steel, bx, top + .35, bz, false);                                              // the cross-beam along the top (touches the roof)
    for (const dx of [-screenW / 2 + .6, screenW / 2 - .6]) { addBox(.6, .6, northFront - fz0 - 1, steel, bx + dx, roofY - .5, fz0 + (northFront - fz0 - 1) / 2, false); addBox(.5, 1.1, .5, steel, bx + dx, top + .6, bz, false); } // the main girders, and the posts joining them to the beam
    for (const dx of [-screenW / 2 - .8, screenW / 2 + .8]) { const brace = addBox(.3, 4.2, .3, steel, bx + dx, top - 1.6, bz, false); brace.rotation.z = dx < 0 ? .22 : -.22; } // two side braces
  }

  // ---- the start-line disc ----
  const baseDisc = new THREE.Mesh(new THREE.CylinderGeometry(P.radius + .4, P.radius + .55, .3, 56), new THREE.MeshStandardMaterial({ color: '#15171c', metalness: .4, roughness: .4 })); baseDisc.position.set(P.x, .25, P.z); baseDisc.receiveShadow = true; group.add(baseDisc);
  arenaDiscMaterial = new THREE.MeshStandardMaterial({ color: '#e0392c', metalness: .25, roughness: .35, emissive: '#b01810', emissiveIntensity: .85 });
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(P.radius, P.radius, .06, 56), arenaDiscMaterial); disc.position.set(P.x, .43, P.z); group.add(disc);
  const discMark = text(512, 512, (ctx, w, h) => { ctx.clearRect(0, 0, w, h); ctx.fillStyle = 'rgba(255,255,255,.95)'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = '800 112px Arial'; if ('letterSpacing' in ctx) ctx.letterSpacing = '8px'; ctx.fillText('ENTER', w / 2, h / 2 + 4); ctx.lineWidth = 12; ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.beginPath(); ctx.moveTo(w * .36, h * .76); ctx.lineTo(w / 2, h * .66); ctx.lineTo(w * .64, h * .76); ctx.stroke(); });
  const mark = new THREE.Mesh(new THREE.CircleGeometry(P.radius - 1.3, 40), new THREE.MeshBasicMaterial({ map: discMark, transparent: true, depthWrite: false })); mark.rotation.x = -Math.PI / 2; mark.position.set(P.x, .48, P.z); group.add(mark);
  const ringCount = 40;
  for (let i = 0; i < ringCount; i++) { // a chequered ring round the edge of the disc
    const a = i / ringCount * Math.PI * 2, r = P.radius - .4, tile = addBox(.95, .06, .62, new THREE.MeshStandardMaterial({ color: i % 2 ? '#f4f4f0' : '#15171e', roughness: .5 }), P.x + Math.cos(a) * r, .47, P.z + Math.sin(a) * r, false); tile.rotation.y = -a;
  }
  const glowFloor = new THREE.Mesh(new THREE.PlaneGeometry(P.radius * 3.6, P.radius * 3.6), new THREE.MeshBasicMaterial({ map: arenaTexture(256, 256, ctx => { const gr = ctx.createRadialGradient(128, 128, 0, 128, 128, 128); gr.addColorStop(0, 'rgba(255,255,255,.9)'); gr.addColorStop(.55, 'rgba(255,255,255,.22)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = gr; ctx.fillRect(0, 0, 256, 256); }), color: '#ff5a3c', transparent: true, opacity: .45, blending: THREE.AdditiveBlending, depthWrite: false }));
  glowFloor.rotation.x = -Math.PI / 2; glowFloor.position.set(P.x, .13, P.z); group.add(glowFloor);
  arenaBeam = new THREE.Mesh(new THREE.CylinderGeometry(P.radius * .8, P.radius * .8, 14, 32, 1, true), new THREE.MeshBasicMaterial({ color: '#ff9d1f', transparent: true, opacity: .15, depthWrite: false, side: THREE.DoubleSide }));
  arenaBeam.position.set(P.x, 7.4, P.z); group.add(arenaBeam);

  // ---- the plaza: flagpoles, lamps, kiosks, benches, pylons, floodlight masts ----
  const poleMat = new THREE.MeshStandardMaterial({ color: '#cfd3d8', metalness: .6, roughness: .35 }), flagColours = [red, amber, '#f4f4f0'];
  arenaFlags = [];
  pl.flagpoles.xs.forEach((x, i) => {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(.16, .2, 12, 8), poleMat); post.position.set(x, 6, pl.flagpoles.z); post.castShadow = true; group.add(post);
    const pivot = new THREE.Group(); pivot.position.set(x, 10.6, pl.flagpoles.z); group.add(pivot);
    const flagGeometry = new THREE.PlaneGeometry(3.4, 2.1); flagGeometry.translate(1.7, 0, 0);
    const flag = new THREE.Mesh(flagGeometry, new THREE.MeshStandardMaterial({ color: flagColours[i % 3], side: THREE.DoubleSide, roughness: .9 })); flag.castShadow = true; pivot.add(flag); arenaFlags.push(pivot);
  });
  // the spectators' cars, parked in the bays east of the stadium
  for (const car of geo.cars) { const model = new THREE.Group(); (VEHICLE_MODELS[car.model] || VEHICLE_MODELS.car).build(model, { body: car.colour, accent: '#dbeaf2' }); model.position.set(car.x, 0, car.z); model.rotation.y = car.angle; group.add(model); }
  for (const [x, z] of pl.signs || []) { // 'P' signs at the car park entrances
    worldBox(group, [.22, 4.2, .22], '#4a5058', [x, 2.1, z], { cast: false });
    const face = addPlane(1.8, 1.8, basic(text(128, 128, (ctx, w, h) => { ctx.fillStyle = '#1b62c7'; ctx.fillRect(0, 0, w, h); ctx.strokeStyle = '#fff'; ctx.lineWidth = 6; ctx.strokeRect(5, 5, w - 10, h - 10); ctx.fillStyle = '#fff'; ctx.font = '800 92px Arial'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('P', w / 2, h / 2 + 5); })), x - .13, 4.1, z); face.rotation.y = -Math.PI / 2; face.position.x = x - .13;
  }
  const lampGlow = glow('#fff2c4', 1.6);
  for (const [x, z] of pl.lamps) { worldBox(group, [.28, 6, .28], '#4a5058', [x, 3, z], { cast: false }); addBox(1.5, .22, .7, lampGlow, x, 6.1, z, false); }
  pl.kiosks.forEach(k => {
    const cx = (k.x0 + k.x1) / 2, cz = (k.z0 + k.z1) / 2, w = k.x1 - k.x0, d = k.z1 - k.z0;
    rb(k, 0, 3.3, red); rb({ x0: k.x0 - .6, x1: k.x1 + .6, z0: k.z0 - .9, z1: k.z1 + .6 }, 3.3, 3.7, amber);
    addBox(w - 1.6, 1.3, .2, new THREE.MeshStandardMaterial({ color: '#2a4a70', roughness: .1, metalness: .5, emissive: '#10304f', emissiveIntensity: .6 }), cx, 1.55, k.z1 + .05, false);
    addPlane(w - 1.2, .85, basic(sign('TICKETS', '', '#15171e', '#ffffff', amber, 512, 128)), cx, 2.85, k.z1 + .08);
  });
  for (const b of pl.benches) { const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2; worldBox(group, [b.x1 - b.x0, .18, b.z1 - b.z0], '#8a5a2b', [cx, .55, cz], { cast: false }); worldBox(group, [b.x1 - b.x0, .7, .14], '#8a5a2b', [cx, 1, b.z0 + .1], { cast: false }); for (const x of [b.x0 + .3, b.x1 - .3]) worldBox(group, [.14, .5, b.z1 - b.z0 - .1], '#2a2e34', [x, .25, cz], { cast: false }); }
  const pylonTex = text(128, 640, (ctx, w, h) => { ctx.fillStyle = '#10151f'; ctx.fillRect(0, 0, w, h); ctx.strokeStyle = amber; ctx.lineWidth = 8; ctx.strokeRect(5, 5, w - 10, h - 10); ctx.fillStyle = '#ffffff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = '800 72px Arial'; [...'ARENA'].forEach((ch, i) => ctx.fillText(ch, w / 2, 80 + i * 100)); });
  const pylonSide = new THREE.MeshStandardMaterial({ map: pylonTex, emissive: '#ffffff', emissiveIntensity: .1 }), pylonPlain = new THREE.MeshStandardMaterial({ color: '#10151f', roughness: .6 });
  for (const p of pl.pylons) { const mesh = new THREE.Mesh(new THREE.BoxGeometry(2.4, 15, 2.4), [pylonPlain, pylonPlain, pylonPlain, pylonPlain, pylonSide, pylonSide]); mesh.position.set(p.x, 7.5, p.z); mesh.castShadow = true; group.add(mesh); addBox(2.7, .5, 2.7, glow(red, 1.2), p.x, 15.25, p.z, false); }
  for (const [x, z] of pl.masts) { // floodlight masts at the four corners of the stadium
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(.38, .6, 27, 10), poleMat); pole.position.set(x, 13.5, z); pole.castShadow = true; group.add(pole);
    const head = addBox(7.5, 3.2, .7, new THREE.MeshStandardMaterial({ color: '#2a3037', roughness: .5 }), x, 27.6, z, false); head.lookAt((H.x0 + H.x1) / 2, 14, (H.z0 + H.z1) / 2);
    const panel = addBox(6.9, 2.7, .12, lampGlow, x, 27.6, z, false); panel.quaternion.copy(head.quaternion); panel.translateZ(.42);
  }
}
