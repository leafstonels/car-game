/* ROAD RUMBLE — desktop nitro and backfire particles (GPU). Loaded after graphics.js. */
(() => {
  if (matchMedia('(pointer: coarse)').matches) return;   // phones keep the simple flames for now
  const clock = { value: 0 }, start = performance.now(), rand = (a, b) => a + Math.random() * (b - a);
  const vertexShader = `attribute vec3 from, vel, stretch; attribute vec4 info; uniform float clock; varying vec2 p; varying float t, kind, seed;
    void main() {
      float age = clock - info.x; t = age / info.y; kind = info.w; seed = fract(info.x * 91.7 + from.x); p = position.xy * 2.0;
      if (t < 0.0 || t > 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
      vec3 at = from + vel * age;
      if (kind == 4.0) at.y -= 7.0 * age * age;
      if (kind == 6.0) at.y += age * 1.2;
      vec4 mv = viewMatrix * vec4(at, 1.0);
      vec2 way = (viewMatrix * vec4(stretch, 0.0)).xy; float len = length(way); way = len > 0.01 ? way / len : vec2(0.0, 1.0);
      float size = info.z * (kind == 6.0 ? 1.0 + t * 2.5 : kind == 1.0 ? 1.0 + t : 1.0 - t * 0.5);
      mv.xy += (way * position.y * (1.0 + len * 0.09) + vec2(way.y, -way.x) * position.x) * size;
      gl_Position = projectionMatrix * mv;
    }`;
  const fragmentShader = `uniform float clock; varying vec2 p; varying float t, kind, seed;
    float hash(vec2 v) { return fract(sin(dot(v, vec2(12.9898, 78.233))) * 43758.5453); }
    float noise(vec2 v) { vec2 i = floor(v), f = fract(v); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
    void main() {
      float ragged = kind == 5.0 ? 0.0 : (noise(p * 2.5 + seed * 40.0 + clock * 9.0) - 0.5) * 0.8;
      float r = length(p) + ragged, a = smoothstep(1.0, 0.15, r) * (1.0 - t);
      vec3 c;
      if (kind == 0.0) c = mix(vec3(0.95, 0.98, 1.0), vec3(0.1, 0.35, 1.0), clamp(t * 1.4 + r * 0.5, 0.0, 1.0));
      else if (kind == 1.0) { c = vec3(0.1, 0.85, 1.0); a *= 0.55; }
      else if (kind == 2.0) c = mix(vec3(1.0, 0.95, 0.45), vec3(1.0, 0.3, 0.02), clamp(t + r * 0.7, 0.0, 1.0));
      else if (kind == 3.0) c = vec3(0.2, 0.45, 1.0);
      else if (kind == 4.0) c = vec3(1.0, 0.75, 0.25);
      else if (kind == 5.0) { c = seed > 2.0 ? vec3(1.0) : vec3(0.2, 0.55, 1.0); a *= a * 0.35; }
      else { c = vec3(0.35); a *= 0.3; }
      if (kind == 0.0 || kind == 2.0) a *= 0.6;
      if (a < 0.01) discard;
      gl_FragColor = vec4(c, a);
    }`;
  function batch(count, blending) {
    const geo = new THREE.InstancedBufferGeometry().copy(new THREE.PlaneGeometry(1, 1)); geo.instanceCount = count;
    const data = {}; for (const [name, n] of [['from', 3], ['vel', 3], ['stretch', 3], ['info', 4]]) { data[name] = new THREE.InstancedBufferAttribute(new Float32Array(count * n), n).setUsage(THREE.DynamicDrawUsage); geo.setAttribute(name, data[name]); }
    for (let i = 0; i < count; i++) data.info.setXYZW(i, -100, 1, 0, 0);
    const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms: { clock }, vertexShader, fragmentShader, transparent: true, depthWrite: false, blending }));
    mesh.frustumCulled = false; scene.add(mesh);
    let next = 0;
    return (from, vel, stretch, life, size, kind) => { const i = next++ % count;
      data.from.setXYZ(i, ...from); data.vel.setXYZ(i, ...vel); data.stretch.setXYZ(i, ...stretch); data.info.setXYZW(i, clock.value, life, size, kind);
      for (const a of Object.values(data)) a.needsUpdate = true; };
  }
  const fire = batch(2400, THREE.AdditiveBlending), smoke = batch(300, THREE.NormalBlending);
  // one particle out of an exhaust pipe: `jet` shoots backwards, `keep` is how much of the car's own speed it carries
  function spit(model, v, side, kind, { jet, life, size, keep = 1, spread = .5, to = fire }) {
    const at = model.userData.at, a = model.rotation.y, sin = Math.sin(a), cos = Math.cos(a), x = side * at.side * .55, z = at.rear - .15, m = model.position;
    const push = [-sin * jet + rand(-spread, spread), rand(-spread, spread) * .5, -cos * jet + rand(-spread, spread)];
    to([m.x + cos * x + sin * z, m.y + .55, m.z - sin * x + cos * z], [push[0] + v[0] * keep, push[1], push[2] + v[1] * keep], push, life, size, kind);
  }
  const speeds = new WeakMap(); let flash = 0, pops = 0;
  function velocity(model, dt) {
    const p = model.position, last = speeds.get(model) || { x: p.x, z: p.z, power: 0 }; speeds.set(model, last);
    let vx = (p.x - last.x) / dt, vz = (p.z - last.z) / dt; if (Math.hypot(vx, vz) > 80) vx = vz = 0;
    last.x = p.x; last.z = p.z; last.v = [vx, vz]; return last;
  }
  function nitro(model, on, dt) {
    if (!model.userData.at) return 0;
    const s = velocity(model, dt), many = rate => Math.floor(rate * dt + Math.random());
    if (model.userData.flame) model.userData.flame.material.visible = false;   // replaces the old orange cone
    const was = s.power; s.power = on ? Math.min(1, was + dt * 7) : Math.max(0, was - dt * 9);
    const k = s.power * rand(.75, 1.15); if (!k) return 0;
    for (const side of [-1, 1]) {
      if (on && !was) backfire(model, s.v, side);   // ignition bang
      for (let i = many(120 * k); i--;) spit(model, s.v, side, 0, { jet: rand(7, 12) * k, life: rand(.09, .17), size: .65 * k });
      for (let i = many(60 * k); i--;) spit(model, s.v, side, 1, { jet: rand(3, 7), life: rand(.18, .4), size: .24, keep: .55, spread: 1.6 });
      for (let i = many(25 * k); i--;) spit(model, s.v, side, 5, { jet: 1.5, life: .08, size: 1.7 * k, spread: .1 });
    }
    return k;
  }
  function backfire(model, v, side) {
    for (let i = 0; i < 4; i++) spit(model, v, side, 3, { jet: rand(2, 4), life: rand(.05, .09), size: .36 });
    for (let i = 0; i < 16; i++) spit(model, v, side, 2, { jet: rand(3, 11), life: rand(.06, .16), size: rand(.5, 1), spread: 1.4 });
    for (let i = 0; i < 9; i++) spit(model, v, side, 4, { jet: rand(5, 11), life: rand(.2, .45), size: .09, keep: .6, spread: 3.5 });
    for (let i = 0; i < 3; i++) spit(model, v, side, 6, { jet: rand(1, 3), life: rand(.5, .9), size: rand(.35, .6), keep: .25, spread: .8, to: smoke });
  }
  // sound.js calls this once for every exhaust pop, at random moments after you lift off
  exhaustFlame = (delayMs = 0) => setTimeout(() => { if (worldMode && !home.open) pops++; }, delayMs);
  const plain = worldFrame;
  worldFrame = dt => {
    clock.value = (performance.now() - start) / 1000;
    const model = carModels.p1, car = state?.cars?.p1;
    let boost = 0;
    if (model && car && !home.open && dt > 0) {
      boost = nitro(model, Date.now() < (car.boostUntil || 0), dt);
      for (; pops > 0; pops--) if (model.userData.at) { backfire(model, speeds.get(model)?.v || [0, 0], Math.random() < .5 ? -1 : 1); flash = 1; }
      for (const o of net.others.values()) nitro(o.model, o.data.s > (vehicleById(o.data.v) || vehicleById('car')).topSpeed * WORLD_SPEED * 1.15, dt);
      flash = Math.max(0, flash - dt * 9);
      flameLight.color.set(flash > boost * .4 ? '#ff8a2a' : '#3fa8ff'); flameLight.intensity = Math.max(flash * 40, boost * rand(18, 28));
      const at = model.userData.at;
      if (at) {
        const sin = Math.sin(model.rotation.y), cos = Math.cos(model.rotation.y), back = at.rear - 1.1;
        const spot = new THREE.Vector3(model.position.x + sin * back, model.position.y + .7, model.position.z + cos * back);
        flameLight.position.copy(spot); spot.project(camera);
        Object.assign(heatSpot, { x: spot.x / 2 + .5, y: spot.y / 2 + .5, k: spot.z < 1 ? Math.max(boost, flash) : 0 });
      }
    } else { heatSpot.k = 0; pops = 0; flameLight.intensity = 0; }
    plain(dt);
  };
})();