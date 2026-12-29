/* ROAD RUMBLE — three more repair shop sections: transmission, horn and speedometer. Loaded after gauge.js. */
const HORN_FILES = [];   // sounds/horn1.mp3, horn2.mp3 … as many as are there, with no gaps
(async () => { for (let n = 1; n <= 30; n++) { const url = `sounds/horn${n}.mp3`; try { if (!(await fetch(url, { method: 'HEAD' })).ok) break; } catch (e) { break; } HORN_FILES.push(url); } if (snd.ctx) loadHorn(); })();
const store = { get: key => { try { return localStorage.getItem(key); } catch (e) { return null; } }, set: (key, v) => { try { localStorage.setItem(key, v); } catch (e) { /* not saved */ } } };
// Kept in this browser: the online garage rules do not accept new kinds of part.
const transKey = id => `rr-trans-${(typeof loadLicence === 'function' && loadLicence()?.idNo) || 'guest'}-${id}`;
const transLevel = id => Math.min(3, Number(store.get(transKey(id))) || 0);
function loadHorn() {
  const url = store.get('rr-horn'); snd.myHorn = null; if (!url || !snd.ctx) return Promise.resolve();
  return fetch(url).then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).then(d => new Promise((ok, no) => snd.ctx.decodeAudioData(d, ok, no))).then(b => { snd.myHorn = b; }).catch(() => console.warn('horn not loaded', url));
}
addEventListener('pointerdown', () => { soundStart(); loadHorn(); }, { once: true });
const extraCategories = id => [
  { key: 'trans', name: 'TRANSMISSION', level: transLevel(id), sub: level => (level ? STAGE_NAMES[level] : 'STOCK'), max: 3 },
  { key: 'horn', name: 'HORN', level: -1, sub: () => { const i = HORN_FILES.indexOf(store.get('rr-horn')); return i < 0 ? 'STANDARD' : `HORN ${i + 1}`; }, max: 0 },
  { key: 'speedo', name: 'SPEEDOMETER', level: -1, sub: () => (dials ? 'DIALS' : 'CLASSIC'), max: 0 },
];
const pick = (label, on, value) => ({ label, value, state: on ? 'on' : 'free', detail: on ? 'FITTED' : 'FREE', tune: rpTune() });
function extraOptions(name) {
  if (name === 'horn') { const now = store.get('rr-horn') || ''; return [pick('STANDARD HORN', !HORN_FILES.includes(now), ''), ...HORN_FILES.map((url, i) => pick(`HORN ${i + 1}`, now === url, url))]; }
  if (name === 'speedo') return [pick('DIALS', dials, true), pick('CLASSIC', !dials, false)];
  if (name !== 'trans') return null;
  const have = transLevel(rpCar());
  return [0, 1, 2, 3].map(level => { const state = have >= level ? 'on' : have === level - 1 ? 'buy' : 'locked';
    return { label: level ? `GEARBOX ${STAGE_NAMES[level]}` : 'STOCK GEARBOX', level, state, price: level ? REPAIR_PRICES.engine[level - 1] : 0, tune: rpTune(), text: 'Faster shifts and a little more pull.',
      detail: state === 'on' ? (have === level ? 'INSTALLED' : 'FITTED') : state === 'locked' ? `NEEDS ${STAGE_NAMES[level - 1]}` : '' }; });
}
// returns true when the choice belonged to one of these sections
function extraActivate(option) {
  const name = rpView.name;
  if (name === 'horn') { store.set('rr-horn', option.value); soundStart(); loadHorn().then(() => horn()); }
  else if (name === 'speedo') { dials = option.value; applyGauge(); store.set('rr-gauge', dials ? 'dials' : 'classic'); }
  else if (name === 'trans') {
    if (option.state === 'on') return true;
    if (option.state === 'locked') { rpSay(`Install ${STAGE_NAMES[option.level - 1]} first.`); return true; }
    if (garage.money < option.price) { rpSay(`Not enough money. You need ${formatMoney(option.price - garage.money)} more.`); return true; }
    garage.money -= option.price; store.set(transKey(rpCar()), option.level); garageCommit();
  } else return false;
  rpRender(true); rpSay(`${option.label} fitted.`); return true;
}
