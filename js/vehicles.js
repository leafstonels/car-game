/*
 * ROAD RUMBLE — VEHICLES
 * ---------------------------------------------------------------------------
 * Everything that makes one vehicle play differently from another lives in this
 * file. To rebalance the game, change a number here: no other file needs editing.
 * (index.html loads this file BEFORE game.js.)
 *
 * UNITS
 *   health / damage ..... hit points
 *   topSpeed ............ game units per second (the HUD shows speed x 10 as km/h)
 *   *Ms ................. milliseconds (1000 = 1 second)
 *   turnRate ............ radians per second
 *
 * FIELDS
 *   id, name, description ... identity (id is stored in rooms, so don't rename it casually)
 *   maxHealth ............... starting health
 *   damage .................. health removed from the rival per hit
 *   fireCooldownMs .......... time between shots
 *   topSpeed ................ speed you settle at while holding W
 *   turnRate ................ how fast it steers
 *   hitRadius ............... how big a target it is (bigger = easier to hit)
 *   shellScale .............. size of the shells it fires (looks only)
 *   boost  (optional) ....... Left Shift. A burst of speed:
 *        durationMs ......... how long the boost lasts
 *        cooldownMs ......... time until it can be used again (counted from the moment you press it)
 *        speedMultiplier .... top speed while boosting (1.7 = 70% faster)
 *   jump   (optional) ....... F. Hops the vehicle into the air and leaps it forward:
 *        durationMs ......... time in the air
 *        cooldownMs ......... time until it can be used again (counted from the moment you press it)
 *        height ............. how high it goes at the peak
 *        leapSpeed .......... forward kick, as a multiple of topSpeed
 *        dodgesShots ........ true: shells fly underneath while it is in the air. (When the jumper is the
 *                             guest, the guest's own screen decides whether a shell hit, so timing a jump works.)
 *   worldFootprint (optional)  how much room it takes up in the open world: two circles, `offset` from the
 *                             centre (front and back) and `radius` each. Leave out for a normal car (offset 1.05, radius 1.7).
 *   model ................... which 3D model to draw: 'car', 'tank' or 'roadster'
 *   paint ................... colours per side (p1 = host, p2 = guest): body + window/turret accent
 *
 * To add a vehicle: add an entry below (a new `model` needs a builder in game.js,
 * section "3D VEHICLE MODELS"; reusing an existing model just needs a new paint).
 * Leave out `boost` / `jump` for vehicles that don't have them.
 */
