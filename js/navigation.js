// Navigation between Meine · Suchen · Neuigkeiten · Mehr and the thumb bar at the bottom (#56).

import { state } from './state.js';
import { $, cancelLater, t } from './dom.js';
import { pznValid } from './matching.js';
import { overview } from './mine.js';
import { leaveMine } from './mine-tiles.js';
import { renderHits, renderSearchEmpty } from './search.js';
import { closeKeyboardOnSwipe, keepAboveKeyboard } from './keyboard.js';
import { isMine } from './watchlist.js';

// „Meine ist nicht dabei“
export const NOT_LISTED = 'nicht';
// „Weiß nicht“
export const DONT_KNOW = 'weiss';
// Which view is shown: a changed key means a new view (detail, step of the guided choice, PZN entry, pharmacies or a
// main view), the same key a redraw of the same view (e.g. after reloading the daily data).
function viewKey() {
    if (state.pharmacyView) return 'apotheken';
    if (state.newPzn) return 'pzn-neu';
    if (state.guide)
        return `auswahl:${state.guide.w ? state.guide.w.n : ''}:${state.guide.schritt}`;
    if (state.pznNumber) return `pzn:${state.pznNumber}`;
    if (state.selected) return `detail:${state.selected.n}:${state.strength}`;
    if (state.medicine) return `medikament:${state.medicine}`;
    return `tab:${state.view}`;
}
let shownView = null;
// The control that was tapped last, as a description that survives a redraw, and the view it was in.
let lastTap = null;
// The control that opened another view, per view it was in: going back puts the focus on it again (#22).
const openedFrom = new Map();
document.addEventListener(
    'click',
    (e) => {
        const c = e.target instanceof Element && e.target.closest('button, a, summary');
        if (!c || !c.closest('#inhalt')) return;
        lastTap = {
            view: viewKey(),
            id: c.id || null,
            testid: c.dataset.testid || null,
            text: c.textContent.trim(),
        };
    },
    true,
);
// Finds the control again after a redraw: by id, by test id or by its text.
function findControl(d) {
    if (d.id) return document.getElementById(d.id);
    const all = [...document.querySelectorAll('#inhalt button, #inhalt a, #inhalt summary')].filter(
        (c) => !c.closest('[hidden]'),
    );
    return (
        (d.testid &&
            all.find((c) => c.dataset.testid === d.testid && c.textContent.trim() === d.text)) ||
        all.find((c) => c.textContent.trim() === d.text) ||
        null
    );
}
// The heading that got the focus last; when a redraw replaces it, the new one takes the focus over.
let focusedHeading = null;
const APP_NAME = 'Engpass-Wächter';
// Text key (regeln.json) of the page title per kind of view.
const TITLES = {
    'tab:meine': 'titelMeine',
    'tab:suchen': 'titelSuchen',
    'tab:neu': 'titelNeu',
    'tab:mehr': 'titelMehr',
    detail: 'titelMedikament',
    medikament: 'titelMedikament',
    pzn: 'titelPzn',
    auswahl: 'titelAuswahl',
    'pzn-neu': 'titelPznNeu',
    apotheken: 'titelApotheken',
};
// After a change of view the focus goes to its main heading (#22, WCAG 2.4.3), so VoiceOver continues there instead of
// at a random place. Not at the start, not on a redraw of the same view and not when switching tabs (the focus stays
// on the tab, as in iOS).
function focusOnViewChange() {
    const key = viewKey();
    const before = shownView;
    shownView = key;
    const heading = [...document.querySelectorAll('#inhalt h1')].find(
        (h) => !h.closest('[hidden]'),
    );
    // The page title names the kind of view (#22, WCAG 2.4.2) – never its content: in Safari the title goes into the
    // history and can be synced, so no substance, PZN or own name may appear in it.
    const kind = key.startsWith('tab:') ? key : key.split(':')[0];
    const name = state.rules && TITLES[kind] ? t(TITLES[kind]) : '';
    document.title = name ? `${name} · ${APP_NAME}` : APP_NAME;
    const lost = !document.activeElement || document.activeElement === document.body;
    // Same view redrawn (e.g. the pharmacies or the daily data arrived): keep the focus on its heading.
    const redrawn = before === key && focusedHeading && !focusedHeading.isConnected && lost;
    const changed =
        before !== null && before !== key && !(before.startsWith('tab:') && key.startsWith('tab:'));
    if (changed && lastTap && lastTap.view === before) openedFrom.set(before, lastTap);
    // Back to a view: the control that opened the other view gets the focus again, where it is (WCAG 2.4.3).
    const opener = changed && openedFrom.get(key);
    if (opener) {
        openedFrom.delete(key);
        const control = findControl(opener);
        if (control) {
            control.focus();
            return;
        }
    }
    if (!heading || !(changed || redrawn)) return;
    // A redraw of the same view never moves the page (#65); a new view brings its heading into sight.
    focusHeading(heading, { keepScroll: redrawn && !changed });
}
// Puts the focus on a heading; scrolls only when the heading is not on the screen (and never with keepScroll).
// A new page drops what the old one still wanted to say (#100): e.g. the hits of the search after a hit was chosen.
export function focusHeading(heading, { keepScroll = false } = {}) {
    cancelLater();
    heading.setAttribute('tabindex', '-1');
    const r = heading.getBoundingClientRect();
    const inSight = r.top >= 0 && r.bottom <= window.innerHeight;
    heading.focus({ preventScroll: keepScroll || inSight });
    focusedHeading = heading;
}
// Shows the boxes of the current view and marks the active tab of the thumb bar.
export function renderView() {
    const detail = !!(
        state.medicine ||
        state.selected ||
        state.pznNumber ||
        state.guide ||
        state.newPzn ||
        state.pharmacyView
    );
    // Another view than „Meine“: „Rückgängig“ and the edit mode belong to „Meine“ and end here (review #88).
    // The page of a medicine keeps its own „Rückgängig“ (a removed strength, #74).
    const medicinePage = state.medicine && !state.selected && !state.guide;
    if (detail || state.view !== 'meine') leaveMine(medicinePage ? `med:${state.medicine}` : null);
    if (!(state.pharmacyView && state.pharmacyView.blatt)) {
        const b = document.getElementById('route-blatt');
        if (b) b.remove();
    }
    $('#kern').hidden = !detail && (state.view === 'suchen' || state.view === 'mehr');
    $('#mehr').hidden = detail || state.view !== 'mehr';
    $('#ansicht-suche').hidden = detail || state.view !== 'suchen';
    // The date line of the BfArM data at the end of „Neuigkeiten“, „Mehr“ and the pages of a medicine; not in „Meine“
    // and „Suchen“ (#93). Stale data are marked in „Meine“ right above the list (data.js → staleNotice).
    $('#stand').hidden = !detail && (state.view === 'suchen' || state.view === 'meine');
    // Search field and camera only under „Suchen“ (#93); elsewhere the bar shows the four tabs only.
    $('#suchleiste').hidden = detail || state.view !== 'suchen';
    $('#aktionsleiste').hidden = !detail;
    // From the page of a medicine (#74) „Nicht mehr merken“ is behind „…“ there: it concerns all its strengths.
    $('#merken').hidden = !state.selected || !!state.medicine;
    // Shown again by the page of a PZN (pzn-detail.js) when they apply there.
    $('#apotheke-finden').hidden = true;
    $('#weitere').hidden = true;
    $('#merken').classList.remove('zweit');
    // Main button of the guided choice or of „Mein Produkt hinzufügen“: „Alle überwachen“ or „Merken“.
    const mainButton = $('#haupt');
    const showMainButton = !!((state.guide && state.guide.schritt === 'liste') || state.newPzn);
    mainButton.hidden = !showMainButton;
    if (showMainButton) {
        mainButton.textContent = state.newPzn ? t('pznMerken') : t('alleUeberwachen');
        mainButton.disabled = !!(state.newPzn && !pznValid(state.newPzn.pzn));
    }
    if (state.selected) {
        const saved = isMine(state.selected);
        // The word says the state („Merken“ / „Gemerkt“); no aria-pressed on top, that would say it twice (#22).
        $('#merken').classList.toggle('gemerkt', saved);
        $('#merken-wort').textContent = saved ? t('gemerkt') : t('merken');
    }
    for (const tab of document.querySelectorAll('.tab')) {
        if (tab.dataset.tab === state.view) tab.setAttribute('aria-current', 'page');
        else tab.removeAttribute('aria-current');
    }
    if (state.view === 'suchen' && state.rules) renderSearchEmpty();
    protectUnderBar();
    focusOnViewChange();
}
// Switches the main view; clears the search when leaving it, optionally focuses the search field.
export function setView(next, { fokus: focus = false } = {}) {
    const field = $('#suche');
    if (next !== 'suchen' && state.view === 'suchen' && field.value) {
        field.value = '';
        renderHits('');
    }
    state.view = next;
    state.selected = null;
    state.pznNumber = null;
    state.guide = null;
    state.newPzn = null;
    state.pharmacyView = null;
    if (state.rules) overview();
    else renderView();
    window.scrollTo(0, 0);
    if (focus) field.focus();
}
// Controls whose middle lies under the fixed bars are hidden (stil.css → .unter-leiste), so that a half-covered element
// is never tapped. They reappear when scrolling.
const INTERACTIVE =
    'a[href], button, input:not([type="hidden"]), select, textarea, summary, [tabindex]:not([tabindex="-1"])';
