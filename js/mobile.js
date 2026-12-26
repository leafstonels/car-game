/* ROAD RUMBLE — phones and tablets: touch buttons, resizing and lighter graphics. Loaded last; does nothing with a mouse. */
(() => {
  if (!matchMedia('(pointer: coarse)').matches) return;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.4)); renderer.shadowMap.enabled = false; fitRenderer();   // much faster on phones
  document.querySelector('meta[name=viewport]').content = 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover';
  const style = document.createElement('style');
  // World layout: profile and money top left, menu button and round map top right, jump and boost under the map,
  // steering bottom left, brake and gas bottom right.
  style.textContent = `
    .game-panel{--map:clamp(116px,38vmin,190px);--edge-l:calc(22px + env(safe-area-inset-left));--edge-r:calc(22px + env(safe-area-inset-right));--top:calc(10px + env(safe-area-inset-top));--low:calc(22px + env(safe-area-inset-bottom))}
    .touch{position:absolute;bottom:var(--low);z-index:3;display:flex;gap:14px;align-items:flex-end}
    .touch.l{left:var(--edge-l)}.touch.r{right:var(--edge-r)}
    .touch button{border:2px solid #fff9;background:#10151fa8;color:#fff;font:800 14px Arial;padding:0;touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none}
    .touch button.on{background:#ffd23fdd;color:#10151f}
    .touch .steer{width:clamp(70px,12vw,104px);height:66px;border-radius:14px;font-size:34px;line-height:1}
    .touch .brake{width:66px;height:68px;border-radius:14px}
    .touch .gas{width:66px;height:clamp(88px,29vh,116px);border-radius:14px}
    .touch.fire{right:var(--edge-r);bottom:calc(var(--low) + 128px)}.touch.fire button{width:66px;height:66px;border-radius:50%}
    .world-mode .touch.fire{display:none}
    .touch.abil{bottom:calc(var(--low) + 128px);right:calc(var(--edge-r) + 80px);gap:10px}
    .world-mode .touch.abil{bottom:auto;top:calc(var(--top) + var(--map) + 10px);right:calc(12px + env(safe-area-inset-right));width:var(--map);justify-content:space-evenly}
    .touch.abil button{width:56px;height:56px;border-radius:50%;font-size:11px;--f:100%;background:conic-gradient(var(--c) var(--f),#10151fa8 0);border-color:var(--c);text-shadow:0 1px 2px #000}
    .touch.abil .jump{--c:#35a94a}.touch.abil .boost{--c:#2f7fe0}
    .touch.abil button.on{background:#ffd23fdd;text-shadow:none}
    .touch.abil button.none{opacity:.35}
    .game-panel .speed-hud{bottom:auto;top:64px;right:10px}
    .game-panel.world-mode .speed-hud,.game-panel.world-mode .world-hint{display:none}
    .game-panel.world-mode .world-driver{top:var(--top);left:calc(12px + env(safe-area-inset-left));border-radius:14px;padding:6px 20px 6px 6px}
    .game-panel.world-mode .world-money{top:calc(var(--top) + 60px);left:calc(12px + env(safe-area-inset-left));right:auto;padding:4px 14px}
    .game-panel.world-mode .world-money strong{font-size:1.2rem}
    .game-panel.world-mode .canvas-wrap canvas.cf-map{left:auto;bottom:auto;top:var(--top);right:calc(12px + env(safe-area-inset-right));width:var(--map)!important;height:var(--map)!important;border-radius:50%}
    .game-panel.world-mode .cf-job{top:var(--top)}
    .game-panel #home-back{top:var(--top);left:auto;right:calc(20px + var(--map) + env(safe-area-inset-right));transform:none;width:44px;height:44px;padding:0;border-radius:50%;font-size:13px}
    .game-panel canvas{touch-action:none}
    #turn-phone{position:fixed;top:42%;left:12%;right:12%;z-index:99;padding:12px;border-radius:12px;background:#10151fe6;color:#fff;text-align:center;font:700 15px Arial;pointer-events:none;display:none}
    @media (orientation:portrait){.game-panel:not(.hidden) ~ #turn-phone,body:has(.game-panel.world-mode) #turn-phone{display:block}
      .game-panel{--edge-l:10px;--edge-r:10px}.touch{gap:8px}.touch .steer{width:68px}.touch .brake,.touch .gas{width:58px}.world-mode .touch.abil button{width:48px;height:48px}}`;
  document.head.append(style);
  const send = (type, key, code) => dispatchEvent(new KeyboardEvent(type, { key, code, bubbles: true }));
  const make = (place, buttons) => {
    const bar = document.createElement('div'); bar.className = `touch ${place}`;
    const made = buttons.map(([label, key, kind]) => {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.className = kind;
      const press = down => { b.classList.toggle('on', down); if (key === 'fire') fireHeld = down; else send(down ? 'keydown' : 'keyup', key, ''); };
      b.addEventListener('pointerdown', e => { e.preventDefault(); b.setPointerCapture(e.pointerId); press(true); });
      for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(type, () => { if (b.classList.contains('on')) press(false); });
      bar.append(b); return b;
    });
    bar.addEventListener('contextmenu', e => e.preventDefault()); ui.game.append(bar); return made;
  };
  make('l', [['‹', 'a', 'steer'], ['›', 'd', 'steer']]);
  make('r', [['BRAKE', 's', 'brake'], ['GAS', 'w', 'gas']]);
  make('fire', [['FIRE', 'fire', '']]);   // arena matches only
  const [jump, boost] = make('abil', [['JUMP', 'f', 'jump'], ['BOOST', 'shift', 'boost']]);
  jump.setAttribute('aria-label', 'Jump'); boost.setAttribute('aria-label', 'Boost');
  // The two circles fill up as the ability recharges, and are faded when your car does not have it.
  setInterval(() => {
    const world = ui.game.classList.contains('world-mode');
    for (const [button, id] of [[jump, 'wa-jump'], [boost, 'wa-boost']]) {
      const source = document.getElementById(id);
      const ring = document.getElementById(id === 'wa-jump' ? 'jump-ring' : 'boost-ring');   // the arena's own cooldown rings
      button.classList.toggle('none', (world ? source : ring).classList.contains('hidden'));
      const charge = ring.style.getPropertyValue('--p');
      button.style.setProperty('--f', (world ? source.style.getPropertyValue('--f') : charge && charge + '%') || '100%');
    }
  }, 100);
  // The menu button becomes a round pause button, and the small map a circle. Tapping the map opens the whole town.
  const menu = document.getElementById('home-back'); menu.textContent = '❚❚'; menu.setAttribute('aria-label', 'Menu');
  const { map } = cafeHud(); map.width = map.height = 340; map.onclick = () => fullMap().classList.add('open');
  const hint = document.createElement('div'); hint.id = 'turn-phone'; hint.textContent = 'Turn your phone sideways for a better view'; document.body.append(hint);
  const refit = () => setTimeout(fitRenderer, 250);
  addEventListener('resize', refit); addEventListener('orientationchange', refit); document.addEventListener('fullscreenchange', refit);
  // first tap while driving goes full screen where the browser allows it (iPhones do not)
  ui.game.addEventListener('pointerup', () => { if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {}); }, { once: true });
})();