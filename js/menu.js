/* ROAD RUMBLE — escape menu: return, players, sounds, controls, home. Loaded after sound.js. */
const ACTIONS = [['forward', 'Accelerate', 'w', 'KeyW'], ['back', 'Brake / reverse', 's', 'KeyS'], ['left', 'Steer left', 'a', 'KeyA'], ['right', 'Steer right', 'd', 'KeyD'],
  ['boost', 'Boost', 'Shift', 'ShiftLeft'], ['jump', 'Jump', 'f', 'KeyF'], ['horn', 'Horn', 'h', 'KeyH'], ['map', 'Full map', 'm', 'KeyM'], ['zoom', 'Big mini map', 'z', 'KeyZ']];
const defaultBinds = () => Object.fromEntries(ACTIONS.map(a => [a[0], a[3]]));
let binds = defaultBinds(), waitingFor = '', escTimer = 0;
try { Object.assign(binds, JSON.parse(localStorage.getItem('rr-keys') || '{}')); } catch (e) { /* defaults */ }
let motionBlur = 60;   // 0 to 100
try { const saved = localStorage.getItem('rr-blur'); if (saved !== null) motionBlur = Number(saved); } catch (e) { /* default */ }
const blurRow = () => matchMedia('(pointer: coarse)').matches ? '' : `<label class="line"><span>Motion blur</span><input type="range" min="0" max="100" value="${motionBlur}" data-blur></label>`;
const saveBinds = () => { try { localStorage.setItem('rr-keys', JSON.stringify(binds)); } catch (e) { /* not saved */ } };
const keyName = code => code.replace(/^(Key|Digit)/, '').replace(/^(Shift|Control|Alt)Left$/, '$1').replace(/^Arrow(.*)/, 'Arrow $1');

document.head.insertAdjacentHTML('beforeend', `<style>
#esc{position:fixed;inset:0;z-index:80;display:grid;place-items:center;background:#10151fa8;font-family:Arial,Helvetica,sans-serif;animation:esc-in .25s}#esc[hidden]{display:none}@keyframes esc-in{from{opacity:0}}
#esc section{box-sizing:border-box;width:min(92vw,420px);max-height:90vh;overflow:auto;padding:22px;background:#f5f0e4;color:#10151f;border:3px solid #10151f;border-radius:16px;box-shadow:7px 7px 0 #10151f}
#esc h2{margin:0 0 14px;font-style:italic;text-align:center}#esc button{display:block;width:100%;margin:10px 0 0;padding:11px;border:2px solid #10151f;border-radius:10px;background:#fff;color:#10151f;font:900 15px Arial;cursor:pointer}
#esc button:hover{background:#c4edff}#esc button.warn:hover{background:#ffd2d2}
#esc .line{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:6px 0;font-weight:800}#esc .line button{width:130px;margin:0;padding:7px}#esc input{flex:1;max-width:200px;accent-color:#e5483f}</style>`);
document.body.insertAdjacentHTML('beforeend', '<div id="esc" hidden role="dialog" aria-modal="true"><section></section></div>');
const esc = document.querySelector('#esc'), escBox = esc.firstChild;

