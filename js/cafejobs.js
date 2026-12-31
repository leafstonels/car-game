/* ROAD RUMBLE — reworked cafe deliveries: kerbside customers, a start on the road, new waypoints, harder jobs, home-page styling. Loaded last. */
(() => {
  // harder: less time on Normal and Hard, more pay on Hard, and Hard cargo spills when you crash
  Object.assign(CAFE_LEVELS[1], { slack: 1.45, spare: 5 }); Object.assign(CAFE_LEVELS[2], { slack: .98, spare: 2, mult: 3.6 });
  const onRoad = (x, z) => WORLD.roads.some(r => x >= r.x && x <= r.x + r.w && z >= r.z && z <= r.z + r.d);
  // move every delivery point off the road and on to the nearest sidewalk
  for (const place of CAFE_PLACES) {
    const [, x, z] = place; let best = null;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (let d = 1; d < 30; d++) {
      if (onRoad(x + dx * d, z + dz * d)) continue;
      if (!best || d < best.d) best = { d, x: x + dx * (d + 1.8), z: z + dz * (d + 1.8) };
      break;
    }
    if (best) { place[1] = best.x; place[2] = best.z; }
  }
  const order = cafeOrder;
  cafeOrder = (level, speed, starter) => ({ ...order(level, speed, starter), fragile: level === CAFE_LEVELS[2] });

  // the customer, the light beam over them and the arrows on the road
  const lambert = color => new THREE.MeshLambertMaterial({ color }), customer = new THREE.Group(), arm = new THREE.Group();
  const part = (geo, colour, x, y, z, parent = customer) => { const m = new THREE.Mesh(geo, lambert(colour)); m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m; };
  for (const x of [-.17, .17]) part(new THREE.BoxGeometry(.24, .9, .28), '#2b3244', x, .45, 0);
  part(new THREE.BoxGeometry(.72, .85, .38), '#e5483f', 0, 1.32, 0); part(new THREE.SphereGeometry(.28, 14, 10), '#e8b48c', 0, 2.05, 0); part(new THREE.SphereGeometry(.29, 14, 8, 0, 7, 0, 1.4), '#2a1b12', 0, 2.09, 0);
  part(new THREE.BoxGeometry(.17, .75, .2), '#e5483f', -.46, 1.3, 0);
  arm.position.set(.46, 1.65, 0); part(new THREE.BoxGeometry(.17, .75, .2), '#e5483f', 0, -.33, 0, arm); customer.add(arm);
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(.5, 1.6, 40, 16, 1, true), new THREE.MeshBasicMaterial({ color: '#ffd23f', transparent: true, opacity: .28, side: THREE.DoubleSide, depthWrite: false, fog: false }));
  const chevron = new THREE.Shape([[0, .9], [1.1, -.3], [1.1, -.9], [0, .3], [-1.1, -.9], [-1.1, -.3]].map(p => new THREE.Vector2(...p)));
  const trail = new THREE.InstancedMesh(new THREE.ShapeGeometry(chevron).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffd23f', transparent: true, opacity: .8, side: THREE.DoubleSide, depthWrite: false }), 24);
  trail.frustumCulled = false; customer.visible = beam.visible = trail.visible = false; scene.add(customer, beam, trail);
  document.head.insertAdjacentHTML('beforeend', `<style>
#cf-way{position:absolute;top:14px;left:50%;transform:translateX(-50%);z-index:3;display:flex;align-items:center;gap:14px;padding:8px 18px;border:2px solid var(--home-ink);border-radius:12px;background:var(--home-card);color:var(--home-ink);box-shadow:4px 4px 0 var(--home-ink);font:700 .75rem var(--home-label);pointer-events:none;white-space:nowrap}
#cf-way[hidden],.home-open #cf-way{display:none}#cf-way i{font:800 2rem/1 var(--home-display);font-style:normal}#cf-way b{display:block;font:italic 800 1.5rem/1 var(--home-display)}#cf-way.late{background:#ffd6d6;color:#111}
.world-mode #home-back{top:96px}
html[data-look] .cf-menu{background:#111a!important;font-family:var(--home-label)!important}
html[data-look] .cf-win,html[data-look] .cf-pop{background:var(--home-card)!important;color:var(--home-ink)!important;border:2px solid var(--home-ink)!important;border-radius:12px!important;box-shadow:5px 5px 0 var(--home-ink)!important}
html[data-look] .cf-panel{background:var(--home-bg)!important;color:var(--home-ink)!important;border:2px solid var(--home-ink)!important;border-radius:10px!important;box-shadow:none!important}
html[data-look] .cf-head{background:none!important;color:var(--home-ink)!important}html[data-look] .cf-head h1{font:italic 800 2.6rem/1 var(--home-display)!important;color:var(--home-ink)!important;text-shadow:none!important}html[data-look] .cf-head h1 span{color:inherit!important}
html[data-look] .cf-menu button{border:2px solid var(--home-ink)!important;border-radius:8px!important;background:var(--home-card)!important;color:var(--home-ink)!important;box-shadow:2px 2px 0 var(--home-ink)!important;font-family:var(--home-label)!important;text-shadow:none!important}
html[data-look] .cf-menu button.cf-gate.on,html[data-look] .cf-menu button.cf-go{background:var(--home-sky)!important;color:var(--home-on-pastel)!important;font:italic 800 1.5rem var(--home-display)!important}
html[data-look] .cf-menu button:disabled{opacity:.45}html[data-look] .cf-slider{display:none!important}html[data-look] .cf-menu em,html[data-look] .cf-menu i,html[data-look] .cf-menu p,html[data-look] .cf-head b{color:inherit!important}
html[data-look] .cf-win{height:100%!important;margin:0!important;border:0!important;border-radius:0!important;box-shadow:none!important}
.cf-job:empty{display:none}</style>`);
  const way = Object.assign(document.createElement('div'), { id: 'cf-way', hidden: true }); way.innerHTML = '<i>▲</i><span><b></b><small></small></span>';
  ui.game.querySelector('.canvas-wrap').append(way);
  const arrow = way.querySelector('i'), title = way.querySelector('b'), info = way.querySelector('small');

  // accepting a job puts you on the road outside, already pointing the right way
  const close = cafeClose;
  cafeClose = () => {
    close(); const car = state?.cars?.p1, job = cafeJob; if (!car || !job || job.started) return; job.started = true;
    const route = cafeRoute({ x: CAFE_WINDOW.x, z: 111 }, job), turn = route.find(p => Math.abs(p[0] - CAFE_WINDOW.x) > 12), east = (turn ? turn[0] : job.x) > CAFE_WINDOW.x;
    Object.assign(car, { x: CAFE_WINDOW.x, z: east ? 114.5 : 107.5, angle: east ? Math.PI / 2 : -Math.PI / 2, speed: 0 }); job.end = Date.now() + job.secs * 1000; job.last = 0;
    customer.position.set(job.x, 0, job.z); beam.position.set(job.x, 20, job.z);
  };
  let path = [], pathAt = 0, thanks = 0;
  function waypoints(car, job, now) {
    if (now > pathAt) { pathAt = now + 200; path = cafeRoute(car, job); }
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1);
    let used = 0, next = 6 + (now / 180) % 6, gone = 0, aim = null;
    for (let i = 1; i < path.length && used < 24; i++) {
      const [ax, az] = path[i - 1], [bx, bz] = path[i], length = Math.hypot(bx - ax, bz - az); if (!length) continue;
      if (!aim && gone + length > 14) aim = path[i];
      for (; next <= gone + length && used < 24; next += 6) { const k = (next - gone) / length; trail.setMatrixAt(used++, m.compose(new THREE.Vector3(ax + (bx - ax) * k, .2, az + (bz - az) * k), q.setFromAxisAngle(up, Math.atan2(bx - ax, bz - az)), one)); }
      gone += length;
    }
    trail.count = used; trail.instanceMatrix.needsUpdate = true;
    const [tx, tz] = aim || [job.x, job.z];
    arrow.style.transform = `rotate(${car.angle - Math.atan2(tx - car.x, tz - car.z)}rad)`; arrow.style.display = 'inline-block';
    return gone;
  }
  cafeFrame = car => {
    const hud = cafeHud(), now = Date.now(), atWindow = Math.hypot(car.x - CAFE_WINDOW.x, car.z - CAFE_WINDOW.z) < CAFE_WINDOW.r, job = cafeJob;
    if (job) {
      const far = Math.hypot(car.x - job.x, car.z - job.z), left = Math.ceil((job.end - now) / 1000), speed = Math.abs(car.speed);
      if (job.fragile && job.last - speed > 1.5 && now > (job.hitAt || 0) && !home.open) { job.hitAt = now + 1200; job.spills = (job.spills || 0) + 1; }
      job.last = speed;
      const spoiled = job.spills >= 3;
      // hand over: pull up beside the customer and slow right down
      if (left <= 0 || spoiled || (far < 6 && speed < 2.5)) {
        const won = left > 0 && !spoiled, pay = Math.round(job.pay * (1 - .15 * (job.spills || 0)));
        cafePay(won ? pay : -job.fine); hud.note = won ? `DELIVERED +${formatMoney(pay)}` : `${spoiled ? 'ORDER SPILLED' : 'TOO LATE'} −${formatMoney(job.fine)}`; hud.until = now + 4000; thanks = won ? now + 3500 : 0; cafeJob = null;
      } else {
        const road = waypoints(car, job, now);
        title.textContent = far < 14 && speed >= 2.5 ? 'SLOW DOWN' : `${job.place.toUpperCase()} · ${left}s`;
        info.textContent = `${Math.round(road)} m` + (job.fragile ? ` · FRAGILE ${3 - (job.spills || 0)}/3` : '');
        way.classList.toggle('late', left <= 8);
      }
    }
    const busy = !!cafeJob;
    trail.visible = beam.visible = busy; way.hidden = !busy; customer.visible = busy || now < thanks;
    if (customer.visible) { customer.rotation.y = Math.atan2(car.x - customer.position.x, car.z - customer.position.z); arm.rotation.z = 2.5 + Math.sin(now / 160) * .4; }
    hud.job.textContent = !busy && now < hud.until ? hud.note : '';
    cafeArrow.visible = !busy; cafeArrow.position.y = 5.5 + Math.sin(now / 200) * .5; cafeMark.visible = false;
    if (cafeWaiter) { const t = now / 6000; cafeWaiter.position.x = 302 + Math.sin(t) * 30; cafeWaiter.rotation.y = Math.cos(t) > 0 ? Math.PI / 2 : -Math.PI / 2; }
    cafeDrawMap(hud.map, car); cafeDrawFull(car);
    if (!atWindow) cafeLock = false; else if (!cafeLock && !cafeJob && !(typeof licenceOverlayOpen === 'function' && licenceOverlayOpen())) { cafeLock = true; openCafe(car); }
  };
})();