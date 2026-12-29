/* ROAD RUMBLE — dial speedometer with separate nitro and jump dials (desktop). Settings switches between this and the old one. */
let dials = true, gaugeDemo = false;   // demo: the repair shop's preview is showing
try { dials = localStorage.getItem('rr-gauge') !== 'classic'; } catch (e) { /* default */ }
const gaugeLabel = () => 'Speedometer: ' + (dials ? 'Dials' : 'Classic');
const applyGauge = () => document.documentElement.classList.toggle('dials', dials);
function toggleGauge(button) { dials = !dials; applyGauge(); button.textContent = gaugeLabel(); try { localStorage.setItem('rr-gauge', dials ? 'dials' : 'classic'); } catch (e) { /* not saved */ } }
applyGauge();
(() => {
  if (matchMedia('(pointer: coarse)').matches) return;
  document.head.insertAdjacentHTML('beforeend', `<style>#gauge{position:absolute;right:12px;bottom:12px;z-index:2;width:350px;height:260px;display:none;pointer-events:none}
html.dials .game-panel.world-mode:not(.home-open) #gauge{display:block}html.dials .game-panel.world-mode .speed-hud{display:none!important}</style>`);
  const canvas = Object.assign(document.createElement('canvas'), { id: 'gauge' }); ui.game.querySelector('.canvas-wrap').append(canvas);
  const ratio = Math.min(devicePixelRatio, 2), c = canvas.getContext('2d'); canvas.width = 350 * ratio; canvas.height = 260 * ratio;
  const rad = d => d * Math.PI / 180, at = (x, y, r, d) => [x + Math.cos(rad(d)) * r, y + Math.sin(rad(d)) * r];
  const arc = (x, y, r, from, to, colour, width, back) => { c.beginPath(); c.arc(x, y, r, rad(from), rad(to), back); c.strokeStyle = colour; c.lineWidth = width; c.stroke(); };
  const text = (s, x, y, size, colour = '#e8e8e8') => { c.fillStyle = colour; c.font = `700 ${size}px Arial`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(s, x, y); };
  const face = (x, y, r) => { c.beginPath(); c.arc(x, y, r, 0, 7); c.fillStyle = '#14110fc4'; c.fill(); arc(x, y, r - 2, 0, 360, '#0b0a09', 4); };
  const needle = (x, y, r, angle) => { c.beginPath(); c.moveTo(...at(x, y, r * .16, angle + 180)); c.lineTo(...at(x, y, r, angle)); c.strokeStyle = '#e0281e'; c.lineWidth = 4; c.lineCap = 'round'; c.stroke(); c.lineCap = 'butt'; c.beginPath(); c.arc(x, y, r * .14, 0, 7); c.fillStyle = '#060505'; c.fill(); };
  // how full an ability is, from the game's own ability buttons; null when this car does not have it
  const charge = id => { const el = document.getElementById(id); return !el || el.classList.contains('hidden') ? null : (parseFloat(el.style.getPropertyValue('--f') || '100') / 100); };
  function mini(x, y, level, fitted, label, colour, missing) {
    face(x, y, 56);
    for (let i = 0; i <= 4; i++) { const a = 150 + i * 30; c.beginPath(); c.moveTo(...at(x, y, 51, a)); c.lineTo(...at(x, y, i % 4 ? 46 : 42, a)); c.strokeStyle = '#ddd'; c.lineWidth = 2; c.stroke(); }
    text('0', ...at(x, y, 32, 150), 18); text('1', ...at(x, y, 32, 270), 18); text(label, x, y + 30, 13, fitted ? colour : '#77716a');
    needle(x, y, 46, 150 + level * 120);
    if (!fitted) text(missing, x, y + 45, 9);
  }
  let shown = 1, nos = 0, hop = 0;
  function draw() {
    requestAnimationFrame(draw);
    const real = state?.cars?.p1; if (!real || !(gaugeDemo || canvas.offsetParent)) return;
    const phase = performance.now() / 7000 % 1, car = gaugeDemo ? { vehicle: real.vehicle, speed: phase * 13, boostUntil: 0 } : real;
    const box = gaugeDemo ? { gear: 1 + Math.floor(phase * 6), rpm: 3600 + (phase * 6 % 1) * 2400 } : gearbox;
    const spec = vehicleById(car.vehicle) || vehicleById('car'), speed = Math.abs(car.speed || 0), gear = box.gear;
    shown += (1 + (box.rpm - 1000) / 5000 * 5.8 - shown) * .35;
    const left = (car.boostUntil || 0) - Date.now(), ready = gaugeDemo ? 1 : charge('wa-boost');
    nos += ((left > 0 ? Math.min(1, left / (spec.boost?.durationMs || 1800)) : ready ?? 0) - nos) * .2;
    const jump = gaugeDemo ? 1 : charge('wa-jump'); hop += ((jump ?? 0) - hop) * .2;
    c.setTransform(ratio, 0, 0, ratio, 0, 0); c.clearRect(0, 0, 350, 260);
    const X = 205, Y = 128;
    face(X, Y, 122);
    arc(X, Y, 104, 90 + 6.3 * 32, 90 + 8.4 * 32, '#8e1f1bd0', 24);
    for (let i = 0; i <= 16; i++) { const a = 90 + i * 16; c.beginPath(); c.moveTo(...at(X, Y, 116, a)); c.lineTo(...at(X, Y, i % 2 ? 110 : 105, a)); c.strokeStyle = '#ddd'; c.lineWidth = 2; c.stroke(); }
    for (let n = 0; n <= 8; n += 2) text(n, ...at(X, Y, 90, 90 + n * 32), 20, '#cfcac2');
    text('KM/H', X, Y + 40, 15, '#bdb8b0'); text(speedReading(car), X, Y + 70, 34);
    needle(X, Y, 112, 90 + shown * 32);
    c.beginPath(); c.roundRect(272, 140, 74, 58, 26); c.fillStyle = '#2a2623'; c.fill(); c.strokeStyle = '#0b0a09'; c.lineWidth = 4; c.stroke();
    text(car.speed < -.3 ? 'R' : speed < .3 ? 'N' : gear, 309, 171, 40);
    mini(58, 194, nos, ready !== null, 'NOS', '#5fd0ff', 'NO NITRO');
    mini(58, 70, hop, jump !== null, 'JUMP', '#6fe07a', 'NO JUMP');
  }
  draw();
})();