const VEHICLES = Object.freeze([
  {
    id: 'car',
    name: 'RUMBLE CAR',
    description: 'Balanced speed, handling and armor.',
    maxHealth: 100,
    damage: 25,
    fireCooldownMs: 1000,
    topSpeed: 10.2,
    turnRate: 2.35,
    hitRadius: 2.4,
    shellScale: 1,
    model: 'car',
    paint: {
      p1: { body: '#38a6d8', accent: '#c9efff' },
      p2: { body: '#fa5959', accent: '#ffd7d7' },
    },
  },
  {
    id: 'tank',
    name: 'IRON TANK',
    description: 'Slow and heavy. One cannon shell takes half a car’s health.',
    maxHealth: 250,
    damage: 50,
    fireCooldownMs: 5000,
    topSpeed: 6.4,
    turnRate: 1.6,
    hitRadius: 3.0,
    shellScale: 1.9,
    worldFootprint: { offset: 0.6, radius: 2.4 },
    model: 'tank',
    paint: {
      p1: { body: '#2e86ab', accent: '#a9d6e8' },
      p2: { body: '#c0392b', accent: '#f1b0a8' },
    },
  },
  {
    id: 'roadster',
    name: 'BOLT ROADSTER',
    description: 'Light and quick, with a speed boost and a dodging jump.',
    maxHealth: 150,
    damage: 25,
    fireCooldownMs: 2500,
    topSpeed: 15.2,
    turnRate: 2.35,
    hitRadius: 2.3,
    shellScale: 1.15,
    worldFootprint: { offset: 1.1, radius: 1.65 },
    boost: { durationMs: 1500, cooldownMs: 5000, speedMultiplier: 1.7 },
    jump: { durationMs: 900, cooldownMs: 10000, height: 3.2, leapSpeed: 1.4, dodgesShots: true },
    model: 'roadster',
    paint: {
      p1: { body: '#42c6ff', accent: '#e2f7ff' },
      p2: { body: '#ff6b6b', accent: '#ffe0e0' },
    },
  },
  {
    id: 'car130',
    name: 'RUMBLE 130',
    description: 'A fast, sharp coupe with a built-in nitro.',
    maxHealth: 130,
    damage: 25,
    fireCooldownMs: 1800,
    topSpeed: 13,
    turnRate: 2.45,
    hitRadius: 2.4,
    shellScale: 1.05,
    worldFootprint: { offset: 1.1, radius: 1.5 },
    boost: { durationMs: 1800, cooldownMs: 6000, speedMultiplier: 1.6 },
    model: 'car130',   // a 3D model file: 130.glb (see glbcar.js)
    paint: {
      p1: { body: '#25282a', accent: '#9aa4ad' },
      p2: { body: '#d4452e', accent: '#f1b0a8' },
    },
  },
  {
    id: 'pantera', name: 'PANTERA', description: 'A wedge-shaped classic: quick and tough.',
    maxHealth: 130, damage: 25, fireCooldownMs: 1700, topSpeed: 13.5, turnRate: 2.35, hitRadius: 2.4, shellScale: 1.05,
    worldFootprint: { offset: 1.1, radius: 1.5 },
    boost: { durationMs: 1800, cooldownMs: 6000, speedMultiplier: 1.6 },
    model: 'pantera',
    paint: { p1: { body: '#e8830c', accent: '#c9efff' }, p2: { body: '#d4452e', accent: '#f1b0a8' } },
  },
  {
    id: 'e46', name: 'E46 SEDAN', description: 'Sharp steering and quick guns.',
    maxHealth: 140, damage: 25, fireCooldownMs: 1500, topSpeed: 12, turnRate: 2.6, hitRadius: 2.4, shellScale: 1.05,
    worldFootprint: { offset: 1.1, radius: 1.5 },
    boost: { durationMs: 1800, cooldownMs: 6000, speedMultiplier: 1.6 },
    model: 'e46',
    paint: { p1: { body: '#2e63b8', accent: '#c9efff' }, p2: { body: '#d4452e', accent: '#f1b0a8' } },
  },
  {
    id: 'whiplash', name: 'WHIPLASH', description: 'The fastest of the lot, but fragile.',
    maxHealth: 110, damage: 25, fireCooldownMs: 1400, topSpeed: 14, turnRate: 2.5, hitRadius: 2.4, shellScale: 1.05,
    worldFootprint: { offset: 1.1, radius: 1.5 },
    boost: { durationMs: 1800, cooldownMs: 6000, speedMultiplier: 1.6 },
    model: 'whiplash',
    paint: { p1: { body: '#c9302c', accent: '#c9efff' }, p2: { body: '#d4452e', accent: '#f1b0a8' } },
  },
  {
    id: 'lfa', name: 'LEXUS LFA', description: 'A screaming V10. Very fast and precise.',
    maxHealth: 120, damage: 25, fireCooldownMs: 1400, topSpeed: 14.2, turnRate: 2.6, hitRadius: 2.4, shellScale: 1.05,
    worldFootprint: { offset: 1.1, radius: 1.5 },
    boost: { durationMs: 1800, cooldownMs: 6000, speedMultiplier: 1.6 },
    model: 'lfa',
    paint: { p1: { body: '#e9e9e6', accent: '#c9efff' }, p2: { body: '#d4452e', accent: '#f1b0a8' } },
  },
  {
    id: 'gullwing', name: '300 SL GULLWING', description: 'A silver classic: tough and steady.',
    maxHealth: 160, damage: 25, fireCooldownMs: 1700, topSpeed: 12.6, turnRate: 2.3, hitRadius: 2.4, shellScale: 1.05,
    worldFootprint: { offset: 1.1, radius: 1.5 },
    boost: { durationMs: 1800, cooldownMs: 6000, speedMultiplier: 1.6 },
    model: 'gullwing',
    paint: { p1: { body: '#c4c8cc', accent: '#c9efff' }, p2: { body: '#d4452e', accent: '#f1b0a8' } },
  },
]);