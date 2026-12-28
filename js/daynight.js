/* ROAD RUMBLE — day and night, street lights and headlights. Loaded after home.js. The clock is shared, so a room sees the same time. */
const DAY_CYCLE = 8 * 60000;   // one full day and night: 8 minutes
const hemi = scene.children.find(o => o.isHemisphereLight);
const skyDay = new THREE.Color('#9bdcff'), skyDusk = new THREE.Color('#f39a6b'), skyNight = new THREE.Color('#0b1230');
const lampGlow = new THREE.MeshBasicMaterial({ color: '#6b6f76' });
// A soft round falloff, used for halos and the pools of light on the road.
const soft = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), fade = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  fade.addColorStop(0, '#ffff'); fade.addColorStop(.3, '#fff7'); fade.addColorStop(1, '#fff0'); g.fillStyle = fade; g.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c); })();
const glowing = extra => ({ transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, ...extra });
const poolGlow = new THREE.MeshBasicMaterial(glowing({ map: soft, color: '#ffd1a3' }));
const halo = new THREE.SpriteMaterial(glowing({ map: soft, color: '#ffdcb4' })), headHalo = halo.clone(); headHalo.color.set('#dbe9ff');
const beamGlow = new THREE.MeshBasicMaterial(glowing({ vertexColors: true, color: '#cfe0ff', side: THREE.DoubleSide })), shaftGlow = beamGlow.clone(); shaftGlow.color.set('#ffd1a3');
// Real lights. Their number never changes (that would stall the graphics), only their strength and place.
const phone = matchMedia('(pointer: coarse)').matches;
const heads = [0, 1].map(() => new THREE.SpotLight('#e4eeff', 0, 55, .42, .75, 2));
const tail = new THREE.PointLight('#ff2a1a', 0, 14, 2);
const bulbs = Array.from({ length: phone ? 3 : 8 }, () => new THREE.PointLight('#ffd1a3', 0, 30, 2));
for (const spot of heads) scene.add(spot, spot.target);
const lampShadow = new THREE.SpotLight('#ffd1a3', 0, 30, 1.05, .9, 2);
if (!phone) { lampShadow.castShadow = true; lampShadow.shadow.mapSize.set(1024, 1024); lampShadow.shadow.radius = 5; lampShadow.shadow.bias = -.002; lampShadow.shadow.autoUpdate = false; lampShadow.shadow.needsUpdate = true; }
scene.add(lampShadow, lampShadow.target);
scene.add(tail, ...bulbs);
let street = null, lampSpots = [];
// 0 = full day, 1 = full night. Day for about 55% of the cycle, night about 30%, the rest is dusk and dawn.
const nightNow = () => Math.max(0, Math.min(1, .5 - Math.cos(Date.now() / DAY_CYCLE * Math.PI * 2 - 1) * 1.6 - .4));
function setSky(n) {
  if (n < .5) scene.background.copy(skyDay).lerp(skyDusk, n * 2); else scene.background.copy(skyDusk).lerp(skyNight, n * 2 - 1);
  scene.fog.color.copy(scene.background);
  hemi.intensity = 2.8 - 1.9 * n; sun.intensity = 2.6 - 2.3 * n;
  lampGlow.color.set('#6b6f76').lerp(new THREE.Color('#ffe6c4'), n); poolGlow.opacity = .35 * n; halo.opacity = .9 * n; headHalo.opacity = .85 * n; beamGlow.opacity = .16 * n; shaftGlow.opacity = .09 * n;
  for (const l of NIGHT_LIGHTS) l.m[l.key] = l.day + (l.night - l.day) * n;
}
// The openings into every business and the car park, so no street light stands in one.
function atEntrance(x, z) {
  const doors = [[206, 222, 92, 99], [384, 400, 92, 99]];   // the cafe's two driveways: [x0, x1, z0, z1]
  for (const cfg of [WORLD.dealership, WORLD.arena, WORLD.repair]) {
    const f = buildingRect(blockById(cfg.block));
    for (const [side, spans] of Object.entries(cfg.border.gaps)) for (const [a, b] of spans)
      doors.push(side === 'W' ? [f.x0, f.x0, a, b] : side === 'E' ? [f.x1, f.x1, a, b] : side === 'N' ? [a, b, f.z0, f.z0] : [a, b, f.z1, f.z1]);
  }
  for (const gate of WORLD.gates.filter(g => blockById(g.block).type === 'lot')) { const p = gatePoint(gate), half = WORLD.lot.gateWidth / 2; doors.push([p.x, p.x, p.z - half, p.z + half]); }
  return doors.some(([x0, x1, z0, z1]) => x > x0 - 5 && x < x1 + 5 && z > z0 - 5 && z < z1 + 5);
}
function buildStreetLights() {
  const spots = [], roads = WORLD.roads, onRoad = (x, z) => roads.some(r => x > r.x - .3 && x < r.x + r.w + .3 && z > r.z - .3 && z < r.z + r.d + .3);
  for (const r of roads) {
    const along = r.w > r.d, length = along ? r.w : r.d, width = along ? r.d : r.w;
    for (let p = 12, i = 0; p < length - 6; p += 26, i++) {
      const q = i % 2 ? width + .5 : -.5, x = along ? r.x + p : r.x + q, z = along ? r.z + q : r.z + p;
      if (!onRoad(x, z) && !atEntrance(x, z) && x > 2 && z > 2 && x < WORLD.width - 2 && z < WORLD.depth - 2) spots.push({ x, z, dx: along ? 0 : (i % 2 ? -1 : 1), dz: along ? (i % 2 ? -1 : 1) : 0 });
    }
  }
  // parking lot lamps: a row along each of the two middle tree beds, standing in the gaps between the trees
  const lot = blockById(WORLD.lot.block);
  for (const z of [36.5, 61.5]) for (let x = 22.5; x <= 131; x += 27) spots.push({ x: lot.x + x, z: lot.z + z, dx: 0, dz: 1 });
  street = new THREE.Group();
  // every pole has two arms, so two heads
  const heads2 = spots.flatMap(s => [1, -1].map(side => ({ x: s.x + s.dx * 1.35 * side, z: s.z + s.dz * 1.35 * side, yaw: Math.atan2(s.dx, s.dz) })));
  const metal = new THREE.MeshStandardMaterial({ color: '#7b838d', metalness: .85, roughness: .32 });
  const add = (list, geo, mat, y, shadows) => { const mesh = new THREE.InstancedMesh(geo, mat, list.length), m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1);
    list.forEach((s, i) => mesh.setMatrixAt(i, m.compose(new THREE.Vector3(s.x, y, s.z), q.setFromAxisAngle(up, s.yaw ?? Math.atan2(s.dx, s.dz)), one))); mesh.castShadow = !!shadows; mesh.frustumCulled = false; street.add(mesh); };
  add(spots, new THREE.CylinderGeometry(.09, .2, 7.6, 10), metal, 3.8, true);
  add(spots, new THREE.CylinderGeometry(.34, .38, .3, 10), metal, .15);
  add(spots, new THREE.BoxGeometry(.11, .11, 2.4), metal, 7.5);
  add(heads2, new THREE.BoxGeometry(.6, .16, 1), metal, 7.5);
  add(heads2, new THREE.BoxGeometry(.46, .04, .82), lampGlow, 7.4);   // the LED panel
  add(heads2, new THREE.PlaneGeometry(11, 11).rotateX(-Math.PI / 2), poolGlow, .09);
  add(heads2, cone(3, 7.3).translate(0, 7.3, 0), shaftGlow, 0);
  for (const s of heads2) { const glow = new THREE.Sprite(halo); glow.position.set(s.x, 7.32, s.z); glow.scale.set(1.9, 1.9, 1); street.add(glow); }
  lampSpots = [...heads2, ...WORLD.repair.plaza.lamps.map(([x, z]) => ({ x: x - .5, z }))]; scene.add(street);   // the real lights reach the repair yard too
}
// Where the nose, tail and sides of this car are, measured from its own shape.
function carShape(model) {
  model.updateMatrixWorld(true);
  const box = new THREE.Box3(), part = new THREE.Box3(), back = model.matrixWorld.clone().invert();
  const walk = o => { if (o === model.userData.flame || o === model.userData.lamps || !o.visible) return;
    if (o.isMesh) { o.geometry.computeBoundingBox(); box.union(part.copy(o.geometry.boundingBox).applyMatrix4(back.clone().multiply(o.matrixWorld))); }
    o.children.forEach(walk); };
  walk(model); return { front: box.max.z, rear: box.min.z, side: box.max.x * .62, y: Math.min(1, box.max.y * .42) };
}
function carLamps(model, n, braking) {
  const key = model.userData.wheels || model;
  if (model.userData.lampKey !== key) {
    if (model.userData.lamps) model.remove(model.userData.lamps);
    const at = carShape(model), g = new THREE.Group(), front = [];
    for (const x of [-at.side, at.side]) {
      const beam = new THREE.Mesh(cone(1.3, 9).rotateX(-Math.PI / 2), beamGlow); beam.position.set(x, at.y, at.front); beam.rotation.x = .06;
      front.push(beam); g.add(beam);
    }
    // no lamp shapes at the back either: just red light lying on the road
    const rear = new THREE.Mesh(new THREE.PlaneGeometry(4.5, 4).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial(glowing({ map: soft, color: '#ff2a1a' })));
    rear.position.set(0, .1, at.rear - 1.2); g.add(rear);
    Object.assign(model.userData, { lampKey: key, lamps: g, at, rear, front }); model.add(g);
  }
  const u = model.userData, dark = n > .35;
  u.lamps.visible = true; for (const o of u.front) o.visible = dark;
  u.rear.material.opacity = braking ? .7 : .2 * n;
}
function ownLights(n) {
  const model = carModels.p1, car = state.cars.p1, braking = !!keys.s && car.speed > .2;   // read the key only: localInput() would use up the nitro and jump presses
  carLamps(model, n, braking);
  const { at } = model.userData, sin = Math.sin(car.angle), cos = Math.cos(car.angle), put = (v, x, y, z) => v.set(car.x + cos * x + sin * z, (car.y || 0) + y, car.z - sin * x + cos * z);
  heads.forEach((spot, i) => { const x = i ? at.side : -at.side; put(spot.position, x, at.y + .15, at.front); put(spot.target.position, x * 1.6, 0, at.front + 16); spot.intensity = 260 * n; });
  put(tail.position, 0, at.y, at.rear - .7); tail.intensity = braking ? 14 : 2 * n;
  // the few real street lights move to the lamps nearest to you
  const near = [...lampSpots].sort((a, b) => (a.x - car.x) ** 2 + (a.z - car.z) ** 2 - (b.x - car.x) ** 2 - (b.z - car.z) ** 2);
  bulbs.forEach((light, i) => { const s = near[i + 1]; if (s) light.position.set(s.x, 7.1, s.z); light.intensity = s ? 75 * n : 0; });
  if (near[0]) { lampShadow.position.set(near[0].x, 7.3, near[0].z); lampShadow.target.position.set(near[0].x, 0, near[0].z); lampShadow.intensity = 130 * n; }
  if (!phone) lampShadow.shadow.autoUpdate = n > .2;
}
const lightlessFrame = worldFrame;
worldFrame = dt => {
  if (!street) buildStreetLights();
  const n = nightNow(); street.visible = true; setSky(n);
  if (carModels.p1) ownLights(n);
  if (dealershipRoofCar?.children[0]) carLamps(dealershipRoofCar.children[0], n, false);   // the turning car on the dealership roof
  for (const { model, data } of net.others.values()) {
    const u = model.userData; if (data.s < (u.lastSpeed ?? data.s) - .2) u.brakeUntil = Date.now() + 400; u.lastSpeed = data.s;
    carLamps(model, n, Date.now() < (u.brakeUntil || 0));
  }
  lightlessFrame(dt);
};
// Arena matches stay in daylight, and so does the picture the maps are made from.
const darkExit = exitWorldMode;
exitWorldMode = (...args) => { setSky(0); if (street) street.visible = false; for (const light of [...heads, tail, lampShadow, ...bulbs]) light.intensity = 0; if (carModels.p1?.userData.lamps) carModels.p1.userData.lamps.visible = false; return darkExit(...args); };
const snapshot = cafeSnapshot;
cafeSnapshot = () => { setSky(0); snapshot(); setSky(nightNow()); };