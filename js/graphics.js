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
  const bushLeaves = leaves.clone();   // no wind: bushes sit low and tight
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
    const contact = new THREE.MeshBasicMaterial({ map: soft, color: '#000', transparent: true, opacity: .55, depthWrite: false }), disc = new THREE.PlaneGeometry(5, 5).rotateX(-Math.PI / 2);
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
    // road and pavement grain
    worldGroup.traverse(o => { if (o.isMesh && o.geometry.type === 'PlaneGeometry' && o.geometry.parameters.width > 200 && o.material.map) {
      const { width, height: depth } = o.geometry.parameters, fine = bumps.clone(), shine = rough.clone(); fine.repeat.set(width / 7, depth / 7); shine.repeat.set(width / 23, depth / 23);
      Object.assign(o.material, { normalMap: fine, roughnessMap: shine, roughness: 1 }); o.material.normalScale.set(.6, .6); o.material.needsUpdate = true; } });
  }

  // ---- bushes, hedges and grass in every building
  const blades = canvasTexture(256, (ctx, n) => { ctx.fillStyle = '#e4e4e4'; ctx.fillRect(0, 0, n, n);
    for (let i = 0; i < 5000; i++) { const x = rnd() * n, y = rnd() * n, v = 160 + rnd() * 95 | 0; ctx.strokeStyle = `rgb(${v},${v},${v * .8 | 0})`; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + rnd() * 4 - 2, y - 3 - rnd() * 5); ctx.stroke(); } });
  blades.wrapS = blades.wrapT = THREE.RepeatWrapping; blades.colorSpace = THREE.SRGBColorSpace; blades.anisotropy = 4;
  const LEAF_GREENS = ['4f8f55', '5a9e58', '3f8f3a', '357a35', '3f7a3a'];
  function greenery() {
    const bushes = [], lawns = [];
    worldGroup.traverse(o => { const p = o.geometry?.parameters; if (!o.isMesh || !p) return;
      const colour = o.material.color?.getHexString(), type = o.geometry.type;
      if (colour === '6fae52' && type === 'BoxGeometry') lawns.push(o);
      else if (LEAF_GREENS.includes(colour) && ((type === 'CylinderGeometry' && p.radiusBottom >= .5) || type === 'IcosahedronGeometry' || (type === 'BoxGeometry' && p.height <= 1.5))) bushes.push(o); });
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
      const count = Math.max(1, Math.round(size[along] / Math.max(1.2, size.y * 1.3))), step = size[along] / count;
      for (let i = 0; i < count; i++) {
        const at = mid.clone(); at[along] = box.min[along] + step * (i + .5);
        const scale = size.clone().multiplyScalar(.56); scale[along] = step * .62; scale.y = Math.max(.35, size.y * .58);
        const key = `${at.x / 60 | 0},${at.z / 60 | 0}`; if (!areas.has(key)) areas.set(key, []); areas.get(key).push(new THREE.Matrix4().compose(at, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), (rnd() - .5) * .3), scale));
      }
      bush.removeFromParent();
    }
    const centre = new THREE.Vector3(), shade = v => new THREE.Color('#57984a').multiplyScalar(.8 + v.y * .35);
    const core = new THREE.IcosahedronGeometry(.75, 1); core.userData.solid = true;
    const pieces = [{ geo: core, colour: v => shade(v).multiplyScalar(.75), normalFrom: centre }];
    for (let i = 0; i < (lite ? 30 : 60); i++) {
      const d = new THREE.Vector3(rnd() - .5, rnd() - .5, rnd() - .5).normalize().multiplyScalar(.8 + rnd() * .2);
      const card = new THREE.PlaneGeometry(.6, .6); card.applyQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd() * 6, rnd() * 6, rnd() * 6))); card.translate(d.x, d.y, d.z);
      pieces.push({ geo: card, colour: shade, normalFrom: centre });
    }
    const shape = join(pieces);
    for (const list of areas.values()) { const mesh = new THREE.InstancedMesh(shape, bushLeaves, list.length); list.forEach((m, i) => mesh.setMatrixAt(i, m)); mesh.castShadow = true; mesh.computeBoundingSphere(); worldGroup.add(mesh); }
    // the grass painted on the ground (world.js) gets the same speckle
    worldGroup.traverse(o => { if (o.isMesh && o.geometry.type === 'PlaneGeometry' && o.geometry.parameters.width > 200 && o.material.map) {
      const canvas = o.material.map.image, ctx = canvas.getContext('2d'), img = ctx.getImageData(0, 0, canvas.width, canvas.height), d = img.data;
      for (let i = 0; i < d.length; i += 4) if (d[i + 1] > d[i] + 35 && d[i + 1] > d[i + 2] + 60) { const k = .72 + rnd() * .5; d[i] *= k; d[i + 1] *= k; d[i + 2] *= k; }
      ctx.putImageData(img, 0, 0); o.material.map.needsUpdate = true; } });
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