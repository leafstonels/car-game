/*
 * ROAD RUMBLE — GLB CARS
 * ---------------------------------------------------------------------------
 * Lets a vehicle use a 3D model file (.glb) instead of boxes. Loaded BEFORE game.js (index.html), which uses glbCarSpec()
 * in its VEHICLE_MODELS table. This is a small reader for the kind of file the game needs (meshes, colours, textures);
 * it needs no extra libraries. The file must already be in game units, nose towards +z, wheels on y = 0, centred
 * (hoonicorn.glb is: see the handoff for how it was made).
 *
 * The model downloads once in the background. Until it has arrived a plain box car is shown in its place, then swapped.
 */
function parseGlbCar(buffer) {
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
    const mat = new THREE.MeshStandardMaterial({ roughness: pbr.roughnessFactor ?? 1, metalness: pbr.metallicFactor ?? 1, transparent: blend, opacity: blend ? f[3] : 1, depthWrite: !blend });
    mat.color.setRGB(f[0], f[1], f[2], THREE.LinearSRGBColorSpace);
    if (pbr.baseColorTexture) mat.map = textures[pbr.baseColorTexture.index];
    if (blend) mat.side = THREE.DoubleSide;
    mat.name = m.name || ''; mat.userData.body = mat.name === 'Body_Paint';
    if (mat.userData.body) mat.map = null;   // the factory livery is nearly black: the body is plain paint so it can be recoloured
    return mat;
  });
  const makePart = p => {
    const geo = new THREE.BufferGeometry(), at = p.attributes;
    for (const [name, key] of [['position', 'POSITION'], ['normal', 'NORMAL'], ['uv', 'TEXCOORD_0']]) if (at[key] !== undefined) { const r = read(at[key]); geo.setAttribute(name, new THREE.BufferAttribute(r.array, r.size)); }
    if (p.indices !== undefined) geo.setIndex(new THREE.BufferAttribute(read(p.indices).array, 1));
    if (!at.NORMAL) geo.computeVertexNormals();
    const part = new THREE.Mesh(geo, materials[p.material] || new THREE.MeshStandardMaterial()); part.castShadow = !part.material.transparent; return part;
  };
  const root = new THREE.Group();
  for (const node of json.nodes) {
    if (node.mesh === undefined) continue;
    if (node.name && node.name.startsWith('wheel_')) {   // a wheel: an outer group that steers (y) holding an inner group that spins (x)
      const wheel = new THREE.Group(), spin = new THREE.Group(); wheel.name = node.name; spin.name = 'spin'; wheel.position.fromArray(node.translation || [0, 0, 0]); wheel.add(spin);
      for (const p of json.meshes[node.mesh].primitives) spin.add(makePart(p));
      root.add(wheel);
    } else for (const p of json.meshes[node.mesh].primitives) root.add(makePart(p));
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
function glbCarSpec({ url, labelHeight, rearZ }) {
  let template = null, started = false; const waiting = [];
  const fill = (group, paint) => {   // put a copy of the model in `group`, its own body material painted
    const car = template.clone();
    car.traverse(part => { if (part.isMesh && part.material.userData.body) { part.material = part.material.clone(); part.material.color.set(paint.body); } });
    const all = []; car.traverse(o => { if (o.name && o.name.startsWith('wheel_')) all.push({ node: o, spin: o.children[0], front: o.name.endsWith('F') }); });
    car.userData.wheels = group.userData.wheels = { all, radius: .57 }; group.add(car); return car;
  };
  const load = () => {
    if (started) return; started = true;
    fetch(url).then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).then(parseGlbCar).then(model => {
      template = model; for (const { group, paint, placeholder } of waiting) { group.remove(placeholder); fill(group, paint); } waiting.length = 0;
    }).catch(error => { started = false; console.warn('car model did not load', url, error); });
  };
  addEventListener('load', () => setTimeout(load, 1500));   // fetch it quietly once the page is up
  return {
    labelHeight, rearZ,
    build(group, paint) {
      if (template) { fill(group, paint); return; }
      const placeholder = new THREE.Group(); VEHICLE_MODELS.car.build(placeholder, paint); group.add(placeholder);   // a box car until the file arrives
      waiting.push({ group, paint, placeholder }); load();
    },
  };
}
