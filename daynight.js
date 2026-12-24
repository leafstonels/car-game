/* ROAD RUMBLE — day and night, street lights and headlights. Loaded after home.js. The clock is shared, so a room sees the same time. */
const DAY_CYCLE = 8 * 60000;   // one full day and night: 8 minutes
const hemi = scene.children.find(o => o.isHemisphereLight);
const skyDay = new THREE.Color('#9bdcff'), skyDusk = new THREE.Color('#f39a6b'), skyNight = new THREE.Color('#0b1230');
const lampGlow = new THREE.MeshBasicMaterial({ color: '#6b6f76' });
const poolGlow = new THREE.MeshBasicMaterial({ color: '#ffd27a', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
const beamGlow = poolGlow.clone(); beamGlow.color.set('#fff3c4'); beamGlow.side = THREE.DoubleSide;
let street = null;
// 0 = full day, 1 = full night. Day for about 55% of the cycle, night about 30%, the rest is dusk and dawn.
const nightNow = () => Math.max(0, Math.min(1, .5 - Math.cos(Date.now() / DAY_CYCLE * Math.PI * 2 - 1) * 1.6 - .4));
function setSky(n) {
  if (n < .5) scene.background.copy(skyDay).lerp(skyDusk, n * 2); else scene.background.copy(skyDusk).lerp(skyNight, n * 2 - 1);
  scene.fog.color.copy(scene.background);
  hemi.intensity = 2.8 - 1.9 * n; sun.intensity = 2.6 - 2.3 * n;
  lampGlow.color.set('#6b6f76').lerp(new THREE.Color('#fff0b8'), n); poolGlow.opacity = .22 * n; beamGlow.opacity = .28 * n;
}
function buildStreetLights() {
  const spots = [], roads = WORLD.roads, onRoad = (x, z) => roads.some(r => x > r.x - .8 && x < r.x + r.w + .8 && z > r.z - .8 && z < r.z + r.d + .8);
  for (const r of roads) {
    const along = r.w > r.d, length = along ? r.w : r.d, width = along ? r.d : r.w;
    for (let p = 12, i = 0; p < length - 6; p += 26, i++) {
      const q = i % 2 ? width + 1.6 : -1.6, x = along ? r.x + p : r.x + q, z = along ? r.z + q : r.z + p;
      if (!onRoad(x, z) && x > 2 && z > 2 && x < WORLD.width - 2 && z < WORLD.depth - 2) spots.push({ x, z, dx: along ? 0 : (i % 2 ? -1 : 1), dz: along ? (i % 2 ? -1 : 1) : 0 });
    }
  }
  street = new THREE.Group();
  const add = (geo, mat, place) => { const mesh = new THREE.InstancedMesh(geo, mat, spots.length), m = new THREE.Matrix4(); spots.forEach((s, i) => mesh.setMatrixAt(i, m.makeTranslation(...place(s)))); mesh.frustumCulled = false; street.add(mesh); };
  add(new THREE.CylinderGeometry(.12, .18, 7, 6), new THREE.MeshLambertMaterial({ color: '#3d434b' }), s => [s.x, 3.5, s.z]);
  add(new THREE.BoxGeometry(.9, .35, .9), lampGlow, s => [s.x + s.dx * .6, 7, s.z + s.dz * .6]);
  add(new THREE.CircleGeometry(5.5, 20).rotateX(-Math.PI / 2), poolGlow, s => [s.x + s.dx * 4, .09, s.z + s.dz * 4]);
  scene.add(street);
}
function headlights(model, n) {
  let lamps = model.userData.lamps;
  if (!lamps) {
    lamps = model.userData.lamps = new THREE.Group();
    for (const side of [-.7, .7]) { const bulb = new THREE.Mesh(new THREE.BoxGeometry(.4, .2, .1), new THREE.MeshBasicMaterial({ color: '#fff6c8' })); bulb.position.set(side, .85, 2.45); lamps.add(bulb); }
    const beam = new THREE.BufferGeometry();
    beam.setAttribute('position', new THREE.Float32BufferAttribute([-1, .1, 2.5, 1, .1, 2.5, 4, .1, 13, -4, .1, 13], 3)); beam.setIndex([0, 1, 2, 0, 2, 3]);
    lamps.add(new THREE.Mesh(beam, beamGlow)); model.add(lamps);
  }
  lamps.visible = n > .35;
}
const lightlessFrame = worldFrame;
worldFrame = dt => {
  if (!street) buildStreetLights();
  const n = nightNow(); street.visible = true; setSky(n);
  if (carModels.p1) headlights(carModels.p1, n);
  for (const { model } of net.others.values()) headlights(model, n);
  lightlessFrame(dt);
};
// Arena matches stay in daylight, and so does the picture the maps are made from.
const darkExit = exitWorldMode;
exitWorldMode = (...args) => { setSky(0); if (street) street.visible = false; if (carModels.p1?.userData.lamps) carModels.p1.userData.lamps.visible = false; return darkExit(...args); };
const snapshot = cafeSnapshot;
cafeSnapshot = () => { setSky(0); snapshot(); setSky(nightNow()); };
