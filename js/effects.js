/* ROAD RUMBLE — speed blur and exhaust flames. Loaded last. */
// Flames out of the back of your car, in time with an exhaust pop (sound.js calls this).
const flameMats = [['#ff7a18', THREE.NormalBlending], ['#fff1a8', THREE.AdditiveBlending]]
  .map(([color, blending]) => new THREE.SpriteMaterial({ map: soft, color, blending, transparent: true, depthWrite: false }));
function exhaustFlame(delayMs = 0) {
  setTimeout(() => {
    const model = carModels.p1, at = model?.userData.at; if (!at || !worldMode || home.open) return;
    const size = .9 + Math.random() * .7, flames = [];
    for (const side of [-1, 1]) flameMats.forEach((mat, i) => {
      const s = new THREE.Sprite(mat); s.scale.setScalar(size * (i ? .55 : 1)); s.position.set(side * at.side * .55, .5, at.rear - (i ? .2 : .45)); model.add(s); flames.push(s);
    });
    setTimeout(() => model.remove(...flames), 80);
  }, delayMs);
}
// Speed blur: the finished picture is smeared outwards from around your car, more the faster you go. Off on phones.
(() => {
  if (matchMedia('(pointer: coarse)').matches) return;
  const material = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { picture: { value: null }, amount: { value: 0 } },
    vertexShader: 'varying vec2 at; void main() { at = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `uniform sampler2D picture; uniform float amount; varying vec2 at;
      void main() {
        vec2 away = at - vec2(0.5, 0.42);
        float edge = smoothstep(0.16, 0.6, length(away * vec2(1.0, 1.25)));   // the middle, where your car is, stays sharp
        vec4 sum = vec4(0.0);
        for (int i = 0; i < 10; i++) sum += texture2D(picture, at - away * (float(i) / 9.0) * 0.09 * amount * edge);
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
    const pace = Math.abs(car.speed || 0) / (vehicleById(car.vehicle) || vehicleById('car')).topSpeed;
    amount += (Math.max(0, Math.min(1, (pace - .5) * 1.1)) - amount) * Math.min(1, dt * 4);
    if (amount < .03) return;
    renderer.getDrawingBufferSize(size);
    if (!picture || picture.image.width !== size.x || picture.image.height !== size.y) {
      picture?.dispose(); picture = new THREE.FramebufferTexture(size.x, size.y); picture.minFilter = picture.magFilter = THREE.LinearFilter; material.uniforms.picture.value = picture;
    }
    renderer.copyFramebufferToTexture(corner, picture); material.uniforms.amount.value = amount;
    const clear = renderer.autoClear; renderer.autoClear = false; renderer.render(flat, lens); renderer.autoClear = clear;
  };
})();
