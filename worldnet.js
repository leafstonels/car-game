/* ROAD RUMBLE — open-world multiplayer. Each signed-in driver writes road-rumble/world/players/<uid> and listens to the others.
 * Loaded after game.js. Needs the "world" rules in database.rules.json. */
const net = { others: new Map(), stream: null, busy: false, on: false, uid: '', token: '', sentAt: 0, last: '' };
const netNum = v => Number.isFinite(v) ? v : 0;
const netUrl = (path, token) => rankedUrl(`world/players${path}`, token);

async function netTick() {
  if (!worldMode || !net.room) { netStop(); return; }   // only in a multiplayer room (home.js)
  if (net.busy || document.hidden || !RANKED || typeof hasLicence !== 'function' || !hasLicence() || !state?.cars?.p1) return;
  net.busy = true;
  try {
    const auth = await ensureAuth(), car = state.cars.p1, lic = loadLicence();
    if (!worldMode || !net.room) return;
    net.on = true; net.uid = auth.uid;
    if (!net.stream || net.token !== auth.idToken) netListen(auth.idToken);
    const round = v => Math.round(netNum(v) * 100) / 100;
    const me = { r: net.room, j: net.joined, n: lic.name, v: car.vehicle, c: garagePaintFor(car.vehicle), x: round(car.x), z: round(car.z), y: round(car.y), a: round(car.angle), s: round(car.speed),
      lic: { idNo: lic.idNo, dob: lic.dob, sex: lic.sex, weight: lic.weight, issuedAt: lic.issuedAt || 0 } };
    const key = JSON.stringify(me);
    if (key === net.last && Date.now() - net.sentAt < 3000) return;   // parked: just a heartbeat
    const response = await fetch(netUrl(`/${auth.uid}`, auth.idToken), { method: 'PUT', headers: JSON_HEADERS, body: JSON.stringify({ ...me, t: { '.sv': 'timestamp' } }) });
    if (response.ok) { net.last = key; net.sentAt = Date.now(); } else console.warn('world multiplayer: write refused', response.status);
  } catch (error) { console.warn('world multiplayer', error); } finally { net.busy = false; }
}
function netListen(token) {
  net.stream?.close(); net.token = token;
  const stream = net.stream = new EventSource(netUrl('', token));
  const receive = event => {
    const { path, data } = JSON.parse(event.data), uid = path.split('/')[1];
    if (!uid || uid === net.uid) return;   // the first snapshot is skipped: it may hold players who have gone. Live ones write within 3 s.
    if (!data) netDrop(uid); else if (data.n) netUpdate(uid, data);
  };
  stream.addEventListener('put', receive); stream.addEventListener('patch', receive);
  stream.addEventListener('auth_revoked', () => { stream.close(); net.stream = null; });
}
function netUpdate(uid, data) {
  const vehicle = vehicleById(String(data.v)) || vehicleById('car'), name = cleanName(String(data.n)), colour = /^#[0-9a-f]{6}$/i.test(data.c) ? data.c : '';
  const look = `${vehicle.id}|${colour}|${name}`; let other = net.others.get(uid);
  if (other?.look !== look) {
    netDrop(uid);
    const model = makeVehicleModel(vehicle, 'p2', '', colour), tag = makeLabel(name, '#ffffff');
    tag.position.set(0, (VEHICLE_MODELS[vehicle.model] || VEHICLE_MODELS.car).labelHeight, 0); tag.scale.set(5.4, 1.52, 1); model.add(tag);
    model.position.set(netNum(data.x), netNum(data.y), netNum(data.z)); model.rotation.y = netNum(data.a); model.userData.netUid = uid; scene.add(model);
    other = { model, look }; net.others.set(uid, other);
  }
  other.data = data; other.name = name; other.at = Date.now();
}
function netDrop(uid) { const other = net.others.get(uid); if (other) { scene.remove(other.model); net.others.delete(uid); } }
const netOwnTag = visible => carModels.p1?.children.forEach(child => { if (child.isSprite) child.visible = visible; });
// Every frame: hide your own tag and glide the other cars towards where they should be by now.
function netFrame(dt) {
  netOwnTag(false);
  for (const [uid, { model, data, at }] of net.others) {
    const age = (Date.now() - at) / 1000; if (age > 10) { netDrop(uid); continue; }
    const ahead = netNum(data.s) * Math.min(age, .35), k = Math.min(1, dt * 10), a = netNum(data.a), p = model.position;
    p.x += (netNum(data.x) + Math.sin(a) * ahead - p.x) * k; p.z += (netNum(data.z) + Math.cos(a) * ahead - p.z) * k; p.y += (netNum(data.y) - p.y) * k;
    model.rotation.y += Math.atan2(Math.sin(a - model.rotation.y), Math.cos(a - model.rotation.y)) * k;
    if (model.userData.flame) model.userData.flame.visible = false;
    if (model.userData.wheels) glbCarAnimate(model, netNum(data.s), dt);
  }
}
function netStop() {
  if (!net.on) return; net.on = false; net.stream?.close(); net.stream = null; net.last = ''; netOwnTag(true);
  for (const uid of [...net.others.keys()]) netDrop(uid);
  if (net.token) fetch(netUrl(`/${net.uid}`, net.token), { method: 'DELETE', keepalive: true }).catch(() => {});
}
// Click or tap another driver (car or name tag) to see their licence.
renderer.domElement.addEventListener('pointerdown', event => {
  if (!worldMode || !net.others.size) return;
  const box = renderer.domElement.getBoundingClientRect(), ray = new THREE.Raycaster();
  ray.setFromCamera(new THREE.Vector2((event.clientX - box.left) / box.width * 2 - 1, 1 - (event.clientY - box.top) / box.height * 2), camera);
  let hit = ray.intersectObjects([...net.others.values()].map(o => o.model), true)[0]?.object;
  while (hit && !hit.userData.netUid) hit = hit.parent;
  const other = hit && net.others.get(hit.userData.netUid); if (!other) return;
  const l = other.data.lic || {};
  renderLicenceCard({ name: other.name, dob: String(l.dob || ''), sex: l.sex, weight: netNum(l.weight), idNo: /^\d{8}$/.test(l.idNo) ? l.idNo : '', issuedAt: netNum(l.issuedAt) }, 'ov');
  lic('ov-switch')?.classList.add('hidden'); lic('licence-overlay').classList.remove('hidden'); releaseControls();
});
addEventListener('pagehide', netStop);
setInterval(netTick, 200);
