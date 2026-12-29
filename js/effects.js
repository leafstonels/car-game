/* ROAD RUMBLE — speed blur and exhaust flames. Loaded last. */
// Flames out of the back of your car, in time with an exhaust pop (sound.js calls this).
const flameShape = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), fade = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [stop, colour] of [[0, '#fffff0'], [.22, '#ffe45c'], [.5, '#ff7a18'], [.75, '#ff3b0099'], [1, '#ff200000']]) fade.addColorStop(stop, colour);
  g.fillStyle = fade; g.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c); })();
flameShape.colorSpace = THREE.SRGBColorSpace;
const flameMat = new THREE.SpriteMaterial({ map: flameShape, transparent: true, depthWrite: false });
// Bloom: light that adds on top of the picture (a white-hot core and a wide halo), and a real flash on the car and road.
const bloom = (color, opacity) => new THREE.SpriteMaterial({ map: soft, color, opacity, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
const coreMat = bloom('#fff3c4', 1), haloMat = bloom('#ff6a14', .6);
const flameLight = new THREE.PointLight('#ff7a1e', 0, 11, 2); scene.add(flameLight);   // added once: changing the number of lights would stall the graphics
let flameUntil = 0;
function exhaustFlame(delayMs = 0) {
  setTimeout(() => {
    const model = carModels.p1, at = model?.userData.at; if (!at || !worldMode || home.open) return;
    const size = 1.1 + Math.random() * .7;
    const flames = [-1, 1].flatMap(side => [[haloMat, 2.5], [flameMat, 1], [coreMat, .5]].map(([mat, scale]) => {
      const s = new THREE.Sprite(mat); s.scale.set(size * scale, size * scale * .75, 1); s.position.set(side * at.side * .55, .6, at.rear - .55); return s;
    }));
    const sin = Math.sin(model.rotation.y), cos = Math.cos(model.rotation.y), z = at.rear - .9;
    flameLight.position.set(model.position.x + sin * z, model.position.y + .8, model.position.z + cos * z); flameLight.intensity = 26; flameUntil = performance.now() + 120;
    const burst = new THREE.Group(); burst.add(...flames); model.add(burst);   // in a group: the game hides loose sprites on your car (your name tag)
    setTimeout(() => { model.remove(burst); if (performance.now() >= flameUntil) flameLight.intensity = 0; }, 130);
  }, delayMs);
}
const heatSpot = { x: .5, y: .3, k: 0 };   // where the hot air shimmers on screen (set by fx.js)
// Speed blur: the finished picture is smeared outwards from around your car, more the faster you go. Off on phones.
(() => {
  if (matchMedia('(pointer: coarse)').matches) return;
  const material = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { picture: { value: null }, amount: { value: 0 }, heat: { value: new THREE.Vector3() }, time: { value: 0 } },
    vertexShader: 'varying vec2 at; void main() { at = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `uniform sampler2D picture; uniform float amount, time; uniform vec3 heat; varying vec2 at;
      void main() {
        float hot = heat.z * smoothstep(0.13, 0.0, length((at - heat.xy) * vec2(1.0, 1.4)));
        vec2 uv = at + vec2(sin(at.y * 190.0 - time * 31.0), cos(at.x * 160.0 - time * 27.0)) * 0.0035 * hot;
        vec2 away = at - vec2(0.5, 0.42);
        float edge = smoothstep(0.16, 0.6, length(away * vec2(1.0, 1.25)));   // the middle, where your car is, stays sharp
        vec4 sum = vec4(0.0);
        for (int i = 0; i < 10; i++) sum += texture2D(picture, uv - away * (float(i) / 9.0) * 0.09 * amount * edge);
        gl_FragColor = sum / 10.0;
      }` });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material), flat = new THREE.Scene(), lens = new THREE.Camera(), size = new THREE.Vector2(), corner = new THREE.Vector2();
  quad.frustumCulled = false; flat.add(quad);
  let picture = null, amount = 0;
  const sharpFrame = worldFrame;
  worldFrame = dt => {
    const before = renderer.info.render.frame; sharpFrame(dt);
    const car = state?.cars?.p1;
    if (!car || home.open || renderer.info.render.frame === before) return;   // nothing new was drawn
    const pace = Math.abs(car.speed || 0) / ((vehicleById(car.vehicle) || vehicleById('car')).topSpeed * WORLD_SPEED);
    amount += (Math.max(0, Math.min(1, (pace - .5) * 1.1)) - amount) * Math.min(1, dt * 4);
    const strength = amount * motionBlur / 60;   // the slider in Settings; 60 is the normal look
    if (strength < .03 && heatSpot.k < .03) return;
    material.uniforms.heat.value.set(heatSpot.x, heatSpot.y, heatSpot.k); material.uniforms.time.value = performance.now() / 1000 % 1000;
    renderer.getDrawingBufferSize(size);
    if (!picture || picture.image.width !== size.x || picture.image.height !== size.y) {
      picture?.dispose(); picture = new THREE.FramebufferTexture(size.x, size.y); picture.minFilter = picture.magFilter = THREE.LinearFilter; material.uniforms.picture.value = picture;
    }
    renderer.copyFramebufferToTexture(corner, picture); material.uniforms.amount.value = strength;
    const clear = renderer.autoClear; renderer.autoClear = false; renderer.render(flat, lens); renderer.autoClear = clear;
  };
})();