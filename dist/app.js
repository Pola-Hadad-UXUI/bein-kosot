'use strict';

const app = document.querySelector('#app');
const launch = document.querySelector('#launch');
const launchStart = launch.querySelector('.launch-start');
const launchNew = launch.querySelector('.launch-new');
const launchResume = launch.querySelector('.launch-resume');
const skipLink = document.querySelector('.skip-link');
const header = document.querySelector('#site-header');
const dialog = document.querySelector('#app-dialog');
const announcement = document.querySelector('#announcement');
const deck = window.GAME_DECK;
const chapters = deck.chapters;
const depthAct = chapters.findIndex(chapter => chapter.isDeep);
const storageKey = 'bein-kosot-table-v3';
const gameName = 'בין כוסות';
const defaultAddress = 'f';
const defaultPace = 3;
const steps = ['השמות', 'הסכם המרחב', 'הקצב'];
const sideNames = ['צד א׳', 'צד ב׳'];
const addressModes = { f: 'נקבה', m: 'זכר', x: 'מעורב' };
const chapterSymbols = ['new-view', 'roots', 'open-worlds', 'depth', 'compass'];
const imageryIcons = new Set(['wave', 'tree', 'home', 'mountain']);

function initialState() {
  return {
    address: defaultAddress, names: ['', ''], agreed: [false, false, false], pace: defaultPace,
    screen: 'onboard', step: 1, act: 0, phase: 'intro', turn: 0,
    seen: [], completed: [], current: null, offered: [], count: 0, depth: null, spoke: 0, opener: null,
    soften: false, hint: null, hintOpen: false, selection: null, notes: [], picks: [], actProgress: {},
  };
}

// Keeps the save shape and every valid value; replaces only what a damaged or hand-edited save got wrong.
function repair(saved) {
  const fresh = initialState();
  for (const field of ['names', 'agreed', 'seen', 'completed', 'offered', 'notes', 'picks']) {
    if (!Array.isArray(saved[field])) saved[field] = fresh[field];
  }
  saved.names = [0, 1].map(index => typeof saved.names[index] === 'string' ? saved.names[index] : '');
  saved.agreed = [0, 1, 2].map(index => saved.agreed[index] === true);
  for (const field of ['seen', 'completed', 'offered']) saved[field] = saved[field].filter(item => typeof item === 'string');
  saved.notes = saved.notes.filter(note => typeof note === 'string');
  saved.picks = saved.picks.filter(pick => pick && typeof pick === 'object' && typeof pick.key === 'string');
  if (!['onboard', 'game', 'summary'].includes(saved.screen)) saved.screen = fresh.screen;
  if (!Object.hasOwn(addressModes, saved.address)) saved.address = fresh.address;
  if (!Number.isInteger(saved.act) || saved.act < 0 || saved.act >= chapters.length) saved.act = 0;
  if (![1, 2, 3].includes(saved.step)) saved.step = saved.step === 0 ? 0 : 1;
  if (!Number.isFinite(saved.pace) || saved.pace < 1) saved.pace = fresh.pace;
  if (!Number.isInteger(saved.count) || saved.count < 0) saved.count = 0;
  if (saved.turn !== 0 && saved.turn !== 1) saved.turn = 0;
  if (![0, 1].includes(saved.spoke)) saved.spoke = 0;
  if (![0, 1, null].includes(saved.opener)) saved.opener = null;
  if (!saved.actProgress || typeof saved.actProgress !== 'object' || Array.isArray(saved.actProgress)) saved.actProgress = {};
  if (typeof saved.current !== 'string') saved.current = null;
  if (saved.screen === 'game' && saved.phase === 'card' && !chapters[saved.act].cards.some(card => card.id === saved.current)) saved.phase = 'intro';
  return saved;
}

function restore() {
  try {
    const stored = JSON.parse(localStorage.getItem(storageKey));
    if (stored?.version === 1) {
      const saved = repair({ ...initialState(), ...stored.state });
      if (saved.screen === 'onboard' && saved.step === 0) saved.step = 1;
      return saved;
    }
  } catch {
    // The game also works with storage disabled.
  }
  return null;
}

let state = restore() ?? initialState();
let railOpen = false;
let dialogType = '';
let noteDraft = '';
let jumpTarget = 0;
let depthChoices = [false, false];
let inlineDepthChoices = [false, false];
let noticeTimer;
let returnFocus;
// A second tap on "לבחירת קלף" or "לקלף הבא" lands on the card back that replaces it.
let revealReadyAt = 0;
// A second tap on a card back lands where "לקלף הבא" appears; it must not close the card just opened.
let completeReadyAt = 0;
// Only a newly revealed card plays the reveal motion, not every re-render of it.
let revealMotion = false;
let storageWarned = false;

function persist() {
  try {
    localStorage.setItem(storageKey, JSON.stringify({ version: 1, state }));
  } catch {
    // Keep an active game playable in private or constrained browser contexts, and say so once.
    if (!storageWarned && !app.hidden) {
      storageWarned = true;
      // Wait a beat: a live region that was just un-hidden may not announce a same-tick change.
      setTimeout(() => notify('השמירה לא זמינה כאן, ולכן ההתקדמות לא תישמר אחרי סגירה. אפשר להמשיך לשחק.', 6000), 150);
    }
  }
}

function updateLaunchActions() {
  // Older releases stored a blank setup as soon as the game page opened.
  const canResume = state.screen !== 'onboard' || state.step > 1 ||
    state.address !== defaultAddress || state.names.some(name => name.trim()) ||
    state.agreed.some(Boolean) || state.pace !== defaultPace;
  launchStart.textContent = canResume ? 'להמשיך במשחק' : 'להתחיל יחד';
  launchStart.disabled = false;
  launchNew.hidden = !canResume;
  launchResume.textContent = canResume && state.screen === 'game' ? resumeLine() : '';
  launchResume.hidden = !launchResume.textContent;
}

// "עצרתן ב״‹רמז›״, בתור של ‹שם›." under "להמשיך במשחק".
function resumeLine() {
  const chapter = chapterAt();
  if (!chapter) return '';
  const card = state.phase === 'card' && chapter.cards.find(item => item.id === state.current);
  const stopped = t('עצרתן', 'עצרתם', 'עצרנו');
  if (card) return `${stopped} ב״${window.GAME_TEXT(card.cue ?? '', state.address)}״, בתור של ${nameFor(state.turn)}.`;
  return `${stopped} במערכה ${window.GAME_TEXT(chapter.shortTitle || chapter.title, state.address)}.`;
}

function renderView(gameOpen, focus = false) {
  launch.hidden = gameOpen;
  skipLink.hidden = header.hidden = app.hidden = announcement.hidden = !gameOpen;
  document.title = gameOpen ? gameName : `${gameName} · להכיר עוד קצת`;
  keepAwake(gameOpen);

  if (gameOpen) {
    show(focus ? 'top' : 'keep');
    return;
  }

  inlineDepthChoices = [false, false];
  document.body.dataset.screen = 'launch';
  delete document.body.dataset.onboardingStep;
  updateLaunchActions();
  if (focus) {
    window.scrollTo(0, 0);
    launchStart.focus({ preventScroll: true });
  }
}

function openGame() {
  try { history.pushState({ gameOpen: true }, ''); } catch {}
  renderView(true, true);
}

