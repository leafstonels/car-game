/*
 * ROAD RUMBLE — DRIVER LICENCE
 * ============================================================================
 * The starting screen. A player gets a driver licence once, and it is their identity from then on:
 * name, date of birth (age is worked out automatically), sex, a randomly assigned weight, a player ID
 * number, and a helmeted "photo".
 *
 * HOW IT WORKS (short version)
 *   - Getting a licence signs this browser in to Firebase, reserves the unique driver name, and gives the
 *     account a login: the licence number plus a PIN the player chooses. (Behind the scenes Firebase sees an
 *     email like rr12345678@licence.roadrumble.example. No real email is ever used or sent.)
 *   - "I already own a driver licence" signs in with that number + PIN, from any browser, and loads the licence back.
 *   - The details are saved in the database at  licences/<user id>  where ONLY that player can read them.
 *     Date of birth and sex are never shown to other players and are not on the leaderboard.
 *   - If there is no FIREBASE_API_KEY in game.js, none of this is used and the game opens straight at the menu.
 *
 * FILES: loaded after vehicles.js and BEFORE game.js (see index.html). It only defines things; game.js starts it.
 * It uses helpers from game.js (ui, ensureAuth, claimDriverName, rankedUrl ...) when it runs, not when it loads.
 *
 * SECTIONS
 *   L1  Settings
 *   L2  The licence's details: ID number, weight, age, formatting
 *   L3  The saved licence (in this browser)
 *   L4  Talking to Firebase: issue, open, update name
 *   L5  The picture: helmet "photo" and the card
 *   L6  The screen: modes, buttons, startup
 *   (and, at the end: the licence card shown as an overlay inside the open world)
 */

// ============================================================================
// L1 · SETTINGS
// ============================================================================
const LICENCE_KEY = 'road-rumble-licence';              // where the licence is kept in this browser
const LICENCE_EMAIL_DOMAIN = 'licence.roadrumble.example'; // fake domain: the licence number is turned into a login name with it
const LICENCE_MIN_AGE = 5, LICENCE_MAX_AGE = 110;       // accepted ages
const LICENCE_MIN_PIN = 6;                              // Firebase needs at least 6 characters
const WEIGHT_RANGE_KG = [52, 108];                      // a licence's weight is picked at random in this range
const HELMET_COLOURS = [                                // [helmet, stripe]: each licence gets one, picked from its ID number
  ['#fa5959', '#ffd64c'], ['#38a6d8', '#ffffff'], ['#ffd64c', '#10151f'], ['#7ee26b', '#10151f'],
  ['#a678e8', '#ffd64c'], ['#ff8c42', '#ffffff'], ['#2ec4b6', '#ffffff'], ['#e8e8e8', '#fa5959'],
];
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const SEX_LABELS = { M: 'M', F: 'F', O: 'OTHER' };

// ============================================================================
// L2 · THE LICENCE'S DETAILS
// ============================================================================
function randomInt(low, high) { // inclusive; uses the browser's secure random numbers when it has them
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) { const buffer = new Uint32Array(1); crypto.getRandomValues(buffer); return low + buffer[0] % (high - low + 1); }
  return low + Math.floor(Math.random() * (high - low + 1));
}
function newIdNo() { return String(randomInt(10000000, 99999999)); }             // 8 digits, e.g. 48271936 (shown as RR-48271936)
function newWeightKg() { return randomInt(WEIGHT_RANGE_KG[0], WEIGHT_RANGE_KG[1]); }
function formatIdNo(idNo) { return idNo ? `RR-${idNo}` : '—'; }
function parseIdNo(text) { const digits = String(text || '').replace(/\D/g, ''); return digits.length === 8 ? digits : ''; } // accepts "RR-4827 1936" too
function licenceEmail(idNo) { return `rr${idNo}@${LICENCE_EMAIL_DOMAIN}`; }

