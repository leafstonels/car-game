/*
 * ROAD RUMBLE — THE OPEN WORLD
 * ============================================================================
 * After the driver licence, the player spawns in a parking lot in an open city and drives around.
 * This file holds the MAP (as plain data you can edit), the code that draws it, and the open-world mode.
 *
 * COORDINATES
 *   x runs west -> east (left -> right on the map), z runs north -> south (top -> bottom).
 *   The map is the rectangle x 0..width, z 0..depth. Units are the same as the cars (a car is 3.2 wide, 5.3 long).
 *
 * HOW TO CHANGE THE MAP
 *   - Move or resize things in WORLD below (section W1). There are only roads, blocks, gates and the parking lot.
 *   - Run worldProblems() in the browser console: it lists anything that overlaps, falls off the map,
 *     or has an entrance that does not open onto a road. An empty list means the map is sound.
 *   - A "block" is a plot of land. The parking lot is open ground inside a low wall. Every other block holds a
 *     building (a solid placeholder for now: ARENA, HIDDEN GEMS, REPAIR FLOW, DEALERSHIP ...).
 *   - A "gate" is an entry/exit (the diamonds on the sketch). Gates in a building are doors for the future;
 *     gates in the parking lot are real openings in its wall.
 *
 * FILES: loaded after vehicles.js, before licence.js and game.js. Only DATA and pure helpers run when it loads;
 * everything that touches the 3D scene runs later, when game.js calls enterWorld().
 *
 * SECTIONS
 *   W1  The map (data)
 *   W2  Geometry helpers: building rectangles, gates, parking bays, parked cars
 *   W3  Collisions and the map checker
 *   W4  Painting the ground (roads, markings, bays, gate diamonds)
 *   W5  Building the 3D world
 *   W6  The open-world mode: enter, leave, every frame
 *   W7  The heads-up display (driver name, money, speed)
 *
 * The dealership (its showroom, its shop screen, and what the player owns) is in dealership.js.
 * The repair shop (REPAIR FLOW: the garage you drive into, the hydraulic lift, the upgrade screen) is in repair.js.
 * The arena (the building you drive into, the Host / Join / Leaderboard screen, bets, and the 1v1 arenas themselves) is in arena.js.
 */

// ============================================================================
// W1 · THE MAP (data)
// ============================================================================
const WORLD = Object.freeze({
  width: 444, depth: 288,        // the map rectangle
  margin: 40,                    // grass drawn outside the boundary wall
  setback: 4,                    // pavement between a block's edge and its building
  texturePixelsPerUnit: 6,       // sharpness of the painted ground (higher = sharper, uses more memory)

  // Roads. {x, z} is the top-left corner, w is the width (west-east) and d the depth (north-south).
  roads: [
    { id: 'main-street-north', x: 0, z: 98, w: 444, d: 26 },    // between the top row and the middle row
    { id: 'main-street-south', x: 0, z: 222, w: 444, d: 26 },   // between the middle row and the bottom row
    { id: 'arena-road', x: 180, z: 0, w: 26, d: 98 },           // between the arena and hidden gems
    { id: 'east-road', x: 400, z: 0, w: 26, d: 98 },            // along the right edge of the top row
    { id: 'west-avenue', x: 139, z: 124, w: 26, d: 164 },       // beside the repair shop and the parking lot, down to the bottom edge
    { id: 'east-avenue', x: 309, z: 124, w: 26, d: 98 },        // between the parking lot and the dealership
  ],

  // Blocks (plots of land). `soon` marks a placeholder for a future feature. `height` is the building's height.
  blocks: [
    { id: 'arena', label: 'ARENA', x: 0, z: 0, w: 180, d: 98, height: 14, color: '#2b2f3a', roof: '#15171e' },
    { id: 'gems', label: 'HIDDEN GEMS', x: 206, z: 0, w: 194, d: 98, height: 9, color: '#b8844f', roof: '#6f4a2a' },
    { id: 'repair', label: 'REPAIR FLOW', x: 0, z: 124, w: 139, d: 98, height: 15, color: '#b3261e', roof: '#23252a' },
    { id: 'parking', label: 'PARKING', type: 'lot', x: 165, z: 124, w: 144, d: 98 },
    { id: 'dealership', label: 'DEALERSHIP', x: 335, z: 124, w: 109, d: 98, height: 10, color: '#26427a', roof: '#16264a' },
    { id: 'shops-west', label: '', x: 0, z: 248, w: 139, d: 40, height: 7, color: '#9aa0a8', roof: '#5f656d' },
    { id: 'shops-east', label: '', x: 165, z: 248, w: 279, d: 40, height: 7, color: '#a79d90', roof: '#665f55' },
  ],

  // Entries / exits (the diamonds on the sketch). face = which side of the block (N, E, S, W);
  // t = how far along that side, from 0 (the north or west end) to 1 (the south or east end).
  gates: [
    { block: 'parking', face: 'W', t: .5 }, { block: 'parking', face: 'E', t: .5 },
    ],

  // The dealership: a small building on an open forecourt, like a real car dealer. All numbers are map units.
  //   showroom   the glass showroom (left in the reference photo). You can drive inside.
  //   reception  the reception wing (right in the reference photo): its front part (z0 to lobbyZ1) is a lobby you drive through,
  //              the rest is a solid office. The lobby opens onto the showroom.
  //   door       the doorway in the lobby's west wall (z = its centre line)
  //   platform   the gold platform inside: drive onto it and the shop opens (enterRadius = how close to its centre you must be)
  //   interior   things inside that you cannot drive through: the stands of the display cars, the reception desk, sofas, a table, plants
  //   frontGaps  the openings in the sidewalk along the front ([from, to] along z): the pickup lot, the bays and the car wash
  //   border     the low kerb wall round the plot; `gaps` are the openings (W/S/N/E side: [from, to] along that side)
  //   planter    the hedge strip in front of the showroom glass
  //   cars       cars for sale standing on the forecourt: a row by the glass (front) and a field (field)
  //   exitDistance = how far in front of the door you reappear after shopping (pointing away from the building)
  dealership: {
    block: 'dealership',
    showroom: { x0: 404, x1: 436, z0: 134, z1: 178, height: 7 },
    reception: { x0: 410, x1: 436, z0: 178, z1: 212, height: 8.5, lobbyZ1: 201 },
    door: { z: 195, width: 12, height: 5.2 },
    platform: { x: 427, z: 156, radius: 4.3, enterRadius: 3.4 },
    interior: {
      stands: [{ x: 413, z: 141.3 }, { x: 413, z: 156 }, { x: 413, z: 170.7 }],
      desk: { x0: 431, x1: 434, z0: 185, z1: 193 },
      sofas: [{ x0: 411, x1: 413.2, z0: 179, z1: 183.4 }, { x0: 411, x1: 413.2, z0: 184.2, z1: 188.6 }],
      table: { x0: 414.4, x1: 416, z0: 182.2, z1: 185.4 },
      plants: [{ x: 434, z: 180 }, { x: 434, z: 198.5 }, { x: 406, z: 175.5 }, { x: 434, z: 137.5 }],
    },
    border: { thickness: 1.2, height: .5, gaps: { W: [[180, 210]], S: [[352, 380]] } },
    planter: { x0: 399, x1: 403, z0: 136, z1: 176 },
    cars: {
      vehicles: ['car', 'pantera', 'roadster', 'car130', 'e46', 'whiplash'], colours: ['#d62f2f', '#2c6fe0', '#f2b630', '#ecebe6', '#2f8f55', '#1b1e24', '#f07a28', '#7a4fd1'],
      front: { x: 392, z0: 142, count: 4, dz: 6.5, angle: -Math.PI / 2 },
      field: { x0: 350, z0: 138, cols: 4, rows: 2, dx: 8, dz: 11, angle: 0 },
    },
    exitDistance: 14,
  },


  // The arena: a stadium on an open plaza, in the north-west corner. Like the dealership, you drive in and a menu opens.
  //   hall       the stadium walls (open to the sky; seating, canopy roofs and a scoreboard are drawn inside)
  //   gate       the big opening in the hall's south wall (x = its centre line)
  //   towers     the two towers either side of the gate
  //   stands     the seating blocks you cannot drive through (north: depth; west / east: depth and the z range they cover)
  //   platform   the red start-line disc inside: drive onto it and the Host / Join / Leaderboard screen opens
  //   plaza      things standing on the plaza: flagpoles (a row), lamp posts, ticket kiosks, benches, sign pylons, floodlight masts, 'P' signs
  //   eastGate   the second entrance, in the east wall (cafe side); the border's E opening must line up with it
  //   lots       the spectators' car parks (two columns of bays round an aisle); `cars` of the bays get a parked car; `bay` = bay size
  //   gardens    grass beds with trees (kerbed, so cars stop at them)
  //   border     the low kerb wall round the plot; `gaps` are the openings (W/S/N/E side: [from, to] along that side)
  //   exitDistance = how far in front of the gate you reappear after leaving (pointing away from the building)
  arena: {
    block: 'arena',
    hall: { x0: 40, x1: 140, z0: 8, z1: 62, height: 13 },
    gate: { x: 90, width: 16, height: 8.5 },
    towers: { width: 8, depth: 4, height: 19 },                       // depth = how far they stick out of the south wall
    eastGate: { z: 51, width: 16, height: 8.5 },                      // the second entrance, in the east wall (the cafe side), with a lane out to the arena road
    stands: { north: 12, west: { depth: 10, z0: 21, z1: 38 }, east: { depth: 10, z0: 21, z1: 38 } },
    platform: { x: 90, z: 40, radius: 5, enterRadius: 4 },
    plaza: {
      flagpoles: { z: 70, xs: [48, 56, 64, 116, 124, 132] },
      lamps: [[26, 72], [60, 88], [120, 88], [35, 50], [146, 41], [146, 61], [172, 41], [172, 61]],
      kiosks: [{ x0: 44, x1: 50, z0: 80, z1: 84 }, { x0: 130, x1: 136, z0: 80, z1: 84 }],
      benches: [{ x0: 38, x1: 42, z0: 72, z1: 73.2 }, { x0: 138, x1: 142, z0: 72, z1: 73.2 }, { x0: 56, x1: 60, z0: 80, z1: 81.2 }, { x0: 120, x1: 124, z0: 80, z1: 81.2 }],
      pylons: [{ x: 67, z: 89 }, { x: 113, z: 89 }],
      signs: [[150, 41], [150, 61]],                              // 'P' signs at the car park entrances
      masts: [[36, 7], [144, 7], [36, 66], [144, 66]],
    },
    gardens: [{ x0: 8, x1: 32, z0: 12, z1: 30 }, { x0: 8, x1: 32, z0: 38, z1: 58 }, { x0: 148, x1: 172, z0: 6, z1: 13 }],
    // The spectators' car park, either side of the east lane: two columns of bays facing an aisle that opens onto the lane. Cars parked in
    // it are scenery (and solid); `cars.count` of the bays are filled, chosen with a fixed seed so every player sees the same cars.
    lots: [{ x0: 148, x1: 171, z0: 16, z1: 39 }, { x0: 148, x1: 171, z0: 63, z1: 86 }], bay: { width: 4.6, depth: 7 }, cars: { count: 15, seed: 11 },
    border: { thickness: 1.2, height: .5, gaps: { S: [[68, 112]], E: [[38, 64]] } },
    exitDistance: 14,
  },


  // The repair shop (REPAIR FLOW): a red two-storey garage on an open forecourt, like the reference photo. You drive in through one of the two big
  // bays in its east wall, across the workshop and between the posts of the hydraulic lift: that opens the upgrade screen.
  //   hall       the garage (you can drive inside). Its east wall has the bays; a second storey, a balcony and the car wash are drawn round it
  //   bays       the two openings in the east wall ([from, to] along z); the pillar between them is solid
  //   upper      the second storey (drawn only: it is above everything you can drive on). It is set back from the front so the roof forms a balcony
  //   annex      the car wash on the south side (solid)
  //   liftBusy   the second lift (bay 2): x, z, postOffset and the car up on it (model, colour). Scenery only.
  //   yard       the work yard in front of the bays (see the list below)
  //   lift       the hydraulic lift: x, z = the middle of the pad; enterRadius = how close you must be to open the screen; postOffset = how far each post
  //              stands from the middle (north and south)
  //   interior   things inside you cannot drive through (x0, x1, z0, z1): shelves, tyre racks, a workbench, tool carts; drums and work lights (x, z)
  //   cars       customer cars waiting on the forecourt (scenery, solid)
  //   plaza      lamp posts, the sign pylon and trees
  //   border     the low kerb wall round the plot; `gaps` are the openings (E must line up with the bays and be wider than them; here the whole east side is open)
  //   exitZ / exitDistance = where you reappear after the upgrade screen: in front of the first bay, pointing away from the building
  repair: {
    block: 'repair',
    hall: { x0: 40, x1: 112, z0: 148, z1: 200, height: 7.5 },
    bays: [[157, 173], [175, 191]],
    upper: { x0: 40, x1: 98, z0: 148, z1: 200, height: 7 },
    annex: { x0: 76, x1: 112, z0: 200, z1: 214, height: 5 },
    lift: { x: 64, z: 165, enterRadius: 3.2, postOffset: 6.2 },                                   // the free lift, in front of bay 1: drive onto it to upgrade
    liftBusy: { x: 64, z: 183, postOffset: 6.2, car: { model: 'roadster', colour: '#d9a43a' } }, // the lift in bay 2 already has a car up on it (scenery: solid, does nothing)
    interior: {
      people: [{ x: 70.5, z: 188, angle: -Math.PI / 2 + .5, pose: 'stand' }],          // a mechanic by the lifted car
      shelves: [{ x0: 41, x1: 44, z0: 150, z1: 160 }, { x0: 41, x1: 44, z0: 162, z1: 170 }, { x0: 41, x1: 44, z0: 178, z1: 186 }, { x0: 41, x1: 44, z0: 188, z1: 198 }, { x0: 50, x1: 64, z0: 197, z1: 199.2 }],
      tyres: [{ x0: 41, x1: 43.6, z0: 171, z1: 177 }, { x0: 70, x1: 76, z0: 197, z1: 199.2 }],
      benches: [{ x0: 52, x1: 70, z0: 149, z1: 152 }],
      carts: [{ x0: 74, x1: 76.6, z0: 150, z1: 153 }, { x0: 79, x1: 81.6, z0: 150, z1: 153 }],
      drums: [{ x: 46, z: 151.5 }, { x: 48.6, z: 151.5 }],
      lights: [{ x: 56, z: 160 }, { x: 78, z: 190 }],
    },
    // the small parking lot on the north half of the front: cars that are already fixed, waiting to be collected (two rows, a driving aisle between them)
    cars: [
      ...[116, 120.4, 124.8, 129.2].map((x, i) => ({ x, z: 133, angle: 0, model: i === 1 ? 'roadster' : 'car', colour: ['#c24d6a', '#3a7ad9', '#d9d9d9', '#4aa36a'][i] })),
      ...[116, 120.4, 124.8, 129.2].map((x, i) => ({ x, z: 147, angle: Math.PI, model: i === 2 ? 'roadster' : 'car', colour: ['#e07a2f', '#303a46', '#8a5bd0', '#2f8f9d'][i] })),
    ],
    // the work in progress, INSIDE the garage along its north and south walls (the lifts and the lane between them stay clear). Each: kind + x, z (+ angle, colour).
    //   hood-car  a car with its bonnet up and the engine showing      jack-car  a car up on jack stands      mechanic  a mechanic (pose: lean / stand)
    //   chest     a rolling tool chest    tyres  a stack of tyres    drums  oil drums    charger  a battery charger    hoist  an engine hoist with an engine hanging
    yard: [
      { kind: 'hood-car', x: 96, z: 153, angle: -Math.PI / 2, colour: '#e0b83a' }, { kind: 'mechanic', x: 90.9, z: 153.4, angle: Math.PI / 2, pose: 'lean' },
      { kind: 'chest', x: 104.5, z: 150.4 }, { kind: 'charger', x: 101, z: 152.6 }, { kind: 'tyres', x: 108, z: 151 }, { kind: 'drums', x: 84, z: 150.6 },
      { kind: 'jack-car', x: 96, z: 196, angle: -Math.PI / 2, colour: '#3a7ad9' }, { kind: 'mechanic', x: 96, z: 191.6, angle: 0, pose: 'lean' }, { kind: 'tyres', x: 106.4, z: 197 }, { kind: 'drums', x: 103, z: 196.5 },
      { kind: 'hood-car', x: 84, z: 195, angle: -Math.PI / 2, colour: '#4aa36a' }, { kind: 'hoist', x: 77.5, z: 195 },
    ],
    plaza: { lamps: [[133.5, 130], [133.5, 216], [34, 132], [104, 133]], pylon: { x: 130, z: 152.8 }, sign: { x: 114.4, z: 140 }, trees: [[8, 131], [8, 215], [8, 175], [30, 131], [30, 215], [108, 131]] },
    border: { thickness: 1.2, height: .5, gaps: { E: [[128, 218]] } },   // no kerb wall on the front (east) side: it is paved like the road
    frontGaps: [[133, 147], [157, 191], [198, 214]],                       // the raised sidewalk along the front has three flush openings: the pickup lot, the bays, the car wash
    exitZ: 165, exitDistance: 14,
  },

  // The parking lot. Bays are laid out in rows; each row is `bay.depth` deep and `open` is the side facing a drive aisle.
  // Row z values are measured from the lot's north edge.
  lot: {
    block: 'parking',
    gateWidth: 20,                                         // the opening in the lot's kerb (and sidewalk) at each gate; it lines up with the central lane
    wallThickness: 1,                                      // the kerb along the road edge
    sidewalk: 3.5,                                         // sidewalk all round, inside the kerb
    bay: { width: 4.6, depth: 7, count: 25, firstX: 13, lean: 4 }, // angled bays: 25 per row; each bay leans 4 across its depth (about 30 degrees)
    rows: [
      { z: 8, open: 'S' }, { z: 27, open: 'N' },           // north half: two rows facing the north aisle (z 15-27)
      { z: 64, open: 'S' }, { z: 83, open: 'N' },          // south half: two rows facing the south aisle (z 71-83)
    ],                                                     // the lane between z 39 and 59 runs from gate to gate
    greens: [[3.5, 140.5, 3.5, 8], [3.5, 140.5, 90, 94.5], [13, 132, 34, 39], [13, 132, 59, 64]], // kerbed tree beds [x0, x1, z0, z1] from the lot's north-west corner: along the north and south edges and the two islands
    spawn: { row: 1, col: 12 },                            // the bay the player starts in (the car faces the aisle)
    parked: { count: 44, seed: 7 },                        // other cars parked at random (0 = an empty lot)
  },
});

