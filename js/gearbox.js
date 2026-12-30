/* ROAD RUMBLE — six-speed automatic for your car in the open world. Loaded after fx.js. */
const gearbox = { gear: 1, rpm: 1000, shifting: false, until: 0 };
// What the speedometer shows: low speeds read lower, so a crawling car no longer says 40; top speed reads as before.
function speedReading(car) {
  const speed = Math.abs(car.speed || 0), top = (vehicleById(car.vehicle) || vehicleById('car')).topSpeed * WORLD_SPEED;
  return Math.round(speed * 10 / WORLD_SPEED * Math.min(1, Math.sqrt(speed / top)));
}
(() => {
  const UP = [0, .24, .42, .58, .73, .87];   // share of top speed where each gear starts
  const PULL = [1.15, 1.05, 1, .9, .8, .7];   // low gears pull harder
  const plainDrive = drive;
  drive = (car, input, dt, now) => {
    const before = car.speed; plainDrive(car, input, dt, now);
    if (!worldMode || car !== state.cars.p1) return;
    const spec = vehicleById(car.vehicle) || vehicleById('car'), top = spec.topSpeed * WORLD_SPEED, share = Math.abs(car.speed) / top;
    const boosting = now < (car.boostUntil || 0), airborne = car.y > 0, g = gearbox;
    if (now >= g.until + 120 && !airborne) {   // a short rest between shifts
      if (car.speed > 0 && input.up && g.gear < 6 && share >= UP[g.gear]) {
        g.gear++; g.until = now + (boosting ? 160 : 260) * (1 - .23 * transLevel(car.vehicle.split('~')[0]));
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
      car.speed = g.shifting ? before * (1 - .12 * dt) : Math.min(Math.max(limit, before), before + (car.speed - before) * PULL[g.gear - 1] * (1 + .05 * transLevel(car.vehicle.split('~')[0])));
    }
    // lifting off: roll on and slow gently, instead of the game's hard friction
    if (!input.up && !input.down && !airborne) car.speed = Math.sign(before) * Math.max(0, Math.abs(before) * Math.pow(.78, dt) - .35 * dt);
    // braking: a firm, even slowdown (about 2 seconds from top speed); once stopped, S reverses as before
    if (input.down && !input.up && !airborne && before > .5) car.speed = Math.max(.4, before - top / 2 * dt);
    const lo = UP[g.gear - 1], hi = UP[g.gear] ?? 1, within = Math.max(0, (share - lo) / (hi - lo));
    const target = car.speed < -.3 ? 1000 + share * 4000 : g.gear === 1 ? 1000 + within * 5000 : g.gear === 6 ? Math.min(6000, 3900 + within * 1100) : 3700 + within * 2300;
    g.rpm += (Math.min(6000, target) - g.rpm) * Math.min(1, dt * (g.shifting ? 14 : 22));
  };
  const plainHud = updateWorldHud;
  updateWorldHud = car => { plainHud(car); setText(ui.speed, speedReading(car)); };
  // the camera surges a little each time the drive is cut, so you see the shift as well as hear it
  const follow = followLocalCar;
  followLocalCar = dt => {
    follow(dt); const car = state?.cars?.p1;
    if (car && worldMode && gearbox.shifting && car.speed > 1) { camera.position.x += Math.sin(car.angle) * 3.5 * dt; camera.position.z += Math.cos(car.angle) * 3.5 * dt; }
  };
})();
// A full-screen menu (or the home screen) stops the car: without this the revs stay where they were.
(() => {
  const inner = worldFrame;
  worldFrame = dt => {
    const menu = [typeof dealershipOpen, typeof arenaHubOpen, typeof repairOpen, typeof cafeOpen].some((type, i) => type === 'function' && [() => dealershipOpen(), () => arenaHubOpen(), () => repairOpen(), () => cafeOpen()][i]());
    const car = state?.cars?.p1;
    if (car && (menu || home.open)) { car.speed = 0; car.steer = 0; car.boostUntil = 0; Object.assign(gearbox, { gear: 1, rpm: 1000, shifting: false, until: 0 }); }
    inner(dt);
  };
})();