/* ROAD RUMBLE — steering for your car in the open world: smoothed wheel, less lock at speed, real wheelbase. Loaded before gearbox.js. */
(() => {
  const LOCK = .65, WHEELBASE = 1.9;   // full lock when crawling (radians); axle to axle (game units)
  const rawDrive = drive;
  drive = (car, input, dt, now) => {
    const angle = car.angle, was = car.steer || 0; rawDrive(car, input, dt, now);
    if (!worldMode || car !== state.cars.p1) return;
    const moved = car.angle, speed = car.speed, pace = Math.abs(speed), spec = vehicleById(car.vehicle) || vehicleById('car');
    // the wheel eases towards the key, and comes back to centre (or swaps sides) faster than it winds on
    const want = input.left ? 1 : input.right ? -1 : 0, rate = want === 0 || want * was < 0 ? 11 : 5;
    car.steer = was + (want - was) * (1 - Math.exp(-rate * dt));
    const wheel = car.steer * LOCK / (1 + pace / 14);   // less lock the faster you go
    const limit = spec.turnRate * (1 - .35 * Math.min(1, pace / (spec.topSpeed * WORLD_SPEED)));   // never a snap turn
    const yaw = Math.max(-limit, Math.min(limit, speed * Math.tan(wheel) / WHEELBASE)) * (car.y > 0 ? .6 : 1);
    car.angle = angle + yaw * dt;
    car.x += (Math.sin(car.angle) - Math.sin(moved)) * speed * dt; car.z += (Math.cos(car.angle) - Math.cos(moved)) * speed * dt;
    if (carModels.p1) carModels.p1.userData.wheelAngle = wheel;   // glbcar.js turns the front wheels by exactly this
  };
})();