const WORLD_CAR_FOOTPRINT = Object.freeze({ offset: 1.05, radius: 1.7 }); // a car is treated as two circles, front and back
const PARKED_CAR_COLOURS = ['#e0b83a', '#4aa36a', '#7a5ac8', '#d9d9d9', '#303a46', '#e07a3a', '#3a7ad9', '#c24d6a'];

// ============================================================================
// W2 · GEOMETRY HELPERS
// ============================================================================
function worldClamp(value, low, high) { return Math.max(low, Math.min(high, value)); }
function blockById(id, world = WORLD) { return world.blocks.find(block => block.id === id); }
// The footprint of a block's building: the block shrunk by the setback (the pavement in front of it).
function buildingRect(block, world = WORLD) {
  const inset = block.type === 'lot' ? 0 : world.setback;
  return { x0: block.x + inset, x1: block.x + block.w - inset, z0: block.z + inset, z1: block.z + block.d - inset };
}
// Where a gate is: a point on the building's wall (or the lot's fence) and the direction pointing away from it.
function gatePoint(gate, world = WORLD) {
  const block = blockById(gate.block, world), r = buildingRect(block, world), width = r.x1 - r.x0, depth = r.z1 - r.z0;
  if (gate.face === 'S') return { x: r.x0 + gate.t * width, z: r.z1, nx: 0, nz: 1 };
  if (gate.face === 'N') return { x: r.x0 + gate.t * width, z: r.z0, nx: 0, nz: -1 };
  if (gate.face === 'E') return { x: r.x1, z: r.z0 + gate.t * depth, nx: 1, nz: 0 };
  return { x: r.x0, z: r.z0 + gate.t * depth, nx: -1, nz: 0 };
}
// Cuts `gaps` ([from, to] pairs) out of the span from..to and returns what is left, as [from, to] pairs.
function spanCuts(from, to, gaps) {
  const out = []; let at = from;
  for (const [a, b] of [...(gaps || [])].sort((p, q) => p[0] - q[0])) { if (a > at) out.push([at, Math.min(a, to)]); at = Math.max(at, b); }
  if (at < to) out.push([at, to]);
  return out;
}
// The cars standing for sale on the dealership forecourt (data from WORLD.dealership.cars).
function dealershipCars(world = WORLD) {
  const spec = world.dealership?.cars; if (!spec) return [];
  const cars = []; let n = 0;
  const pick = () => { const i = n++; return { vehicle: spec.vehicles[i % spec.vehicles.length], colour: spec.colours[(i * 3 + 1) % spec.colours.length] }; };
  for (let i = 0; i < spec.front.count; i++) cars.push({ x: spec.front.x, z: spec.front.z0 + i * spec.front.dz, angle: spec.front.angle, ...pick() });
  for (let r = 0; r < spec.field.rows; r++) for (let c = 0; c < spec.field.cols; c++) cars.push({ x: spec.field.x0 + c * spec.field.dx, z: spec.field.z0 + r * spec.field.dz, angle: spec.field.angle, ...pick() });
  return cars;
}
const carBox = car => { const sideways = Math.abs(Math.sin(car.angle)) > .5, hx = sideways ? 2.85 : 1.75, hz = sideways ? 1.75 : 2.85; return { x0: car.x - hx, x1: car.x + hx, z0: car.z - hz, z1: car.z + hz }; };
// Everything about the dealership's layout that the game needs: the forecourt, the building's walls, everything inside it, and every
// solid thing on the plot (walls, furniture, border, hedge, cars for sale) as collision boxes.
const DEALER_WALL = .8; // wall thickness
function dealershipGeometry(world = WORLD) {
  const cfg = world.dealership; if (!cfg) return null;
  const block = blockById(cfg.block, world); if (!block) return null;
  const forecourt = buildingRect(block, world), S = cfg.showroom, R = cfg.reception, door = cfg.door, t = DEALER_WALL, half = door.width / 2;
  const doorSpan = { z0: door.z - half, z1: door.z + half }, lobby = { x0: R.x0, x1: R.x1, z0: R.z0, z1: R.lobbyZ1 }, office = { x0: R.x0, x1: R.x1, z0: R.lobbyZ1, z1: R.z1 };
  const walls = [   // the building's shell: you drive in through the doorway and nowhere else
    { x0: S.x0, x1: S.x0 + t, z0: S.z0, z1: S.z1 },                  // showroom, west (the glass front)
    { x0: S.x0, x1: S.x1, z0: S.z0, z1: S.z0 + t },                  // showroom, north
    { x0: S.x1 - t, x1: S.x1, z0: S.z0, z1: R.lobbyZ1 },             // the east wall, showroom and lobby
    { x0: S.x0, x1: R.x0, z0: S.z1 - t, z1: S.z1 },                  // showroom, south, until the lobby begins
    { x0: R.x0, x1: R.x0 + t, z0: R.z0, z1: doorSpan.z0 },           // lobby, west, north of the doorway (the lounge glass)
    { ...office },                                                   // the solid office south of the lobby
  ];
  const interior = cfg.interior, stand = 3.6, solidsInside = [
    ...interior.stands.map(s => ({ x0: s.x - stand, x1: s.x + stand, z0: s.z - stand, z1: s.z + stand })),
    interior.desk, ...interior.sofas, interior.table, ...interior.plants.map(p => ({ x0: p.x - .65, x1: p.x + .65, z0: p.z - .65, z1: p.z + .65 })),
  ];
  const gaps = cfg.border.gaps || {}, bt = cfg.border.thickness, borders = [], seg = (x0, x1, z0, z1) => borders.push({ x0, x1, z0, z1 });
  for (const [a, b] of spanCuts(forecourt.z0, forecourt.z1, gaps.W)) seg(forecourt.x0, forecourt.x0 + bt, a, b);
  for (const [a, b] of spanCuts(forecourt.z0, forecourt.z1, gaps.E)) seg(forecourt.x1 - bt, forecourt.x1, a, b);
  for (const [a, b] of spanCuts(forecourt.x0 + bt, forecourt.x1, gaps.N)) seg(a, b, forecourt.z0, forecourt.z0 + bt);
  for (const [a, b] of spanCuts(forecourt.x0 + bt, forecourt.x1, gaps.S)) seg(a, b, forecourt.z1 - bt, forecourt.z1);
  const cars = dealershipCars(world);
  const solids = [
    ...walls.map(box => ({ ...box, kind: 'building' })), ...solidsInside.map(box => ({ ...box, kind: 'interior' })),
    ...borders.map(box => ({ ...box, kind: 'dealer-border' })), { ...cfg.planter, kind: 'planter' },
    ...cars.map(car => ({ ...carBox(car), kind: 'sale-car' })),
  ];
  return { forecourt, block, showroom: S, reception: R, lobby, office, door: { ...door, ...doorSpan, x: R.x0 }, platform: cfg.platform, interior, walls, borders, planter: cfg.planter, cars, solids };
}
function onShopPlatform(car, world = WORLD) { // true while a car is on the gold platform (this is what opens the shop)
  const p = world.dealership?.platform; return !!p && Math.hypot(car.x - p.x, car.z - p.z) <= p.enterRadius;
}
function dealershipExitPose(world = WORLD) { // out in front of the doorway, nose pointing away from the building
  const g = dealershipGeometry(world);
  return { x: g.door.x - world.dealership.exitDistance, z: world.dealership.door.z, angle: -Math.PI / 2 };
}