// Hides controls whose middle lies under the fixed bars, so a half-covered one is never tapped.
export function protectUnderBar() {
    const dock = $('#dock');
    if (!dock) return;
    const top = dock.getBoundingClientRect().top;
    for (const e of $('#inhalt').querySelectorAll(INTERACTIVE)) {
        const r = e.getBoundingClientRect();
        const middle = r.top + r.height / 2;
        e.classList.toggle('unter-leiste', (r.width > 0 || r.height > 0) && middle > top - 0.5);
    }
}
// The hint in the search field (#22): the long wording while it fits, else the short one (larger text, narrow
// screen) – a hint cannot wrap, and its whole wording stays the label of the field. Before the texts are loaded only
// the key changes (main.js → applyStaticTexts writes the words).
const HINT = { long: 'suchePlatzhalter', short: 'suchePlatzhalterKurz', air: 2 };
function fitSearchHint(field, htmlWording) {
    if (!field.clientWidth) return;
    const known = (key) => state.rules && Object.hasOwn(state.rules.texte, key);
    const c = getComputedStyle(field);
    const pen = document.createElement('canvas').getContext('2d');
    pen.font = `${c.fontStyle} ${c.fontWeight} ${c.fontSize} ${c.fontFamily}`;
    const room = field.clientWidth - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight);
    const wording = known(HINT.long) ? t(HINT.long) : htmlWording;
    const key = pen.measureText(wording).width + HINT.air <= room ? HINT.long : HINT.short;
    field.dataset.tPlaceholder = key;
    if (known(key)) field.placeholder = t(key);
}
// Large text (#22): from 135 % of the usual 17 px (Dynamic Type „sehr groß“ and the accessibility sizes) the tabs show
// only their symbols (stil.css → data-schrift). Measured on an invisible 1em box, so a change of the text size while
// the app is open counts too.
const LARGE_TEXT_PX = 17 * 1.35;
function watchTextSize() {
    const probe = document.createElement('span');
    probe.setAttribute('aria-hidden', 'true');
    probe.className = 'schrift-messung';
    document.body.append(probe);
    const search = $('#suche');
    const htmlWording = search.placeholder;
    // Sets or removes the marker for large text from the current size of 1em.
    const check = () => {
        const large = probe.getBoundingClientRect().width >= LARGE_TEXT_PX;
        if (large) document.documentElement.dataset.schrift = 'gross';
        else delete document.documentElement.dataset.schrift;
        fitSearchHint(search, htmlWording);
    };
    if ('ResizeObserver' in window) {
        new ResizeObserver(check).observe(probe);
        // The field itself changes its width too (turned device, „Suche löschen“ shown).
        new ResizeObserver(() => fitSearchHint(search, htmlWording)).observe(search);
    }
    check();
}
// Keeps the height of the thumb bar in a CSS variable and the bars above the on-screen keyboard.
export function setupBars() {
    watchTextSize();
    const dock = $('#dock');
    // Measures the thumb bar and stores its height for the layout.
    const measure = () => {
        document.documentElement.style.setProperty(
            '--dock-hoehe',
            `${Math.ceil(dock.offsetHeight)}px`,
        );
        protectUnderBar();
    };
    if ('ResizeObserver' in window) new ResizeObserver(measure).observe(dock);
    measure();
    new MutationObserver(protectUnderBar).observe($('#inhalt'), {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['hidden', 'open'],
    });
    window.addEventListener('scroll', protectUnderBar, { passive: true });
    window.addEventListener('resize', protectUnderBar);
    keepAboveKeyboard(dock, protectUnderBar);
    closeKeyboardOnSwipe(dock);
}
