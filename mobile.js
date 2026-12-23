/* ROAD RUMBLE — phones and tablets: touch buttons, resizing and lighter graphics. Loaded last; does nothing with a mouse. */
(() => {
  if (!matchMedia('(pointer: coarse)').matches) return;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.4)); renderer.shadowMap.enabled = false; fitRenderer();   // much faster on phones
  document.querySelector('meta[name=viewport]').content = 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover';
  const style = document.createElement('style');
  style.textContent = `
    .touch{position:absolute;bottom:calc(14px + env(safe-area-inset-bottom));z-index:3;display:flex;gap:12px;align-items:flex-end}
    .touch.l{left:calc(14px + env(safe-area-inset-left))}.touch.r{right:calc(14px + env(safe-area-inset-right))}
    .touch div{display:flex;flex-direction:column;gap:10px}
    .touch button{width:68px;height:68px;border-radius:50%;border:2px solid #fff9;background:#10151fa8;color:#fff;font:800 14px Arial;touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none}
    .touch button.on{background:#ffd23fdd;color:#10151f}.touch button.small{width:50px;height:50px;font-size:11px}
    .world-mode .touch .fire{display:none}
    .game-panel .speed-hud{bottom:auto;top:64px;right:10px}
    .game-panel.world-mode .world-abilities{bottom:auto;top:64px;left:10px}
    .game-panel canvas{touch-action:none}
    #turn-phone{position:fixed;top:42%;left:12%;right:12%;z-index:99;padding:12px;border-radius:12px;background:#10151fe6;color:#fff;text-align:center;font:700 15px Arial;pointer-events:none;display:none}
    @media (orientation:portrait){.game-panel:not(.hidden) ~ #turn-phone,body:has(.game-panel.world-mode) #turn-phone{display:block}.touch{gap:6px}.touch button{width:56px;height:56px}}`;
  document.head.append(style);
  const send = (type, key, code) => dispatchEvent(new KeyboardEvent(type, { key, code, bubbles: true }));
  const make = (side, columns) => {
    const bar = document.createElement('div'); bar.className = `touch ${side}`;
    for (const column of columns) {
      const stack = document.createElement('div');
      for (const [label, key, extra = '', code = ''] of column) {
        const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.className = extra;
        const press = down => { b.classList.toggle('on', down); if (key === 'fire') fireHeld = down; else send(down ? 'keydown' : 'keyup', key, code); };
        b.addEventListener('pointerdown', e => { e.preventDefault(); b.setPointerCapture(e.pointerId); press(true); });
        for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(type, () => { if (b.classList.contains('on')) press(false); });
        stack.append(b);
      }
      bar.append(stack);
    }
    bar.addEventListener('contextmenu', e => e.preventDefault()); ui.game.append(bar);
  };
  make('l', [[['◀', 'a']], [['▶', 'd']]]);
  make('r', [[['MAP', 'm', 'small', 'KeyM'], ['JUMP', 'f', 'small'], ['BOOST', 'shift', 'small']], [['FIRE', 'fire', 'fire'], ['BRAKE', 's'], ['GAS', 'w']]]);
  const hint = document.createElement('div'); hint.id = 'turn-phone'; hint.textContent = 'Turn your phone sideways for a better view'; document.body.append(hint);
  const refit = () => setTimeout(fitRenderer, 250);
  addEventListener('resize', refit); addEventListener('orientationchange', refit); document.addEventListener('fullscreenchange', refit);
  // first tap while driving goes full screen where the browser allows it (iPhones do not)
  ui.game.addEventListener('pointerup', () => { if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {}); }, { once: true });
})();