function escape(value = '') {
  const symbols = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return String(value ?? '').replace(/[&<>"']/g, character => symbols[character]);
}

function t(feminine, masculine = feminine, mixed = feminine) {
  return { f: feminine, m: masculine, x: mixed }[state.address];
}

function cardText(text) {
  return escape(window.GAME_TEXT(text ?? '', state.address));
}

function systemIcon(index) {
  return `<img class="system-icon" src="assets/game/icons/${chapterSymbols[index]}.svg" alt="" width="24" height="24">`;
}

const dialogOpeners = new Set(['pause', 'note', 'finish-ask', 'jump-ask', 'reset-ask', 'depth-ask', 'mobile-hint']);

function button(label, action, className = 'secondary', extra = '') {
  const popup = dialogOpeners.has(action) ? ' aria-haspopup="dialog"' : '';
  return `<button class="${className}" type="button" data-action="${action}"${popup} ${extra}>${label}</button>`;
}

// "צד א׳" and "צד ב׳" read the same in every address, before one is chosen and when a name is left empty.
function nameFieldLabel(index) {
  return sideNames[index];
}

function nameFor(index) {
  return state.names[index]?.trim() || sideNames[index];
}

function roleName() {
  return t('מדברת', 'מדבר', 'בתור');
}

function notify(message, duration = 2400) {
  clearTimeout(noticeTimer);
  announcement.textContent = message;
  announcement.classList.add('shown');
  noticeTimer = setTimeout(() => {
    announcement.classList.remove('shown');
    // Clear after the fade, so a screen reader reaching the end of the page does not read an old notice.
    noticeTimer = setTimeout(() => { announcement.textContent = ''; }, 400);
  }, duration);
}

function clearNotice() {
  clearTimeout(noticeTimer);
  announcement.classList.remove('shown');
  announcement.textContent = '';
}

// Keep the iPad screen on during a game; a refusal is fine (the frame or browser may not allow it).
let wakeLock = null;
let wakeLockPending = false;
async function keepAwake(on) {
  try {
    if (on && !wakeLock && !wakeLockPending && document.visibilityState === 'visible' && navigator.wakeLock) {
      wakeLockPending = true;
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    } else if (!on && wakeLock) {
      const lock = wakeLock;
      wakeLock = null;
      await lock.release();
    }
  } catch {
    wakeLock = null;
  } finally {
    wakeLockPending = false;
  }
}

function show(position = 'keep') {
  document.body.dataset.screen = state.screen;
  if (state.screen === 'onboard') document.body.dataset.onboardingStep = state.step;
  else delete document.body.dataset.onboardingStep;
  // A notice belongs to the screen it was said on.
  if (position === 'top') clearNotice();
  renderHeader();
  if (state.screen === 'onboard') renderOnboard();
  if (state.screen === 'game') renderGame();
  if (state.screen === 'summary') renderSummary();
  applyRailInert();
  persist();

  if (position === 'top') {
    window.scrollTo(0, 0);
    (app.querySelector('[data-focus]') || app).focus({ preventScroll: true });
    // Arrival motion plays on a new screen only, not on every redraw of the same one.
    app.querySelector(enteringSelector)?.classList.add('is-entering');
  }
}

const enteringSelector = '.chapter-card, .draw-area, .chapter-intro, .card-unit, .onboard-scroll, .summary-panel';

// Small line icons for quiet actions. Decorative: every button also has a text label.
const icons = {
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  pause: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
  note: '<path d="M7 4h10v16l-5-3.5L7 20z"/>',
  skip: '<path d="M5 6l6 6-6 6"/><path d="M12 6l6 6-6 6"/>',
  soften: '<path d="M4 15c4-8 12-8 16 0"/><path d="M8 19h8"/>',
  cards: '<rect x="4" y="6" width="11" height="14" rx="2"/><path d="M9 3h9a2 2 0 0 1 2 2v12"/>',
  pair: '<circle cx="9" cy="12" r="5.5"/><circle cx="15" cy="12" r="5.5"/>',
  lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
};
function icon(name) {
  return `<svg class="ui-icon" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${icons[name]}</svg>`;
}

function closeButton(action = 'dismiss', label = 'לסגור') {
  return `<button class="close-x" type="button" data-action="${action}" aria-label="${label}">${icon('close')}</button>`;
}

// The header is rebuilt only when what it shows changes, so its images are not reloaded on every turn.
let headerKey = '';
function renderHeader() {
  // The summary is a calm page of its own: only the logo above it, no step and no menu.
  const inGame = state.screen === 'game';
  const key = `${state.screen}|${state.act}|${state.address}|${state.completed.join(',')}`;
  if (key !== headerKey) {
    headerKey = key;
    header.innerHTML = `<div class="brand">
      <span class="brand-mark"><img src="assets/game/art/brand-mark.svg?v=2" alt="" width="24" height="24"></span>
      <strong class="brand-name">${gameName}</strong>
      </div>${inGame ? `${actProgress()}
      <div class="header-tools">${state.screen === 'game' ? button(`${icon('pause')}<span>רגע של שקט</span>`, 'pause', 'header-button header-pause') : ''}
        <button class="header-button header-menu" type="button" data-action="rail" aria-haspopup="dialog" aria-expanded="${railOpen}" aria-controls="game-rail">${icon('menu')}<span>תפריט</span></button>
      </div>` : ''}`;
  }
  for (const toggle of header.querySelectorAll('[data-action="rail"]')) toggle.setAttribute('aria-expanded', String(railOpen));
}

// The step in the header: where the evening stands, and the way into the menu.
function actProgress() {
  const chapter = chapterAt();
  const summary = state.screen === 'summary';
  const label = summary ? 'סיכום הערב' : `מערכה ${state.act + 1} מתוך ${chapters.length} · ${cardText(chapter.shortTitle || chapter.title)}`;
  return `<button class="act-progress" type="button" data-action="rail" aria-haspopup="dialog" aria-expanded="${railOpen}" aria-controls="game-rail">
    <span class="act-label">${label}</span>
    <span class="act-segments" aria-hidden="true">${chapters.map((item, index) => {
      const status = !summary && index === state.act ? 'current' : state.completed.includes(item.id) || summary ? 'done' : 'upcoming';
      return `<span class="act-segment" data-status="${status}"></span>`;
    }).join('')}</span>
  </button>`;
}

// The opening step: a 24px circle per step. The current one is accent with an ink line, a finished one is ink with a check.
function stepper() {
  return `<ol class="stepper" aria-label="שלבי הפתיחה">${steps.map((label, index) => {
    const number = index + 1;
    const status = number === state.step ? ' aria-current="step"' : number < state.step ? ' class="is-done"' : '';
    return `<li${status}><span class="step-number" aria-hidden="true">${number < state.step ? '' : number}</span><span class="step-label">${label}${number < state.step ? '<span class="sr-only"> · הושלם</span>' : ''}</span></li>`;
  }).join('')}</ol>`;
}

function addressChoices(context = 'onboarding') {
  // In the menu the address is a segmented control of three; the same radios, so the change applies at once.
  if (context === 'menu') {
    return `<fieldset class="address-field"><legend class="sr-only">לשון הפנייה</legend><div class="segmented">
      ${Object.entries(addressModes).map(([mode, label]) => `<label class="segment">
        <input type="radio" name="address" value="${mode}" ${state.address === mode ? 'checked' : ''}><span>${label}</span>
      </label>`).join('')}
    </div></fieldset>`;
  }
  const descriptive = { f: 'אתן', m: 'אתם', x: 'ניסוח ניטרלי' };
  return `<fieldset class="address-field"><legend${context === 'onboarding' ? '' : ' class="sr-only"'}>לשון הפנייה</legend><div class="choice-grid address-choices">
    ${Object.entries(addressModes).map(([mode, label]) => `<label class="choice">
      <input type="radio" name="address" value="${mode}" ${state.address === mode ? 'checked' : ''}>
      <span><strong>${label}</strong>${context === 'onboarding' ? `<small>${descriptive[mode]}</small>` : ''}</span>
    </label>`).join('')}
  </div></fieldset>`;
}

function addressExample() {
  return t('בחרו קלף שנעים לכן להתחיל איתו.', 'בחרו קלף שנעים לכם להתחיל איתו.', 'אפשר לבחור קלף שמרגיש נעים לפתיחה.');
}

function renderOnboard() {
  const agreements = [
    ['בלי לתקן ובלי לייעץ', t('כשאחת מדברת, השנייה מקשיבה.', 'כשאחד מדבר, השני מקשיב.', 'בכל תור יש מקום לדבר ומקום להקשיב.')],
    ['יש מקום לכל תשובה', t('גם ״עוד לא יודעת״ היא תשובה שלמה.', 'גם ״עוד לא יודע״ היא תשובה שלמה.', 'גם ״עוד אין לי תשובה״ היא תשובה שלמה.')],
    ['מותר לדלג בלי להסביר', 'אפשר לבחור קלף אחר, לעצור או לסיים בכל שלב.'],
  ];
  let content;
  if (state.step === 1) {
    content = `
      <h1 id="setup-title" tabindex="-1" data-focus>עם מי הערב הזה?</h1>
      <p class="lede">אפשר לכתוב שמות או כינויים, כדי שיהיה ברור של מי התור.</p>
      <div class="name-grid">${state.names.map((name, index) => `<label><span><span class="name-label" data-index="${index}">${nameFieldLabel(index)}</span> · <small>לא חובה</small></span>
        <input name="name-${index}" data-name-index="${index}" maxlength="36" dir="auto" autocomplete="off" placeholder="${index ? 'למשל נועה' : 'למשל רוני'}" value="${escape(name)}"></label>`).join('')}</div>
      ${addressChoices()}
      <p class="example" id="address-example"><span class="example-label">כך זה יישמע:</span> <span id="address-example-text">${addressExample()}</span></p>
      <p class="privacy-note">השמות נשמרים רק בדפדפן הזה.</p>`;
  } else if (state.step === 2) {
    content = `
      <h1 id="setup-title" tabindex="-1" data-focus>הסכם קטן לפני הקלף הראשון</h1>
      <p class="lede">אפשר לקרוא יחד בקול ולסמן כל סעיף.</p>
      <div class="agreement-list">${agreements.map(([title, detail], index) => `<label class="agreement">
        <input type="checkbox" data-agreement="${index}" ${state.agreed[index] ? 'checked' : ''}><span><strong>${title}</strong><small>${detail}</small></span></label>`).join('')}</div>`;
  } else {
    content = `
      <h1 id="setup-title" tabindex="-1" data-focus>באיזה קצב לשחק?</h1>
      <p class="lede">המספר הוא רק הצעה, ואפשר לעצור בכל שלב.</p>
      <fieldset><legend class="sr-only">בחירת קצב</legend><div class="choice-grid pace-choices">
        <label class="choice"><input type="radio" name="pace" value="3" ${state.pace === 3 ? 'checked' : ''}>
          <span><strong>ערב קליל</strong><small>3 קלפים למערכה · כ־45 דקות</small></span></label>
        <label class="choice"><input type="radio" name="pace" value="5" ${state.pace === 5 ? 'checked' : ''}>
          <span><strong>ערב מלא</strong><small>5 קלפים למערכה · עד כשעתיים</small></span></label>
      </div></fieldset>`;
  }
  const locked = state.step === 2 && !state.agreed.every(Boolean);
  // One panel card on the table, the same size on every step, so the footer row inside it never moves:
  // "הבא" at the end (left), "חזרה" at the start (right) from step 2.
  app.innerHTML = `<form id="setup-form" class="onboard-shell" novalidate>
    <div class="onboard-body"><div class="onboard-stage">
      <div class="onboard-scroll">${stepper()}
        <section class="setup-panel" aria-labelledby="setup-title">${content}</section>
      </div>
      <div class="onboard-footer"><div class="onboard-footer-inner">
        ${state.step > 1 ? button('חזרה', 'back', 'secondary back-arrow onboard-back') : ''}
        <p class="remaining" id="setup-remaining" tabindex="-1" aria-live="polite">${state.step === 2 ? remainingText() : ''}</p>
        <button class="primary onboard-next" type="submit" aria-describedby="setup-remaining"${locked ? ' aria-disabled="true"' : ''}>${state.step === 3 ? 'למערכה הראשונה' : 'הבא'}</button>
      </div></div>
    </div></div>
  </form>`;
}

function remainingText() {
  const left = state.agreed.filter(agreed => !agreed).length;
  if (!left) return '';
  return left === 1 ? 'נשאר סעיף אחד לסמן' : `נשארו ${left} סעיפים לסמן`;
}

function chapterAt(index = state.act) {
  return chapters[index];
}

function cardAt() {
  return chapterAt().cards.find(card => card.id === state.current);
}

// Who opened the open card. Saves from before V2 have no opener: there, a passed turn meant the partner was answering.
function openerOf() {
  return state.opener ?? (state.spoke ? 1 - state.turn : state.turn);
}

// Only a turn that just passed animates the toggle, not every redraw of it.
let turnMotion = false;

// The turn toggle: both names as a segmented control. Tapping the other name passes the turn to them.
function turnToggle() {
  return `<div class="turn-block"><p class="aids-label" aria-hidden="true">של מי התור?</p>
    <div class="turn-toggle" role="radiogroup" aria-label="של מי התור">${[0, 1].map(index => {
      const active = index === state.turn;
      const moved = active && turnMotion ? ' is-new' : '';
      return `<button type="button" role="radio" aria-checked="${active}" class="turn-segment role-chip ${active ? 'role-speaker' : 'role-listener'}${moved}"${active ? '' : ' data-action="turn"'}><bdi>${escape(nameFor(index))}</bdi>${active ? `<span class="sr-only"> · ${roleName()}</span>` : ''}</button>`;
    }).join('')}</div></div>`;
}

// The menu: one drawer from the end side (left), over the game and the summary.
function drawerMarkup() {
  const summary = state.screen === 'summary';
  return `<aside id="game-rail" class="game-rail" data-open="${railOpen}" aria-labelledby="rail-heading">
    <div class="drawer-head"><h2 id="rail-heading" tabindex="-1">התפריט</h2>${closeButton('rail-close', 'לסגור את התפריט')}</div>
    <section class="drawer-section" aria-labelledby="drawer-acts"><h3 id="drawer-acts" class="drawer-title">המערכות</h3>
    <ol class="chapter-list">${chapters.map((chapter, index) => {
      const here = index === state.act;
      const started = chapter.cards.some(card => state.seen.includes(card.id));
      const status = here ? 'active' : state.completed.includes(chapter.id) ? 'done' : started ? 'started' : 'upcoming';
      const note = { active: 'כאן עכשיו', done: 'הסתיימה', started: 'התחלנו', upcoming: '' }[status];
      const noteMarkup = status === 'active' ? `<span class="tag here-tag">${note}</span>` : note ? `<small>${note}</small>` : '';
      const contents = `<span class="chapter-num" aria-hidden="true">${systemIcon(index)}</span>
        <span class="chapter-meta"><strong>${cardText(chapter.title)}</strong>${noteMarkup}</span>`;
      return here && !summary ? `<li class="chapter-item" data-status="active" aria-current="step">${contents}</li>` :
        `<li>${button(contents, 'jump-ask', 'chapter-item chapter-link', `data-status="${status}" data-index="${index}"${here ? ' aria-current="step"' : ''}`)}</li>`;
    }).join('')}</ol></section>
    <section class="drawer-section" aria-labelledby="drawer-address"><h3 id="drawer-address" class="drawer-title">לשון הפנייה</h3>
      ${addressChoices('menu')}</section>
    <section class="drawer-section" aria-labelledby="drawer-notes"><h3 id="drawer-notes" class="drawer-title">התובנות שלנו</h3>
      ${state.notes.length ? `${notesMarkup()}<p class="privacy-note">התובנות נשמרות בדפדפן הזה.</p>` : '<p class="drawer-empty">תובנות שנשמרות מהקלף יופיעו כאן.</p>'}</section>
    <section class="drawer-section drawer-foot" aria-labelledby="drawer-end"><h3 id="drawer-end" class="drawer-title">סיום הערב</h3>
      <div class="drawer-links">${summary ? '' : button('לסיים את הערב', 'finish-ask', 'quiet-link rail-finish')}
      ${button('להתחיל ערב חדש', 'reset-ask', 'quiet-link')}</div></section>
  </aside><div class="rail-scrim" aria-hidden="true"></div>`;
}

function renderGame() {
  const chapter = chapterAt();
  const card = cardAt();
  const onCard = state.phase === 'card' && card;
  if (onCard && state.opener == null) state.opener = openerOf();
  app.innerHTML = `${drawerMarkup()}<div class="game-layout" data-phase="${escape(state.phase)}">
    ${onCard ? `<aside class="table-aids" aria-label="עזרים לשיחה">
      ${turnToggle()}
      <section class="hint-panel" aria-label="קצה חוט">${hintMarkup(card)}</section>
      ${listenerMarkup(card)}
      ${inlineDepthMarkup(chapter)}
    </aside>` : ''}
    <section class="stage" aria-label="שולחן המשחק">${stageMarkup(chapter, card)}</section>
  </div>`;
  const content = app.querySelector('.card-content');
  if (content) contentWatch?.observe(content);
}

// A card taller than the stage scrolls only its middle; a soft fade at the bottom says there is more.
function markScroll(content) {
  const more = content.scrollHeight - content.clientHeight - content.scrollTop > 2;
  content.classList.toggle('has-more', more);
  content.classList.toggle('has-less', content.scrollTop > 2);
}
const contentWatch = typeof ResizeObserver === 'function' ? new ResizeObserver(entries => {
  for (const entry of entries) markScroll(entry.target);
}) : null;
document.addEventListener('scroll', event => {
  if (event.target.classList?.contains('card-content')) markScroll(event.target);
}, { capture: true, passive: true });

// Cards still to come before the checkpoint: the open card is already out of the deck and not yet counted.
function deckMarkup(chapter) {
  const unseen = chapter.cards.filter(card => !state.seen.includes(card.id)).length;
  const left = Math.min(unseen, state.pace - state.count - 1);
  if (left <= 0) return '';
  return `<small class="deck-count">${left === 1 ? 'עוד קלף אחד במערכה' : `עוד ${left} קלפים במערכה`}</small>`;
}

function stageMarkup(chapter, card) {
  if (state.phase === 'intro') return chapterIntro(chapter);
  if (state.phase === 'draw') return drawMarkup(chapter);
  if (state.phase === 'checkpoint') return checkpoint(chapter);
  if (state.phase === 'bridge') return `<article class="chapter-intro">
    <p class="card-symbol">${systemIcon(depthAct)}</p><h1 tabindex="-1" data-focus>רגע של אוויר</h1>
    <p>אפשר לקחת לגימה ולחשוב על משהו קטן ונעים מהיום.</p>
    <div class="actions">${button('לבחירת קלף', 'draw', 'primary')}${button('למערכה הבאה', 'next-act', 'secondary')}</div></article>`;
  return openCard(chapter, card);
}

// The chapter card's sentence and tags, per act (docs/COPY-V2.md). Written in the first person plural, so one wording fits every address.
// Said wherever the depth act opens: the game holds a conversation, not therapy.
const safetyNote = 'המשחק הוא שיחה, לא טיפול. אם עלה משהו גדול, מותר לעצור כאן ולתת לו מקום גם אחר כך: לבד, יחד, או עם מישהו שיודע ללוות.';

const gateCopy = [
  ['נתחיל בקלילות, עם דברים קטנים שלא יצא לשאול עליהם לאחרונה.', 'שאלות קלות', 'שיחה · סקאלה · בחירה'],
  ['נחזור בעדינות לימים שבהם כבר ידענו מה מדליק אותנו.', 'שאלות אישיות יותר', 'שיחה · דימוי · בחירה'],
  ['נניח בצד את התוכניות לחמש שנים ונדבר על מה מושך, מה מכבה ומה עוד מותר לא לדעת.', 'שאלות אישיות יותר', 'שיחה · סקאלה · בחירה'],
  ['ניגע ברכות במשקל שקט מהעבר, עם סקאלות תחושה ורגעי אוויר.', 'שאלות אישיות יותר', 'עומק · סקאלה · רגעי אוויר'],
  ['נאסוף מה משך אותנו הערב ונבחר ניסוי קטן אחד, בלי התחייבויות גדולות.', 'שאלות קלות', 'שיחה · בחירה'],
];

function chapterTags(chapter) {
  const [, depth, kinds] = gateCopy[state.act] || gateCopy[0];
  const unseen = chapter.cards.filter(card => !state.seen.includes(card.id)).length;
  const tonight = Math.max(0, Math.min(state.pace - state.count, unseen));
  const count = tonight === 1 ? 'קלף אחד במערכה' : `${tonight} קלפים במערכה`;
  return [count, chapter.isDeep && state.depth === 'soft' ? 'שאלות רכות' : depth, kinds];
}

// The gate is a chapter card: what waits in the act at the start side, and a dark art tile at the end side.
function chapterIntro(chapter) {
  const deep = chapter.isDeep;
  const depthApproved = deep && state.depth === 'full';
  const sentence = (gateCopy[state.act] || gateCopy[0])[0];
  // The depth gate: one row, the primary at the end (left) and the secondary at the start (right); "למערכה הבאה" quiet under it.
  const actions = deep ? `<div class="depth-paths">
      <div class="actions depth-row">${depthApproved
        ? button('להמשיך בשאלות רכות', 'depth-soft', 'secondary') + button('לבחירת קלף', 'draw', 'primary')
        : button('לבדוק אם מתאים להעמיק', 'depth-ask', 'secondary') + button('להמשיך בשאלות רכות', 'depth-soft', 'primary', 'aria-describedby="soft-note"')}</div>
      ${depthApproved ? '' : '<p class="action-note" id="soft-note">נשארים במערכה, בניסוח עדין יותר.</p>'}
      ${button('למערכה הבאה', 'depth-pass', 'quiet-link depth-pass')}
      <p class="action-note safety-note">${safetyNote}</p></div>` :
    `<div class="actions">${button('לבחירת קלף', 'draw', 'primary')}</div>`;
  return `<article class="chapter-card">
    <div class="chapter-info">
      <p class="eyebrow">מערכה ${state.act + 1} מתוך ${chapters.length}</p>
      <h1 tabindex="-1" data-focus>${cardText(chapter.title)}</h1>
      <p class="chapter-lede">${sentence}</p>
      ${deep ? `<p class="chapter-depth">${depthApproved ? 'שני הצדדים הסכימו להעמיק.' : 'אפשר להמשיך בשאלות רכות, או לפתוח שאלות עומק אם שני הצדדים מסכימים.'}</p>` : ''}
      <ul class="tags" aria-label="מה מחכה במערכה">${chapterTags(chapter).map(tag => `<li class="tag">${tag}</li>`).join('')}</ul>
      ${actions}
      <details class="fold chapter-more"><summary>עוד על המערכה</summary>
        <div class="fold-body"><p>${cardText(chapter.description)}</p>${chapter.tip ? `<p>${cardText(chapter.tip)}</p>` : ''}</div></details>
    </div>
    <div class="chapter-art" aria-hidden="true"><img src="assets/game/icons/${chapterSymbols[state.act]}.svg" alt="" width="200" height="200"></div>
  </article>`;
}

function drawMarkup(chapter) {
  const offer = state.offered.map(id => chapter.cards.find(card => card.id === id)).filter(Boolean);
  // "למערכה הבאה" waits until at least one card in this act was opened.
  const opened = chapter.cards.some(card => state.seen.includes(card.id));
  return `<article class="draw-area"><h1 tabindex="-1" data-focus>${offer.length === 1 ? 'נשאר קלף אחד במערכה' : 'בוחרים קלף אחד'}</h1>
    <p>${offer.length === 1 ? 'אפשר לפתוח אותו או להמשיך הלאה.' : 'הרמז אומר על מה הקלף, והתג אומר איך עונים עליו.'}</p>
    <div class="draw-grid">${offer.map(card => `<button class="card-back" type="button" data-action="reveal" data-id="${escape(card.id)}" aria-label="לפתוח: ${cardText(card.cue)} · ${drawLabel(card, chapter)}">
      <span class="back-design" aria-hidden="true"></span>
      <span class="back-cue">${cardText(card.cue)}</span><span class="back-label tag">${drawLabel(card, chapter)}</span></button>`).join('')}</div>
    ${opened ? button(state.act === chapters.length - 1 ? 'לסיכום הערב' : 'למערכה הבאה', 'next-act', 'quiet-link draw-next') : ''}</article>`;
}

function drawLabel(card, chapter) {
  if (card.kind === 'deep') return state.depth === 'soft' ? 'זווית רכה' : 'שאלת עומק';
  if (card.kind === 'relief') return 'רגע של אוויר';
  if (card.kind === 'guess') return 'ניחוש';
  if (['spectrum', 'imagery', 'wordpick'].includes(card.kind)) return 'בחירה על המסך';
  return chapter.isDeep ? 'שאלה רכה' : 'שאלה לשיחה';
}

function checkpoint(chapter) {
  const more = chapter.cards.some(card => !state.seen.includes(card.id));
  const last = state.act === chapters.length - 1;
  const title = more ? 'יש מקום לעוד קלף?' : 'המערכה הזאת הסתיימה';
  return `<article class="chapter-intro checkpoint"><p class="card-symbol">${systemIcon(state.act)}</p>
    <h1 tabindex="-1" data-focus>${title}</h1>
    <p>${more ? 'אפשר לעצור כאן עם מה שעלה, או לפתוח עוד קלף אחד.' : 'אפשר לקחת רגע לפני שממשיכים.'}</p>
    <div class="actions">${button(last ? 'לסיכום הערב' : 'למערכה הבאה', 'next-act', 'primary')}
    ${more ? button('לפתוח עוד קלף', 'draw', 'secondary') : ''}</div></article>`;
}

// "גם רוני רוצה לענות? נגעו בשם שלה", until the partner who did not open the card has had the turn.
function turnInvite() {
  const other = 1 - openerOf();
  if (state.spoke || state.turn === other) return '';
  const answered = state.selection !== null || state.hint !== null || performance.now() >= inviteReadyAt;
  if (!answered) {
    scheduleInvite();
    return '';
  }
  const whose = { f: ' שלה', m: ' שלו', x: ' במתג' }[state.address];
  return `גם <bdi>${escape(nameFor(other))}</bdi> רוצה לענות? נגעו בשם${whose}.`;
}

// A spoken answer leaves no trace on the screen, so a while after the reveal counts as the first answer too.
const INVITE_DELAY = 20000;
let inviteReadyAt = performance.now() + INVITE_DELAY;
let inviteTimer;
function scheduleInvite() {
  clearTimeout(inviteTimer);
  inviteTimer = setTimeout(refreshInvite, Math.max(0, inviteReadyAt - performance.now()) + 20);
}

// Updates only the invitation line, so a timer or a choice never redraws the card.
function refreshInvite() {
  const line = app.querySelector('.stage-actions .turn-hint');
  if (!line || state.phase !== 'card') return;
  const invite = turnInvite();
  line.innerHTML = invite;
  if (invite) line.removeAttribute('data-empty');
  else line.setAttribute('data-empty', 'true');
}

function openCard(chapter, card) {
  const wording = state.soften && card.softAlt ? card.softAlt : card;
  const labels = { spectrum: 'קלף סקאלה', imagery: 'קלף דימוי', wordpick: 'קלף מילים', guess: 'קלף ניחוש', relief: 'רגע של אוויר', deep: state.soften ? 'זווית רכה' : 'קלף עומק' };
  const motion = revealMotion ? ' is-revealed' : '';
  revealMotion = false;
  const invite = turnInvite();
  return `<div class="card-unit"><article class="open-card${motion}" data-kind="${escape(card.kind)}">
    <div class="card-head" aria-hidden="true"><img class="card-head-symbol" src="assets/game/icons/${chapterSymbols[state.act]}.svg" alt="" width="160" height="160"></div>
    <div class="card-content">
    <p class="card-top">${systemIcon(state.act)}<span>${labels[card.kind] || 'קלף שיחה'}</span><span>${cardText(card.cue)}</span>${deckMarkup(chapter)}</p>
    <h1 class="card-title" tabindex="-1" data-focus>${cardText(wording.q)}</h1>
    ${wording.sub ? `<p class="card-instruction">${cardText(wording.sub)}</p>` : ''}
    <div class="card-quick-actions">
      ${button('קצה חוט', 'mobile-hint', 'quiet-link mobile-card-hint')}
    </div>
    ${widgetMarkup(card)}</div>
    <div class="card-actions">
      ${button(`${icon('note')}<span>לשמור תובנה</span>`, 'note', 'quiet card-note')}
      ${button(`${icon('skip')}<span>לדלג בלי להסביר</span>`, 'skip', 'quiet card-skip')}
      ${card.softAlt && !state.soften ? button(`${icon('soften')}<span>לזווית רכה</span>`, 'soften', 'quiet card-soften') : ''}
    </div>
  </article><div class="stage-actions">
    ${button('לקלף הבא', 'complete', 'primary')}
    <p class="turn-hint" role="status"${invite ? '' : ' data-empty="true"'}>${invite}</p>
  </div></div>`;
}

function depthChoiceFields(choices, attribute, label, nameOnly = false) {
  const text = index => nameOnly
    ? `<span class="consent-name"><bdi>${escape(nameFor(index))}</bdi><span class="sr-only"> · ${label}</span></span>`
    : `<span><bdi>${escape(nameFor(index))}</bdi> · ${label}</span>`;
  return choices.map((checked, index) => `<label class="agreement">
    <input type="checkbox" ${attribute}="${index}" ${checked ? 'checked' : ''}>
    ${text(index)}
  </label>`).join('');
}

function inlineDepthStatus() {
  const count = inlineDepthChoices.filter(Boolean).length;
  return ['מעמיקים רק אם שני הצדדים מסמנים.', 'אפשר בהחלט להישאר עם הקלף הזה.', 'שני הצדדים מסכימים. עוברים רק בלחיצה.'][count];
}

// The consent component: a title, a folded explanation, one switch per partner, and a separate tap to move.
function inlineDepthMarkup(chapter) {
  if (chapter.isDeep || depthAct < 0 || chapters[depthAct].cards.every(card => state.seen.includes(card.id))) return '';
  const agreed = inlineDepthChoices.every(Boolean);
  return `<section class="inline-depth${agreed ? ' is-agreed' : ''}" aria-labelledby="inline-depth-title">
    <h2 id="inline-depth-title">${icon('pair')}<span>להעמיק יחד?</span></h2>
    <details class="consent-more"><summary>מה זה אומר?</summary>
      <p>שכבת העומק היא מערכה נפרדת, עם שאלות אישיות יותר. עוברים אליה רק אם שני הצדדים מסמנים, ואפשר לחזור לכאן מהתפריט.</p></details>
    <fieldset class="inline-depth-choices"><legend class="sr-only">הסכמה נפרדת להעמקה</legend>
      ${depthChoiceFields(inlineDepthChoices, 'data-inline-depth-choice', 'מתאים לי להעמיק', true)}
    </fieldset>
    <div class="inline-depth-footer">
      <p id="inline-depth-status" role="status">${inlineDepthStatus()}</p>
      ${button('לשכבת העומק', 'inline-depth-full', 'secondary', `aria-describedby="inline-depth-status" ${agreed ? '' : 'disabled'}`)}
    </div>
  </section>`;
}

function optionLabel(option) {
  return typeof option === 'string' ? option : option.label || option.text || '';
}

function widgetMarkup(card) {
  if (card.kind === 'spectrum') {
    const value = state.selection?.value ?? 50;
    return `<div class="widget spectrum"><label for="spectrum">אפשר לענות על הסקאלה</label>
      <input id="spectrum" type="range" min="0" max="100" step="1" value="${value}" dir="ltr" style="--fill: ${value}%"
        aria-describedby="spectrum-start spectrum-end" aria-valuetext="${escape(spectrumText(card, value))}">
      <div class="spectrum-labels" dir="ltr"><span dir="rtl" id="spectrum-start">${cardText(card.leftLabel)}</span><span dir="rtl" id="spectrum-end">${cardText(card.rightLabel)}</span></div>
      ${state.selection ? '<p class="range-done">הבחירה נקלטה</p>' : button('זה המקום שלי כרגע', 'range-confirm', 'quiet-link check-mark range-confirm')}
      <div id="widget-feedback" aria-live="polite">${selectionMarkup(card)}</div></div>`;
  }
  const choices = card.kind === 'imagery' ? card.images : card.kind === 'wordpick' ? card.words :
    card.kind === 'guess' ? card.options || card.guesses : null;
  if (!choices?.length) return '';
  return `<div class="widget ${escape(card.kind)}">
    <div class="widget-options">${choices.map((option, index) => {
      const pictogram = imageryIcons.has(option.icon)
        ? `<img class="imagery-icon" src="assets/game/icons/imagery/${option.icon}.svg" alt="" width="24" height="24">` : '';
      return button(`${pictogram}<span>${cardText(optionLabel(option))}</span>`,
        'pick', 'chip', `data-index="${index}" aria-pressed="${state.selection?.value === index}"`);
    }).join('')}</div>
    <div id="widget-feedback" aria-live="polite">${selectionMarkup(card)}</div>
  </div>`;
}

function selectionDetail(card, value) {
  if (card.kind === 'spectrum') return card.responses.find(response => value <= response.max) || card.responses.at(-1);
  if (card.kind === 'imagery') return card.images[value];
  if (card.kind === 'wordpick') {
    const word = card.words[value];
    const reflection = deck.wordReflections[word];
    return { label: word, theme: reflection?.theme || word, text: reflection?.text || 'לפעמים מילה אחת כבר פותחת דלת לשיחה.', followup: 'מה במילה הזאת מרגיש קרוב כרגע?' };
  }
  if (card.kind === 'guess') return { text: 'זו אפשרות אחת. עכשיו אפשר לשמוע מה באמת מרגיש קרוב.', followup: 'היה משהו מפתיע בתשובה?' };
  return {};
}

// VoiceOver reads the side of the scale instead of a bare number.
function spectrumText(card, value) {
  const first = card.responses?.[0]?.max ?? 33;
  const middle = card.responses?.at(-2)?.max ?? 66;
  const side = label => `נוטה לצד ״${window.GAME_TEXT(label ?? '', state.address)}״`;
  if (value <= first) return side(card.leftLabel);
  if (value > middle) return side(card.rightLabel);
  return 'באמצע הסקאלה';
}

function selectionMarkup(card) {
  if (!state.selection) return '<div class="widget-response" hidden></div>';
  const detail = selectionDetail(card, state.selection.value);
  return `<div class="widget-response"><p>${cardText(detail.text || detail.reply)}</p>
    ${detail.followup ? `<p>${cardText(detail.followup)}</p>` : ''}</div>`;
}

function startersFor(card) {
  const tailored = window.CARD_STARTERS?.[state.soften ? card.id + ':soft' : card.id];
  if (tailored?.length) return tailored;
  const local = (state.soften && card.softAlt?.starters) || card.starters || [];
  return local.length ? local : deck.starters[chapterAt().id] || deck.starters[chapterAt().number] || [];
}

function hintMarkup(card, mobile = false) {
  const starters = startersFor(card);
  const chosen = state.hint !== null && starters[state.hint];
  const optionsId = mobile ? 'mobile-hint-options' : 'hint-options';
  const open = mobile || state.hintOpen;
  return `${mobile ? '' : '<h2 class="aids-title">קצה חוט</h2>'}
    <p class="hint-empty">מילה אחת יכולה להספיק.</p>
    ${!mobile && starters.length ? button(`<span>התחלות משפט</span><span class="fold-mark" aria-hidden="true"></span>`, 'hint', 'hint-toggle',
      `aria-expanded="${state.hintOpen}" aria-controls="${optionsId}"`) : ''}
    ${open && starters.length ? `<div id="${optionsId}" class="hint-options">${starters.map((starter, index) =>
      button(cardText(starter.label), 'starter', 'hint-choice', `data-index="${index}" aria-pressed="${state.hint === index}"`)).join('')}
      <div class="hint-reply" aria-live="polite">${chosen ? `<div class="reflection"><p>${cardText(chosen.reply)}</p>${chosen.followup ? `<p>${cardText(chosen.followup)}</p>` : ''}</div>` : ''}</div></div>` : `<div id="${optionsId}" hidden></div>`}
    ${mobile ? listenerMarkup(card) : ''}`;
}

// The question for the one who listens. In the panel it follows the hint; in the portrait sheet it heads the other column.
function listenerMarkup(card) {
  const listener = (state.soften && card.softAlt?.hint) || card.hint;
  return listener ? `<section class="listener" aria-label="רמז הקשבה"><h3>להקשבה · <bdi>${escape(nameFor(1 - state.turn))}</bdi></h3><p>${cardText(listener)}</p></section>` : '';
}

// Each marked choice with the cue of its card: "מזג אוויר פנימי · באמצע הסקאלה".
function markedChoices() {
  const cues = new Map(chapters.flatMap(chapter => chapter.cards.map(card => [card.id, card.cue])));
  const seen = new Set();
  return state.picks.filter(pick => typeof pick?.label === 'string' && pick.label && typeof pick.key === 'string').map(pick => {
    const cue = cues.get(pick.key.split(':')[0]);
    const text = `${cue ? `${window.GAME_TEXT(cue, state.address)} · ` : ''}${window.GAME_TEXT(pick.label, state.address)}`;
    if (seen.has(text)) return null;
    seen.add(text);
    return text;
  }).filter(Boolean);
}

function renderSummary() {
  const themes = repeatedThemes();
  const reflection = eveningReflection(themes);
  const marked = markedChoices();
  railOpen = false;
  app.innerHTML = `<div class="summary-scroll"><section class="summary-panel" aria-labelledby="summary-title">
    <div class="summary-head">
      <div><p class="eyebrow">סגירת הערב</p>
      <h1 id="summary-title" tabindex="-1" data-focus>הערב שלנו</h1>
      <p class="lede">רגע להניח את הקלפים ולשים לב למה שעלה.</p></div>
      ${closeButton('resume-game', 'לסגור את הסיכום ולחזור למשחק')}
    </div>
    <details class="fold" open><summary>מה עלה הערב</summary><div class="fold-body">
      ${themes.length ? `<ul class="tags summary-themes" aria-label="נושאים שחזרו">${themes.map(theme => `<li class="tag">${cardText(deck.eveningReflections[theme]?.label || theme)}</li>`).join('')}</ul>` : ''}
      ${marked.length ? `<ul class="summary-choices">${marked.map(text => `<li>${escape(text)}</li>`).join('')}</ul>
        <p class="summary-explain">מתוך מה שסימנו על המסך.</p>` : '<p>הערב עבר בשיחה, בלי בחירות על המסך.</p>'}
    </div></details>
    <details class="fold"><summary>התובנות שלנו${state.notes.length ? ` <span class="fold-count">${state.notes.length}</span>` : ''}</summary><div class="fold-body">
      ${state.notes.length ? notesMarkup() : '<p>לא נשמרו תובנות הערב, וזה בסדר.</p>'}
      ${button('להוסיף תובנה', 'note', 'quiet-link')}
    </div></details>
    <details class="fold"><summary>משהו קטן לשבוע</summary><div class="fold-body"><p>${reflection.step}</p></div></details>
    <div class="actions">${button('להעתיק את הסיכום', 'copy', 'primary')}${button('לחזור למשחק', 'resume-game', 'secondary back-arrow')}</div>
    <p class="privacy-note">בלי הקלטה: השמות, הבחירות והתובנות נשמרים רק בדפדפן הזה.</p>
    <div class="summary-foot">${button('להתחיל ערב חדש', 'reset-ask', 'quiet-link')}</div>
  </section></div>`;
}

function repeatedThemes() {
  const frequencies = new Map();
  for (const pick of state.picks) if (typeof pick?.theme === 'string') frequencies.set(pick.theme, (frequencies.get(pick.theme) || 0) + 1);
  return [...frequencies].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([theme]) => theme);
}

function eveningReflection(themes) {
  return deck.eveningReflections[themes[0]] || deck.eveningReflections.default;
}

function notesMarkup() {
  return `<ul class="notes-list">${state.notes.map(note => `<li>${escape(note)}</li>`).join('')}</ul>`;
}

function openDialog(type, trigger) {
  dialogType = type;
  // One layer at a time: the menu closes under a dialog or sheet, and floating notices go away.
  if (railOpen || trigger?.closest?.('#game-rail')) {
    setRail(false, false);
    trigger = header.querySelector('.header-menu') || trigger;
  }
  clearNotice();
  returnFocus = trigger;
  if (type === 'note') noteDraft = '';
  if (type === 'depth') depthChoices = [false, false];
  renderDialog();
  dialog.showModal();
}

function dialogActions(primary, secondary = '') {
  return `<div class="dialog-actions">${primary}${secondary}</div>`;
}

// What the X says it does, per layer.
const closeLabels = {
  note: 'לסגור בלי לשמור', 'mobile-hint': 'לסגור ולחזור לקלף', pause: 'לסגור ולחזור לקלפים',
  jump: 'לסגור ולהישאר במערכה הזאת', depth: 'לסגור בלי לבחור', finish: 'לסגור ולהמשיך לשחק', reset: 'לסגור בלי למחוק',
};

function renderDialog() {
  let title;
  let body;
  if (dialogType === 'pause') {
    title = 'רגע של שקט';
    body = `<p>אפשר להניח את המסך ולשבת רגע יחד.</p>
      <p>אפשר גם לסגור את המסך. הכול נשמר בדפדפן הזה, וממשיכים בדיוק מאותו קלף.</p>
      ${dialogActions(button('לחזור לקלפים', 'dismiss', 'primary'))}`;
  } else if (dialogType === 'depth') {
    title = 'מתאים לפתוח שאלות עומק?';
    body = `<p>${t('כל אחת מסמנת לעצמה אם זה מתאים עכשיו. כששתיכן מסמנות, אפשר לפתוח את קלפי העומק.',
      'כל אחד מסמן לעצמו אם זה מתאים עכשיו. כששניכם מסמנים, אפשר לפתוח את קלפי העומק.',
      'כל צד מסמן לעצמו אם זה מתאים עכשיו. כשיש שני סימונים, אפשר לפתוח את קלפי העומק.')}</p>
      <fieldset class="agreement-list depth-choice"><legend class="sr-only">הבחירה של כל צד</legend>
      ${depthChoiceFields(depthChoices, 'data-depth-choice', 'מתאים לי להעמיק')}</fieldset>
      <div class="dialog-actions depth-actions">${button('לפתוח קלפי עומק', 'depth-full', 'primary', depthChoices.every(Boolean) ? '' : 'disabled')}${button('להמשיך בשאלות רכות', 'depth-soft', 'secondary')}</div>
      <div class="dialog-more">${button('למערכה הבאה', 'depth-pass', 'quiet-link')}</div>
      <p class="action-note safety-note">${safetyNote}</p>`;
  } else if (dialogType === 'mobile-hint') {
    title = 'קצה חוט';
    const card = cardAt();
    const wording = state.soften && card.softAlt ? card.softAlt : card;
    body = `${wording.sub ? `<p>${cardText(wording.sub)}</p>` : ''}${hintMarkup(card, true)}${dialogActions(button('לחזור לקלף', 'dismiss', 'primary'))}`;
  } else if (dialogType === 'note') {
    title = 'מה כדאי לשמור מהשיחה?';
    body = `<form id="note-form"><label for="note-draft">תובנה קצרה</label>
      <textarea id="note-draft" maxlength="500" rows="4" placeholder="מילה, משפט או רגע שנעים לזכור">${escape(noteDraft)}</textarea>
      <p class="privacy-note">התובנה תישמר בדפדפן הזה.</p>
      ${dialogActions(`<button class="primary" type="submit" ${noteDraft.trim() ? '' : 'disabled'}>לשמור</button>`)}
      </form>`;
  } else if (dialogType === 'finish') {
    title = 'לסיים את הערב?';
    body = `<p>הבחירות והתובנות יחכו בסיכום, ומשם אפשר גם לחזור לשחק.</p>
      ${dialogActions(button('לסיכום הערב', 'finish', 'primary'), button('להמשיך לשחק', 'dismiss', 'secondary'))}`;
  } else if (dialogType === 'jump') {
    title = `לעבור ל״${cardText(chapterAt(jumpTarget).shortTitle || chapterAt(jumpTarget).title)}״?`;
    body = `<p>אפשר לחזור לכאן מהתפריט ולהמשיך מאותו מקום.</p>
      ${dialogActions(button('לעבור למערכה', 'jump', 'primary'), button('להישאר כאן', 'dismiss', 'secondary'))}`;
  } else if (dialogType === 'reset') {
    title = 'להתחיל ערב חדש?';
    const summaryTip = state.screen === 'summary' && launch.hidden ? '<p>כדאי להעתיק את הסיכום לפני כן.</p>' : '';
    body = `<p>ערב חדש ימחק מהדפדפן הזה את השמות, הבחירות והתובנות, ואי אפשר לשחזר אותם.</p>${summaryTip}
      ${dialogActions(button('להתחיל ערב חדש', 'reset', 'primary'), button('לא עכשיו', 'dismiss', 'secondary', 'autofocus'))}`;
  }
  // The finish question is a calm sheet from the bottom, not a warning in the middle.
  dialog.classList.toggle('is-sheet', dialogType === 'finish');
  dialog.innerHTML = `<div class="dialog-content"><div class="dialog-head"><h2 id="dialog-title">${title}</h2>${closeButton('dismiss', closeLabels[dialogType])}</div>${body}</div>`;
}

function closeDialog(restoreFocus = true) {
  if (dialog.open) dialog.close();
  dialogType = '';
  if (restoreFocus && returnFocus?.isConnected) returnFocus.focus();
  returnFocus = null;
}

// The menu is a drawer over the game and the summary; the header's step and "תפריט" open it.
function setRail(open, moveFocus = true) {
  railOpen = open;
  const rail = app.querySelector('#game-rail');
  if (rail) rail.dataset.open = String(open);
  for (const toggle of header.querySelectorAll('[data-action="rail"]')) toggle.setAttribute('aria-expanded', String(open));
  applyRailInert();
  if (!moveFocus) return;
  // Start at the drawer's heading, so the menu is announced before its controls.
  if (open) rail?.querySelector('#rail-heading')?.focus({ preventScroll: true });
  else header.querySelector('.header-menu')?.focus({ preventScroll: true });
}

// While the menu is open, everything behind its scrim is inert, so Tab stays inside the drawer.
function applyRailInert() {
  const rail = app.querySelector('#game-rail');
  const open = railOpen && Boolean(rail);
  for (const element of app.children) {
    if (element !== rail && !element.classList.contains('rail-scrim')) element.inert = open;
  }
  for (const control of header.querySelectorAll('a, button')) control.inert = open;
}

function begin() {
  state.screen = 'game';
  state.phase = 'intro';
  show('top');
}

function clearCard() {
  inlineDepthChoices = [false, false];
  state.current = null;
  state.spoke = 0;
  state.opener = null;
  state.soften = false;
  state.hint = null;
  state.hintOpen = false;
  state.selection = null;
}

function draw() {
  const { cards, isDeep } = chapterAt();
  if (isDeep && !state.depth) {
    state.phase = 'intro';
    show('top');
    return;
  }
  const previous = cardAt();
  const available = cards.filter(card => !state.seen.includes(card.id));
  const relief = available.filter(card => card.kind !== 'deep');
  const needsRelief = isDeep && previous?.kind === 'deep' && available.length;
  const openers = needsRelief ? relief : available;
  state.offered = openers.slice(0, 2).map(card => card.id);
  clearCard();
  state.phase = state.offered.length ? 'draw' : needsRelief ? 'bridge' : 'checkpoint';
  revealReadyAt = performance.now() + 350;
  show('top');
}

function reveal(id) {
  if (!state.offered.includes(id) || performance.now() < revealReadyAt) return;
  const card = chapterAt().cards.find(item => item.id === id);
  state.current = card.id;
  state.offered = [];
  state.seen.push(card.id);
  state.soften = state.depth === 'soft' && Boolean(card.softAlt);
  state.phase = 'card';
  state.opener = state.turn;
  state.spoke = 0;
  revealMotion = true;
  completeReadyAt = performance.now() + 600;
  inviteReadyAt = performance.now() + INVITE_DELAY;
  show('top');
}

function endCard(answered) {
  inlineDepthChoices = [false, false];
  // The next card is opened by the partner who did not open this one, whoever answered last.
  const opener = openerOf();
  state.spoke = 0;
  state.opener = null;
  if (answered) {
    state.count++;
    state.turn = 1 - opener;
  } else {
    const skipped = cardAt().id;
    state.picks = state.picks.filter(pick => pick.key !== skipped + ':choice' && pick.key !== skipped + ':starter');
  }
  if (state.count >= state.pace || chapterAt().cards.every(card => state.seen.includes(card.id))) {
    state.phase = 'checkpoint';
    show('top');
  } else {
    draw();
  }
  if (!answered) notify('הקלף הונח בצד.');
}

function nextAct() {
  if (!state.completed.includes(chapterAt().id)) state.completed.push(chapterAt().id);
  if (state.act === chapters.length - 1) {
    finish();
    return;
  }
  state.phase = chapterAt().isDeep && !state.depth ? 'intro' : 'checkpoint';
  changeAct(state.act + 1);
}

function changeAct(index, afterChange = () => show('top')) {
  const progressFields = ['phase', 'current', 'offered', 'count', 'depth', 'soften', 'hint', 'hintOpen', 'selection', 'spoke', 'opener'];
  state.actProgress[state.act] = {
    ...Object.fromEntries(progressFields.map(field => [field, state[field]])),
    turn: state.turn,
  };
  const saved = state.actProgress[index] || initialState();
  if (state.actProgress[index]) state.turn = saved.turn;
  for (const field of progressFields) state[field] = saved[field] ?? initialState()[field];
  state.act = index;
  railOpen = false;
  inlineDepthChoices = [false, false];
  afterChange();
}

function finish() {
  closeDialog(false);
  railOpen = false;
  state.screen = 'summary';
  show('top');
}

// The answer shows inside the card; on a card whose middle scrolls, a tap brings it into view.
// While a finger drags the scale nothing scrolls, so the thumb stays under it.
function revealAnswer() {
  app.querySelector('.card-content #widget-feedback .widget-response:not([hidden])')?.scrollIntoView({ block: 'nearest' });
}

function setSelection(value, reveal = true) {
  const card = cardAt();
  const detail = selectionDetail(card, value);
  state.selection = { value };
  const key = `${card.id}:choice`;
  state.picks = state.picks.filter(pick => pick.key !== key);
  if (detail.theme) {
    const middleLimit = card.responses?.at(-2)?.max ?? card.responses?.[0]?.max;
    const label = card.kind === 'spectrum'
      ? value <= card.responses[0].max ? card.leftLabel : value > middleLimit ? card.rightLabel : 'אמצע הסקאלה'
      : detail.label;
    state.picks.push({ key, theme: detail.theme, label });
  }
  persist();
  document.querySelector('#widget-feedback').innerHTML = selectionMarkup(card);
  refreshInvite();
  if (reveal) revealAnswer();
}

function selectStarter(index) {
  const card = cardAt();
  const starter = startersFor(card)[index];
  if (!starter) return;
  state.hint = index;
  const key = `${card.id}:starter`;
  state.picks = state.picks.filter(pick => pick.key !== key);
  if (starter.theme) state.picks.push({ key, theme: starter.theme, label: starter.label });
  persist();
  const container = dialogType === 'mobile-hint' ? dialog : app;
  for (const option of container.querySelectorAll('[data-action="starter"]')) {
    option.setAttribute('aria-pressed', String(Number(option.dataset.index) === index));
  }
  refreshInvite();
  container.querySelector('.hint-reply').innerHTML = `<div class="reflection">
    <p>${cardText(starter.reply)}</p>${starter.followup ? `<p>${cardText(starter.followup)}</p>` : ''}</div>`;
}

async function copySummary() {
  const themes = repeatedThemes();
  const reflection = eveningReflection(themes);
  const marked = markedChoices();
  const date = new Date().toLocaleDateString('he-IL');
  const sections = [
    [`${gameName} · סיכום הערב · ${date}`],
    ['מה עלה הערב', ...(themes.length ? [themes.map(theme => window.GAME_TEXT(deck.eveningReflections[theme]?.label || theme, state.address)).join(' · ')] : []),
      ...(marked.length ? marked : ['הערב עבר בשיחה, בלי בחירות על המסך.'])],
    ...(state.notes.length ? [['התובנות שלנו', ...state.notes]] : []),
    ['משהו קטן לשבוע', window.GAME_TEXT(reflection.step, state.address)],
  ];
  const text = sections.map(lines => lines.join('\n')).join('\n\n');
  try {
    await navigator.clipboard.writeText(text);
    notify('הסיכום הועתק.');
  } catch {
    // Reuse the fallback field, so repeated presses do not stack copies.
    let input = app.querySelector('.summary-panel textarea');
    if (!input) {
      input = document.createElement('textarea');
      input.setAttribute('aria-label', 'סיכום להעתקה');
      app.querySelector('.summary-panel').append(input);
    }
    input.value = text;
    input.focus();
    input.select();
    notify('הסיכום מסומן למטה. אפשר להעתיק אותו בלחיצה ארוכה.');
  }
}

// After the scale is placed, the confirm link gives way to a quiet line.
function confirmRange() {
  app.querySelector('[data-action="range-confirm"]')?.replaceWith(Object.assign(document.createElement('p'), { className: 'range-done', textContent: 'הבחירה נקלטה' }));
}

const actions = {
  'open-game'() {
    state = restore() ?? state;
    openGame();
  },
  advance() { state.step++; show('top'); },
  back() { if (state.step > 1) { state.step--; show('top'); } },
  rail() { setRail(!railOpen); },
  'rail-close'() { setRail(false); },
  pause(trigger) { openDialog('pause', trigger); },
  note(trigger) { openDialog('note', trigger); },
  'finish-ask'(trigger) { openDialog('finish', trigger); },
  'jump-ask'(trigger) {
    jumpTarget = Number(trigger.dataset.index);
    openDialog('jump', trigger);
  },
  jump() {
    closeDialog(false);
    // From the summary, a jump also goes back into the game.
    state.screen = 'game';
    changeAct(jumpTarget);
  },
  'reset-ask'(trigger) { openDialog('reset', trigger); },
  'depth-ask'(trigger) { openDialog('depth', trigger); },
  'depth-full'() {
    if (!dialog.open || dialogType !== 'depth' || !depthChoices.every(Boolean)) return;
    closeDialog(false);
    state.depth = 'full';
    draw();
  },
  'inline-depth-full'() {
    if (state.phase !== 'card' || chapterAt().isDeep || !inlineDepthChoices.every(Boolean)) return;
    changeAct(depthAct, () => {
      state.depth = 'full';
      // Keep a card that is already open in the depth act; otherwise start at its gate.
      if (state.phase !== 'card') state.phase = 'intro';
      show('top');
    });
  },
  'depth-soft'() { closeDialog(false); state.depth = 'soft'; draw(); },
  'depth-pass'() { closeDialog(false); nextAct(); },
  dismiss() { closeDialog(); },
  draw,
  reveal(trigger) { reveal(trigger.dataset.id); },
  // A second tap of "לקלף הבא" can land on "למערכה הבאה" in the spread that replaces the card; the reveal guard covers it too.
  'next-act'() {
    if (state.phase === 'draw' && performance.now() < revealReadyAt) return;
    nextAct();
  },
  // One press closes the card. The guard keeps the second tap of the reveal from landing here.
  complete() {
    if (state.phase !== 'card' || performance.now() < completeReadyAt) return;
    endCard(true);
  },
  skip() { endCard(false); },
  soften() { state.soften = true; state.hint = null; show('top'); },
  // The other name in the turn toggle: the turn passes, on the same card.
  turn() {
    state.turn = 1 - state.turn;
    if (state.phase === 'card' && state.turn !== openerOf()) state.spoke = 1;
    turnMotion = true;
    show();
    turnMotion = false;
    app.querySelector('.turn-toggle [aria-checked="true"]')?.focus({ preventScroll: true });
    notify(`התור של ${nameFor(state.turn)}`);
  },
  hint() {
    state.hintOpen = !state.hintOpen;
    show();
    app.querySelector('[data-action="hint"]')?.focus({ preventScroll: true });
  },
  'mobile-hint'(trigger) { openDialog('mobile-hint', trigger); },
  starter(trigger) { selectStarter(Number(trigger.dataset.index)); },
  pick(trigger) {
    setSelection(Number(trigger.dataset.index));
    for (const option of app.querySelectorAll('[data-action="pick"]')) option.setAttribute('aria-pressed', String(option === trigger));
  },
  'range-confirm'() {
    const range = document.querySelector('#spectrum');
    setSelection(Number(range.value));
    confirmRange();
    range.focus({ preventScroll: true });
  },
  finish,
  // From the summary back to the game, at the point where the evening stopped.
  'resume-game'() {
    railOpen = false;
    state.screen = 'game';
    show('top');
  },
  copy: copySummary,
  reset() {
    const fromLaunch = !launch.hidden;
    state = { ...initialState(), address: fromLaunch ? defaultAddress : state.address };
    railOpen = false;
    inlineDepthChoices = [false, false];
    clearNotice();
    closeDialog(false);
    if (fromLaunch) openGame();
    else show('top');
  },
};

// Touch devices only show :active when the page listens for touches.
document.addEventListener('touchstart', () => {}, { passive: true });

document.addEventListener('click', event => {
  if (event.target.closest('.rail-scrim')) {
    setRail(false);
    return;
  }
  // "הבא" stays tappable while items are unmarked: a tap moves focus to the line that says what is left.
  const locked = event.target.closest('button[aria-disabled="true"]');
  if (locked) {
    event.preventDefault();
    app.querySelector('#setup-remaining')?.focus();
    return;
  }
  const trigger = event.target.closest('button[data-action]');
  if (trigger) actions[trigger.dataset.action]?.(trigger);
});

// A tap on the backdrop closes a dialog, as X and Escape do. A new evening asks for a deliberate answer.
dialog.addEventListener('click', event => {
  if (event.target === dialog && dialogType !== 'reset') closeDialog();
});

document.addEventListener('submit', event => {
  if (event.target.id === 'setup-form') {
    event.preventDefault();
    if (state.step === 2 && !state.agreed.every(Boolean)) {
      app.querySelector('#setup-remaining')?.focus();
      return;
    }
    if (state.step === 3) begin();
    else actions.advance();
  }
  if (event.target.id === 'note-form') {
    event.preventDefault();
    const text = noteDraft.trim();
    if (!text) return;
    state.notes.push(text);
    const action = returnFocus?.dataset.action || 'note';
    closeDialog(false);
    show();
    [...app.querySelectorAll(`[data-action="${action}"]`)].find(control => control.getClientRects().length)?.focus({ preventScroll: true });
    notify('התובנה נשמרה ב״התובנות שלנו״.');
  }
});

document.addEventListener('input', event => {
  const field = event.target;
  if (field.matches('[data-name-index]')) {
    state.names[Number(field.dataset.nameIndex)] = field.value;
    persist();
  }
  if (field.id === 'note-draft') {
    noteDraft = field.value;
    dialog.querySelector('button[type="submit"]').disabled = !noteDraft.trim();
  }
  if (field.id === 'spectrum') {
    field.setAttribute('aria-valuetext', spectrumText(cardAt(), Number(field.value)));
    field.style.setProperty('--fill', `${field.value}%`);
    setSelection(Number(field.value), false);
    confirmRange();
  }
});

document.addEventListener('change', event => {
  const field = event.target;
  if (field.name === 'address') {
    state.address = field.value;
    // In the menu the change applies at once; the game behind it is redrawn in the new address.
    if (field.closest('#game-rail')) {
      show();
      app.querySelector(`#game-rail input[name="address"][value="${state.address}"]`)?.focus({ preventScroll: true });
      notify('לשון הפנייה עודכנה.');
    } else {
      const example = app.querySelector('#address-example-text');
      if (example) example.textContent = addressExample();
    }
  }
  if (field.id === 'spectrum') revealAnswer();
  if (field.name === 'pace') state.pace = Number(field.value);
  if (field.matches('[data-agreement]')) {
    state.agreed[Number(field.dataset.agreement)] = field.checked;
    const submit = app.querySelector('#setup-form button[type="submit"]');
    if (state.agreed.every(Boolean)) submit.removeAttribute('aria-disabled');
    else submit.setAttribute('aria-disabled', 'true');
    app.querySelector('#setup-remaining').textContent = remainingText();
  }
  if (field.matches('[data-depth-choice]')) {
    depthChoices[Number(field.dataset.depthChoice)] = field.checked;
    dialog.querySelector('[data-action="depth-full"]').disabled = !depthChoices.every(Boolean);
  }
  if (field.matches('[data-inline-depth-choice]')) {
    inlineDepthChoices[Number(field.dataset.inlineDepthChoice)] = field.checked;
    const confirm = app.querySelector('[data-action="inline-depth-full"]');
    confirm.disabled = !inlineDepthChoices.every(Boolean);
    const frame = app.querySelector('.inline-depth');
    frame.classList.toggle('is-agreed', !confirm.disabled);
    frame.classList.remove('is-pulsing');
    if (!confirm.disabled) {
      // One pulse, on the moment both agree; not again on later redraws.
      void frame.offsetWidth;
      frame.classList.add('is-pulsing');
      // The way-on button animates inside the frame too; only the frame's own pulse ends the pulse.
      const done = event => {
        if (event.target !== frame) return;
        frame.classList.remove('is-pulsing');
        frame.removeEventListener('animationend', done);
      };
      frame.addEventListener('animationend', done);
    }
    app.querySelector('#inline-depth-status').textContent = inlineDepthStatus();
    if (!confirm.disabled) {
      confirm.scrollIntoView({ block: 'nearest' });
      notify('שני הצדדים מסכימים. אפשר לעבור לשכבת העומק.');
    }
  }
  persist();
});

dialog.addEventListener('cancel', event => {
  event.preventDefault();
  closeDialog();
});

document.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || dialog.open || app.hidden) return;
  if (railOpen) {
    event.preventDefault();
    setRail(false);
  } else if (state.screen === 'summary') {
    event.preventDefault();
    actions['resume-game']();
  }
});