// Everything about the arena's layout that the game needs: the stadium walls, the gate towers, the stands, the plaza furniture and every solid
// thing on the plot as collision boxes.
const ARENA_WALL = 1; // wall thickness
function arenaGeometry(world = WORLD) {
  const cfg = world.arena; if (!cfg) return null;
  const block = blockById(cfg.block, world); if (!block) return null;
  const forecourt = buildingRect(block, world), H = cfg.hall, T = ARENA_WALL, gate = cfg.gate, half = gate.width / 2, tw = cfg.towers, st = cfg.stands, pl = cfg.plaza, eg = cfg.eastGate;
  const gateSpan = { x0: gate.x - half, x1: gate.x + half };
  const walls = [
    { x0: H.x0, x1: H.x1, z0: H.z0, z1: H.z0 + T },                    // north
    { x0: H.x0, x1: H.x0 + T, z0: H.z0, z1: H.z1 },                    // west
    { x0: H.x1 - T, x1: H.x1, z0: H.z0, z1: eg.z - eg.width / 2 },     // east, north of the east gate
    { x0: H.x1 - T, x1: H.x1, z0: eg.z + eg.width / 2, z1: H.z1 },     // east, south of the east gate
    { x0: H.x0, x1: gateSpan.x0, z0: H.z1 - T, z1: H.z1 },             // south, west of the gate
    { x0: gateSpan.x1, x1: H.x1, z0: H.z1 - T, z1: H.z1 },             // south, east of the gate
  ];
  const towers = [{ x0: gateSpan.x0 - tw.width, x1: gateSpan.x0, z0: H.z1 - T, z1: H.z1 + tw.depth }, { x0: gateSpan.x1, x1: gateSpan.x1 + tw.width, z0: H.z1 - T, z1: H.z1 + tw.depth }];
  const ez0 = eg.z - eg.width / 2, ez1 = eg.z + eg.width / 2, pillars = [{ x0: H.x1 - T, x1: H.x1 + 2, z0: ez0 - 2, z1: ez0 }, { x0: H.x1 - T, x1: H.x1 + 2, z0: ez1, z1: ez1 + 2 }]; // the posts either side of the east gate
  const stands = [
    { side: 'N', x0: H.x0 + T, x1: H.x1 - T, z0: H.z0 + T, z1: H.z0 + T + st.north },
    { side: 'W', x0: H.x0 + T, x1: H.x0 + T + st.west.depth, z0: st.west.z0, z1: st.west.z1 },
    { side: 'E', x0: H.x1 - T - st.east.depth, x1: H.x1 - T, z0: st.east.z0, z1: st.east.z1 },
  ];
  const small = (x, z, r) => ({ x0: x - r, x1: x + r, z0: z - r, z1: z + r });
  // the car park: bays (west column opens east, east column opens west) and the cars parked in some of them
  const bays = [], bw = cfg.bay.width, bd = cfg.bay.depth;
  cfg.lots.forEach((lot, lotIndex) => {
    const count = Math.floor((lot.z1 - lot.z0) / bw + 1e-6);
    for (let i = 0; i < count; i++) {
      const z0 = lot.z0 + i * bw;
      bays.push({ lot: lotIndex, open: 'E', x0: lot.x0, x1: lot.x0 + bd, z0, z1: z0 + bw, cx: lot.x0 + bd / 2, cz: z0 + bw / 2 });
      bays.push({ lot: lotIndex, open: 'W', x0: lot.x1 - bd, x1: lot.x1, z0, z1: z0 + bw, cx: lot.x1 - bd / 2, cz: z0 + bw / 2 });
    }
  });
  let seed = cfg.cars.seed >>> 0; const random = () => { seed = (seed + 0x6D2B79F5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const free = bays.slice(), cars = [];
  while (cars.length < cfg.cars.count && free.length) {
    const bay = free.splice(Math.floor(random() * free.length), 1)[0], towardsAisle = bay.open === 'E' ? Math.PI / 2 : -Math.PI / 2, nosePointsOut = random() < .3;
    const car = { x: bay.cx, z: bay.cz, angle: nosePointsOut ? towardsAisle : towardsAisle + Math.PI, colour: PARKED_CAR_COLOURS[Math.floor(random() * PARKED_CAR_COLOURS.length)], model: random() < .2 ? 'roadster' : 'car' };
    cars.push({ ...car, x0: car.x - 2.85, x1: car.x + 2.85, z0: car.z - 1.75, z1: car.z + 1.75 });
  }
  const plaza = [
    ...pl.flagpoles.xs.map(x => small(x, pl.flagpoles.z, .45)), ...pl.lamps.map(([x, z]) => small(x, z, .5)), ...pl.kiosks, ...pl.benches,
    ...pl.pylons.map(p => small(p.x, p.z, 1.2)), ...pl.masts.map(([x, z]) => small(x, z, .9)), ...(pl.signs || []).map(([x, z]) => small(x, z, .3)),
  ];
  const gaps = cfg.border.gaps || {}, bt = cfg.border.thickness, borders = [], seg = (x0, x1, z0, z1) => borders.push({ x0, x1, z0, z1 });
  for (const [a, b] of spanCuts(forecourt.z0, forecourt.z1, gaps.W)) seg(forecourt.x0, forecourt.x0 + bt, a, b);
  for (const [a, b] of spanCuts(forecourt.z0, forecourt.z1, gaps.E)) seg(forecourt.x1 - bt, forecourt.x1, a, b);
  for (const [a, b] of spanCuts(forecourt.x0 + bt, forecourt.x1 - bt, gaps.N)) seg(a, b, forecourt.z0, forecourt.z0 + bt);
  for (const [a, b] of spanCuts(forecourt.x0 + bt, forecourt.x1 - bt, gaps.S)) seg(a, b, forecourt.z1 - bt, forecourt.z1);
  const solids = [
    ...walls.map(box => ({ ...box, kind: 'building' })), ...towers.map(box => ({ ...box, kind: 'building' })), ...pillars.map(box => ({ ...box, kind: 'building' })), ...stands.map(box => ({ ...box, kind: 'building' })),
    ...cars.map(box => ({ x0: box.x0, x1: box.x1, z0: box.z0, z1: box.z1, kind: 'parked-car' })),
    ...plaza.map(box => ({ ...box, kind: 'plaza' })), ...cfg.gardens.map(box => ({ ...box, kind: 'garden' })), ...borders.map(box => ({ ...box, kind: 'arena-border' })),
  ];
  return { forecourt, block, hall: H, gate: { ...gate, ...gateSpan, z: H.z1 }, eastGate: { ...eg, z0: ez0, z1: ez1, x: H.x1 }, platform: cfg.platform, walls, towers, pillars, stands, plaza, gardens: cfg.gardens, lots: cfg.lots, bays, cars, borders, solids, config: cfg };
}
function onArenaPlatform(car, world = WORLD) { // true while a car is on the red start-line disc (this is what opens the arena screen)
  const p = world.arena?.platform; return !!p && Math.hypot(car.x - p.x, car.z - p.z) <= p.enterRadius;
}
function arenaExitPose(world = WORLD) { // out in front of the gate, nose pointing away from the stadium (south)
  const cfg = world.arena; return { x: cfg.gate.x, z: cfg.hall.z1 + cfg.exitDistance, angle: 0 };
}

// Everything about the repair shop's layout that the game needs: the garage walls (with the two bays), the lift, the workshop furniture, the car wash,
// the customer cars and every solid thing on the plot as collision boxes.
const REPAIR_WALL = .8; // wall thickness
function repairGeometry(world = WORLD) {
  const cfg = world.repair; if (!cfg) return null;
  const block = blockById(cfg.block, world); if (!block) return null;
  const forecourt = buildingRect(block, world), H = cfg.hall, T = REPAIR_WALL, L = cfg.lift, LB = cfg.liftBusy, I = cfg.interior, A = cfg.annex;
  const walls = [
    { x0: H.x0, x1: H.x1, z0: H.z0, z1: H.z0 + T },       // north
    { x0: H.x0, x1: H.x0 + T, z0: H.z0, z1: H.z1 },       // west
    { x0: H.x0, x1: H.x1, z0: H.z1 - T, z1: H.z1 },       // south
    ...spanCuts(H.z0, H.z1, cfg.bays).map(([a, b]) => ({ x0: H.x1 - T, x1: H.x1, z0: a, z1: b })),   // east: the piers and the pillar between the bays
  ];
  const small = (x, z, r) => ({ x0: x - r, x1: x + r, z0: z - r, z1: z + r });
  const posts = [L, LB].flatMap(lift => [-1, 1].map(side => small(lift.x, lift.z + side * lift.postOffset, .6)));
  const busyCar = carBox({ x: LB.x, z: LB.z, angle: -Math.PI / 2 });   // the car up on the second lift
  const interior = [...I.shelves, ...I.tyres, ...I.benches, ...I.carts, ...I.drums.map(d => small(d.x, d.z, .8)), ...I.lights.map(l => small(l.x, l.z, .6)), ...(I.people || []).map(p => small(p.x, p.z, .7))];
  const YARD_HALF = { chest: [1.3, .65], charger: [.9, .8], tyres: [1.3, 1.3], drums: [.95, 1.7], hoist: [2.1, 1.4], mechanic: [.7, .7] };
  const yard = (cfg.yard || []).map(item => ({ ...item, ...(item.kind === 'hood-car' || item.kind === 'jack-car' ? carBox(item) : { x0: item.x - YARD_HALF[item.kind][0], x1: item.x + YARD_HALF[item.kind][0], z0: item.z - YARD_HALF[item.kind][1], z1: item.z + YARD_HALF[item.kind][1] }) }));
  const cars = cfg.cars.map(car => ({ ...car, ...carBox(car) }));
  const pl = cfg.plaza, plaza = [...pl.lamps.map(([x, z]) => small(x, z, .5)), small(pl.pylon.x, pl.pylon.z, 1.3), small(pl.sign.x, pl.sign.z, .35)];
  const gaps = cfg.border.gaps || {}, bt = cfg.border.thickness, borders = [], seg = (x0, x1, z0, z1) => borders.push({ x0, x1, z0, z1 });
  for (const [a, b] of spanCuts(forecourt.z0, forecourt.z1, gaps.W)) seg(forecourt.x0, forecourt.x0 + bt, a, b);
  for (const [a, b] of spanCuts(forecourt.z0, forecourt.z1, gaps.E)) seg(forecourt.x1 - bt, forecourt.x1, a, b);
  for (const [a, b] of spanCuts(forecourt.x0 + bt, forecourt.x1 - bt, gaps.N)) seg(a, b, forecourt.z0, forecourt.z0 + bt);
  for (const [a, b] of spanCuts(forecourt.x0 + bt, forecourt.x1 - bt, gaps.S)) seg(a, b, forecourt.z1 - bt, forecourt.z1);
  const solids = [
    ...walls.map(box => ({ ...box, kind: 'building' })), { ...A, kind: 'building' }, ...posts.map(box => ({ ...box, kind: 'lift-post' })), { ...busyCar, kind: 'lift-car' }, ...interior.map(box => ({ ...box, kind: 'interior' })), ...yard.map(box => ({ x0: box.x0, x1: box.x1, z0: box.z0, z1: box.z1, kind: 'yard' })),
    ...cars.map(box => ({ x0: box.x0, x1: box.x1, z0: box.z0, z1: box.z1, kind: 'customer-car' })), ...plaza.map(box => ({ ...box, kind: 'plaza' })), ...borders.map(box => ({ ...box, kind: 'repair-border' })),
  ];
  return { forecourt, block, hall: H, walls, bays: cfg.bays, annex: A, lift: L, liftBusy: LB, busyCar, posts, interior, yard, cars, plaza, borders, solids, config: cfg };
}
function onRepairLift(car, world = WORLD) { // true while a car is on the hydraulic lift's pad (this is what opens the upgrade screen)
  const l = world.repair?.lift; return !!l && Math.hypot(car.x - l.x, car.z - l.z) <= l.enterRadius;
}
function repairExitPose(world = WORLD) { // out in front of the first bay, nose pointing away from the garage (east)
  const cfg = world.repair; return { x: cfg.hall.x1 + cfg.exitDistance, z: cfg.exitZ, angle: Math.PI / 2 };
}
// Every parking bay: its rectangle, which way a car sits (angle 0 = nose south, PI = nose north) and its row/column.
const lotTilt = (world = WORLD) => Math.atan2(world.lot.bay.lean || 0, world.lot.bay.depth);   // how far the angled bays turn a car
function lotGreens(world = WORLD) { const b = blockById(world.lot.block, world); return (world.lot.greens || []).map(([x0, x1, z0, z1]) => ({ x0: b.x + x0, x1: b.x + x1, z0: b.z + z0, z1: b.z + z1 })); }
// A parked car as a row of small boxes along its length (the bays are angled, so one upright box would be far too fat).
function parkedCarBoxes(car) { const fx = Math.sin(car.angle), fz = Math.cos(car.angle); return [-2.1, -.7, .7, 2.1].map(o => ({ x0: car.x + fx * o - 1.5, x1: car.x + fx * o + 1.5, z0: car.z + fz * o - 1.5, z1: car.z + fz * o + 1.5, kind: 'parked-car' })); }
function lotBays(world = WORLD) {
  const lot = world.lot, block = blockById(lot.block, world), bays = [];
  lot.rows.forEach((row, rowIndex) => {
    for (let col = 0; col < lot.bay.count; col++) {
      const x = block.x + lot.bay.firstX + col * lot.bay.width, z = block.z + row.z;
      bays.push({ row: rowIndex, col, x, z, w: lot.bay.width, d: lot.bay.depth, cx: x + lot.bay.width / 2 + (lot.bay.lean || 0) / 2, cz: z + lot.bay.depth / 2, open: row.open });
    }
  });
  return bays;
}
// The player's starting pose: in the spawn bay, nose pointing out of the bay towards the aisle.
function worldSpawn(world = WORLD) {
  const spawn = world.lot.spawn, bay = lotBays(world).find(candidate => candidate.row === spawn.row && candidate.col === spawn.col);
  return { x: bay.cx, z: bay.cz, angle: (bay.open === 'S' ? 0 : Math.PI) + lotTilt(world) };
}
// Cars parked at random in the lot. A fixed seed means every player sees the same lot.
function worldParkedCars(world = WORLD) {
  const spawn = world.lot.spawn, count = world.lot.parked.count;
  let seed = world.lot.parked.seed >>> 0;
  const random = () => { seed = (seed + 0x6D2B79F5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const free = lotBays(world).filter(bay => !(bay.row === spawn.row && Math.abs(bay.col - spawn.col) <= 2));  // keep the spawn bay and its neighbours clear
  const cars = [];
  while (cars.length < count && free.length) {
    const bay = free.splice(Math.floor(random() * free.length), 1)[0];
    const nosePointsOut = random() < .3;                                                   // most cars are parked nose-in
    const towardsAisle = (bay.open === 'S' ? 0 : Math.PI) + lotTilt(world);
    cars.push({ x: bay.cx, z: bay.cz, angle: nosePointsOut ? towardsAisle : towardsAisle + Math.PI, colour: PARKED_CAR_COLOURS[Math.floor(random() * PARKED_CAR_COLOURS.length)] });
  }
  return cars;
}

// ============================================================================
// W3 · COLLISIONS AND THE MAP CHECKER
// ============================================================================
// Everything solid, as simple rectangles {x0, x1, z0, z1, kind}: buildings, the parking lot's wall (with gaps at the
// gates), the boundary wall around the map, and the parked cars.
function worldObstacleList(world = WORLD) {
  const boxes = [], W = world.width, D = world.depth, thick = world.lot.wallThickness;
  for (const block of world.blocks) {
    if (block.type === 'lot') continue;
    if (block.id === 'gems' && typeof cafeSolids === 'function') { boxes.push(...cafeSolids().map(s => ({ ...s, id: block.id }))); continue; }
    const dealer = world.dealership?.block === block.id ? dealershipGeometry(world) : world.arena?.block === block.id ? arenaGeometry(world) : world.repair?.block === block.id ? repairGeometry(world) : null;   // the dealership, the arena and the repair shop are buildings on open plots
    if (dealer) for (const solid of dealer.solids) boxes.push({ kind: 'building', ...solid, id: block.id });
    else boxes.push({ ...buildingRect(block, world), kind: 'building', id: block.id });
  }
  const shop = repairGeometry(world);   // the curb along the back of the repair shop's front sidewalk
  if (shop) for (const [a, b] of spanCuts(shop.forecourt.z0, shop.forecourt.z1, world.repair.frontGaps)) boxes.push({ x0: shop.forecourt.x1 - 1.2, x1: shop.forecourt.x1, z0: a, z1: b, kind: 'curb' });
  const lot = blockById(world.lot.block, world), L = buildingRect(lot, world);
  const gaps = (face) => world.gates.filter(gate => gate.block === lot.id && gate.face === face).map(gate => gatePoint(gate, world).z)
    .map(z => [z - world.lot.gateWidth / 2, z + world.lot.gateWidth / 2]).sort((a, b) => a[0] - b[0]);
  const walk = world.lot.sidewalk;   // the kerb sits on the INNER edge of the sidewalk (the north and south edges are kerbed by the tree beds)
  for (const [face, x0, x1] of [['W', L.x0 + walk - thick, L.x0 + walk], ['E', L.x1 - walk, L.x1 - walk + thick]]) {
    let from = L.z0 + walk;
    for (const [a, b] of gaps(face)) { if (a > from) boxes.push({ x0, x1, z0: from, z1: a, kind: 'lot-wall' }); from = b; }
    if (L.z1 - walk > from) boxes.push({ x0, x1, z0: from, z1: L.z1 - walk, kind: 'lot-wall' });
  }
  boxes.push({ x0: -4, x1: W + 4, z0: -4, z1: 0, kind: 'boundary' }, { x0: -4, x1: W + 4, z0: D, z1: D + 4, kind: 'boundary' },
             { x0: -4, x1: 0, z0: -4, z1: D + 4, kind: 'boundary' }, { x0: W, x1: W + 4, z0: -4, z1: D + 4, kind: 'boundary' });
  for (const car of worldParkedCars(world)) boxes.push(...parkedCarBoxes(car));
  for (const green of lotGreens(world)) boxes.push({ ...green, kind: 'curb' });   // the kerbed tree beds
  return boxes;
}
// Everything low enough to jump over: kerbs, low borders, planters, garden beds and the road medians (which have no kind).
const isKerb = box => !box.kind || ['curb', 'lot-wall', 'dealer-border', 'arena-border', 'repair-border', 'planter', 'garden'].includes(box.kind);
const WORLD_OBSTACLES = worldObstacleList().concat(roadMedians());   // the main-street medians are solid

// Pushes a car out of anything solid it overlaps and slows it by how head-on the hit was. Returns true if it hit something.
function resolveWorldCollisions(car, obstacles = WORLD_OBSTACLES) {
  const foot = car.footprint || WORLD_CAR_FOOTPRINT; let hit = false; // a car can carry its own (a tank is bigger)
  for (let pass = 0; pass < 3; pass++) {
    let pushed = false; const fx = Math.sin(car.angle), fz = Math.cos(car.angle);
    for (const offset of [foot.offset, -foot.offset]) {
      const cx = car.x + fx * offset, cz = car.z + fz * offset;
      for (const box of obstacles) {
        const dx = cx - worldClamp(cx, box.x0, box.x1), dz = cz - worldClamp(cz, box.z0, box.z1), distance = Math.hypot(dx, dz);
        if (distance >= foot.radius) continue;
        let nx, nz, push;
        if (distance > 1e-6) { nx = dx / distance; nz = dz / distance; push = foot.radius - distance; }
        else { // the circle's centre is inside the box: leave by the nearest side
          const west = cx - box.x0, east = box.x1 - cx, north = cz - box.z0, south = box.z1 - cz, least = Math.min(west, east, north, south);
          [nx, nz] = least === west ? [-1, 0] : least === east ? [1, 0] : least === north ? [0, -1] : [0, 1]; push = least + foot.radius;
        }
        car.x += nx * push; car.z += nz * push; pushed = hit = true;
        const along = fx * nx + fz * nz; // 1 = straight at the wall, 0 = scraping along it
        if (car.speed * along < 0) car.speed *= 1 - along * along;
      }
    }
    if (!pushed) break;
  }
  return hit;
}
function carOverlapsWorld(pose, obstacles = WORLD_OBSTACLES) { // true if a car at this pose would be inside something solid
  const probe = { ...pose, speed: 0 }; const x = probe.x, z = probe.z; resolveWorldCollisions(probe, obstacles);
  return Math.hypot(probe.x - x, probe.z - z) > 1e-6;
}

// Looks for mistakes in the map. An empty list means it is sound. (Run worldProblems() in the browser console.)
function worldProblems(world = WORLD) {
  const problems = [], inMap = r => r.x0 >= -1e-6 && r.z0 >= -1e-6 && r.x1 <= world.width + 1e-6 && r.z1 <= world.depth + 1e-6;
  const rectOf = o => ({ x0: o.x, x1: o.x + o.w, z0: o.z, z1: o.z + o.d });
  const overlap = (a, b) => Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > .01 && Math.min(a.z1, b.z1) - Math.max(a.z0, b.z0) > .01;
  const roads = world.roads.map(r => ({ ...rectOf(r), id: r.id })), blocks = world.blocks.map(b => ({ ...rectOf(b), id: b.id }));
  for (const r of roads) if (!inMap(r)) problems.push(`road "${r.id}" sticks out of the map`);
  for (const b of blocks) if (!inMap(b)) problems.push(`block "${b.id}" sticks out of the map`);
  for (let i = 0; i < blocks.length; i++) for (let j = i + 1; j < blocks.length; j++) if (overlap(blocks[i], blocks[j])) problems.push(`blocks "${blocks[i].id}" and "${blocks[j].id}" overlap`);
  for (const b of blocks) for (const r of roads) if (overlap(b, r)) problems.push(`block "${b.id}" overlaps road "${r.id}"`);
  if (!blockById(world.lot.block, world)) { problems.push(`the parking lot's block "${world.lot.block}" does not exist`); return problems; }
  for (const gate of world.gates) {
    if (!blockById(gate.block, world)) { problems.push(`a gate refers to a block that does not exist: "${gate.block}"`); continue; }
    if (!(gate.t > 0 && gate.t < 1) || !'NESW'.includes(gate.face)) { problems.push(`gate on "${gate.block}" has a bad face or position`); continue; }
    const p = gatePoint(gate, world); let opensOnRoad = false;     // walking straight out of the gate must reach a road
    for (let d = 2; d <= 25 && !opensOnRoad; d += 1) { const x = p.x + p.nx * d, z = p.z + p.nz * d; opensOnRoad = roads.some(r => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1); }
    if (!opensOnRoad) problems.push(`the ${gate.face} gate of "${gate.block}" does not open onto a road`);
  }
  const lot = world.lot, lotBlock = blockById(lot.block, world), bays = lotBays(world);
  for (const row of lot.rows) if (row.z < 0 || row.z + lot.bay.depth > lotBlock.d) problems.push(`a parking row at z=${row.z} does not fit inside the lot`);
  if (lot.bay.firstX < 0 || lot.bay.firstX + lot.bay.count * lot.bay.width > lotBlock.w) problems.push('the parking bays are wider than the lot');
  if (lot.bay.firstX - lot.sidewalk < 8 || lotBlock.w - lot.sidewalk - (lot.bay.firstX + lot.bay.count * lot.bay.width + (lot.bay.lean || 0)) < 8) problems.push('a cross lane at the end of the parking rows is narrower than 8');
  const spawnBay = bays.find(bay => bay.row === lot.spawn.row && bay.col === lot.spawn.col);
  if (!spawnBay) problems.push('the spawn bay does not exist');
  else if (carOverlapsWorld(worldSpawn(world), worldObstacleList(world))) problems.push('the spawn point is inside something solid');
  const dealer = dealershipGeometry(world);
  if (world.dealership && !dealer) problems.push('the dealership needs a block');
  if (dealer) {
    const obstacles = worldObstacleList(world), f = dealer.forecourt, p = dealer.platform, tank = { offset: .6, radius: 2.4 }, rectFor = o => ({ x0: o.x0, x1: o.x1, z0: o.z0, z1: o.z1 });
    const inForecourt = r => r.x0 >= f.x0 - 1e-6 && r.x1 <= f.x1 + 1e-6 && r.z0 >= f.z0 - 1e-6 && r.z1 <= f.z1 + 1e-6;
    for (const [name, r] of [['showroom', dealer.showroom], ['reception wing', dealer.reception], ['hedge', dealer.planter]]) if (!inForecourt(r)) problems.push(`the dealership ${name} sticks out of the dealership plot`);
    if (dealer.door.z0 <= dealer.reception.z0 + 4 || dealer.door.z1 > dealer.lobby.z1 + 1e-6) problems.push('the dealership doorway does not fit in the lobby wall');
    // the way in: from the west side of the plot, through the doorway, across the lobby and into the showroom, up to the gold platform.
    // Checked with a tank, the biggest vehicle.
    const route = []; for (let x = f.x0 + 2; x <= 420; x++) route.push({ x, z: dealer.door.z, angle: Math.PI / 2 });
    for (let z = dealer.door.z; z >= p.z; z--) route.push({ x: 420, z, angle: 0 });
    for (let x = 420; x <= p.x; x++) route.push({ x, z: p.z, angle: Math.PI / 2 });
    const blockedAt = route.find(pose => carOverlapsWorld({ ...pose, speed: 0, footprint: tank }, obstacles)); if (blockedAt) problems.push(`a tank cannot drive from the plot's west side to the gold platform: blocked near x=${blockedAt.x}, z=${blockedAt.z}`);
    if (p.x - p.radius < dealer.showroom.x0 + 1 || p.x + p.radius > dealer.showroom.x1 - 1 || p.z - p.radius < dealer.showroom.z0 + 1 || p.z + p.radius > dealer.showroom.z1 - 1) problems.push('the gold platform does not fit inside the showroom');
    if (dealer.solids.some(box => box.kind === 'interior' && overlap(rectFor(box), { x0: p.x - p.enterRadius, x1: p.x + p.enterRadius, z0: p.z - p.enterRadius, z1: p.z + p.enterRadius }))) problems.push('something stands on the gold platform');
    const out = dealershipExitPose(world);
    if (carOverlapsWorld(out, obstacles)) problems.push('the spot where the player reappears outside the dealership door is blocked');
    if (!(out.x >= f.x0 && out.x <= f.x1 && out.z >= f.z0 && out.z <= f.z1)) problems.push('the dealership exit spot is not on the forecourt');
    if (onShopPlatform(out, world)) problems.push('the dealership exit spot would open the shop again straight away');
    if (out.x > dealer.door.x - 3) problems.push('the dealership exit spot must be outside, in front of the doorway');
    const forSale = dealer.solids.filter(box => box.kind === 'sale-car'), others = dealer.solids.filter(box => box.kind !== 'sale-car');
    forSale.forEach((box, i) => {
      if (!inForecourt(box)) problems.push(`car for sale #${i + 1} is off the forecourt`);
      if (others.some(other => overlap(rectFor(box), other))) problems.push(`car for sale #${i + 1} overlaps a wall, the hedge or the border`);
      for (let j = i + 1; j < forSale.length; j++) if (overlap(box, forSale[j])) problems.push(`cars for sale #${i + 1} and #${j + 1} overlap`);
    });
    for (const [side, spans] of Object.entries(world.dealership.border.gaps || {})) for (const [a, b] of spans) if (b - a < 14) problems.push(`the ${side} border opening is narrower than 14 (a tank needs room)`);
  }

  const arena = arenaGeometry(world);
  if (world.arena && !arena) problems.push('the arena needs a block');
  if (arena) {
    const obstacles = worldObstacleList(world), f = arena.forecourt, p = arena.platform, H = arena.hall, g = arena.gate, rectFor = o => ({ x0: o.x0, x1: o.x1, z0: o.z0, z1: o.z1 });
    const inForecourt = r => r.x0 >= f.x0 - 1e-6 && r.x1 <= f.x1 + 1e-6 && r.z0 >= f.z0 - 1e-6 && r.z1 <= f.z1 + 1e-6;
    for (const solid of arena.solids) if (!inForecourt(solid)) problems.push(`something in the arena plot (${solid.kind}) sticks out of the plot`);
    for (const [name, list] of [['stands', arena.stands], ['towers', arena.towers], ['plaza things', arena.plaza], ['garden beds', arena.gardens], ['parked cars', arena.cars]]) {
      list.forEach((a, i) => { for (const b of arena.solids) if (b !== a && !arena.solids.some(s => s.x0 === a.x0 && s.z0 === a.z0 && s === b) && overlap(rectFor(a), rectFor(b)) && b.kind !== 'building') problems.push(`the arena's ${name} #${i + 1} overlap something`); });
    }
    if (g.width < 14) problems.push('the arena gate is narrower than 14 (a tank needs room)');
    const eg = arena.eastGate;
    if (eg.width < 14) problems.push('the arena east gate is narrower than 14 (a tank needs room)');
    if (eg.z0 < H.z0 + 8 || eg.z1 > H.z1 - 2) problems.push('the arena east gate does not fit in the east wall');
    if (arena.stands.some(s => s.side !== 'N' && s.x1 > H.x1 - 1 - 1e-6 && s.z1 > eg.z0 - 2) || arena.stands.some(s => s.side === 'E' && s.z1 > eg.z0 - 2)) problems.push('a stand blocks the arena east gate');
    const eastGap = (world.arena.border.gaps || {}).E || []; if (!eastGap.some(([a, b]) => a <= eg.z0 - 2 && b >= eg.z1 + 2)) problems.push('the arena east border opening must line up with (and be wider than) the east gate');
    if (arena.cars.length < world.arena.cars.count) problems.push(`only ${arena.cars.length} of ${world.arena.cars.count} spectator cars fit in the car park`);
    arena.lots.forEach((lot, i) => { if (arena.solids.some(b => b.kind !== 'parked-car' && overlap(rectFor(b), rectFor(lot)))) problems.push(`the arena car park #${i + 1} overlaps something that is not a parked car`); });
    for (const lot of arena.lots) { const aisle = (lot.x1 - lot.x0) - 2 * world.arena.bay.depth; if (aisle < 8) problems.push('a car park aisle is narrower than 8 (a car cannot turn)'); }
    const unreachableCar = arena.cars.find(c => !arena.bays.some(b => Math.abs(b.cx - c.x) < 1e-6 && Math.abs(b.cz - c.z) < 1e-6)); if (unreachableCar) problems.push('a spectator car is not in a bay');
    if (g.x0 < H.x0 + 8 || g.x1 > H.x1 - 8) problems.push('the arena gate does not fit in the south wall');
    if (p.x - p.enterRadius < H.x0 + 12 || p.x + p.enterRadius > H.x1 - 12 || p.z - p.enterRadius < H.z0 + 14 || p.z + p.enterRadius > H.z1 - 6) problems.push('the arena start-line disc does not fit on the stadium floor');
    if (arena.solids.some(box => box.kind === 'building' && overlap(rectFor(box), { x0: p.x - p.enterRadius, x1: p.x + p.enterRadius, z0: p.z - p.enterRadius, z1: p.z + p.enterRadius }))) problems.push('something stands on the arena start-line disc');
    const out = arenaExitPose(world);
    if (carOverlapsWorld(out, obstacles)) problems.push('the spot where the player reappears outside the arena gate is blocked');
    if (!(out.x >= f.x0 && out.x <= f.x1 && out.z >= f.z0 && out.z <= f.z1)) problems.push('the arena exit spot is not on the plaza');
    if (onArenaPlatform(out, world)) problems.push('the arena exit spot would open the arena screen straight away');
    if (out.z < H.z1 + 11) problems.push('the arena exit spot must be well outside the gate (the camera needs room)');
    for (const [side, spans] of Object.entries(world.arena.border.gaps || {})) for (const [a, b] of spans) if (b - a < 14) problems.push(`the arena ${side} border opening is narrower than 14 (a tank needs room)`);
    // can a tank (the biggest vehicle) get from every opening in the border to the start-line disc? A flood fill over the plot, in 2-unit steps.
    const tankReach = 3.1, free = (x, z) => !obstacles.some(b => Math.hypot(x - worldClamp(x, b.x0, b.x1), z - worldClamp(z, b.z0, b.z1)) < tankReach);
    const key = (i, j) => i + ',' + j, step = 2, seen = new Set(), queue = [], gap = world.arena.border.gaps || {};
    const starts = [...(gap.S || []).map(([a, b]) => [(a + b) / 2, f.z1 - 3]), ...(gap.E || []).map(([a, b]) => [f.x1 - 3, (a + b) / 2]), ...(gap.W || []).map(([a, b]) => [f.x0 + 3, (a + b) / 2]), ...(gap.N || []).map(([a, b]) => [(a + b) / 2, f.z0 + 3])];
    if (!starts.length) problems.push('the arena plot has no opening in its border');
    for (const [x, z] of starts) { if (!free(x, z)) { problems.push(`a tank cannot get in at the arena opening near x=${Math.round(x)}, z=${Math.round(z)}`); continue; } queue.push([Math.round(x / step), Math.round(z / step)]); seen.add(key(Math.round(x / step), Math.round(z / step))); }
    const firstOpening = queue.length;
    while (queue.length) { const [i, j] = queue.shift(); for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const ni = i + di, nj = j + dj, x = ni * step, z = nj * step; if (seen.has(key(ni, nj)) || x < f.x0 || x > f.x1 || z < f.z0 || z > f.z1 || !free(x, z)) continue; seen.add(key(ni, nj)); queue.push([ni, nj]); } }
    if (firstOpening && !seen.has(key(Math.round(p.x / step), Math.round(p.z / step)))) problems.push('a tank cannot drive from the plot\'s openings to the arena start-line disc');
    for (const [x, z] of starts) if (!seen.has(key(Math.round(x / step), Math.round(z / step)))) problems.push(`the arena opening near x=${Math.round(x)}, z=${Math.round(z)} is cut off`);
  }

  const repair = repairGeometry(world);
  if (world.repair && !repair) problems.push('the repair shop needs a block');
  if (repair) {
    const obstacles = worldObstacleList(world), f = repair.forecourt, H = repair.hall, l = repair.lift, rectFor = o => ({ x0: o.x0, x1: o.x1, z0: o.z0, z1: o.z1 });
    const inForecourt = r => r.x0 >= f.x0 - 1e-6 && r.x1 <= f.x1 + 1e-6 && r.z0 >= f.z0 - 1e-6 && r.z1 <= f.z1 + 1e-6;
    for (const solid of repair.solids) if (!inForecourt(solid)) problems.push(`something in the repair shop plot (${solid.kind}) sticks out of the plot`);
    if (!inForecourt(rectFor(world.repair.upper))) problems.push('the repair shop second storey sticks out of the plot');
    if (world.repair.upper.x1 > H.x1 - 8) problems.push('the repair shop second storey must be set back from the front (the roof is the balcony)');
    for (const [a, b] of repair.bays) { if (b - a < 14) problems.push('a repair shop bay is narrower than 14 (a tank needs room)'); if (a < H.z0 + 2 || b > H.z1 - 2) problems.push('a repair shop bay does not fit in the east wall'); }
    const tagged = [['building', repair.walls], ['building', [repair.annex]], ['lift post', repair.posts], ['interior thing', repair.interior], ['lifted car', [repair.busyCar]], ['yard thing', repair.yard], ['customer car', repair.cars], ['plaza thing', repair.plaza], ['border', repair.borders]], flat = [];
    tagged.forEach(([name, list]) => list.forEach((box, i) => flat.push({ name, i, box })));
    for (let a = 0; a < flat.length; a++) for (let b = a + 1; b < flat.length; b++) {   // nothing may overlap anything else (walls and border pieces may touch each other)
      if ((flat[a].name === 'building' && flat[b].name === 'building') || (flat[a].name === 'border' && flat[b].name === 'border')) continue;
      if (overlap(rectFor(flat[a].box), rectFor(flat[b].box))) problems.push(`the repair shop's ${flat[a].name} #${flat[a].i + 1} overlaps ${flat[b].name} #${flat[b].i + 1}`);
    }
    for (const lift of [l, repair.liftBusy]) if (lift.x - 3.6 < H.x0 + 8 || lift.x + 3.6 > H.x1 - 12 || lift.z - lift.postOffset - 1.2 < H.z0 + 4 || lift.z + lift.postOffset + 1.2 > H.z1 - 4) problems.push('a hydraulic lift does not fit inside the garage');
    for (const [i, bay] of repair.bays.entries()) { const lift = i === 0 ? l : repair.liftBusy; if (lift.z < bay[0] || lift.z > bay[1]) problems.push(`lift ${i + 1} is not in line with bay ${i + 1}`); }
    { const lane = { x0: H.x1, x1: f.x1, z0: repair.bays[0][0] - 2, z1: repair.bays[repair.bays.length - 1][1] + 2 };
      for (const item of repair.yard) if (item.x0 < H.x0 + REPAIR_WALL || item.x1 > H.x1 - REPAIR_WALL || item.z0 < H.z0 + REPAIR_WALL || item.z1 > H.z1 - REPAIR_WALL) problems.push(`a ${item.kind} of the work in progress is not inside the garage`);
      for (const car of repair.cars) if (overlap(rectFor(car), lane)) problems.push('a car in the parking lot blocks the lane to the bays');
      { const gaps = world.repair.frontGaps || [], annex = world.repair.annex, aisle = (Math.max(...repair.cars.filter(c => c.angle === 0).map(c => c.z1)) + Math.min(...repair.cars.filter(c => c.angle !== 0).map(c => c.z0))) / 2;
        const holds = (a, b) => gaps.some(([g0, g1]) => g0 <= a && g1 >= b);
        for (const [g0, g1] of gaps) if (g1 - g0 < 14) problems.push('an opening in the repair shop sidewalk is narrower than 14');
        if (!holds(repair.bays[0][0], repair.bays[repair.bays.length - 1][1])) problems.push('the sidewalk opening for the bays does not cover them');
        if (!holds(annex.z0 + 1, annex.z1 - 1)) problems.push('the sidewalk opening for the car wash does not cover it');
        if (!gaps.some(([g0, g1]) => g0 <= aisle - 4 && g1 >= aisle + 4)) problems.push('the sidewalk has no opening for the pickup lot aisle'); }
      const carWash = { x0: H.x1, x1: f.x1, z0: world.repair.annex.z0 - 1, z1: world.repair.annex.z1 + 1 }; for (const box of [...repair.cars, ...repair.plaza]) if (overlap(rectFor(box), carWash)) problems.push('something stands in front of the car wash'); }
    if (repair.solids.some(box => box.kind !== 'lift-post' && overlap(rectFor(box), { x0: l.x - l.enterRadius, x1: l.x + l.enterRadius, z0: l.z - l.enterRadius, z1: l.z + l.enterRadius }))) problems.push('something stands on the hydraulic lift pad');
    if (2 * l.postOffset - 1.2 < 9) problems.push('the lift posts are too close together (a tank needs room between them)');
    const out = repairExitPose(world);
    if (carOverlapsWorld(out, obstacles)) problems.push('the spot where the player reappears outside the repair shop is blocked');
    if (!(out.x >= f.x0 && out.x <= f.x1 && out.z >= f.z0 && out.z <= f.z1)) problems.push('the repair shop exit spot is not on the forecourt');
    if (onRepairLift(out, world)) problems.push('the repair shop exit spot would open the upgrade screen straight away');
    if (out.x < H.x1 + 11) problems.push('the repair shop exit spot must be well outside the bays (the camera needs room)');
    const eastGap = (world.repair.border.gaps || {}).E || []; if (!eastGap.some(([a, b]) => a <= repair.bays[0][0] - 2 && b >= repair.bays[repair.bays.length - 1][1] + 2)) problems.push('the repair shop east border opening must line up with (and be wider than) the bays');
    for (const [side, spans] of Object.entries(world.repair.border.gaps || {})) for (const [a, b] of spans) if (b - a < 14) problems.push(`the repair shop ${side} border opening is narrower than 14 (a tank needs room)`);
    // can a tank get from the opening in the border, across the forecourt, through a bay and onto the lift pad? A flood fill in 2-unit steps.
    const tankReach = 3.1, free = (x, z) => !obstacles.some(b => Math.hypot(x - worldClamp(x, b.x0, b.x1), z - worldClamp(z, b.z0, b.z1)) < tankReach);
    const key = (i, j) => i + ',' + j, step = 2, seen = new Set(), queue = [], gap = world.repair.border.gaps || {};
    const starts = [...(gap.E || []).map(([a, b]) => [f.x1 - 3, (a + b) / 2]), ...(gap.W || []).map(([a, b]) => [f.x0 + 3, (a + b) / 2]), ...(gap.N || []).map(([a, b]) => [(a + b) / 2, f.z0 + 3]), ...(gap.S || []).map(([a, b]) => [(a + b) / 2, f.z1 - 3])];
    if (!starts.length) problems.push('the repair shop plot has no opening in its border');
    for (const [x, z] of starts) { if (!free(x, z)) { problems.push(`a tank cannot get in at the repair shop opening near x=${Math.round(x)}, z=${Math.round(z)}`); continue; } queue.push([Math.round(x / step), Math.round(z / step)]); seen.add(key(Math.round(x / step), Math.round(z / step))); }
    const opened = queue.length;
    while (queue.length) { const [i, j] = queue.shift(); for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const ni = i + di, nj = j + dj, x = ni * step, z = nj * step; if (seen.has(key(ni, nj)) || x < f.x0 || x > f.x1 || z < f.z0 || z > f.z1 || !free(x, z)) continue; seen.add(key(ni, nj)); queue.push([ni, nj]); } }
    if (opened && !seen.has(key(Math.round(l.x / step), Math.round(l.z / step)))) problems.push('a tank cannot drive from the plot\'s opening to the hydraulic lift');
    if (opened && !seen.has(key(Math.round(out.x / step), Math.round(out.z / step)))) problems.push('the repair shop exit spot is cut off from the road');
  }
  const parked = worldParkedCars(world);
  if (parked.length < lot.parked.count) problems.push(`only ${parked.length} of ${lot.parked.count} parked cars fit`);
  const W = lot.wallThickness;
  for (const gate of world.gates.filter(g => g.block === lot.block)) { // a car must be able to drive through each lot gate
    const p = gatePoint(gate, world), probe = { x: p.x, z: p.z, angle: Math.atan2(p.nx, p.nz), speed: 0 };
    if (carOverlapsWorld(probe, worldObstacleList(world))) problems.push(`the ${gate.face} gate of the parking lot is blocked (${W} thick wall too close)`);
  }
  return problems;
}

// ============================================================================
// W4 · PAINTING THE GROUND
// ============================================================================
// The whole ground (grass, pavement, roads, lane lines, crosswalks, parking bays, gate diamonds) is painted onto ONE
// canvas, which becomes the floor texture. It only uses the 2D canvas API, so it also runs outside the game (for previews).
// The parking lot's markings: leaning bay lines, one-way arrows in the two aisles, a dashed line down the central lane.
function paintLotGround(ctx, X, Z, S, world, C) {
  const b = blockById(world.lot.block, world), lot = world.lot, bay = lot.bay, lean = bay.lean || 0, x0 = b.x + bay.firstX;
  ctx.strokeStyle = C.line; ctx.lineWidth = S(.24); ctx.lineCap = 'butt';
  for (const row of lot.rows) {
    const z0 = b.z + row.z, z1 = z0 + bay.depth, back = row.open === 'S' ? z0 : z1, shift = row.open === 'S' ? 0 : lean;
    ctx.beginPath();
    for (let col = 0; col <= bay.count; col++) { const x = x0 + col * bay.width; ctx.moveTo(X(x), Z(z0)); ctx.lineTo(X(x + lean), Z(z1)); }
    ctx.moveTo(X(x0 + shift), Z(back)); ctx.lineTo(X(x0 + shift + bay.count * bay.width), Z(back)); ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(244,244,240,.85)'; ctx.lineWidth = S(.4); ctx.lineJoin = 'miter';
  for (const [i, dir] of [[0, -1], [2, 1]]) {   // aisle between row i and row i+1: one-way, west then east
    const z = b.z + (lot.rows[i].z + bay.depth + lot.rows[i + 1].z) / 2;
    for (let x = b.x + 24; x < b.x + b.w - 20; x += 26) { ctx.beginPath(); ctx.moveTo(X(x - 4 * dir), Z(z)); ctx.lineTo(X(x + 4 * dir), Z(z)); ctx.moveTo(X(x + 2 * dir), Z(z - 1.6)); ctx.lineTo(X(x + 4 * dir), Z(z)); ctx.lineTo(X(x + 2 * dir), Z(z + 1.6)); ctx.stroke(); }
  }
  ctx.fillStyle = C.line; for (let x = b.x + 20; x < b.x + b.w - 22; x += 10) ctx.fillRect(X(x), Z(b.z + b.d / 2 - .15), S(4), S(.3));
}
function paintWorldGround(canvas, world = WORLD, ppu = world.texturePixelsPerUnit) {
  const m = world.margin; canvas.width = Math.round((world.width + 2 * m) * ppu); canvas.height = Math.round((world.depth + 2 * m) * ppu);
  const ctx = canvas.getContext('2d'), X = x => (x + m) * ppu, Z = z => (z + m) * ppu, S = n => n * ppu;
  const fill = (x, z, w, d, colour) => { ctx.fillStyle = colour; ctx.fillRect(X(x), Z(z), S(w), S(d)); };
  const C = { grass: '#6fae52', pavement: '#bdc0c4', sidewalk: '#cfd1d4', pad: '#939aa2', asphalt: '#3a4047', lot: '#353b41', line: '#f4f4f0', dash: '#f2c230' };

  fill(-m, -m, world.width + 2 * m, world.depth + 2 * m, C.grass);
  let seed = 12345; const random = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < 9000; i++) { ctx.fillStyle = random() < .5 ? 'rgba(60,110,40,.35)' : 'rgba(150,200,110,.3)'; ctx.fillRect(random() * canvas.width, random() * canvas.height, S(.5), S(.5)); } // grass speckle
  fill(0, 0, world.width, world.depth, C.pavement);

  for (const block of world.blocks) {                                   // plots: pavement all round, a darker pad under the building
    if (block.type === 'lot') {   // sidewalk all round, asphalt inside, the sidewalk cut away at the gates
      const walk = world.lot.sidewalk, gw = world.lot.gateWidth; fill(block.x, block.z, block.w, block.d, C.sidewalk); fill(block.x + walk, block.z + walk, block.w - 2 * walk, block.d - 2 * walk, C.lot);
      for (const gate of world.gates.filter(g => g.block === block.id)) { const p = gatePoint(gate, world); fill(gate.face === 'W' ? block.x : block.x + block.w - walk, p.z - gw / 2, walk, gw, C.lot); }
      continue;
    }
    fill(block.x, block.z, block.w, block.d, C.sidewalk); if (block.id === world.dealership?.block || block.id === world.arena?.block || block.id === world.repair?.block) continue;   // (the dealership forecourt is painted by dealership.js and the arena plaza by arena.js, just below)
    const r = buildingRect(block, world); fill(r.x0, r.z0, r.x1 - r.x0, r.z1 - r.z0, C.pad);
  }
  if (world.dealership && typeof paintDealershipGround === 'function') paintDealershipGround(ctx, X, Z, S, world);
  if (world.arena && typeof paintArenaGround === 'function') paintArenaGround(ctx, X, Z, S, world);
  if (world.repair && typeof paintRepairGround === 'function') paintRepairGround(ctx, X, Z, S, world);
  for (const road of world.roads) fill(road.x, road.z, road.w, road.d, C.asphalt);

  const horizontal = world.roads.filter(r => r.w > r.d), vertical = world.roads.filter(r => r.d >= r.w), eps = .01;
  const junctions = []; // where a vertical road meets (or touches) a horizontal one
  for (const v of vertical) for (const h of horizontal) {
    if (v.x < h.x - eps || v.x + v.w > h.x + h.w + eps || v.z > h.z + h.d + eps || v.z + v.d < h.z - eps) continue;
    junctions.push({ v, h, x0: v.x, x1: v.x + v.w, z0: h.z, z1: h.z + h.d });
  }
  ctx.lineCap = 'butt';
  // Each road is described as "along" (its length) and "across". Lines stop short of junctions and leftovers under 6 units are not drawn.
  const rect = (along, p, len, q, thick, colour) => { ctx.fillStyle = colour; if (along) ctx.fillRect(X(p), Z(q), S(len), S(thick)); else ctx.fillRect(X(q), Z(p), S(thick), S(len)); };
  const runs = (from, to, cuts, draw) => { let start = from; for (const [c0, c1] of [...cuts.sort((a, b) => a[0] - b[0]), [to, to]]) { if (Math.min(c0, to) - start > 6) draw(start, Math.min(c0, to) - start); start = Math.max(start, c1); } };
  for (const road of world.roads) {
    const along = road.w > road.d, from = along ? road.x : road.z, to = from + (along ? road.w : road.d), side = along ? road.z : road.x, width = along ? road.d : road.w;
    const mine = junctions.filter(j => (along ? j.h : j.v) === road), span = j => along ? [j.x0, j.x1] : [j.z0, j.z1];
    const wide = mine.map(j => [span(j)[0] - 9, span(j)[1] + 9]), mid = side + width / 2;
    runs(from, to, wide, (p, len) => {
      for (const off of along ? [-2, 2] : [-.5, .2]) rect(along, p, len, mid + off, .3, along ? C.line : C.dash);
      for (let d = p + 1; d + 3 < p + len; d += 7) for (const off of [-6.7, 6.5]) rect(along, d, 3.5, mid + off, .25, C.line);
    });
    for (const [near, q] of [[true, side + 1], [false, side + width - 1.3]]) {   // edge lines open only on the side where a road joins
      const open = mine.filter(j => along ? (near ? j.v.z < j.z0 - eps : j.v.z + j.v.d > j.z1 + eps) : true);
      runs(from, to, open.map(span), (p, len) => rect(along, p, len, q, .3, C.line));
    }
  }
  const stripes = (x0, z0, x1, z1, alongX) => { ctx.fillStyle = C.line;
    if (alongX) for (let z = z0 + .6; z < z1 - .9; z += 1.8) ctx.fillRect(X(x0), Z(z), S(x1 - x0), S(.9));
    else for (let x = x0 + .6; x < x1 - .9; x += 1.8) ctx.fillRect(X(x), Z(z0), S(.9), S(z1 - z0)); };
  const line = (x, z, w, d) => { ctx.fillStyle = C.line; ctx.fillRect(X(x), Z(z), S(w), S(d)); };
  for (const j of junctions) {
    const vx = (j.x0 + j.x1) / 2, hz = (j.z0 + j.z1) / 2, half = (j.x1 - j.x0) / 2 - 1, side = (j.z1 - j.z0) / 2 - 1.3;
    const close = dir => junctions.some(k => k !== j && k.h === j.h && (dir < 0 ? k.x1 <= j.x0 && j.x0 - k.x1 < 20 : k.x0 >= j.x1 && k.x0 - j.x1 < 20));
    if (j.v.z < j.z0 - eps) { stripes(j.x0 + 1, j.z0 - 6.5, j.x1 - 1, j.z0 - 3, false); line(j.x0 + 1, j.z0 - 8, half, .6); }
    if (j.v.z + j.v.d > j.z1 + eps) { stripes(j.x0 + 1, j.z1 + 3, j.x1 - 1, j.z1 + 6.5, false); line(vx, j.z1 + 7.4, half, .6); }
    if (!close(-1) && j.h.x < j.x0 - 9) { stripes(j.x0 - 6.5, j.z0 + 1, j.x0 - 3, j.z1 - 1, true); line(j.x0 - 8, hz, .6, side); }
    if (!close(1) && j.h.x + j.h.w > j.x1 + 9) { stripes(j.x1 + 3, j.z0 + 1, j.x1 + 6.5, j.z1 - 1, true); line(j.x1 + 7.4, j.z0 + 1.3, .6, side); }
  }

  paintLotGround(ctx, X, Z, S, world, C);
  return canvas;
}

// ============================================================================
// W5 · BUILDING THE 3D WORLD
// ============================================================================
// The map is built once, the first time the player enters the world, and kept in worldGroup (hidden while in the arena).
let worldGroup = null, worldBuilt = false, sunHome = null;

function worldBox(group, [w, h, d], colour, [x, y, z], { metalness = .05, roughness = .8, cast = true } = {}) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color: colour, roughness, metalness }));
  mesh.position.set(x, y, z); mesh.castShadow = cast; mesh.receiveShadow = true; group.add(mesh); return mesh;
}
// A big name board that always faces the camera, e.g. "ARENA / COMING SOON".
function makeSign(title, subtitle) {
  const canvas = document.createElement('canvas'); canvas.width = 512; canvas.height = 168;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = 'rgba(16,21,31,.92)'; ctx.beginPath(); ctx.roundRect(4, 4, 504, 160, 26); ctx.fill();
  ctx.lineWidth = 6; ctx.strokeStyle = '#ffd64c'; ctx.stroke();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff'; ctx.font = '800 58px Arial'; ctx.fillText(title, 256, subtitle ? 62 : 84);
  if (subtitle) { ctx.fillStyle = '#ffd64c'; ctx.font = '800 30px Arial'; ctx.fillText(subtitle, 256, 122); }
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }));
}