const button = (act, text, cls = '') => `<button type="button" data-esc="${act}" class="${cls}">${text}</button>`;
function escPage(page) {
  clearInterval(escTimer); waitingFor = ''; esc.dataset.page = page;
  const back = button(home.open ? 'main' : 'settings', 'Back');
  if (page === 'main' && home.open) escBox.innerHTML = '<h2>SETTINGS</h2>' + blurRow() + button('theme', themeLabel()) + button('sounds', 'Sounds') + button('controls', 'Controls') + button('close', 'Back');
  else if (page === 'main') escBox.innerHTML = '<h2>MENU</h2>' + button('close', 'Return to game') + (net.room ? button('players', 'Players') : '') + button('settings', 'Settings') + button('home', 'Back to home', 'warn');
  if (page === 'settings') escBox.innerHTML = '<h2>SETTINGS</h2>' + blurRow() + button('sounds', 'Sounds') + button('controls', 'Controls') + button('main', 'Back');
  if (page === 'players') { escPlayers(); escTimer = setInterval(escPlayers, 1000); }
  if (page === 'sounds') escBox.innerHTML = '<h2>SOUNDS</h2>' + [['master', 'Everything'], ['car', 'Car and horn'], ['fx', 'Effects'], ['music', 'Cafe music']].map(([id, label]) =>
    `<label class="line"><span>${label}</span><input type="range" min="0" max="100" value="${Math.round(snd.volume[id] * 100)}" data-volume="${id}"></label>`).join('') + back;
  if (page === 'controls') escBox.innerHTML = '<h2>CONTROLS</h2>' + ACTIONS.map(([id, label]) => `<div class="line"><span>${label}</span>${button('bind:' + id, keyName(binds[id]))}</div>`).join('') + button('reset', 'Reset to default') + back;
}
function escPlayers() {
  const own = (typeof loadLicence === 'function' && loadLicence()?.name) || 'You', list = [[own + ' (you)', net.uid], ...[...net.others].map(([uid, o]) => [o.name, uid])];
  escBox.innerHTML = `<h2>PLAYERS ${list.length}/${ROOM_MAX}</h2>` + list.map(() => '<div class="line"><span></span><small></small></div>').join('') + button('main', 'Back');
  escBox.querySelectorAll('.line').forEach((line, i) => { line.firstChild.textContent = list[i][0]; line.lastChild.textContent = list[i][1] === net.room ? 'HOST' : ''; });
}
const escOpen = () => { releaseControls(); clearActions(); esc.hidden = false; escPage('main'); };
const escClose = () => { clearInterval(escTimer); waitingFor = ''; esc.hidden = true; };
esc.addEventListener('click', event => {
  if (event.target === esc) return escClose();
  const act = event.target.dataset.esc; if (!act) return; event.target.blur();
  if (act === 'close') escClose();
  else if (act === 'theme') toggleTheme(event.target);
  else if (act === 'home') { escClose(); openHome(); }
  else if (act === 'reset') { binds = defaultBinds(); saveBinds(); escPage('controls'); }
  else if (act.startsWith('bind:')) { escPage('controls'); waitingFor = act.slice(5); escBox.querySelector(`[data-esc="${act}"]`).textContent = 'Press a key…'; }
  else escPage(act);
});
esc.addEventListener('input', event => { const id = event.target.dataset.volume; if (id) setVolume(id, event.target.value / 100);
  if ('blur' in event.target.dataset) { motionBlur = Number(event.target.value); try { localStorage.setItem('rr-blur', motionBlur); } catch (e) { /* not saved */ } } });

// The old Home button becomes the Menu button (phones have no Escape key).
const oldHome = document.querySelector('#home-back'), menuButton = oldHome.cloneNode(false); menuButton.textContent = '☰ Menu'; oldHome.replaceWith(menuButton);
menuButton.addEventListener('click', () => { menuButton.blur(); escOpen(); });

const otherScreenOpen = () => cafeMenu || repairIsOpen || dealershipOpen() || (typeof arenaHubOpen === 'function' && arenaHubOpen()) || (typeof licenceOverlayOpen === 'function' && licenceOverlayOpen());
const stop = event => { event.preventDefault(); event.stopImmediatePropagation(); };
// Runs before every other key listener. A rebound key is passed on to the game as its default key.
function keyLayer(event) {
  if (!event.isTrusted || /INPUT|TEXTAREA|SELECT/.test(event.target.tagName) && esc.hidden) return;
  const down = event.type === 'keydown', code = event.code === 'ShiftRight' ? 'ShiftLeft' : event.code;
  if (down && !esc.hidden) {
    stop(event);
    if (waitingFor) {
      if (code !== 'Escape') { const other = ACTIONS.find(a => binds[a[0]] === code); if (other) binds[other[0]] = binds[waitingFor]; binds[waitingFor] = code; saveBinds(); }   // a taken key swaps over
      escPage('controls');
    } else if (code === 'Escape') { if (esc.dataset.page === 'main') escClose(); else escPage('main'); }
    return;
  }
  if (down && (!worldMode || home.open || otherScreenOpen())) return;
  if (down && code === 'Escape') { stop(event); const full = document.querySelector('#full-map.open'); if (full) full.classList.remove('open'); else escOpen(); return; }
  const action = ACTIONS.find(a => binds[a[0]] === code);
  if (action && action[3] === code) return;
  if (action) { stop(event); dispatchEvent(new KeyboardEvent(event.type, { key: action[2], code: action[3], repeat: event.repeat })); }
  else if (ACTIONS.some(a => a[3] === code)) stop(event);   // a default key that now does nothing
}
addEventListener('keydown', keyLayer, true); addEventListener('keyup', keyLayer, true);
// The homepage's Options button is now Settings, and opens this menu.
const settingsButton = document.querySelector('[data-home="options"]'); settingsButton.textContent = 'Settings';
settingsButton.addEventListener('click', event => { event.stopPropagation(); settingsButton.blur(); escOpen(); });