skipLink.addEventListener('click', event => {
  event.preventDefault();
  app.focus();
});

window.addEventListener('popstate', event => {
  const gameOpen = event.state?.gameOpen === true;
  if (gameOpen === launch.hidden) return;
  closeDialog(false);
  state = restore() ?? state;
  renderView(gameOpen, true);
});

document.addEventListener('visibilitychange', () => keepAwake(!app.hidden));

window.addEventListener('storage', event => {
  if (!launch.hidden && (event.key === storageKey || event.key === null)) {
    state = restore() ?? initialState();
    updateLaunchActions();
  }
});

// The top card of the launch fan is c1_5 ("רגע של נחת") from the first act, with its hint, in the neutral wording.
const launchCardId = 'c1_5';
function launchCard() {
  const cards = chapters[0].cards;
  return cards.find(card => card.id === launchCardId) || cards.find(card => card.kind === 'question');
}
function launchQuestion() {
  return window.GAME_TEXT(launchCard()?.q ?? '', 'x');
}
for (const [selector, text] of [['.fan-question', launchQuestion()], ['.fan-hint', window.GAME_TEXT(launchCard()?.sub ?? '', 'x')], ['.fan-cue', window.GAME_TEXT(launchCard()?.cue ?? '', 'x')]]) {
  const slot = launch.querySelector(selector);
  if (slot) slot.textContent = text;
}

const entryUrl = new URL(window.location.href);
const entryPlay = entryUrl.searchParams.get('play') === '1';
if (entryPlay) {
  entryUrl.searchParams.delete('play');
  try { history.replaceState({ gameOpen: true }, '', entryUrl); } catch {}
}
let entryOpen = entryPlay;
try { entryOpen = entryOpen || history.state?.gameOpen === true; } catch {}
renderView(entryOpen);