// The parking lot's kerbed tree beds with a row of trees in each.
// The planted strip down the middle of each main street, broken at every junction so cars can turn there.
function roadMedians(world = WORLD) {
  const out = [];
  for (const h of world.roads.filter(r => r.w > r.d)) {
    const crossing = world.roads.filter(v => v.d >= v.w && v.z <= h.z + h.d && v.z + v.d >= h.z).sort((a, b) => a.x - b.x), z = h.z + h.d / 2;
    let x = h.x;
    for (const v of [...crossing, { x: h.x + h.w + 8, w: 0 }]) { if (v.x - 8 - x > 6) out.push({ x0: x, x1: v.x - 8, z0: z - 1.5, z1: z + 1.5 }); x = v.x + v.w + 8; }
  }
  return out;
}
function buildMedians(group) {
  const trunk = new THREE.CylinderGeometry(.25, .35, 2.2, 6), crown = new THREE.IcosahedronGeometry(1.5, 0);
  const bark = new THREE.MeshStandardMaterial({ color: '#6b4a2b', roughness: .9 }), leaves = new THREE.MeshStandardMaterial({ color: '#4f8f55', roughness: .9, flatShading: true });
  for (const m of roadMedians()) {
    const w = m.x1 - m.x0, cx = (m.x0 + m.x1) / 2, cz = (m.z0 + m.z1) / 2;
    worldBox(group, [w, .3, 3], '#e4e0d4', [cx, .15, cz], { cast: false });
    worldBox(group, [w - .8, .06, 2.2], '#6fae52', [cx, .33, cz], { cast: false, roughness: 1 });
    for (let x = m.x0 + 4; x < m.x1 - 2; x += 11) for (const [geo, mat, y] of [[trunk, bark, 1.4], [crown, leaves, 3.4]]) {
      const part = new THREE.Mesh(geo, mat); part.position.set(x, y, cz); part.castShadow = true; group.add(part);
    }
  }
}
function buildLotGreens(group) {
  buildMedians(group);
  const leaf = ['#4f8f55', '#5a9e58', '#3f7a3a'], trunkMaterial = new THREE.MeshStandardMaterial({ color: '#6b4a2b', roughness: .9 });
  lotGreens().forEach((g, index) => {
    const cx = (g.x0 + g.x1) / 2, cz = (g.z0 + g.z1) / 2;
    worldBox(group, [g.x1 - g.x0, .3, g.z1 - g.z0], '#e4e0d4', [cx, .15, cz], { cast: false });
    worldBox(group, [g.x1 - g.x0 - 1, .06, g.z1 - g.z0 - 1], '#6fae52', [cx, .33, cz], { cast: false, roughness: 1 });
    for (let i = 0, x = g.x0 + 5; x < g.x1 - 3; x += 9, i++) {
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(.3, .42, 2.6, 6), trunkMaterial); trunk.position.set(x, 1.6, cz); trunk.castShadow = true; group.add(trunk);
      const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(2.1 + (i % 3) * .15, 0), new THREE.MeshStandardMaterial({ color: leaf[(i + index) % 3], roughness: .9, flatShading: true })); crown.position.set(x, 4.4, cz); crown.castShadow = true; group.add(crown);
    }
  });
}
function buildWorldScene() {
  if (worldBuilt) return; worldBuilt = true;
  worldGroup = new THREE.Group(); worldGroup.visible = false; scene.add(worldGroup);
  sunHome = { position: sun.position.clone(), target: sun.target.position.clone() };

  // the ground: one big plane carrying the painted texture (roads, markings, bays, diamonds)
  const canvas = document.createElement('canvas'); paintWorldGround(canvas);
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(WORLD.width + 2 * WORLD.margin, WORLD.depth + 2 * WORLD.margin), new THREE.MeshStandardMaterial({ map: texture, roughness: .95, metalness: 0 }));
  ground.rotation.x = -Math.PI / 2; ground.position.set(WORLD.width / 2, 0, WORLD.depth / 2); ground.receiveShadow = true; worldGroup.add(ground);

  // buildings (solid placeholders for now), with a roof edge, a band of dark windows, doors at the gates and a name board
  for (const block of WORLD.blocks) {
    if (block.type === 'lot') continue;
    if (block.id === WORLD.dealership?.block && typeof buildDealershipBuilding === 'function') { buildDealershipBuilding(worldGroup, block, dealershipGeometry()); continue; } // dealership.js
    if (block.id === WORLD.arena?.block && typeof buildArenaBuilding === 'function') { buildArenaBuilding(worldGroup, block, arenaGeometry()); continue; } // arena.js
    if (block.id === WORLD.repair?.block && typeof buildRepairBuilding === 'function') { buildRepairBuilding(worldGroup, block, repairGeometry()); continue; } // repair.js
    if (block.id === 'gems' && typeof buildCafe === 'function') { buildCafe(worldGroup); continue; } // cafe.js
    const r = buildingRect(block), w = r.x1 - r.x0, d = r.z1 - r.z0, cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2, h = block.height;
    worldBox(worldGroup, [w, h, d], block.color, [cx, h / 2, cz]);
    worldBox(worldGroup, [w + 1.2, 1.2, d + 1.2], block.roof, [cx, h + .6, cz]);
    worldBox(worldGroup, [w + .3, Math.max(1.8, h * .22), d + .3], '#243040', [cx, h * .5, cz], { metalness: .35, roughness: .3, cast: false });
    if (block.label) {
      const sign = makeSign(block.label, block.soon ? 'COMING SOON' : ''), width = Math.min(30, Math.max(18, w * .2));
      sign.scale.set(width, width * 168 / 512, 1); sign.position.set(cx, h + 7, cz); worldGroup.add(sign);
    }
  }
  for (const gate of WORLD.gates) {                                      // doors + a canopy over each building entrance
    if (blockById(gate.block).type === 'lot') continue;
    if (gate.block === WORLD.dealership?.block && typeof buildDealershipBuilding === 'function') continue; // the showroom has its own doorway
    if (gate.block === WORLD.repair?.block && typeof buildRepairBuilding === 'function') continue;         // so has the repair shop
    const p = gatePoint(gate), sideways = gate.face === 'E' || gate.face === 'W';
    worldBox(worldGroup, sideways ? [.5, 6.4, 9] : [9, 6.4, .5], '#10151f', [p.x + p.nx * .25, 3.2, p.z + p.nz * .25]);
    worldBox(worldGroup, sideways ? [3.4, .5, 11] : [11, .5, 3.4], '#ffd64c', [p.x + p.nx * 1.7, 6.9, p.z + p.nz * 1.7]);
  }

  // walls: the parking lot's low wall (open at its gates) and the boundary wall around the whole map
  for (const box of WORLD_OBSTACLES) {
    if (box.kind === 'lot-wall') worldBox(worldGroup, [box.x1 - box.x0, .4, box.z1 - box.z0], '#e4e0d4', [(box.x0 + box.x1) / 2, .2, (box.z0 + box.z1) / 2]);
    else if (box.kind === 'boundary') worldBox(worldGroup, [box.x1 - box.x0, 2.6, box.z1 - box.z0], '#c9c4b6', [(box.x0 + box.x1) / 2, 1.3, (box.z0 + box.z1) / 2]);
  }
  buildLotGreens(worldGroup);

  // the other cars parked in the lot (the same model as the player's car, in other colours)
  const mix = ['car', 'car130', 'roadster', 'car', 'pantera', 'roadster', 'car', 'e46', 'roadster', 'whiplash'];
  for (const [i, parked] of worldParkedCars().entries()) {
    const model = new THREE.Group(); (VEHICLE_MODELS[mix[i % mix.length]] || VEHICLE_MODELS.car).build(model, { body: parked.colour, accent: '#dbeaf2' });
    model.position.set(parked.x, 0, parked.z); model.rotation.y = parked.angle; worldGroup.add(model);
  }
}

