/*
 * ROAD RUMBLE — GLB CARS
 * ---------------------------------------------------------------------------
 * Lets a vehicle use a 3D model file (.glb) instead of boxes. Loaded BEFORE game.js (index.html), which uses glbCarSpec()
 * in its VEHICLE_MODELS table. This is a small reader for the kind of file the game needs (meshes, colours, textures);
 * it needs no extra libraries. The file's nose must point towards +z
 * (it is scaled and centred on load).
 *
 * The model downloads once in the background. Until it has arrived a plain box car is shown in its place, then swapped.
 */
// Triangles of parts that are loose (unjoined) and look like a wheel: round in side view, on the ground, out at the side.
function looseWheels(part, carBox) {
  const geo = part.geometry, pos = geo.attributes.position, idx = geo.index ? geo.index.array : [...Array(pos.count).keys()], parent = [], ids = new Map();
  const find = i => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
  const at = v => { const key = `${pos.getX(v).toFixed(3)},${pos.getY(v).toFixed(3)},${pos.getZ(v).toFixed(3)}`; if (!ids.has(key)) { parent.push(ids.size); ids.set(key, ids.size); } return ids.get(key); };
  const tris = [], size = carBox.getSize(new THREE.Vector3()), groups = new Map();
  for (let i = 0; i < idx.length; i += 3) { const t = [idx[i], idx[i + 1], idx[i + 2]], c = t.map(at); parent[find(c[1])] = find(c[0]); parent[find(c[2])] = find(c[0]); tris.push({ t, first: c[0] }); }
  for (const { t, first } of tris) { const r = find(first); if (!groups.has(r)) groups.set(r, { list: [], box: new THREE.Box3() }); const g = groups.get(r); g.list.push(...t); for (const v of t) g.box.expandByPoint(new THREE.Vector3().fromBufferAttribute(pos, v)); }
  const wheel = [], body = [];
  for (const { list, box } of groups.values()) {
    const s = box.getSize(new THREE.Vector3()), m = box.getCenter(new THREE.Vector3());
    const round = Math.abs(s.y - s.z) < s.y * .15 && s.y > size.y * .25 && box.min.y < carBox.min.y + size.y * .1 && Math.abs(m.x) > size.x * .25;
    for (const v of list) (round ? wheel : body).push(v);
  }
  return [wheel, body].map(list => { if (!list.length) return null; const piece = new THREE.BufferGeometry(); for (const n in geo.attributes) piece.setAttribute(n, geo.attributes[n]); piece.setIndex(list); return new THREE.Mesh(piece, part.material); });
}
function parseGlbCar(buffer, { length, yaw = 0, paintName = '', wheelMaterials = [], wheelNodes = '', loose = false, skip = [], solid = false }) {
  const view = new DataView(buffer);
  if (view.getUint32(0, true) !== 0x46546C67) throw new Error('not a glb file');
  const jsonLength = view.getUint32(12, true), json = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, jsonLength)));
  const bin = 20 + jsonLength + 8;
  const read = index => {   // an accessor as a typed array (the files are tightly packed)
    const a = json.accessors[index], v = json.bufferViews[a.bufferView], n = { SCALAR: 1, VEC2: 2, VEC3: 3 }[a.type];
    const Type = { 5126: Float32Array, 5123: Uint16Array, 5125: Uint32Array }[a.componentType], at = bin + (v.byteOffset || 0) + (a.byteOffset || 0);
    const bytes = Type.BYTES_PER_ELEMENT, stride = v.byteStride || n * bytes;
    if (stride === n * bytes) return { array: new Type(buffer.slice(at, at + a.count * n * bytes)), size: n };
    const array = new Float32Array(a.count * n);   // positions, normals and uvs share one interleaved block: pick this attribute out
    for (let i = 0; i < a.count; i++) for (let k = 0; k < n; k++) array[i * n + k] = view.getFloat32(at + i * stride + k * 4, true);
    return { array, size: n };
  };
  const textures = (json.textures || []).map(t => {
    const image = json.images[t.source ?? t.extensions?.EXT_texture_webp?.source], v = json.bufferViews[image.bufferView];
    const blob = new Blob([new Uint8Array(buffer, bin + (v.byteOffset || 0), v.byteLength)], { type: image.mimeType });
    const texture = new THREE.TextureLoader().load(URL.createObjectURL(blob)); texture.flipY = false; texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping; texture.anisotropy = 4; return texture;
  });
  const materials = (json.materials || []).map(m => {
    const pbr = m.pbrMetallicRoughness || {}, f = pbr.baseColorFactor || [1, 1, 1, 1], blend = m.alphaMode === 'BLEND' && !solid;   // solid: files that wrongly mark the whole car see-through
    const mat = new THREE.MeshStandardMaterial({ roughness: pbr.roughnessFactor ?? 1, metalness: Math.min(.35, pbr.metallicFactor ?? 1), transparent: blend, opacity: blend ? f[3] : 1, depthWrite: !blend });
    mat.color.setRGB(f[0], f[1], f[2], THREE.LinearSRGBColorSpace);
    if (pbr.baseColorTexture) mat.map = textures[pbr.baseColorTexture.index];
    if (blend || m.doubleSided) mat.side = THREE.DoubleSide;
    mat.name = m.name || ''; mat.userData.body = !!paintName && mat.name === paintName;
    if (mat.userData.body) mat.map = null;   // plain paint, so it can be recoloured
    return mat;
  });
  const makePart = p => {
    const geo = new THREE.BufferGeometry(), at = p.attributes;
    for (const [name, key] of [['position', 'POSITION'], ['normal', 'NORMAL'], ['uv', 'TEXCOORD_0']]) if (at[key] !== undefined) { const r = read(at[key]); geo.setAttribute(name, new THREE.BufferAttribute(r.array, r.size)); }
    if (p.indices !== undefined) geo.setIndex(new THREE.BufferAttribute(read(p.indices).array, 1));
    if (!at.NORMAL) geo.computeVertexNormals();
    const part = new THREE.Mesh(geo, materials[p.material] || new THREE.MeshStandardMaterial()); part.castShadow = !part.material.transparent; return part;
  };
  // Place every part by its node's transform, then size the car: `length` game units long, centred, wheels on y = 0.
  const parts = [], box = new THREE.Box3(), turn = new THREE.Matrix4().makeRotationY(yaw);
  const visit = (index, parent, path) => {
    const node = json.nodes[index], local = new THREE.Matrix4();
    if (node.matrix) local.fromArray(node.matrix);
    else local.compose(new THREE.Vector3(...(node.translation || [0, 0, 0])), new THREE.Quaternion(...(node.rotation || [0, 0, 0, 1])), new THREE.Vector3(...(node.scale || [1, 1, 1])));
    const world = parent.clone().multiply(local);
    path += '/' + (node.name || '');
    if (node.mesh !== undefined && !(node.name || '').startsWith('color_')) for (const p of json.meshes[node.mesh].primitives) {   // color_*: the author's paint swatches
      const part = makePart(p); if (skip.includes(part.material.name)) continue;
      part.userData.path = path; part.geometry.applyMatrix4(turn.clone().multiply(world)); part.geometry.computeBoundingBox(); box.union(part.geometry.boundingBox); parts.push(part);
    }
    for (const child of node.children || []) visit(child, world, path);
  };
  for (const index of json.scenes[json.scene || 0].nodes) visit(index, new THREE.Matrix4(), '');
  const size = box.getSize(new THREE.Vector3()), mid = box.getCenter(new THREE.Vector3()), k = length / size.z;
  const fit = new THREE.Matrix4().makeScale(k, k, k).multiply(new THREE.Matrix4().makeTranslation(-mid.x, -box.min.y, -mid.z));
  for (const part of parts) { part.geometry.applyMatrix4(fit); part.geometry.computeBoundingBox(); }
  // The four wheels are one mesh in the file: split their triangles by corner so each can spin and steer (the file is untouched).
  const root = new THREE.Group(), carBox = new THREE.Box3(), wheels = [], wheelBox = new THREE.Box3();
  for (const part of parts) carBox.union(part.geometry.boundingBox);
  for (const part of parts) {
    if (wheelMaterials.includes(part.material.name) || (wheelNodes && part.userData.path.includes('/' + wheelNodes))) { wheels.push(part); continue; }
    if (!loose) { root.add(part); continue; }
    const [wheel, body] = looseWheels(part, carBox); if (wheel) wheels.push(wheel); if (body) { body.castShadow = part.castShadow; root.add(body); }
  }
  for (const part of wheels) { const p = part.geometry.attributes.position, v = new THREE.Vector3(); for (const i of part.geometry.index ? part.geometry.index.array : Array(p.count).keys()) wheelBox.expandByPoint(v.fromBufferAttribute(p, i)); }
  const axleMid = wheelBox.getCenter(new THREE.Vector3()).z, corners = {};
  for (const part of wheels) {
    const geo = part.geometry, pos = geo.attributes.position, idx = geo.index ? geo.index.array : [...Array(pos.count).keys()], split = {};
    for (let i = 0; i < idx.length; i += 3) {
      const t = [idx[i], idx[i + 1], idx[i + 2]], x = t.reduce((a, v) => a + pos.getX(v), 0), z = t.reduce((a, v) => a + pos.getZ(v), 0) / 3;
      (split[(x < 0 ? 'R' : 'L') + (z > axleMid ? 'F' : 'B')] ||= []).push(...t);
    }
    for (const [corner, list] of Object.entries(split)) {
      const piece = new THREE.BufferGeometry(); for (const name in geo.attributes) piece.setAttribute(name, geo.attributes[name]); piece.setIndex(list);
      (corners[corner] ||= []).push(new THREE.Mesh(piece, part.material));
    }
  }
  for (const [corner, meshes] of Object.entries(corners)) {
    const around = new THREE.Box3(), v = new THREE.Vector3();
    for (const m of meshes) for (const i of m.geometry.index.array) around.expandByPoint(v.fromBufferAttribute(m.geometry.attributes.position, i));
    const hub = around.getCenter(new THREE.Vector3()), wheel = new THREE.Group(), spin = new THREE.Group();
    wheel.name = 'wheel_' + corner; wheel.position.copy(hub); wheel.add(spin); root.userData.radius = (around.max.y - around.min.y) / 2;
    for (const mesh of meshes) { mesh.position.copy(hub).negate(); mesh.castShadow = true; spin.add(mesh); }
    root.add(wheel);
  }
  return root;
}
// Spins the wheels with the car's speed and turns the front pair into the corner. Call every frame with the car's model, its speed (units per second) and the frame time.
function glbCarAnimate(model, speed, dt) {
  const wheels = model.userData.wheels; if (!wheels || !(dt > 0)) return;
  const u = model.userData; let turn = 0;
  if (u.lastYaw !== undefined) { const d = model.rotation.y - u.lastYaw; turn = Math.atan2(Math.sin(d), Math.cos(d)) / dt; }
  u.lastYaw = model.rotation.y;
  const exact = u.wheelAngle !== undefined && model === carModels.p1 && worldMode;
  const target = exact ? u.wheelAngle : u.steer !== undefined && model === carModels.p1 && worldMode ? u.steer * .5 : Math.max(-.5, Math.min(.5, turn * (speed >= 0 ? .2 : -.2)));
  u.wheelTurn = exact ? target : (u.wheelTurn || 0) + (target - (u.wheelTurn || 0)) * Math.min(1, dt * 12);
  u.spin = ((u.spin || 0) + speed * dt / wheels.radius) % (Math.PI * 2);
  for (const w of wheels.all) { w.spin.rotation.x = u.spin; if (w.front) w.node.rotation.y = u.wheelTurn; }
}
// One full-screen loading card for all the car models (the files are used as they are, uncompressed).
let carScreen = null;
function loadingScreen(bytes) {
  if (!carScreen) {
    const veil = document.createElement('div');   // styled like the driver licence (styles.css: .licence-card)
    veil.style.cssText = 'position:fixed;inset:0;z-index:999;display:flex;align-items:center;justify-content:center;padding:20px;background:#f5f0e4;color:#10151f';
    veil.innerHTML = `<div class="licence-card" style="max-width:440px;margin:0">
      <div class="licence-head"><b>ROAD RUMBLE</b><small>DRIVER LICENCE · VEHICLE COMBAT</small></div>
      <div style="position:relative;padding:22px 22px 24px">
        <div style="display:flex;justify-content:space-between;align-items:baseline;gap:12px;font-weight:900;letter-spacing:.1em"><span>PREPARING YOUR GARAGE</span><span class="load-pct">0%</span></div>
        <div style="margin-top:12px;height:20px;border:2px solid #10151f;border-radius:10px;background:#fffdf8;box-shadow:4px 4px 0 #10151f;overflow:hidden"><div class="load-fill" style="width:0;height:100%;background:#38a6d8;transition:width .2s"></div></div>
        <div style="margin-top:16px;font-size:.68rem;font-weight:800;letter-spacing:.14em;color:#68717d">LOADING CARS · PLEASE WAIT</div>
      </div></div>`;
    document.body.append(veil);
    carScreen = { veil, bar: veil.querySelector('.load-fill'), pct: veil.querySelector('.load-pct'), total: 0, got: 0, open: 0 };
    setTimeout(() => veil.remove(), 60000);   // never lock anyone out on a bad connection
  }
  const s = carScreen; s.total += bytes; s.open++;
  return { progress: n => { s.got += n; const percent = Math.min(100, Math.round(s.got / s.total * 100)); s.bar.style.width = `${percent}%`; s.pct.textContent = `${percent}%`; }, done: () => { if (!--s.open) s.veil.remove(); } };
}
function glbCarSpec({ url, labelHeight, rearZ, bytes, ...fit }) {
  let template = null, started = false; const waiting = [];
  const fill = (group, paint) => {   // put a copy of the model in `group`, its own body material painted
    const car = template.clone();
    car.traverse(part => { if (part.isMesh && part.material.userData.body) { part.material = part.material.clone(); part.material.color.set(paint.body); } });
    const all = []; car.traverse(o => { if (o.name && o.name.startsWith('wheel_')) all.push({ node: o, spin: o.children[0], front: o.name.endsWith('F') }); });
    car.userData.wheels = group.userData.wheels = { all, radius: template.userData.radius }; group.add(car); return car;
  };
  const load = () => {
    if (started) return; started = true;
    const screen = loadingScreen(bytes);
    fetch(url).then(async r => {
      if (!r.ok) throw new Error(r.status);
      const reader = r.body.getReader(), chunks = [];
      for (;;) { const { done, value } = await reader.read(); if (done) break; chunks.push(value); screen.progress(value.length); }
      return new Blob(chunks).arrayBuffer();
    }).then(buffer => parseGlbCar(buffer, fit)).then(model => {
      template = model; for (const { group, paint, placeholder } of waiting) { group.remove(placeholder); fill(group, paint); } waiting.length = 0;
    }).catch(error => { started = false; console.warn('car model did not load', url, error); }).finally(screen.done);
  };
  load();   // straight away, behind the loading screen
  return {
    labelHeight, rearZ, glb: true, paintable: !!fit.paintName, ready: () => !!template,
    build(group, paint) {
      if (template) { fill(group, paint); return; }
      const placeholder = new THREE.Group(); VEHICLE_MODELS.car.build(placeholder, paint); group.add(placeholder);   // a box car until the file arrives
      waiting.push({ group, paint, placeholder }); load();
    },
  };
}