/* ROAD RUMBLE — raised concrete sidewalks and kerbs along every road, with drains, manholes, weeds and bollards. Loaded after graphics.js. */
(() => {
  const STEP = 2.4, WIDE = 2.6, HIGH = .15;
  let seed = 41; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const paint = draw => { const c = document.createElement('canvas'); c.width = c.height = 128; draw(c.getContext('2d')); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
  const concrete = paint(g => { g.fillStyle = '#d8d6d0'; g.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 14; i++) { g.fillStyle = i % 2 ? '#ffffff1c' : '#4a453c16'; g.beginPath(); g.arc(rnd() * 128, rnd() * 128, 6 + rnd() * 22, 0, 7); g.fill(); }   // light and dark patches
    for (let i = 0; i < 1500; i++) { g.fillStyle = rnd() < .5 ? '#0000001e' : '#ffffff48'; g.fillRect(rnd() * 128, rnd() * 128, 1.5, 1.5); }
    g.strokeStyle = '#5b554a38'; g.lineWidth = 7; g.strokeRect(0, 0, 128, 128);   // worn edges
    g.strokeStyle = '#4440'; g.strokeStyle = '#4a453c55'; g.lineWidth = 1; g.beginPath(); g.moveTo(8, 30); g.lineTo(40, 44); g.lineTo(52, 70); g.stroke(); });
  const grate = paint(g => { g.fillStyle = '#5d6166'; g.fillRect(0, 0, 128, 128); g.fillStyle = '#121315'; for (let x = 12; x < 116; x += 18) g.fillRect(x, 14, 9, 100); });
  const cover = paint(g => { g.fillStyle = '#8b8a85'; g.beginPath(); g.arc(64, 64, 63, 0, 7); g.fill(); g.strokeStyle = '#4d4c48'; g.lineWidth = 5; for (const r of [58, 36]) { g.beginPath(); g.arc(64, 64, r, 0, 7); g.stroke(); } g.fillStyle = '#4d4c48'; g.fillRect(40, 60, 48, 8); });
  const solid = extra => new THREE.MeshStandardMaterial({ roughness: .95, ...extra });
  const flat = map => solid({ map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  // a box standing on the ground; `low` lowers one end to make a ramp, `bevel` rounds off the road-side top edge
  function block(w, h, d, low = 0, bevel = 0) {
    const g = new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) if (p.getY(i) > h - .001) p.setY(i, low && Math.sign(p.getX(i)) === low ? .03 : bevel && p.getZ(i) < 0 ? h - bevel : h);
    g.computeVertexNormals(); return g;
  }
  function weeds() {
    const pos = [];
    for (let i = 0; i < 7; i++) { const x = (rnd() - .5) * .5, z = (rnd() - .5) * .25; pos.push(x - .03, 0, z, x + .03, 0, z, x + (rnd() - .5) * .16, .1 + rnd() * .14, z); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return g;
  }
  function build() {
    const lists = {}, add = (name, matrix, shade = 1) => (lists[name] ||= []).push({ matrix, shade });
    const kinds = {
      slab: [block(STEP - .06, HIGH, WIDE), solid({ map: concrete })], up: [block(STEP - .06, HIGH, WIDE, 1), solid({ map: concrete })], down: [block(STEP - .06, HIGH, WIDE, -1), solid({ map: concrete })],
      apron: [block(STEP - .06, .03, WIDE), solid({ map: concrete, color: '#a9a8a4' })], base: [block(STEP, .02, WIDE + .3), solid({ color: '#4c4a45' })],
      curb: [block(STEP - .04, HIGH + .05, .3, 0, .08), solid({ map: concrete, color: '#f1eee6' })], curbUp: [block(STEP - .04, HIGH + .05, .3, 1, .08), solid({ color: '#dedbd2' })], curbDown: [block(STEP - .04, HIGH + .05, .3, -1, .08), solid({ color: '#dedbd2' })],
      border: [block(STEP - .1, .02, .3), solid({ color: '#8d6f62' })], shade: [new THREE.PlaneGeometry(STEP, .45).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: .26, depthWrite: false })],
      drain: [new THREE.PlaneGeometry(1.3, .6).rotateX(-Math.PI / 2), flat(grate)], manhole: [new THREE.PlaneGeometry(1.2, 1.2).rotateX(-Math.PI / 2), flat(cover)],
      inlet: [new THREE.BoxGeometry(1.1, .09, .06), solid({ color: '#111214' })], weed: [weeds(), solid({ color: '#5f8f3c', side: THREE.DoubleSide })], bollard: [new THREE.CylinderGeometry(.13, .17, .9, 10).translate(0, .45, 0), solid({ color: '#3d434a', metalness: .6, roughness: .4 })],
      band: [new THREE.CylinderGeometry(.145, .145, .12, 10).translate(0, .76, 0), solid({ color: '#f2c230' })] };
    const roads = WORLD.roads, onRoad = (x, z) => roads.some(r => x > r.x + .02 && x < r.x + r.w - .02 && z > r.z + .02 && z < r.z + r.d - .02), placed = [];
    const m = new THREE.Matrix4(), up = new THREE.Vector3(0, 1, 0);
    for (const r of roads) {
      const along = r.w > r.d, length = along ? r.w : r.d;
      for (const side of [-1, 1]) {
        const ox = along ? 0 : side, oz = along ? side : 0, yaw = Math.atan2(ox, oz), q = new THREE.Quaternion().setFromAxisAngle(up, yaw), ax = Math.cos(yaw), az = -Math.sin(yaw);
        const edge = along ? (side < 0 ? r.z : r.z + r.d) : (side < 0 ? r.x : r.x + r.w);
        let n = 0;
        for (let p = STEP / 2; p < length; p += STEP, n++) {
          const bx = along ? r.x + p : edge, bz = along ? edge : r.z + p;
          const spot = (a, out, y) => new THREE.Vector3(bx + ax * a + ox * out, y, bz + az * a + oz * out);
          const put = (name, a, out, y, shade) => add(name, m.compose(spot(a, out, y), q, new THREE.Vector3(1, 1, 1)).clone(), shade);
          const tests = [[-1.1, .05], [1.1, .05], [-1.1, WIDE], [1.1, WIDE], [0, WIDE / 2]].map(([a, o]) => spot(a, o, 0));
          if (tests.some(t => onRoad(t.x, t.z) || t.x < 0 || t.z < 0 || t.x > WORLD.width || t.z > WORLD.depth || placed.some(b => Math.abs(t.x - b.x) < b.w && Math.abs(t.z - b.z) < b.d))) continue;
          const mid = spot(0, WIDE / 2, 0); placed.push({ x: mid.x, z: mid.z, w: along ? STEP / 2 : WIDE / 2, d: along ? WIDE / 2 : STEP / 2 });
          const door = a => { const t = spot(a, .5, 0); return atEntrance(t.x, t.z); };
          const tone = .78 + rnd() * .3;
          put('base', 0, WIDE / 2, .001);
          if (door(0)) { put('apron', 0, WIDE / 2, .003, tone); continue; }
          const ramp = door(STEP) ? 1 : door(-STEP) ? -1 : 0, suffix = ramp > 0 ? 'Up' : ramp < 0 ? 'Down' : '';
          put(ramp > 0 ? 'up' : ramp < 0 ? 'down' : 'slab', 0, WIDE / 2 + .1, .004 + rnd() * .003, tone);
          put('curb' + suffix, 0, .15, .004, .9 + rnd() * .15);
          put('shade', 0, -.22, .018);
          if (!ramp) put('border', 0, WIDE - .1, HIGH - .005, .85 + rnd() * .3);
          else { const post = spot(-ramp * .9, .65, 0); put('bollard', -ramp * .9, .65, HIGH); put('band', -ramp * .9, .65, HIGH); WORLD_OBSTACLES.push({ x0: post.x - .2, x1: post.x + .2, z0: post.z - .2, z1: post.z + .2, kind: 'curb' }); }
          if (n % 11 === 4) { put('drain', 0, -.4, .022); put('inlet', 0, -.02, .09); }
          if (n % 17 === 8) put('manhole', 0, 1.5, HIGH + .012);
          if (rnd() < .14) put('weed', STEP / 2, .4 + rnd() * 1.9, HIGH - .01, .7 + rnd() * .6);
          if (rnd() < .07) put('weed', rnd() - .5, -.05, .01, .7 + rnd() * .5);
        }
      }
    }
    const tint = new THREE.Color();
    for (const [name, list] of Object.entries(lists)) {
      const mesh = new THREE.InstancedMesh(...kinds[name], list.length);
      list.forEach(({ matrix, shade }, i) => { mesh.setMatrixAt(i, matrix); mesh.setColorAt(i, tint.setScalar(shade)); });
      mesh.receiveShadow = true; mesh.castShadow = name === 'bollard'; mesh.computeBoundingSphere(); worldGroup.add(mesh);
    }
  }
  let done = false; const inner = worldFrame;
  worldFrame = dt => { inner(dt); if (!done && worldBuilt) { done = true; build(); } };
})();