// ============================================================================
// W6 · THE OPEN-WORLD MODE
// ============================================================================
// worldMode (declared in game.js) is true while the player is in the open world. The player's car is state.cars.p1.
let worldMoney = 0, worldHudWired = false, showroomLock = false, arenaLock = false, repairLock = false; // showroomLock / arenaLock / repairLock: the car is still on the gold platform / start-line disc / lift pad after leaving the screen
const worldEl = id => document.querySelector('#' + id);

// The world is much bigger than the arena, so the fog, the camera range and the shadows are widened for it.
function setWorldSceneSettings(on) {
  scene.fog.near = on ? 90 : 37; scene.fog.far = on ? 280 : 110; camera.far = on ? 340 : 190; camera.updateProjectionMatrix();
  const size = on ? 2048 : 1024, area = on ? 70 : 5, shadowCamera = sun.shadow.camera;
  if (sun.shadow.mapSize.x !== size) { sun.shadow.mapSize.set(size, size); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } }
  shadowCamera.left = -area; shadowCamera.right = area; shadowCamera.top = area; shadowCamera.bottom = -area; shadowCamera.far = on ? 220 : 500; shadowCamera.updateProjectionMatrix();
  if (!on && sunHome) { sun.position.copy(sunHome.position); sun.target.position.copy(sunHome.target); sun.target.updateMatrixWorld(); }
}
function followSun(car) { // the sun (and its shadows) travel with the player
  sun.position.set(car.x + 24, 35, car.z + 18); sun.target.position.set(car.x, 0, car.z); sun.target.updateMatrixWorld();
}

