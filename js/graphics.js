/* ROAD RUMBLE — nicer graphics: trees, road surface, sky reflections, sun and moon. Loaded last. */
(() => {
  const lite = matchMedia('(pointer: coarse)').matches, clock = { value: 0 }, backlight = { value: 1 };
  let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const canvasTexture = (size, draw) => { const c = document.createElement('canvas'); c.width = c.height = size; draw(c.getContext('2d'), size); return new THREE.CanvasTexture(c); };

  // ---- procedural noise: a tiling height field gives the ground a normal map and a roughness map
  const N = 256, grid = Float32Array.from({ length: N * N }, rnd);
  const noise = (x, y, cell) => { const n = N / cell, gx = x / cell, gy = y / cell, ix = gx | 0, iy = gy | 0, fx = gx - ix, fy = gy - iy, at = (i, j) => grid[(j % n) * N + (i % n)];
    return (at(ix, iy) * (1 - fx) + at(ix + 1, iy) * fx) * (1 - fy) + (at(ix, iy + 1) * (1 - fx) + at(ix + 1, iy + 1) * fx) * fy; };
  const height = (x, y) => noise(x, y, 2) * .5 + noise(x, y, 8) * .3 + noise(x, y, 32) * .2;
  const surface = paint => canvasTexture(N, ctx => { const img = ctx.createImageData(N, N); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) img.data.set([...paint(x, y), 255], (y * N + x) * 4); ctx.putImageData(img, 0, 0); });
  const bumps = surface((x, y) => [128 - (height((x + 1) % N, y) - height((x + N - 1) % N, y)) * 300, 128 + (height(x, (y + 1) % N) - height(x, (y + N - 1) % N)) * 300, 255]);
  const rough = surface((x, y) => { const v = 190 + noise(x, y, 16) * 65; return [v, v, v]; });
  for (const t of [bumps, rough]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; }

  // ---- leaves: one material with wind and light shining through
  const leafMap = canvasTexture(64, g => { g.fillStyle = '#fff';
    for (let i = 0; i < 16; i++) { const a = i * 2.4, r = 6 + i * 1.3; g.beginPath(); g.ellipse(32 + Math.cos(a) * r, 32 + Math.sin(a) * r, 9, 4.5, a, 0, 7); g.fillStyle = i % 2 ? '#fff' : '#d4d4d4'; g.fill(); }
    g.fillStyle = '#fff'; g.fillRect(26, 26, 12, 12); });
  const leaves = new THREE.MeshStandardMaterial({ map: leafMap, vertexColors: true, alphaTest: .5, side: THREE.DoubleSide, roughness: .85, envMapIntensity: .5 });
  leaves.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, { clock, backlight });
    shader.vertexShader = 'uniform float clock;\n' + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vec3 root = vec3(instanceMatrix[3]); float sway = max(transformed.y - 2.0, 0.0);
      transformed.x += sin(clock * 1.4 + root.x * .3 + transformed.y) * sway * .035 + sin(clock * 5.0 + transformed.x * 4.0 + transformed.z * 3.0) * .025;
      transformed.z += cos(clock * 1.1 + root.z * .3) * sway * .025;`);
    shader.fragmentShader = 'uniform float backlight;\n' + shader.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 1.15, .55) * backlight * .14;`);
  };
  const bushLeaves = leaves.clone();
  bushLeaves.onBeforeCompile = shader => {
    shader.uniforms.clock = clock;
    shader.vertexShader = 'uniform float clock;\n' + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vec3 root = vec3(instanceMatrix[3]); float lean = max(position.y, 0.0) * position.y;
      transformed.x += sin(clock * 1.6 + root.x * .5 + root.z * .3) * lean * .045 + sin(clock * 4.0 + position.z * 6.0) * lean * .015;
      transformed.z += cos(clock * 1.3 + root.z * .4) * lean * .03;`);
  };
  const contact = new THREE.MeshBasicMaterial({ map: soft, color: '#000', transparent: true, opacity: .55, depthWrite: false });
  const bark = new THREE.MeshStandardMaterial({ vertexColors: true, normalMap: bumps, roughness: 1 });

  // joins pieces into one shape; each piece says what colour every point is
  function join(pieces) {
    const out = { position: [], normal: [], uv: [], color: [] };
    for (const { geo, colour, normalFrom } of pieces) {
      const g = geo.index ? geo.toNonIndexed() : geo, p = g.attributes.position, v = new THREE.Vector3();
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i); out.position.push(v.x, v.y, v.z); out.color.push(...colour(v).toArray());
        const n = normalFrom ? v.clone().sub(normalFrom).normalize() : new THREE.Vector3().fromBufferAttribute(g.attributes.normal, i);
        out.normal.push(n.x, n.y, n.z); out.uv.push(...(geo.userData.solid ? [.5, .5] : [g.attributes.uv.getX(i), g.attributes.uv.getY(i)]));
      }
    }
    const geo = new THREE.BufferGeometry(); for (const [name, list] of Object.entries(out)) geo.setAttribute(name, new THREE.Float32BufferAttribute(list, name === 'uv' ? 2 : 3)); return geo;
  }
  // a tapered limb from one point to another
  function limb(from, to, r0, r1) {
    const way = to.clone().sub(from), geo = new THREE.CylinderGeometry(r1, r0, way.length(), 6);
    geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.clone().normalize())).translate(...from.clone().addScaledVector(way, .5).toArray());
    return { geo, colour: v => new THREE.Color('#5d4027').multiplyScalar(.65 + Math.min(1, v.y / 3) * .5) };
  }
  // one of several tree shapes: branches carrying layers of leaf clumps, darker underneath and inside (canopy occlusion)
  function treeShape(kind) {
    const V = (x, y, z) => new THREE.Vector3(x, y, z), [spread, tall] = [[1.25, .9], [1, 1.15], [.8, 1.4]][kind];
    const wood = [limb(V(0, 0, 0), V(0, 3, 0), .42, .22), limb(V(0, 3, 0), V(0, 4.6 * tall, 0), .22, .06)], leafy = [], far = [];
    const clumps = [[0, 4.3, 0, 1.5], [0, 5.5, 0, 1.05]];
    for (let i = 0; i < 4; i++) { const a = i * 1.6 + kind + rnd(), x = Math.cos(a) * 1.35 * spread, z = Math.sin(a) * 1.35 * spread, y = 3.5 + rnd() * .9;
      wood.push(limb(V(0, 2.1 + i * .25, 0), V(x, y, z), .16, .05)); clumps.push([x, y, z, .85 + rnd() * .35]); }
    for (const [x, y, z, r] of clumps) {
      const centre = V(x, y * tall, z), shade = v => new THREE.Color('#5fa04a').multiplyScalar(Math.max(.35, Math.min(1.2, .72 + (v.y - centre.y) / r * .38 + (Math.hypot(v.x, v.z) - 1) * .12)));
      const core = new THREE.IcosahedronGeometry(r * .7, 1).translate(x, y * tall, z); core.userData.solid = true;
      leafy.push({ geo: core, colour: v => shade(v).multiplyScalar(.75), normalFrom: centre });
      for (let i = 0; i < (lite ? 22 : 48); i++) {
        const d = V(rnd() - .5, rnd() - .5, rnd() - .5).normalize().multiplyScalar(r * (.75 + rnd() * .3));
        const card = new THREE.PlaneGeometry(r * .7, r * .7); card.applyQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd() * 6, rnd() * 6, rnd() * 6))); card.translate(...d.add(centre).toArray());
        leafy.push({ geo: card, colour: shade, normalFrom: centre });
      }
      const low = new THREE.IcosahedronGeometry(r, 0).translate(x, y * tall, z); low.userData.solid = true; far.push({ geo: low, colour: shade, normalFrom: centre });
    }
    return { wood: join(wood), near: join(leafy), far: join(far) };
  }

  // ---- swap the plain trees for the new ones, grouped by area so distant ones can be drawn simply (level of detail)
  const patches = [];
  function plant() {
    const crowns = [], trunks = [], at = new THREE.Vector3();
    worldGroup.updateMatrixWorld(true);
    worldGroup.traverse(o => { const p = o.geometry?.parameters; if (!o.isMesh || !p) return;
      if (o.geometry.type === 'IcosahedronGeometry' && p.radius >= 1.2 && o.material.flatShading) crowns.push(o);
      if (o.geometry.type === 'CylinderGeometry' && p.radiusBottom === 2.4 && p.radiusTop === 1.4) crowns.push(o);   // cafe trees
      if ((o.geometry.type === 'CylinderGeometry' && p.radiusBottom <= .5 && p.height <= 3) || (o.geometry.type === 'BoxGeometry' && p.width <= .6 && p.width === p.depth && p.height <= 3)) trunks.push(o); });
    const areas = new Map(), taken = [];
    for (const crown of crowns) { crown.getWorldPosition(at); const spot = { x: at.x, z: at.z, size: (crown.geometry.parameters.radius || 1.9) / 1.9 }; taken.push(spot);
      const key = `${at.x / 60 | 0},${at.z / 60 | 0},${taken.length % 3}`; if (!areas.has(key)) areas.set(key, []); areas.get(key).push(spot); crown.removeFromParent(); }
    for (const trunk of trunks) { trunk.getWorldPosition(at); if (taken.some(s => Math.hypot(s.x - at.x, s.z - at.z) < .2)) trunk.removeFromParent(); }
    const shapes = [0, 1, 2].map(treeShape), m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), tint = new THREE.Color();
    const disc = new THREE.PlaneGeometry(5, 5).rotateX(-Math.PI / 2);
    for (const [key, spots] of areas) {
      const shape = shapes[Number(key.split(',')[2])];
      const make = (geo, material) => { const mesh = new THREE.InstancedMesh(geo, material, spots.length); worldGroup.add(mesh); return mesh; };
      const wood = make(shape.wood, bark), near = make(shape.near, leaves), far = make(shape.far, leaves), shadow = make(disc, contact);
      spots.forEach((s, i) => {
        const size = s.size * (.85 + rnd() * .3); q.setFromAxisAngle(up, rnd() * 6.3);
        m.compose(new THREE.Vector3(s.x, .1, s.z), q, new THREE.Vector3(size, size * (.9 + rnd() * .25), size));
        for (const mesh of [wood, near, far]) mesh.setMatrixAt(i, m);
        shadow.setMatrixAt(i, m.makeTranslation(s.x, .38, s.z));
        tint.setHSL(0, 0, .5).setRGB(.85 + rnd() * .35, .9 + rnd() * .2, .7 + rnd() * .4); near.setColorAt(i, tint); far.setColorAt(i, tint);
      });
      wood.castShadow = near.castShadow = far.castShadow = true;
      for (const mesh of [wood, near, far, shadow]) mesh.computeBoundingSphere();
      patches.push({ near, far });
    }
    greenery();
    layMarkings();
    // road and pavement grain
    worldGroup.traverse(o => { if (o.isMesh && o.geometry.type === 'PlaneGeometry' && o.geometry.parameters.width > 200 && o.material.map) {
      const { width, height: depth } = o.geometry.parameters, fine = bumps.clone(), shine = rough.clone(); fine.repeat.set(width / 7, depth / 7); shine.repeat.set(width / 23, depth / 23);
      Object.assign(o.material, { normalMap: fine, roughnessMap: shine, roughness: 1 }); o.material.normalScale.set(.6, .6); o.material.needsUpdate = true; } });
  }

  // ---- bushes, hedges and grass in every building
  const blades = canvasTexture(256, (ctx, n) => { ctx.fillStyle = '#e4e4e4'; ctx.fillRect(0, 0, n, n);
    for (let i = 0; i < 40; i++) { ctx.fillStyle = i % 2 ? '#fff6b044' : '#3c5a2838'; ctx.beginPath(); ctx.arc(20 + rnd() * (n - 40), 20 + rnd() * (n - 40), 6 + rnd() * 14, 0, 7); ctx.fill(); }
    for (let i = 0; i < 5000; i++) { const x = rnd() * n, y = rnd() * n, v = 160 + rnd() * 95 | 0; ctx.strokeStyle = `rgb(${v},${v},${v * .8 | 0})`; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + rnd() * 4 - 2, y - 3 - rnd() * 5); ctx.stroke(); } });
  blades.wrapS = blades.wrapT = THREE.RepeatWrapping; blades.colorSpace = THREE.SRGBColorSpace; blades.anisotropy = 4;
  const LEAF_GREENS = ['4f8f55', '5a9e58', '3f8f3a', '357a35', '3f7a3a'];
  function greenery() {
    const bushes = [], lawns = [];
    worldGroup.traverse(o => { const p = o.geometry?.parameters; if (!o.isMesh || !p) return;
      const colour = o.material.color?.getHexString(), type = o.geometry.type;
      if (colour === '6fae52' && type === 'BoxGeometry') lawns.push(o);
      else if (LEAF_GREENS.includes(colour) && ((type === 'CylinderGeometry' && p.radiusBottom >= .5) || type === 'IcosahedronGeometry' || (type === 'BoxGeometry' && p.height <= 1.5))) bushes.push(o); });
    const old = [];
    worldGroup.traverse(o => { const p = o.geometry?.parameters; if (!o.isMesh || !p || o.geometry.type !== 'CylinderGeometry') return;
      if (p.radiusTop === .28 && p.height === .2) { const at = o.getWorldPosition(new THREE.Vector3()); meadow.push({ x: at.x, y: .3, z: at.z }); old.push(o); }
      else if (p.radiusTop === .06 && p.height === .7) old.push(o); });
    for (const o of old) o.removeFromParent();
    // grass: blades drawn at the same size everywhere, however long the bed is
    for (const lawn of lawns) {
      const geo = lawn.geometry.clone(), p = geo.attributes.position, v = new THREE.Vector3(), uv = [];
      for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(lawn.matrixWorld); uv.push(v.x / 5, v.z / 5); }
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); lawn.geometry = geo;
      Object.assign(lawn.material, { map: blades, normalMap: bumps, roughness: 1 }); lawn.material.needsUpdate = true;
    }
    // bushes and hedges: rows of leaf clumps the same size as the shapes they replace
    const areas = new Map();
    for (const bush of bushes) {
      const box = new THREE.Box3().setFromObject(bush), size = box.getSize(new THREE.Vector3()), mid = box.getCenter(new THREE.Vector3()), along = size.x > size.z ? 'x' : 'z';
      const hedge = size[along] > 2.4, wide = Math.min(1.5, Math.max(.6, Math.min(size.x, size.z) * .9)), tall = Math.min(2.4, Math.max(1.3, size.y * 1.7));
      const count = hedge ? Math.round(size[along] / (wide * .8)) : 1, step = size[along] / count;
      for (let i = 0; i < count; i++) {
        const at = mid.clone(); if (hedge) at[along] = box.min[along] + step * (i + .5);
        const base = new THREE.Vector3(at.x, box.min.y, at.z), scale = new THREE.Vector3(wide, tall * (.82 + rnd() * .36), wide);
        const key = `${at.x / 60 | 0},${at.z / 60 | 0}`; if (!areas.has(key)) areas.set(key, []); areas.get(key).push({ at, matrix: new THREE.Matrix4().compose(base, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * 6.3), scale) });
      }
      bush.removeFromParent();
    }
    const shapes = [0, 1, 2].map(bushShape), m = new THREE.Matrix4(), tint = new THREE.Color(), flat = new THREE.PlaneGeometry(1.7, 1.7).rotateX(-Math.PI / 2);
    for (const list of areas.values()) {
      const shadow = new THREE.InstancedMesh(flat, contact, list.length);
      list.forEach(({ at, matrix }, i) => {
        const onBed = lawns.some(l => { const b = new THREE.Box3().setFromObject(l); return at.x > b.min.x && at.x < b.max.x && at.z > b.min.z && at.z < b.max.z; });
        const size = new THREE.Vector3().setFromMatrixScale(matrix); shadow.setMatrixAt(i, m.compose(new THREE.Vector3(at.x, onBed ? .39 : .13, at.z), new THREE.Quaternion(), new THREE.Vector3(size.x, 1, size.z)));
      });
      shadow.computeBoundingSphere(); worldGroup.add(shadow);
      shapes.forEach((shape, kind) => {
        const some = list.filter((_, i) => i % 3 === kind); if (!some.length) return;
        const mesh = new THREE.InstancedMesh(shape, bushLeaves, some.length);
        some.forEach(({ matrix }, i) => { mesh.setMatrixAt(i, matrix); mesh.setColorAt(i, tint.setRGB(.75 + rnd() * .55, .85 + rnd() * .3, .6 + rnd() * .5)); });
        mesh.castShadow = true; mesh.computeBoundingSphere(); worldGroup.add(mesh);
      });
    }
    // the grass painted on the ground (world.js) gets the same speckle
    worldGroup.traverse(o => { if (o.isMesh && o.geometry.type === 'PlaneGeometry' && o.geometry.parameters.width > 200 && o.material.map) {
      const canvas = o.material.map.image, ctx = canvas.getContext('2d'), img = ctx.getImageData(0, 0, canvas.width, canvas.height), d = img.data;
      for (let i = 0; i < d.length; i += 4) if (d[i + 1] > d[i] + 35 && d[i + 1] > d[i + 2] + 60) { const n = i / 4, patch = noise(n % canvas.width, n / canvas.width | 0, 64) - .5, k = .8 + rnd() * .35 + patch * .35; d[i] *= k + patch * .45; d[i + 1] *= k; d[i + 2] *= k - patch * .2; }
      ctx.putImageData(img, 0, 0); o.material.map.needsUpdate = true; } });
    grass(lawns);
    wildflowers();
  }

  // ---- wildflowers: curved stems of mixed height carrying daisies, cups, flower spikes and buds
  const meadow = [];   // where clusters grow
  function flowerShape(kind) {
    const position = [], color = [], normal = [];
    const tri = (colour, ...points) => { const c = new THREE.Color(colour); for (const p of points) { position.push(...p); color.push(c.r, c.g, c.b); normal.push(0, 1, 0); } };
    const petal = ([x, y, z], a, out, up, wide, colour) => { out *= 1.45; wide *= 1.45; const dx = Math.cos(a), dz = Math.sin(a), mid = [x + dx * out * .55, y + up * .55, z + dz * out * .55], tip = [x + dx * out, y + up, z + dz * out];
      const left = [mid[0] - dz * wide, mid[1], mid[2] + dx * wide], right = [mid[0] + dz * wide, mid[1], mid[2] - dx * wide]; tri(colour, [x, y, z], left, tip); tri(colour, [x, y, z], tip, right); };
    const palette = [['#efe8d2', '#d99aa5', '#f2b134'], ['#9d8fc4', '#efe8d2', '#d9533f'], ['#d99aa5', '#8fa6c9', '#f2b134']][kind];
    for (let i = 0; i < 9; i++) {
      const a = rnd() * 6.3, x = (rnd() - .5) * .6, z = (rnd() - .5) * .6, h = .28 + rnd() * .45, bend = .06 + rnd() * .12, at = t => [x + Math.cos(a) * bend * t * t, h * t, z + Math.sin(a) * bend * t * t];
      for (let k = 0; k < 3; k++) { const p = at(k / 3), q = at((k + 1) / 3), w = .012; tri('#4f7d3a', [p[0] - w, p[1], p[2]], [p[0] + w, p[1], p[2]], [q[0] + w, q[1], q[2]]); tri('#4f7d3a', [p[0] - w, p[1], p[2]], [q[0] + w, q[1], q[2]], [q[0] - w, q[1], q[2]]); }
      petal(at(.3), a + 2, .14, .07, .03, '#5d8f42');
      const top = at(1), colour = palette[i % 3], style = i % 4;
      if (style === 0) { for (let k = 0; k < 8; k++) petal(top, k * .785, .11, .015, .022, colour); for (let k = 0; k < 4; k++) petal([top[0], top[1] + .012, top[2]], k * 1.57, .035, .01, .022, '#e8a823'); }
      else if (style === 1) for (let k = 0; k < 5; k++) petal(top, k * 1.257, .06, .1, .04, colour);
      else if (style === 2) for (let k = 0; k < 9; k++) petal(at(.65 + k * .042), k * 2.4, .05, .025, .022, colour);
      else for (let k = 0; k < 3; k++) petal(top, k * 2.1, .012, .08, .028, colour);   // a bud
    }
    const geo = new THREE.BufferGeometry(); for (const [name, list] of Object.entries({ position, color, normal })) geo.setAttribute(name, new THREE.Float32BufferAttribute(list, 3)); return geo;
  }
  function wildflowers() {
    const shapes = [0, 1, 2].map(flowerShape), areas = new Map(), m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    for (const spot of meadow) { const key = `${spot.x / 24 | 0},${spot.z / 24 | 0},${rnd() * 3 | 0}`; if (!areas.has(key)) areas.set(key, []); areas.get(key).push(spot); }
    const flat = new THREE.PlaneGeometry(1.3, 1.3).rotateX(-Math.PI / 2);
    for (const [key, list] of areas) {
      const mesh = new THREE.InstancedMesh(shapes[Number(key.split(',')[2])], blade, list.length), shadow = new THREE.InstancedMesh(flat, contact, list.length);
      list.forEach(({ x, y, z }, i) => { const size = 1.3 + rnd() * .5; mesh.setMatrixAt(i, m.compose(new THREE.Vector3(x, y, z), q.setFromAxisAngle(up, rnd() * 6.3), new THREE.Vector3(size, size, size))); shadow.setMatrixAt(i, m.makeTranslation(x, y + .012, z)); });
      mesh.computeBoundingSphere(); shadow.computeBoundingSphere(); worldGroup.add(shadow, mesh); tufts.push({ mesh, all: list.length });
    }
  }
  // a columnar shrub, one unit tall: upright branches carrying staggered tiers of pointed leaves, dark inside, bright at the tips
  function bushShape(kind) {
    const V = (x, y, z) => new THREE.Vector3(x, y, z), pieces = [];
    const stems = [[0, 0, 1]]; for (let i = 0; i < 3 + kind % 2; i++) { const a = i * 2.2 + kind + rnd(); stems.push([Math.cos(a) * .27, Math.sin(a) * .27, .55 + rnd() * .3]); }
    for (const [x, z, top] of stems) {
      pieces.push(limb(V(x * .2, 0, z * .2), V(x, top * .75, z), .045, .012));
      const heart = new THREE.IcosahedronGeometry(1, 0).scale(.13, top * .36, .13).translate(x, top * .5, z); heart.userData.solid = true;
      pieces.push({ geo: heart, colour: () => new THREE.Color('#1f3d1c'), normalFrom: V(x, top * .5, z) });
      const count = Math.round(top * (lite ? 30 : 55));
      for (let i = 0; i < count; i++) {
        const t = (i + rnd()) / count, y = .08 + t * (top - .14), a = i * 2.4 + rnd(), reach = (.2 - t * t * .15) * (i % 7 < 4 ? 1.15 : .7) * (.8 + rnd() * .4);
        const out = V(Math.cos(a), 0, Math.sin(a)), way = out.clone().multiplyScalar(.45).setY(1).normalize(), long = .15 - t * .05 + rnd() * .04, from = V(x, y, z).addScaledVector(out, reach * .7);
        const leaf = new THREE.ConeGeometry(.045, long, 3, 1, true); leaf.userData.solid = true;
        leaf.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), way)).translate(...from.clone().addScaledVector(way, long / 2).toArray());
        pieces.push({ geo: leaf, colour: v => new THREE.Color('#2d5a27').lerp(new THREE.Color('#a8d65c'), Math.min(1, v.distanceTo(from) / long * (.45 + t * .7))), normalFrom: V(x, y - .1, z) });
      }
    }
    return join(pieces);
  }

  // ---- grass: clumps of blades on every lawn, swaying, thinner and then gone with distance
  const tufts = [], blade = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 1, envMapIntensity: .4 });
  blade.onBeforeCompile = shader => {
    shader.uniforms.clock = clock;
    shader.vertexShader = 'uniform float clock;\n' + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vec3 root = vec3(instanceMatrix[3]); float bend = position.y * position.y * .7;
      transformed.x += sin(clock * 2.1 + root.x * .45 + root.z * .2) * bend + sin(clock * 4.3 + root.z) * bend * .3;
      transformed.z += cos(clock * 1.7 + root.z * .4) * bend * .6;`);
  };
  function clumpShape() {
    const position = [], color = [], normal = [], low = new THREE.Color('#3f7a2e'), high = new THREE.Color('#a5d566');
    for (let i = 0; i < 9; i++) {
      const a = rnd() * 6.3, x = (rnd() - .5) * .55, z = (rnd() - .5) * .55, h = .16 + rnd() * .2, w = .045, lean = (rnd() - .5) * .3, sx = Math.cos(a) * w, sz = Math.sin(a) * w;
      position.push(x - sx, 0, z - sz, x + sx, 0, z + sz, x + lean, h, z + lean * .6);
      color.push(...low.toArray(), ...low.toArray(), ...high.toArray()); normal.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
    }
    const geo = new THREE.BufferGeometry(); for (const [name, list] of Object.entries({ position, color, normal })) geo.setAttribute(name, new THREE.Float32BufferAttribute(list, 3)); return geo;
  }
  function grass(lawns) {
    const cells = new Map(), shape = clumpShape();
    // everything solid, sorted into squares, so each clump can look straight down and see whether something covers it
    const solids = new Map(), ray = new THREE.Raycaster(), down = new THREE.Vector3(0, -1, 0), from = new THREE.Vector3();
    worldGroup.updateMatrixWorld(true);
    worldGroup.traverse(o => { if (!o.isMesh || o.isInstancedMesh || o.material.transparent || o.geometry.parameters?.width > 200) return;
      const b = new THREE.Box3().setFromObject(o); if (b.min.y > 1) return;
      for (let i = Math.floor(b.min.x / 8); i <= Math.floor(b.max.x / 8); i++) for (let k = Math.floor(b.min.z / 8); k <= Math.floor(b.max.z / 8); k++) { const key = `${i},${k}`; if (!solids.has(key)) solids.set(key, []); solids.get(key).push(o); } });
    const covered = (x, y, z) => [[0, 0], [.4, 0], [-.4, 0], [0, .4], [0, -.4]].some(([dx, dz]) => {
      ray.set(from.set(x + dx, 6, z + dz), down); ray.far = 6 - y - .015;
      return ray.intersectObjects(solids.get(`${Math.floor((x + dx) / 8)},${Math.floor((z + dz) / 8)}`) || [], false).some(hit => hit.object.material.color?.getHexString() !== '6fae52'); });
    const sow = (x, y, z) => {
      if (covered(x, y, z)) return;
      const patch = noise(x + 500, z + 500, 8); if (rnd() > .25 + patch * 1.1) return;   // thicker in some places
      const key = `${x / 24 | 0},${z / 24 | 0}`; if (!cells.has(key)) cells.set(key, []); cells.get(key).push({ x, y, z, patch });
      if (noise(x + 900, z + 300, 16) > .56 && rnd() < .07) meadow.push({ x, y, z });
    };
    for (const lawn of lawns) { const b = new THREE.Box3().setFromObject(lawn); for (let x = b.min.x + .35; x < b.max.x - .25; x += .55) for (let z = b.min.z + .35; z < b.max.z - .25; z += .55) sow(x + rnd() * .2, b.max.y, z + rnd() * .2); }
    // lawns painted straight onto the ground: look up the painting to find them
    worldGroup.traverse(o => { if (!(o.isMesh && o.geometry.type === 'PlaneGeometry' && o.geometry.parameters.width > 200 && o.material.map)) return;
      const canvas = o.material.map.image, data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data, { width, height: depth } = o.geometry.parameters;
      const green = (x, z) => { const i = (((z - o.position.z) / depth + .5) * canvas.height | 0) * canvas.width * 4 + (((x - o.position.x) / width + .5) * canvas.width | 0) * 4; return data[i + 1] > data[i] + 35 && data[i + 1] > data[i + 2] + 60; };
      for (let x = 1; x < WORLD.width - 1; x += .8) for (let z = 1; z < WORLD.depth - 1; z += .8)
        if (green(x, z) && green(x - .5, z) && green(x + .5, z) && green(x, z - .5) && green(x, z + .5)) sow(x + rnd() * .3 - .15, .02, z + rnd() * .3 - .15);
    });
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), tint = new THREE.Color();
    for (const list of cells.values()) {
      list.sort(() => rnd() - .5);   // so that drawing only the first part thins the grass evenly
      const mesh = new THREE.InstancedMesh(shape, blade, list.length);
      list.forEach(({ x, y, z, patch }, i) => {
        const tall = .6 + patch * .8 + rnd() * .35;
        mesh.setMatrixAt(i, m.compose(new THREE.Vector3(x, y, z), q.setFromAxisAngle(up, rnd() * 6.3), new THREE.Vector3(1, tall, 1)));
        mesh.setColorAt(i, tint.setRGB(.75 + (1 - patch) * .6, .85 + rnd() * .3, .7 + rnd() * .3));
      });
      mesh.receiveShadow = true; mesh.computeBoundingSphere(); worldGroup.add(mesh); tufts.push({ mesh, all: list.length });
    }
  }

  // ---- road and parking markings: taken off the blurry ground painting and laid down as crisp matte paint
  const marks = [];   // [ax, az, bx, bz, width, colour] in world units
  const plainPaint = paintWorldGround;
  paintWorldGround = (canvas, world = WORLD, ppu = world.texturePixelsPerUnit) => {
    const ctx = canvas.getContext('2d'), real = {}, path = []; let pen = null;
    const paint = style => /^#f4f4f0$|^rgba\(244, ?244, ?240/.test(style) ? '#ffffff' : style === '#f2c230' ? '#ffc61a' : null;
    const spot = (x, y) => { const p = ctx.getTransform().transformPoint({ x, y }); return [p.x / ppu - world.margin, p.y / ppu - world.margin]; };
    const mark = (a, b, width, colour) => marks.push([...a, ...b, width < .5 ? .26 : width, colour]);
    const hook = (name, run) => { real[name] = ctx[name]; ctx[name] = (...args) => run(...args); };
    hook('beginPath', () => { path.length = 0; real.beginPath.call(ctx); });
    hook('moveTo', (x, y) => { pen = spot(x, y); real.moveTo.call(ctx, x, y); });
    hook('lineTo', (x, y) => { const next = spot(x, y); if (pen) path.push([pen, next]); pen = next; real.lineTo.call(ctx, x, y); });
    hook('stroke', (...args) => {
      const colour = paint(ctx.strokeStyle); if (!colour || args.length) return real.stroke.apply(ctx, args);
      const dash = ctx.getLineDash().map(n => n / ppu), width = ctx.lineWidth / ppu;
      for (const [a, b] of path) {
        if (!dash.length) { mark(a, b, width, colour); continue; }
        const length = Math.hypot(b[0] - a[0], b[1] - a[1]), at = d => [a[0] + (b[0] - a[0]) * d / length, a[1] + (b[1] - a[1]) * d / length];
        for (let d = 0; d < length; d += dash[0] + dash[1]) mark(at(d), at(Math.min(length, d + dash[0])), width, colour);
      }
    });
    hook('strokeRect', (x, y, w, h) => { const colour = paint(ctx.strokeStyle); if (!colour) return real.strokeRect.call(ctx, x, y, w, h);
      const c = [spot(x, y), spot(x + w, y), spot(x + w, y + h), spot(x, y + h)]; c.forEach((a, i) => mark(a, c[(i + 1) % 4], ctx.lineWidth / ppu, colour)); });
    hook('fillRect', (x, y, w, h) => { const colour = paint(ctx.fillStyle); if (!colour) return real.fillRect.call(ctx, x, y, w, h);
      if (w > h) mark(spot(x, y + h / 2), spot(x + w, y + h / 2), h / ppu, colour); else mark(spot(x + w / 2, y), spot(x + w / 2, y + h), w / ppu, colour); });
    marks.length = 0;
    try { return plainPaint(canvas, world, ppu); } finally { for (const name in real) delete ctx[name]; }
  };
  function layMarkings() {
    const position = [], color = [], normal = [], local = [], halves = [];
    for (const [ax, az, bx, bz, width, hex] of marks) {
      const length = Math.hypot(bx - ax, bz - az); if (length < .05) continue;
      const dx = (bx - ax) / length, dz = (bz - az) / length, hl = length / 2, hw = width / 2, L = hl + .25, W = hw + .25, c = new THREE.Color(hex);
      for (const [u, v] of [[-L, -W], [L, W], [L, -W], [-L, -W], [-L, W], [L, W]]) {
        position.push((ax + bx) / 2 + dx * u - dz * v, .025, (az + bz) / 2 + dz * u + dx * v); color.push(c.r, c.g, c.b); normal.push(0, 1, 0); local.push(u, v); halves.push(hl, hw);
      }
    }
    const geo = new THREE.BufferGeometry();
    for (const [name, list, n] of [['position', position, 3], ['color', color, 3], ['normal', normal, 3], ['local', local, 2], ['halves', halves, 2]]) geo.setAttribute(name, new THREE.Float32BufferAttribute(list, n));
    const paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, envMapIntensity: 0, emissive: '#ffffff', emissiveIntensity: .04, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    paint.onBeforeCompile = shader => {
      shader.vertexShader = 'attribute vec2 local; attribute vec2 halves; varying vec2 vLocal; varying vec2 vHalves;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvLocal = local; vHalves = halves;');
      // each pixel is as solid as the share of it the stripe covers: hard edges near, no flicker far away
      shader.fragmentShader = 'varying vec2 vLocal; varying vec2 vHalves;\n' + shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
        vec2 px = max(fwidth(vLocal), vec2(0.0001)), cover = clamp((min(vLocal + px * 0.5, vHalves) - max(vLocal - px * 0.5, -vHalves)) / px, 0.0, 1.0);
        diffuseColor.a *= cover.x * cover.y;`);
    };
    const mesh = new THREE.Mesh(geo, paint); mesh.receiveShadow = true; worldGroup.add(mesh);
  }

  // ---- image-based lighting: cars and surfaces reflect a sky
  const pmrem = new THREE.PMREMGenerator(renderer);
  const skyLight = (top, side, ground) => { const room = new THREE.Scene(), ball = new THREE.SphereGeometry(20, 32, 16), p = ball.attributes.position, colours = [];
    for (let i = 0; i < p.count; i++) { const h = p.getY(i) / 20, c = new THREE.Color(side).lerp(new THREE.Color(h > 0 ? top : ground), Math.min(1, Math.abs(h) * 2)); colours.push(c.r, c.g, c.b); }
    ball.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3)); room.add(new THREE.Mesh(ball, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
    return pmrem.fromScene(room, .04).texture; };
  const dayLight = skyLight('#62809f', '#9a9c9a', '#33342a'), nightLight = skyLight('#0b1230', '#27325c', '#08090c');
  const plainSky = setSky;
  setSky = n => { plainSky(n); hemi.intensity *= .55; scene.environment = n > .6 ? nightLight : dayLight; backlight.value = 1 - n; };

  // ---- sun and moon, crossing the northern sky in step with the day cycle
  const disc = (glow, draw) => { const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ fog: false, transparent: true, depthWrite: false, map: canvasTexture(128, g => {
    const halo = g.createRadialGradient(64, 64, 20, 64, 64, 64); halo.addColorStop(0, glow); halo.addColorStop(1, '#fff0'); g.fillStyle = halo; g.fillRect(0, 0, 128, 128); draw(g); }) })); sprite.scale.set(22, 22, 1); sprite.material.map.colorSpace = THREE.SRGBColorSpace; scene.add(sprite); return sprite; };
  const circle = (g, x, y, r, c) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
  const sunDisc = disc('#ffe27acc', g => circle(g, 64, 64, 30, '#fff3b0'));
  const moonDisc = disc('#bcd0ff66', g => { circle(g, 64, 64, 26, '#e9eefc'); for (const [x, y, r] of [[54, 54, 7], [73, 70, 9], [57, 78, 4], [75, 50, 4]]) circle(g, x, y, r, '#c3cbe0'); });
  function sky() {
    const turn = Date.now() / DAY_CYCLE * Math.PI * 2 - 1;
    for (const [body, sign] of [[sunDisc, 1], [moonDisc, -1]]) {
      const up = Math.cos(turn) * sign; body.visible = worldMode && up > -.15;
      body.position.set(Math.sin(turn) * sign, .03 + Math.max(0, up) * .13, -.75).normalize().multiplyScalar(170).add(camera.position);
    }
  }
  const dullFrame = worldFrame;
  worldFrame = dt => { if (!patches.length && worldBuilt) plant(); clock.value += dt;
    for (const { near, far } of patches) { const c = near.boundingSphere.center, close = Math.hypot(c.x - camera.position.x, c.z - camera.position.z) - near.boundingSphere.radius < (lite ? 35 : 70); near.visible = close; far.visible = !close; }
    for (const { mesh, all } of tufts) { const c = mesh.boundingSphere.center, d = Math.hypot(c.x - camera.position.x, c.z - camera.position.z) - mesh.boundingSphere.radius;
      mesh.visible = d < (lite ? 25 : 60); mesh.count = d < (lite ? 10 : 22) ? all : Math.ceil(all * .4); }
    sky(); dullFrame(dt); };
  // Everything is made ready behind the loading screen: car models, engine sounds, the town and its graphics.
  const job = loadingScreen(3e6), wait = ms => new Promise(done => setTimeout(done, ms));
  async function prepare() {
    soundStart();   // the sound stays silent until the first tap or key press
    let loaded = 0; const names = Object.keys(ENGINES);
    if (snd.ctx) await Promise.all(names.map(name => engineBuffers(name).catch(() => {}).then(() => { job.progress(2e6 / names.length); loaded++; })));
    const cars = Object.values(VEHICLE_MODELS).filter(spec => spec.ready);
    for (let i = 0; i < 120 && carScreen.open > 1 && cars.some(spec => !spec.ready()); i++) await wait(250);   // a model that fails, or 30 s: box cars stand in
    await wait(50);
    buildWorldScene(); if (!patches.length) plant(); if (!street) buildStreetLights(); if (!traffic.group) buildTraffic();
    job.progress(5e5); await wait(50);
    // draw the whole town once from above, so nothing has to be prepared while you drive
    const things = [worldGroup, street, traffic.group, arenaGroup], seen = things.map(o => o.visible), eye = new THREE.PerspectiveCamera(90, 1, 1, 2000);
    worldGroup.visible = street.visible = traffic.group.visible = true; arenaGroup.visible = false;
    eye.position.set(WORLD.width / 2, 400, WORLD.depth / 2); eye.lookAt(WORLD.width / 2, 0, WORLD.depth / 2);
    for (const { near, far } of patches) near.visible = far.visible = true;
    renderer.compile(scene, camera); renderer.render(scene, eye);
    things.forEach((o, i) => { o.visible = seen[i]; });
    job.progress(5e5);
  }
  addEventListener('load', () => prepare().catch(error => console.warn('preload', error)).finally(job.done));

  const leaveWorld = exitWorldMode;
  exitWorldMode = (...args) => { sunDisc.visible = moonDisc.visible = false; return leaveWorld(...args); };
  const townPicture = cafeSnapshot;
  cafeSnapshot = () => { const seen = [sunDisc.visible, moonDisc.visible]; sunDisc.visible = moonDisc.visible = false; townPicture(); [sunDisc.visible, moonDisc.visible] = seen; };
})();