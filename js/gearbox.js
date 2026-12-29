/* ROAD RUMBLE — six-speed automatic for your car in the open world. Loaded after fx.js. */
const gearbox = { gear: 1, rpm: 1000, shifting: false, until: 0 };
(() => {
  const UP = [0, .24, .42, .58, .73, .87];   // share of top speed where each gear starts
  const PULL = [1.7, 1.4, 1.2, 1.05, .95, .85];   // low gears pull harder
  const plainDrive = drive;
  drive = (car, input, dt, now) => {
    const before = car.speed; plainDrive(car, input, dt, now);
    if (!worldMode || car !== state.cars.p1) return;
    const spec = vehicleById(car.vehicle) || vehicleById('car'), top = spec.topSpeed * WORLD_SPEED, share = Math.abs(car.speed) / top;
    const boosting = now < (car.boostUntil || 0), airborne = car.y > 0, g = gearbox;
    if (now >= g.until + 120 && !airborne) {   // a short rest between shifts
      if (car.speed > 0 && input.up && g.gear < 6 && share >= UP[g.gear]) {
        g.gear++; g.until = now + (boosting ? 160 : 260);
        if (snd.ctx) { blip(130, .14, { to: 60, volume: .35, bus: 'car' }); blip(1400, .07, { noisy: true, volume: .25, bus: 'car' }); }   // the clunk and bark
        if (g.gear > 2) exhaustFlame(60);
      } else if (g.gear > 1 && (car.speed <= .3 || share < UP[g.gear - 1] - .05)) {
        g.gear--; g.until = now + 140; g.rpm = Math.min(6000, g.rpm + 900);   // rev-matching blip on the way down
      }
    }
    g.shifting = now < g.until;
    // no drive while the clutch is in; otherwise the gear decides how hard the car pulls
    if (input.up && !input.down && !airborne && before >= 0 && car.speed > before) {
      const limit = top * (boosting ? spec.boost?.speedMultiplier || 1.6 : 1);
      car.speed = g.shifting ? before * (1 - .12 * dt) : Math.min(Math.max(limit, before), before + (car.speed - before) * PULL[g.gear - 1]);
    }
    const lo = UP[g.gear - 1], hi = UP[g.gear] ?? 1, within = Math.max(0, (share - lo) / (hi - lo));
    const target = car.speed < -.3 ? 1000 + share * 4000 : g.gear === 1 ? 1000 + within * 5000 : g.gear === 6 ? Math.min(6000, 3900 + within * 1100) : 3700 + within * 2300;
    g.rpm += (Math.min(6000, target) - g.rpm) * Math.min(1, dt * (g.shifting ? 14 : 22));
  };
  // the camera surges a little each time the drive is cut, so you see the shift as well as hear it
  const follow = followLocalCar;
  followLocalCar = dt => {
    follow(dt); const car = state?.cars?.p1;
    if (car && worldMode && gearbox.shifting && car.speed > 1) { camera.position.x += Math.sin(car.angle) * 3.5 * dt; camera.position.z += Math.cos(car.angle) * 3.5 * dt; }
  };
})();