function enterWorld(pose = null) { // pose: where to put the player's car (default: the parking bay); the arena passes its gate
  buildWorldScene(); wireWorldHud();
  worldMode = true; role = null; releaseControls();
  for (const screen of [ui.licenceScreen, ui.menu, ui.join, ui.leaderboardScreen]) screen?.classList.add('hidden');
  ui.game.classList.remove('hidden'); ui.game.classList.add('world-mode');
  arenaGroup.visible = false; worldGroup.visible = true; if (carModels.p2) carModels.p2.visible = false;
  setWorldSceneSettings(true);
  state = createRoundState('waiting'); showroomLock = false; arenaLock = false; repairLock = false;
  if (typeof garageBegin === 'function') garageBegin();   // dealership.js: load what the player owns and their money
  placePlayerCar(pose || worldSpawn());
  renderWorldHud(); fitRenderer();
}
// Puts the player's car at a pose: the vehicle they have equipped (the basic car if there is no garage), in their paint.
function placePlayerCar(pose) {
  const vehicle = vehicleById(typeof garageEquippedId === 'function' ? garageEquippedId() : typeof garageEquipped === 'function' ? garageEquipped() : 'car');   // (garageEquippedId = the car with its upgrades, repair.js)
  const car = makeCar('p1', pose.x, pose.z, pose.angle, vehicle); car.footprint = vehicle.worldFootprint || null;
  state.cars.p1 = car; ensureCarModel('p1', car); carModels.p1.visible = true;
  carModels.p1.position.set(car.x, 0, car.z); carModels.p1.rotation.y = car.angle;
  followLocalCar(1000); // a big step makes the camera start right behind the car
}
// The garage changed (it finished loading, or something was equipped): swap the car where it stands, if it is a different one.
function applyGarageToWorldCar() {
  if (!worldMode || !state?.cars?.p1 || (typeof dealershipOpen === 'function' && dealershipOpen()) || (typeof repairOpen === 'function' && repairOpen())) return;
  const car = state.cars.p1;
  if (car.vehicle !== garageEquippedId() || (carModels.p1?.userData.paintKey || '') !== garagePaintFor(garageEquipped())) placePlayerCar({ x: car.x, z: car.z, angle: car.angle });
}
function leaveWorld() {
  if (!worldMode) return; worldMode = false;
  ui.game.classList.remove('world-mode'); if (typeof hideLicenceOverlay === 'function') hideLicenceOverlay();
  if (worldGroup) worldGroup.visible = false; arenaGroup.visible = true; if (carModels.p2) carModels.p2.visible = true;
  setWorldSceneSettings(false); state = createRoundState('waiting');
}
// Where to go after the licence: the open world. (Add #arena to the page address to open the old 1v1 menu instead.)
function startPlaying() {
  if (location.hash === '#arena') { showMenu(); return; }
  enterWorld();
}

