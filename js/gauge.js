/* ROAD RUMBLE — dial speedometer with separate nitro and jump dials (desktop). Settings switches between this and the old one. */
const GAUGES = { dials: 'DIALS', silver: 'SILVER', neon: 'NEON', sport: 'SPORT', classic: 'CLASSIC' };
let gaugeStyle = 'dials', gaugeDemo = false;   // demo: the repair shop's preview is showing
try { const saved = localStorage.getItem('rr-gauge'); if (GAUGES[saved]) gaugeStyle = saved; } catch (e) { /* default */ }
const applyGauge = () => document.documentElement.classList.toggle('dials', gaugeStyle !== 'classic');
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
  const face = (x, y, r, fill = '#14110fc4') => { c.beginPath(); c.arc(x, y, r, 0, 7); c.fillStyle = fill; c.fill(); arc(x, y, r - 2, 0, 360, '#0b0a09', 4); };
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
  const line = (a, b, colour, width) => { c.beginPath(); c.moveTo(...a); c.lineTo(...b); c.strokeStyle = colour; c.lineWidth = width; c.stroke(); };
  const disc = (x, y, r, fill) => { c.beginPath(); c.arc(x, y, r, 0, 7); c.fillStyle = fill; c.fill(); };
  const shine = (x, y, r, from, to) => { const g = c.createLinearGradient(x - r, y - r, x + r, y + r); g.addColorStop(0, from); g.addColorStop(1, to); return g; };
  // white dial with a chrome rim, your current speed, and a small nitro gauge
  function silver(kmh, level) {
    const X = 218, Y = 130, to = v => 90 + Math.min(248, v) / 240 * 270;
    disc(X, Y, 128, shine(X, Y, 128, '#8a8a8a', '#141414')); disc(X, Y, 121, shine(X, Y, 121, '#ffffff', '#d4d4d4'));
    for (let v = 0; v <= 240; v += 5) line(at(X, Y, 118, to(v)), at(X, Y, v % 20 ? 111 : 103, to(v)), '#222', v % 20 ? 1 : 3);
    for (let v = 0; v <= 240; v += 20) text(v, ...at(X, Y, 87, to(v)), 13, '#1c1c1c');
    disc(X, Y, 68, shine(X, Y, 68, '#8f8f8f', '#f2f2f2'));
    text(kmh + ' KM/H', X, Y - 30, 15, '#111');
    const x = X + 30, y = Y + 74;
    arc(x, y, 34, 180, 315, '#333', 2);
    [['0', 180], ['1/2', 247], ['1', 315]].forEach(([s, a]) => text(s, ...at(x, y, 43, a), 11, '#111'));
    line([x, y], at(x, y, 33, 180 + level * 135), '#444', 3); disc(x, y, 5, '#666'); text('NOS', x + 14, y + 12, 9, '#333');
    needle(X, Y, 108, to(kmh)); disc(X, Y, 19, shine(X, Y, 19, '#ffffff', '#777'));
  }
  // red arc dial with a digital readout; the green ring is jump and the blue ring is nitro
  function neon(kmh, level, hop) {
    const X = 218, Y = 130, to = v => 145 + Math.min(258, v);
    disc(X, Y, 129, '#000');
    arc(X, Y, 123, -90, -90 + 359.9 * hop, shine(X, Y, 123, '#9dffb0', '#7dff00'), 9);
    arc(X, Y, 110, -90, -90 + 359.9 * level, shine(X, Y, 110, '#0a2bff', '#00d0ff'), 6);
    const glow = c.createRadialGradient(X, Y, 60, X, Y, 102); glow.addColorStop(0, '#ff303000'); glow.addColorStop(1, '#ff3c46d0');
    c.beginPath(); c.arc(X, Y, 102, rad(145), rad(395)); c.arc(X, Y, 62, rad(395), rad(145), true); c.fillStyle = glow; c.fill();
    for (let v = 0; v <= 250; v += 10) line(at(X, Y, 98, to(v)), at(X, Y, v % 20 === 10 ? 86 : 91, to(v)), '#fff', 2);
    for (let v = 10; v <= 250; v += 40) text(v, ...at(X, Y, 73, to(v)), 13, '#fff');
    text('km/h', X, Y - 30, 13, '#fff'); needle(X, Y, 96, to(kmh)); disc(X, Y, 9, '#fff');
    c.font = '700 40px "Courier New", monospace'; c.fillStyle = '#fff'; c.textAlign = 'center'; c.fillText(String(kmh).padStart(3, '0'), X, Y + 65);
  }
  // yellow scale, gear badge and distance driven; a small rev counter with a segmented nitro bar; the bottom arc is jump
  let metres = 0, seen = 0;
  function sport(kmh, level, hop, rpm, gear) {
    const x = 88, y = 184;
    disc(x, y, 62, '#232325'); arc(x, y, 60, 0, 360, '#d9a93a', 1);
    arc(x, y, 52, 60 + 9 * 21, 60 + 10 * 21, '#ff1e63', 4);
    for (let n = 0; n <= 10; n++) { const a = 60 + n * 21; line(at(x, y, 55, a), at(x, y, 49, a), '#f2e65a', 2); text(n, ...at(x, y, 39, a), 11, '#fff'); }
    needle(x, y, 36, 60 + Math.max(0, Math.min(10, rpm)) * 21);
    for (let i = 0; i < 10; i++) arc(x, y, 72, 132 + i * 10, 140 + i * 10, i < Math.round(level * 10) ? '#2fe04a' : '#55565a', 4 + i);
    c.fillStyle = '#2fe04a'; c.beginPath(); c.roundRect(14, 228, 13, 24, 4); c.fill(); c.fillRect(17, 222, 7, 6); text('N', 20.5, 240, 10, '#111');
    const X = 232, Y = 124, to = v => 135 + Math.min(232, v) / 220 * 250;
    disc(X, Y, 114, '#262628'); arc(X, Y, 112, 0, 360, '#d9a93a', 1);
    arc(X, Y, 62, 135, to(kmh), '#8a3b2a', 13); arc(X, Y, 103, to(195), to(220), '#ff1e63', 6);
    for (let v = 0; v <= 220; v += 10) line(at(X, Y, 100, to(v)), at(X, Y, v % 20 ? 95 : 90, to(v)), '#f2e65a', v % 20 ? 1 : 3);
    for (let v = 0; v <= 220; v += 20) text(v, ...at(X, Y, 77, to(v)), 12, '#fff');
    c.beginPath(); c.moveTo(...at(X, Y, 34, to(kmh))); c.lineTo(...at(X, Y, 92, to(kmh))); c.strokeStyle = '#ff1e63'; c.lineWidth = 3; c.stroke();
    arc(X, Y, 33, 0, 360, '#d9a93a', 1); text(kmh, X, Y - 6, 26, '#fff'); text('km/h', X, Y + 15, 11, '#ddd');
    disc(X + 27, Y + 28, 13, '#fff'); text(gear, X + 27, Y + 29, 17, '#ff1e63');
    arc(X, Y, 100, 112, 68, '#55565a', 4, true); arc(X, Y, 100, 112, 112 - 44 * hop, '#2fe04a', 4, true);
    text((metres / 1000).toFixed(1) + ' km', X, Y + 84, 11, '#fff'); text('JUMP', X, Y + 108, 8, '#8fe89c');
  }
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
    const kmh = speedReading(car);
    if (gaugeStyle === 'silver') return silver(kmh, nos);
    if (gaugeStyle === 'neon') return neon(kmh, ready === null ? 0 : nos, jump === null ? 0 : hop);
    const tick = performance.now(); if (!gaugeDemo) metres += speed * Math.min(.1, (tick - seen) / 1000); seen = tick;
    if (gaugeStyle === 'sport') return sport(kmh, ready === null ? 0 : nos, jump === null ? 0 : hop, shown, car.speed < -.3 ? 'R' : speed < .3 ? 'N' : gear);
    const X = 205, Y = 128;
    mini(58, 194, nos, ready !== null, 'NOS', '#5fd0ff', 'NO NITRO');
    mini(58, 70, hop, jump !== null, 'JUMP', '#6fe07a', 'NO JUMP');
    face(X, Y, 122, '#1b1816');   // solid, so the small dials tuck in behind it
    arc(X, Y, 104, 90 + 6.3 * 32, 90 + 8.4 * 32, '#8e1f1bd0', 24);
    for (let i = 0; i <= 16; i++) { const a = 90 + i * 16; c.beginPath(); c.moveTo(...at(X, Y, 116, a)); c.lineTo(...at(X, Y, i % 2 ? 110 : 105, a)); c.strokeStyle = '#ddd'; c.lineWidth = 2; c.stroke(); }
    for (let n = 0; n <= 8; n += 2) text(n, ...at(X, Y, 90, 90 + n * 32), 20, '#cfcac2');
    text('KM/H', X, Y + 40, 15, '#bdb8b0'); text(speedReading(car), X, Y + 70, 34);
    needle(X, Y, 112, 90 + shown * 32);
    c.beginPath(); c.roundRect(272, 140, 74, 58, 26); c.fillStyle = '#2a2623'; c.fill(); c.strokeStyle = '#0b0a09'; c.lineWidth = 4; c.stroke();
    text(car.speed < -.3 ? 'R' : speed < .3 ? 'N' : gear, 309, 171, 40);
  }
  draw();
})();