function parseDob(iso) { // "2008-03-12" -> { y, mo, d }, or null if it is not a real calendar date
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || '')); if (!match) return null;
  const y = Number(match[1]), mo = Number(match[2]), d = Number(match[3]), date = new Date(Date.UTC(y, mo - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d ? { y, mo, d } : null;
}
function ageFromDob(iso, today = new Date()) { // whole years, counting the birthday only once it has arrived
  const dob = parseDob(iso); if (!dob) return NaN;
  const month = today.getMonth() + 1; let age = today.getFullYear() - dob.y;
  if (month < dob.mo || (month === dob.mo && today.getDate() < dob.d)) age -= 1;
  return age;
}
function dobProblem(iso, today = new Date()) { // null when the date of birth is acceptable, otherwise what to tell the player
  if (!parseDob(iso)) return 'Enter your date of birth.';
  const age = ageFromDob(iso, today);
  if (age < 0) return 'That date of birth is in the future.';
  if (age < LICENCE_MIN_AGE) return `Drivers must be at least ${LICENCE_MIN_AGE} years old.`;
  if (age > LICENCE_MAX_AGE) return 'Enter a valid date of birth.';
  return null;
}
function formatDob(iso) { const dob = parseDob(iso); return dob ? `${String(dob.d).padStart(2, '0')} ${MONTHS[dob.mo - 1]} ${dob.y}` : '—'; }

// ============================================================================
// L3 · THE SAVED LICENCE (in this browser)
// ============================================================================
function loadLicence() {
  try {
    const saved = JSON.parse(storageGet(LICENCE_KEY) || 'null');
    return saved && saved.uid && parseIdNo(saved.idNo) && saved.name && parseDob(saved.dob) ? saved : null;
  } catch { return null; }
}
function saveLicence(licence) { storageSet(LICENCE_KEY, JSON.stringify(licence)); }
function hasLicence() { return !!loadLicence(); }

// ============================================================================
// L4 · TALKING TO FIREBASE
// ============================================================================
// A call to Firebase Authentication. Resolves to { ok, data, code } where code is Firebase's error name (EMAIL_EXISTS ...).
async function identityRequest(endpoint, body) {
  const response = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:${endpoint}?key=${FIREBASE_API_KEY}`, { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify(body) });
  const data = await response.json().catch(() => ({}));
  return { ok: response.ok, data, code: String(data?.error?.message || '').split(' ')[0] };
}
function friendlyAuthError(code) {
  return ({
    OPERATION_NOT_ALLOWED: 'Licences need Email/Password sign-in. In Firebase: Authentication → Sign-in method → Email/Password → Enable.',
    WEAK_PASSWORD: `Your PIN needs at least ${LICENCE_MIN_PIN} characters.`,
    EMAIL_NOT_FOUND: 'Wrong licence number or PIN.', INVALID_PASSWORD: 'Wrong licence number or PIN.', INVALID_LOGIN_CREDENTIALS: 'Wrong licence number or PIN.',
    TOO_MANY_ATTEMPTS_TRY_LATER: 'Too many tries. Wait a few minutes, then try again.', USER_DISABLED: 'This licence has been suspended.',
  })[code] || `Sign-in problem (${code || 'unknown'}).`;
}
// Gives this browser's account a login (licence number + PIN). An existing anonymous account is UPGRADED, so it keeps
// its identity, its name and its leaderboard record. Resolves to { ok: true } or { ok: false, code }.
async function linkLicenceLogin(idNo, pin) {
  const auth = await ensureAuth();
  const result = await identityRequest('signUp', { idToken: auth.idToken, email: licenceEmail(idNo), password: pin, returnSecureToken: true });
  if (!result.ok) return { ok: false, code: result.code };
  setAuth(result.data.localId || auth.uid, result.data.idToken, result.data.refreshToken, Number(result.data.expiresIn) || 3600);
  return { ok: true };
}
async function accountAlreadyHasLogin(auth) { // true if this browser's account already has a licence login attached
  const result = await identityRequest('lookup', { idToken: auth.idToken });
  const user = result.data?.users?.[0];
  return !!(user && (user.email || (user.providerUserInfo || []).some(provider => provider.providerId === 'password')));
}

let licenceBusy = false, licenceDraft = { idNo: '', weight: 0, sex: '' };

// Creates the licence from the form. Throws an Error whose message is shown to the player.
async function issueLicence() {
  if (licenceBusy) return; licenceBusy = true; setLicenceBusy(true);
  try {
    if (!RANKED) throw new Error('Licences need the Firebase API key (FIREBASE_API_KEY in game.js).');
    const name = cleanName(lic('lic-input-name').value), dob = String(lic('lic-input-dob').value || ''), pin = String(lic('lic-input-pin').value || '');
    if (name.length < 2) throw new Error('Enter a driver name with at least two characters.');
    const problem = dobProblem(dob); if (problem) throw new Error(problem);
    if (!licenceDraft.sex) throw new Error('Choose your sex: male, female or other.');
    if (pin.length < LICENCE_MIN_PIN) throw new Error(`Choose a PIN of at least ${LICENCE_MIN_PIN} characters. You will need it to open your licence on another device.`);

    setLicenceStatus('Signing you in…');
    const auth = await ensureAuth();
    if (await accountAlreadyHasLogin(auth)) throw new Error('This browser is already signed in to a licence. Use “I already own a driver licence” to open it.');
    setLicenceStatus('Reserving your driver name…');
    if (await claimDriverName(name) === 'taken') throw new Error(`“${name}” is already taken by another driver. Pick a different name.`);

    setLicenceStatus('Printing your licence…');
    let idNo = licenceDraft.idNo, linked = false;
    for (let attempt = 0; attempt < 6 && !linked; attempt++) {
      const result = await linkLicenceLogin(idNo, pin);
      if (result.ok) linked = true;
      else if (result.code === 'EMAIL_EXISTS') idNo = newIdNo(); // that number is taken: draw another
      else throw new Error(friendlyAuthError(result.code));
    }
    if (!linked) throw new Error('Could not find a free licence number. Please try again.');
    const record = { idNo, name, dob, sex: licenceDraft.sex, weight: licenceDraft.weight, issuedAt: Date.now() };
    const write = await fetch(rankedUrl(`licences/${authState.uid}`, authState.idToken), { method: 'PUT', headers: JSON_HEADERS, body: JSON.stringify(record) });
    if (!write.ok) throw new Error(`could not save the licence (${write.status})`);
    saveLicence({ uid: authState.uid, ...record }); saveDriverName(name); ui.username.value = name;
    showLicenceWelcome({ uid: authState.uid, ...record }, 'issued');
  } catch (error) { setLicenceStatus(error.message, 'bad'); }
  finally { licenceBusy = false; setLicenceBusy(false); }
}

// Signs in with licence number + PIN and loads the licence back from the database.
async function openLicence() {
  if (licenceBusy) return; licenceBusy = true; setLicenceBusy(true);
  try {
    if (!RANKED) throw new Error('Licences need the Firebase API key (FIREBASE_API_KEY in game.js).');
    const idNo = parseIdNo(lic('lic-input-id').value), pin = String(lic('lic-input-pin2').value || '');
    if (!idNo) throw new Error('Enter the 8-digit licence number printed on your licence (e.g. RR-48271936).');
    if (!pin) throw new Error('Enter your PIN.');
    setLicenceStatus('Checking your licence…');
    const result = await identityRequest('signInWithPassword', { email: licenceEmail(idNo), password: pin, returnSecureToken: true });
    if (!result.ok) throw new Error(friendlyAuthError(result.code));
    setAuth(result.data.localId, result.data.idToken, result.data.refreshToken, Number(result.data.expiresIn) || 3600);
    const read = await fetch(rankedUrl(`licences/${authState.uid}`, authState.idToken));
    const record = read.ok ? await read.json() : null;
    if (!record) throw new Error('Your login worked, but the licence details were not found. They may have been deleted.');
    claimedName = record.name; storageSet(CLAIM_KEY, record.name);
    const licence = { uid: authState.uid, ...record };
    saveLicence(licence); saveDriverName(record.name); ui.username.value = record.name;
    showLicenceWelcome(licence, 'opened');
  } catch (error) { setLicenceStatus(error.message, 'bad'); }
  finally { licenceBusy = false; setLicenceBusy(false); }
}

// Called by game.js when the driver name is changed in the menu, so the licence shows the new name.
async function syncLicenceName(auth, name) {
  const saved = loadLicence(); if (!saved || saved.name === name) return;
  try {
    const response = await fetch(rankedUrl(`licences/${auth.uid}`, auth.idToken), { method: 'PATCH', headers: JSON_HEADERS, body: JSON.stringify({ name }) });
    if (response.ok) { saveLicence({ ...saved, name }); renderMenuLicenceChip(); }
  } catch { /* best effort */ }
}

// ============================================================================
// L5 · THE PICTURE: HELMET "PHOTO" AND THE CARD
// ============================================================================
// A little drawn driver in a racing helmet. The helmet colours depend on the licence's ID number.
function helmetSvg(idNo) {
  const sum = [...String(idNo || '0')].reduce((total, digit) => total + Number(digit || 0), 0);
  const [shell, stripe] = HELMET_COLOURS[sum % HELMET_COLOURS.length];
  return `<svg viewBox="0 0 120 140" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Driver photo: a driver wearing a racing helmet">
    <defs><linearGradient id="licBackdrop" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#d9f0fb"/><stop offset="1" stop-color="#a9d8ef"/></linearGradient></defs>
    <rect width="120" height="140" fill="url(#licBackdrop)"/>
    <path d="M4 140 C6 108 30 97 60 97 C90 97 114 108 116 140 Z" fill="#1c2430"/>
    <path d="M42 99 L60 124 L78 99 Z" fill="${stripe}"/>
    <path d="M23 66 C23 33 40 17 60 17 C80 17 97 33 97 66 L97 81 C97 93 88 101 76 101 L44 101 C32 101 23 93 23 81 Z" fill="${shell}" stroke="#10151f" stroke-width="3.5"/>
    <path d="M56.5 18 L63.5 18 L63.5 47 L56.5 47 Z" fill="${stripe}"/>
    <path d="M29 56 C29 50 35 46 43 46 L77 46 C85 46 91 50 91 56 L91 70 C91 76 85 81 77 81 L43 81 C35 81 29 76 29 70 Z" fill="#10151f"/>
    <path d="M35 52 C42 49 61 48 79 50 L79 56 C61 54 44 55 35 58 Z" fill="#fff" opacity=".28"/>
    <rect x="46" y="89" width="28" height="5" rx="2.5" fill="#10151f" opacity=".25"/>
  </svg>`;
}
const lic = id => document.querySelector('#' + id);
function setLicText(id, text) { const element = lic(id); if (element) element.textContent = text; }
// Fills the card. Anything not known yet shows as a dash (or a placeholder while a new licence is being filled in).
function renderLicenceCard(card, scope = 'lic') { // scope picks which copy of the card to fill: 'lic' (licence screen) or 'ov' (overlay)
  const age = card.dob && parseDob(card.dob) ? ageFromDob(card.dob) : NaN;
  setLicText(`${scope}-name`, card.name || '—');
  setLicText(`${scope}-dob`, parseDob(card.dob) ? `${formatDob(card.dob)}${Number.isFinite(age) && age >= 0 ? `  (${age})` : ''}` : '—');
  setLicText(`${scope}-sex`, SEX_LABELS[card.sex] || '—');
  setLicText(`${scope}-weight`, card.weight ? `${card.weight} KG` : '—');
  setLicText(`${scope}-id`, formatIdNo(card.idNo));
  setLicText(`${scope}-signature`, card.name || '');
  setLicText(`${scope}-issued`, card.issuedAt ? `ISSUED ${formatDob(new Date(card.issuedAt).toISOString().slice(0, 10))}` : 'NOT YET ISSUED');
  const photo = lic(`${scope}-photo`); if (photo && photo.dataset?.idNo !== card.idNo) { photo.innerHTML = helmetSvg(card.idNo); if (photo.dataset) photo.dataset.idNo = card.idNo || ''; }
}
// While the form is being filled in, the card shows what has been typed so far.
function renderDraftCard() {
  const dob = String(lic('lic-input-dob').value || '');
  renderLicenceCard({ name: cleanName(lic('lic-input-name').value), dob, sex: licenceDraft.sex, weight: licenceDraft.weight, idNo: licenceDraft.idNo });
  const age = ageFromDob(dob), problem = dob ? dobProblem(dob) : null;
  setLicText('lic-age', !dob ? '' : problem ? problem : `AGE ${age}`);
  const ageLine = lic('lic-age'); if (ageLine) ageLine.className = `lic-age${problem ? ' bad' : ''}`;
}

// ============================================================================
// L6 · THE SCREEN
// ============================================================================
let licenceMode = '', licenceWired = false, licenceNameTimer = 0, licenceNameSeq = 0;

function setLicenceStatus(text, tone = '') { const status = lic('lic-status'); if (status) { status.textContent = text; status.className = `status ${tone}`.trim(); } }
function setLicenceBusy(busy) { for (const id of ['lic-issue', 'lic-open', 'lic-have', 'lic-new', 'lic-continue']) { const button = lic(id); if (button) button.disabled = busy; } }
function showLicenceScreen() {
  exitWorldMode(); ui.menu.classList.add('hidden'); ui.join.classList.add('hidden'); ui.game.classList.add('hidden'); ui.leaderboardScreen?.classList.add('hidden');
  ui.licenceScreen?.classList.remove('hidden');
}
// mode: 'create' (new licence form) | 'login' (I already own one) | 'welcome' (the finished licence + a button)
function setLicenceMode(mode) {
  licenceMode = mode;
  for (const [name, id] of [['create', 'lic-create'], ['login', 'lic-login'], ['welcome', 'lic-welcome']]) lic(id).classList[name === mode ? 'remove' : 'add']('hidden');
  setLicenceStatus('');
}
function startCreateMode() {
  licenceDraft = { idNo: newIdNo(), weight: newWeightKg(), sex: '' };
  lic('lic-input-name').value = cleanName(claimedName || storageGet(NAME_KEY) || ''); lic('lic-input-dob').value = ''; lic('lic-input-pin').value = '';
  setLicenceMode('create'); updateSexButtons(); renderDraftCard(); scheduleLicenceNameCheck(0);
  setLicText('lic-subtitle', 'No licence, no driving. Get yours to enter the arena.');
}
function startLoginMode(prefillIdNo = '') {
  lic('lic-input-id').value = prefillIdNo ? formatIdNo(prefillIdNo) : ''; lic('lic-input-pin2').value = '';
  setLicenceMode('login'); renderLicenceCard({});
  setLicText('lic-subtitle', 'Welcome back. Enter your licence number and PIN.');
}
// how: 'issued' | 'opened' | 'start' (returning visitor) | 'view' (opened from the menu)
function showLicenceWelcome(licence, how) {
  setLicenceMode('welcome'); renderLicenceCard(licence);
  const greeting = { issued: 'Licence issued! Welcome to the arena', opened: 'Licence found. Welcome back', start: 'Welcome back', view: 'Your driver licence' }[how] || 'Welcome';
  setLicText('lic-subtitle', how === 'issued' ? 'Keep your licence number and PIN safe: they are how you open it on another device.' : 'Show your licence at the gate, then start driving.');
  setLicText('lic-welcome-text', how === 'view' ? `${licence.name}` : `${greeting}, ${licence.name}.`);
  setLicText('lic-continue', how === 'view' ? 'BACK TO MENU' : 'START DRIVING →');
  const identity = lic('lic-id-note'); if (identity) identity.textContent = `Licence number ${formatIdNo(licence.idNo)}`;
}
function updateSexButtons() { for (const code of ['M', 'F', 'O']) lic(`lic-sex-${code}`).classList[licenceDraft.sex === code ? 'add' : 'remove']('active'); }
function chooseSex(code) { licenceDraft.sex = code; updateSexButtons(); renderDraftCard(); }

// "Is this name free?" under the name field, same idea as in the menu.
function scheduleLicenceNameCheck(delay = 450) {
  clearTimeout(licenceNameTimer);
  const hint = lic('lic-name-hint'); if (!hint) return;
  const name = cleanName(lic('lic-input-name').value);
  if (!RANKED || name.length < 2 || !dbBaseValid()) { hint.textContent = ''; hint.className = 'name-hint'; return; }
  licenceNameTimer = setTimeout(() => checkLicenceName(name), delay);
}
async function checkLicenceName(name) {
  const sequence = ++licenceNameSeq, hint = lic('lic-name-hint');
  try {
    const response = await fetch(rankedUrl(`usernames/${encodeURIComponent(nameKey(name))}`)), entry = await response.json();
    if (sequence !== licenceNameSeq || !response.ok) return;
    const mine = entry?.uid && entry.uid === authState.uid;
    hint.textContent = !entry ? '✓ AVAILABLE' : mine ? '✓ THIS IS YOUR NAME' : '✗ TAKEN — CHOOSE ANOTHER'; hint.className = `name-hint ${!entry || mine ? 'ok' : 'bad'}`;
  } catch { if (sequence === licenceNameSeq) { hint.textContent = ''; hint.className = 'name-hint'; } }
}

function continueFromLicence() { // the licence's name becomes the menu's driver name
  const saved = loadLicence();
  if (saved) { ui.username.value = saved.name; saveDriverName(saved.name); }
  renderMenuLicenceChip(); scheduleNameHint(0);
  if (typeof startPlaying === 'function') startPlaying(); else showMenu(); // the open world (world.js), or the old menu if world.js is missing
}
// Another driver wants to use this browser: forget this licence's sign-in (the licence itself stays safe in the database).
function switchDriver() {
  for (const key of [LICENCE_KEY, AUTH_KEY, CLAIM_KEY, NAME_KEY]) storageRemove(key);
  authState = { uid: '', refreshToken: '', idToken: '', expiresAt: 0 }; claimedName = ''; myStats = null; renderMyStats();
  ui.username.value = ''; renderMenuLicenceChip(); startCreateMode();
}
function renderMenuLicenceChip() {
  const chip = document.querySelector('#open-licence'), saved = loadLicence(); if (!chip) return;
  chip.classList[saved ? 'remove' : 'add']('hidden');
  chip.textContent = saved ? `🪪 MY DRIVER LICENCE · ${formatIdNo(saved.idNo)}` : '';
}
function openLicenceScreen() { // from the menu
  const saved = loadLicence(); if (!saved) { startupScreen(); return; }
  showLicenceScreen(); showLicenceWelcome(saved, 'view');
}

function wireLicenceScreen() {
  if (licenceWired) return; licenceWired = true;
  const on = (id, type, handler) => lic(id)?.addEventListener(type, handler);
  const enter = (id, action) => on(id, 'keydown', event => { if (event.key === 'Enter') action(); });
  for (const id of ['lic-input-name', 'lic-input-dob']) on(id, 'input', () => { renderDraftCard(); if (id === 'lic-input-name') scheduleLicenceNameCheck(); });
  on('lic-input-dob', 'change', renderDraftCard);
  for (const code of ['M', 'F', 'O']) on(`lic-sex-${code}`, 'click', () => chooseSex(code));
  on('lic-issue', 'click', issueLicence); enter('lic-input-pin', issueLicence);
  on('lic-have', 'click', () => startLoginMode());
  on('lic-open', 'click', openLicence); enter('lic-input-pin2', openLicence); enter('lic-input-id', openLicence);
  on('lic-new', 'click', startCreateMode);
  on('lic-continue', 'click', continueFromLicence);
  on('lic-switch', 'click', switchDriver);
  document.querySelector('#open-licence')?.addEventListener('click', openLicenceScreen);
}

// Runs once when the page loads: decides which screen the player sees first.
function startupScreen() {
  if (!RANKED) { if (typeof startPlaying === 'function') startPlaying(); else showMenu(); return; } // no API key: licences are switched off and the game starts straight away
  wireLicenceScreen();
  const saved = loadLicence();
  showLicenceScreen(); renderMenuLicenceChip();
  if (saved && authState.uid === saved.uid) { showLicenceWelcome(saved, 'start'); return; }
  if (saved) { startLoginMode(saved.idNo); setLicenceStatus('Enter your PIN to open your licence again on this browser.'); return; }
  startCreateMode();
}

// ---- The licence card as an overlay in the open world (tap the driver's name to open it) ----
function licenceOverlayOpen() { const overlay = lic('licence-overlay'); return !!overlay && !overlay.classList.contains('hidden'); }
function showLicenceOverlay() {
  const card = loadLicence() || { name: cleanName(storageGet(NAME_KEY) || '') || 'DRIVER' };
  renderLicenceCard(card, 'ov'); lic('licence-overlay').classList.remove('hidden');
  const signOut = lic('ov-switch'); if (signOut) signOut.classList[RANKED ? 'remove' : 'add']('hidden'); // nothing to sign out of when licences are off
  releaseControls();                                                                                    // the car coasts to a stop while the card is open
}
function hideLicenceOverlay() { lic('licence-overlay')?.classList.add('hidden'); }
function toggleLicenceOverlay() { if (licenceOverlayOpen()) hideLicenceOverlay(); else showLicenceOverlay(); }
function signOutFromWorld() { hideLicenceOverlay(); showLicenceScreen(); switchDriver(); } // the licence screen's "Not you?" path, from inside the game