// Runs every frame while in the world: drive, collide with the map, follow with the camera, draw.
function worldFrame(dt) {
  if ((typeof dealershipOpen === 'function' && dealershipOpen()) || (typeof arenaHubOpen === 'function' && arenaHubOpen()) || (typeof repairOpen === 'function' && repairOpen()) || (typeof cafeOpen === 'function' && cafeOpen())) return; // a full-screen menu is open: the world waits (and is not drawn)
  const car = state.cars.p1;
  const input = localInput(); // boost (Shift) and jump (F) work for any vehicle that has them: built in, or installed at the repair shop
  drive(car, input, dt, Date.now());
  if (carModels.p1) carModels.p1.userData.steer = car.steer || 0;
  resolveWorldCollisions(car, car.y > .3 ? WORLD_OBSTACLES.filter(box => !isKerb(box)) : WORLD_OBSTACLES);   // a jump clears kerbs
  car.x = worldClamp(car.x, 1, WORLD.width - 1); car.z = worldClamp(car.z, 1, WORLD.depth - 1);
  const model = carModels.p1; model.position.set(car.x, car.y || 0, car.z); model.rotation.y = car.angle;
  if (model.userData.wheels) glbCarAnimate(model, car.speed, dt);   // spinning and steering wheels (glbcar.js)
  const flame = model.userData.flame; if (flame) { const boosting = Date.now() < (car.boostUntil || 0); flame.visible = boosting; if (boosting) flame.scale.y = .8 + Math.random() * .4; }
  followLocalCar(dt); followSun(car); updateWorldHud(car);
  if (typeof cafeFrame === 'function') cafeFrame(car);
  if (typeof animateDealership === 'function') animateDealership(dt);
  if (typeof animateArena === 'function') animateArena(dt);
  if (typeof animateRepair === 'function') animateRepair(dt);
  if (typeof netFrame === 'function') netFrame(dt);
  renderer.render(scene, camera);
  if (!onShopPlatform(car)) showroomLock = false;                      // driving onto the gold platform opens the shop
  else if (!showroomLock && typeof openDealership === 'function' && !(typeof cafeBusy === 'function' && cafeBusy()) && !(typeof licenceOverlayOpen === 'function' && licenceOverlayOpen())) { showroomLock = true; openDealership(); }
  if (!onRepairLift(car)) repairLock = false;                            // driving onto the hydraulic lift opens the upgrade screen
  else if (!repairLock && typeof openRepair === 'function' && !(typeof cafeBusy === 'function' && cafeBusy()) && !(typeof licenceOverlayOpen === 'function' && licenceOverlayOpen())) { repairLock = true; openRepair(); }
  if (!onArenaPlatform(car)) arenaLock = false;                        // driving onto the arena's start-line disc opens the Host / Join / Leaderboard screen
  else if (!arenaLock && typeof openArenaHub === 'function' && !(typeof cafeBusy === 'function' && cafeBusy()) && !(typeof licenceOverlayOpen === 'function' && licenceOverlayOpen())) { arenaLock = true; openArenaHub(); }
}

