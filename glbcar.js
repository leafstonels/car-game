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
function parseGlbCar(buffer, length) {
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
    const pbr = m.pbrMetallicRoughness || {}, f = pbr.baseColorFactor || [1, 1, 1, 1], blend = m.alphaMode === 'BLEND';
    const mat = new THREE.MeshStandardMaterial({ roughness: pbr.roughnessFactor ?? 1, metalness: Math.min(.35, pbr.metallicFactor ?? 1), transparent: blend, opacity: blend ? f[3] : 1, depthWrite: !blend });
    mat.color.setRGB(f[0], f[1], f[2], THREE.LinearSRGBColorSpace);
    if (pbr.baseColorTexture) mat.map = textures[pbr.baseColorTexture.index];
    if (blend || m.doubleSided) mat.side = THREE.DoubleSide;
    mat.name = m.name || ''; mat.userData.body = mat.name === 'body';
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
  const parts = [], box = new THREE.Box3();
  const visit = (index, parent) => {
    const node = json.nodes[index], local = new THREE.Matrix4();
    if (node.matrix) local.fromArray(node.matrix);
    else local.compose(new THREE.Vector3(...(node.translation || [0, 0, 0])), new THREE.Quaternion(...(node.rotation || [0, 0, 0, 1])), new THREE.Vector3(...(node.scale || [1, 1, 1])));
    const world = parent.clone().multiply(local);
    if (node.mesh !== undefined && !(node.name || '').startsWith('color_')) for (const p of json.meshes[node.mesh].primitives) {   // color_*: the author's paint swatches
      const part = makePart(p); part.geometry.applyMatrix4(world); part.geometry.computeBoundingBox(); box.union(part.geometry.boundingBox); parts.push(part);
    }
    for (const child of node.children || []) visit(child, world);
  };
  for (const index of json.scenes[json.scene || 0].nodes) visit(index, new THREE.Matrix4());
  const size = box.getSize(new THREE.Vector3()), mid = box.getCenter(new THREE.Vector3()), k = length / size.z;
  const fit = new THREE.Matrix4().makeScale(k, k, k).multiply(new THREE.Matrix4().makeTranslation(-mid.x, -box.min.y, -mid.z));
  for (const part of parts) { part.geometry.applyMatrix4(fit); part.geometry.computeBoundingBox(); }
  // The four wheels are one mesh in the file: split their triangles by corner so each can spin and steer (the file is untouched).
  const root = new THREE.Group(), isWheel = part => ['tire', 'w_chrome', 'w_gold'].includes(part.material.name);
  const tyre = parts.find(part => part.material.name === 'tire'), axleMid = tyre.geometry.boundingBox.getCenter(new THREE.Vector3()).z;
  const corners = {};
  for (const part of parts) {
    if (!isWheel(part)) { root.add(part); continue; }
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
    const tyreMesh = meshes.find(m => m.material.name === 'tire') || meshes[0], p = tyreMesh.geometry.attributes.position, around = new THREE.Box3(), v = new THREE.Vector3();
    for (const i of tyreMesh.geometry.index.array) around.expandByPoint(v.fromBufferAttribute(p, i));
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
  const target = Math.max(-.5, Math.min(.5, turn * (speed >= 0 ? .2 : -.2)));
  u.steer = (u.steer || 0) + (target - (u.steer || 0)) * Math.min(1, dt * 12);
  u.spin = ((u.spin || 0) + speed * dt / wheels.radius) % (Math.PI * 2);
  for (const w of wheels.all) { w.spin.rotation.x = u.spin; if (w.front) w.node.rotation.y = u.steer; }
}
// A full-screen loading card shown while the car model downloads (the file is used as it is, uncompressed).
function loadingScreen() {
  const veil = document.createElement('div');
  veil.style.cssText = 'position:fixed;inset:0;z-index:999;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;background:#10151f;color:#fff;font:800 20px Arial';
  veil.innerHTML = '<div>ROAD RUMBLE</div><div style="width:220px;height:10px;border-radius:5px;background:#ffffff30;overflow:hidden"><div style="width:0;height:100%;background:#ffd23f"></div></div><small>Loading cars…</small>';
  document.body.append(veil); const bar = veil.querySelector('div div');
  const done = () => veil.remove(); setTimeout(done, 25000);   // never lock anyone out on a bad connection
  return { done, progress: f => { bar.style.width = `${Math.min(100, f * 100)}%`; } };
}
function glbCarSpec({ url, labelHeight, rearZ, length, bytes }) {
  let template = null, started = false; const waiting = [];
  const fill = (group, paint) => {   // put a copy of the model in `group`, its own body material painted
    const car = template.clone();
    car.traverse(part => { if (part.isMesh && part.material.userData.body) { part.material = part.material.clone(); part.material.color.set(paint.body); } });
    const all = []; car.traverse(o => { if (o.name && o.name.startsWith('wheel_')) all.push({ node: o, spin: o.children[0], front: o.name.endsWith('F') }); });
    car.userData.wheels = group.userData.wheels = { all, radius: template.userData.radius }; group.add(car); return car;
  };
  const load = () => {
    if (started) return; started = true;
    const screen = loadingScreen();
    fetch(url).then(async r => {
      if (!r.ok) throw new Error(r.status);
      const reader = r.body.getReader(), chunks = []; let got = 0;
      for (;;) { const { done, value } = await reader.read(); if (done) break; chunks.push(value); got += value.length; screen.progress(got / bytes); }
      return new Blob(chunks).arrayBuffer();
    }).then(buffer => parseGlbCar(buffer, length)).then(model => {
      template = model; for (const { group, paint, placeholder } of waiting) { group.remove(placeholder); fill(group, paint); } waiting.length = 0;
    }).catch(error => { started = false; console.warn('car model did not load', url, error); }).finally(screen.done);
  };
  load();   // straight away, behind the loading screen
  return {
    labelHeight, rearZ, glb: true,
    build(group, paint) {
      if (template) { fill(group, paint); return; }
      const placeholder = new THREE.Group(); VEHICLE_MODELS.car.build(placeholder, paint); group.add(placeholder);   // a box car until the file arrives
      waiting.push({ group, paint, placeholder }); load();
    },
  };
}
