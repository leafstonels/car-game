/* ROAD RUMBLE — traffic lights and bot cars. Loaded after daynight.js. */
const SIGNAL_MS = 18000;   // one full turn of the lights
const traffic = { group: null, bots: [], junctions: [] };
const lampOff = '#26282c';
// One set of lamp colours for east-west traffic and one for north-south. The shared clock keeps every player's lights the same.
const signalMats = ['h', 'v'].map(() => ['#ff3b30', '#ffc21a', '#35e06a'].map(on => Object.assign(new THREE.MeshBasicMaterial({ color: lampOff }), { userData: { on } })));
function signal(axis) {   // 0 red, 1 yellow, 2 green
  const t = (Date.now() + (axis === 'v' ? SIGNAL_MS / 2 : 0)) % SIGNAL_MS;
  return t < 7000 ? 2 : t < 8500 ? 1 : 0;
}
// A closed rectangle with rounded corners, as points one unit apart.
function loopPath(x0, z0, x1, z1, clockwise) {
  const r = 9, points = [];
  const corners = [[x1 - r, z0 + r, -Math.PI / 2], [x1 - r, z1 - r, 0], [x0 + r, z1 - r, Math.PI / 2], [x0 + r, z0 + r, Math.PI]];
  for (const [cx, cz, from] of corners) for (let i = 0; i <= 14; i++) { const a = from + Math.PI / 2 * i / 14; points.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]); }
  if (!clockwise) points.reverse();
  const path = [];
  points.forEach(([ax, az], i) => {
    const [bx, bz] = points[(i + 1) % points.length], length = Math.hypot(bx - ax, bz - az), steps = Math.ceil(length);
    for (let k = 0; k < steps; k++) path.push({ x: ax + (bx - ax) * k / steps, z: az + (bz - az) * k / steps, step: length / steps });
  });
  let s = 0; for (const p of path) { p.s = s; s += p.step; } path.length_ = s;
  return path;
}
function buildTraffic() {
  const g = traffic.group = new THREE.Group(), roads = WORLD.roads, post = new THREE.MeshLambertMaterial({ color: '#2b2f35' });
  for (const h of roads.filter(r => r.w > r.d)) for (const v of roads.filter(r => r.d >= r.w)) {
    if (v.z <= h.z + h.d && v.z + v.d >= h.z) traffic.junctions.push({ h, v, x0: v.x, x1: v.x + v.w, z0: h.z, z1: h.z + h.d });
  }
  // Junctions close together on a main road (arena road and west avenue) are one big intersection for east-west traffic.
  for (const j of traffic.junctions) { j.left = j.x0; j.right = j.x1; }
  for (let pass = 0; pass < 2; pass++) for (const a of traffic.junctions) for (const b of traffic.junctions)
    if (a !== b && a.h === b.h && b.left - a.right < 20 && a.left - b.right < 20) { a.left = b.left = Math.min(a.left, b.left); a.right = b.right = Math.max(a.right, b.right); }
  const pole = (x, z, dx, dz, axis) => {   // (dx, dz): the way the traffic it controls is heading
    const stick = new THREE.Mesh(new THREE.BoxGeometry(.25, 5, .25), post); stick.position.set(x, 2.5, z);
    const head = new THREE.Mesh(new THREE.BoxGeometry(.7, 1.9, .7), post); head.position.set(x, 5.6, z); g.add(stick, head);
    signalMats[axis === 'h' ? 0 : 1].forEach((mat, i) => { const lamp = new THREE.Mesh(new THREE.SphereGeometry(.21, 8, 6), mat); lamp.position.set(x - dx * .36, 6.2 - i * .55, z - dz * .36); g.add(lamp); });
  };
  for (const j of traffic.junctions) {
    if (j.x0 === j.left && j.h.x < j.x0 - 9) pole(j.x0 - 8, j.z1 + .6, 1, 0, 'h');
    if (j.x1 === j.right && j.h.x + j.h.w > j.x1 + 9) pole(j.x1 + 8, j.z0 - .6, -1, 0, 'h');
    if (j.v.z < j.z0 - 1) pole(j.x0 - .6, j.z0 - 8, 0, 1, 'v');
    if (j.v.z + j.v.d > j.z1 + 1) pole(j.x1 + .6, j.z1 + 8, 0, -1, 'v');
  }
  // Two loops round the middle of town, each in its own right-hand lane: centre lines x 152 / 322 and z 111 / 235.
  const loops = [loopPath(155.5, 114.5, 318.5, 231.5, true), loopPath(148.5, 107.5, 325.5, 238.5, false)];
  const kinds = ['car', 'roadster', 'car130', 'car', 'pantera', 'roadster'], colours = ['#d9d9d9', '#2e63b8', '#c9302c', '#2f8f5b', '#e8b10c', '#555b66'];
  for (const path of loops) {
    // Where this loop meets a stop line.
    const stops = [];
    path.forEach((p, i) => {
      const q = path[(i + 1) % path.length];
      for (const j of traffic.junctions) {
        const inH = p.z > j.z0 && p.z < j.z1, inV = p.x > j.x0 && p.x < j.x1;
        if (inH && ((p.x < j.left - 8 && q.x >= j.left - 8) || (p.x > j.right + 8 && q.x <= j.right + 8))) stops.push({ s: p.s, axis: 'h' });
        if (inV && ((p.z < j.z0 - 8 && q.z >= j.z0 - 8) || (p.z > j.z1 + 8 && q.z <= j.z1 + 8))) stops.push({ s: p.s, axis: 'v' });
      }
    });
    for (let i = 0; i < 4; i++) {
      const n = traffic.bots.length, model = new THREE.Group();
      (VEHICLE_MODELS[kinds[n % kinds.length]] || VEHICLE_MODELS.car).build(model, { body: colours[n % colours.length], accent: '#dfefff' });
      g.add(model); traffic.bots.push({ model, path, stops, s: path.length_ * i / 4 + 7, speed: 0, x: 0, z: 0 });
    }
  }
  scene.add(g);
}
// Two quick headlight flashes, in time with the two beeps of the horn.
function flashLamps(bot) {
  const t = performance.now() - (bot.flashAt ?? -1e9), on = t < 200 || (t > 280 && t < 480), at = bot.model.userData.at;
  if (on && !bot.flash) {
    const mat = new THREE.SpriteMaterial({ map: soft, color: '#fff6c8', transparent: true, depthWrite: false });
    bot.flash = [-1, 1].map(side => { const s = new THREE.Sprite(mat); s.scale.set(2.2, 2.2, 1); bot.model.add(s); return { s, side }; });
  }
  for (const { s, side } of bot.flash || []) { s.visible = on; s.position.set(side * at.side, at.y, at.front + .4); }
}
function driveTraffic(dt) {
  const state_ = [signal('h'), signal('v')], n = nightNow();
  signalMats.forEach((set, axis) => set.forEach((mat, i) => mat.color.set(i === state_[axis] ? mat.userData.on : lampOff)));
  const me = state.cars.p1, people = [me, ...[...net.others.values()].map(o => o.data)];
  for (const bot of traffic.bots) {
    const total = bot.path.length_, ahead = s => (s - bot.s + total) % total;
    let room = 99;   // free road in front
    for (const stop of bot.stops) {
      const d = ahead(stop.s), colour = state_[stop.axis === 'h' ? 0 : 1];
      if ((colour === 0 && d > 2) || (colour === 1 && d > 6)) if (d < 20) room = Math.min(room, d - 3);
    }
    for (const other of traffic.bots) if (other !== bot && other.path === bot.path) room = Math.min(room, ahead(other.s) - 7);
    let p = bot.path.find(q => q.s + q.step > bot.s) || bot.path[0];
    const q = bot.path[(bot.path.indexOf(p) + 1) % bot.path.length], angle = Math.atan2(q.x - p.x, q.z - p.z);
    const k = (bot.s - p.s) / p.step; bot.x = p.x + (q.x - p.x) * k; bot.z = p.z + (q.z - p.z) * k;
    let mine = 99;   // the room left by your own car
    for (const car of people) {   // brake for drivers in the way
      const dx = car.x - bot.x, dz = car.z - bot.z, front = dx * Math.sin(angle) + dz * Math.cos(angle), side = Math.abs(dx * Math.cos(angle) - dz * Math.sin(angle));
      if (front > 0 && front < 14 && side < 3) { room = Math.min(room, front - 6); if (car === me) mine = front - 6; }
    }
    const target = Math.max(0, Math.min(8.5, room * 1.1)), braking = target < bot.speed - .5;
    bot.speed += Math.max(-18 * dt, Math.min(5 * dt, target - bot.speed));
    bot.s = (bot.s + bot.speed * dt) % total;
    // honk if you are what is holding it up (not a red light or another car)
    if (mine < 99 && mine <= room && bot.speed < 1.5 && !home.open) {
      bot.waited = (bot.waited || 0) + dt;
      if (bot.waited > 1) { if (typeof botHorn === 'function') botHorn(Math.hypot(me.x - bot.x, me.z - bot.z)); bot.waited = -2 - Math.random() * 2; bot.flashAt = performance.now(); }   // again after 3 to 5 seconds
    } else bot.waited = 0;
    bot.model.position.set(bot.x, 0, bot.z); bot.model.rotation.y = angle;
    carLamps(bot.model, n, braking);
    flashLamps(bot);
    if (bot.model.userData.wheels) glbCarAnimate(bot.model, bot.speed, dt);
    // bot cars are solid, unless you jump over them
    const dx = me.x - bot.x, dz = me.z - bot.z, gap = Math.hypot(dx, dz);
    if (gap < 3.8 && gap > .01 && !(me.y > 1.2)) { me.x += dx / gap * (3.8 - gap); me.z += dz / gap * (3.8 - gap); me.speed *= .85; }
  }
}
const quietFrame = worldFrame;
worldFrame = dt => {
  if (!traffic.group) buildTraffic();
  traffic.group.visible = true; if (state.cars.p1) driveTraffic(dt);
  quietFrame(dt);
};
const trafficExit = exitWorldMode;
exitWorldMode = (...args) => { if (traffic.group) traffic.group.visible = false; return trafficExit(...args); };
const bareSnapshot = cafeSnapshot;   // the maps are pictures of the town without moving cars
cafeSnapshot = () => { const seen = traffic.group?.visible; if (seen) traffic.group.visible = false; bareSnapshot(); if (seen) traffic.group.visible = true; };