// ============================================================================
// W7 · THE HEADS-UP DISPLAY
// ============================================================================
// Top-left: driver name (tap it to see the licence). Top-right: money. Bottom-right: speed (the same readout the arena uses).
function formatMoney(amount) { return '$' + Math.round(amount).toLocaleString('en-US'); }
function setMoney(amount) { worldMoney = Math.max(0, amount); renderWorldHud(); } // for the future: earnings, purchases
function worldDriver() { // who is driving: the saved licence, or a plain "DRIVER" when licences are off
  const licence = typeof loadLicence === 'function' ? loadLicence() : null;
  return licence || { name: cleanName(storageGet(NAME_KEY) || '') || 'DRIVER' };
}
function renderWorldHud() {
  const driver = worldDriver(), name = worldEl('world-driver-name'), photo = worldEl('world-driver-photo'), money = worldEl('money');
  if (name) name.textContent = driver.name;
  if (photo && typeof helmetSvg === 'function') photo.innerHTML = helmetSvg(driver.idNo);
  if (money) money.textContent = formatMoney(worldMoney).slice(1);
}
function updateWorldHud(car) { setText(ui.speed, Math.round(Math.abs(car.speed) * 10 / WORLD_SPEED)); if (typeof repairAbilityHud === 'function') repairAbilityHud(car); }
function wireWorldHud() {
  if (worldHudWired) return; worldHudWired = true;
  const on = (id, type, handler) => worldEl(id)?.addEventListener(type, handler);
  on('world-driver', 'click', () => { if (typeof toggleLicenceOverlay === 'function') toggleLicenceOverlay(); });
  on('ov-close', 'click', () => hideLicenceOverlay()); on('ov-backdrop', 'click', () => hideLicenceOverlay());
  on('ov-switch', 'click', () => signOutFromWorld());
  window.addEventListener('keydown', event => { if (event.key === 'Escape' && typeof licenceOverlayOpen === 'function' && licenceOverlayOpen()) hideLicenceOverlay(); });
}