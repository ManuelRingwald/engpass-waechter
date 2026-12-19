// The page of an own medicine (#74), opened from „Meine“: its name and „Wirkstoff X · N Stärken“, then its strengths in
// one card – each with status (symbol and word), the statement for that strength, the expected end and its line in the
// dosing box (#25) – and „+ Stärke hinzufügen“. Tapping a strength opens the page with all reports for it (detail.js,
// as before). Swiping a strength towards the start removes it, with „Rückgängig“. The bar: „Zurück“ and „…“
// (Umbenennen, Stärke hinzufügen, Nicht mehr merken; medicine-menu.js). A pack by PZN keeps its own page (#87).

import { state } from './state.js';
import { choosePzn } from './choose.js';
import { staleNotice } from './data.js';
import { renderSubstance } from './detail.js';
import { $, announce, el, endText, feedbackLine, plural, t } from './dom.js';
import { planRow } from './dosing-sheet.js';
import {
    entryTitle,
    statusCircle,
    statusWord,
    strengthEnd,
    strengthLevel,
    strengthName,
    strengthsOf,
} from './entries.js';
import { openGuide, singleOf } from './guided-choice.js';
import { openMedicineMenu } from './medicine-menu.js';
import { entryKey, offerUndo, tile } from './mine-tiles.js';
import { overview } from './mine.js';
import { focusHeading, renderView } from './navigation.js';
import { isPznEntry } from './pzn.js';
import { putBack, takeStrength } from './strengths.js';
import { arrow, dataAttrs, statusAttrs, strengthHint, sym } from './ui.js';
import { markSeen, myList } from './watchlist.js';

// The entry whose page is open, or null (removed meanwhile).
export const medicineEntry = () => myList().find((e) => entryKey(e) === state.medicine) || null;
// Closes the other pages (detail, PZN, guided choice, PZN entry, pharmacies).
function closeOthers() {
    state.selected = null;
    state.pznNumber = null;
    state.guide = null;
    state.newPzn = null;
    state.pharmacyView = null;
}
// Opens the page of an own entry from „Meine“. A pack by PZN has its own page (#87).
export function openMedicine(e) {
    if (isPznEntry(e)) {
        choosePzn(e.pzn);
        return;
    }
    $('#suche').blur();
    if (!(history.state && history.state.ew === 'detail')) history.pushState({ ew: 'detail' }, '');
    state.medicine = entryKey(e);
    state.strength = 0;
    renderMedicine();
    window.scrollTo(0, 0);
}
// Opens strength number i (or 'neu' for a new one) with all its reports: one step deeper, „Zurück“ comes back here.
// Without a strength and with single products reported, the guided choice asks for it as before (#18).
export function openStrength(e, i) {
    history.pushState({ ew: 'detail', ebene: 2 }, '');
    state.strength = i;
    if (i !== 'neu' && !strengthsOf(e)[i] && state.daily && state.rules && singleOf(e).length) {
        openGuide(e, {});
        return;
    }
    renderSubstance(e);
    if (i !== 'neu') markSeen(e);
    window.scrollTo(0, 0);
}

// Draws the page of the open medicine.
export function renderMedicine() {
    const e = medicineEntry();
    if (!e) {
        state.medicine = null;
        overview();
        return;
    }
    closeOthers();
    const strengths = strengthsOf(e);
    const core = $('#kern');
    core.textContent = '';
    const count = strengths.length;
    const head = el(
        'div',
        { class: 'karte medikament-kopf' },
        el('h1', { class: 'ueberschrift' }, entryTitle(e)),
        el(
            'p',
            { class: 'leise' },
            t('medWirkstoff', {
                wirkstoff: e.n,
                anzahl: count,
                staerkeWort: plural(count, t('wortStaerke'), t('wortStaerken')),
            }),
        ),
    );
    if (state.feedback) {
        head.append(feedbackLine(state.feedback));
        state.feedback = null;
    }
    const ul = el('ul', { class: 'zeilen kacheln', role: 'list', 'aria-label': t('medStaerken') });
    strengths.forEach((a, i) => ul.append(strengthTile(e, a, i)));
    ul.addEventListener('entfernen', (ev) =>
        removeStrength(e, Number(ev.target.dataset.nr), ev.detail.focusUndo),
    );
    core.append(
        head,
        // Stale data: the mark stands in the card with the statements (check 9).
        el('div', { class: 'karte meine-kacheln staerken' }, staleNotice(), ul),
        el(
            'button',
            {
                type: 'button',
                class: 'link-knopf plus',
                'data-testid': 'staerke-hinzufuegen',
                onclick: () => openStrength(e, 'neu'),
            },
            sym('plus'),
            t('staerkeHinzufuegen'),
        ),
    );
    renderView();
    const more = $('#weitere');
    more.hidden = false;
    more.setAttribute('aria-label', t('weitereAktionen'));
    more.onclick = () => openMedicineMenu(e);
}
// One strength: the row (status circle, name, status word, expected end; as in the design of #74) opens its reports;
// below it the line in the dosing box with „Ändern“ or „Einplanen“.
function strengthTile(e, a, i) {
    const [level, word] = strengthLevel(e, a);
    const name = strengthName(a);
    const end = state.daily ? strengthEnd(e, a) : null;
    const row = el(
        'li',
        {},
        el(
            'button',
            {
                type: 'button',
                class: 'zeile',
                'data-testid': 'medikament-staerke',
                // Änderung 11 (tests/AENDERUNGEN.md): the same level as the status word.
                ...statusAttrs(level, strengthHint(a)),
                onclick: () => openStrength(e, i),
            },
            statusCircle(level),
            el(
                'span',
                { class: 'mitte' },
                el('span', { class: 'name' }, name),
                el(
                    'span',
                    { class: 'status-zeile' },
                    statusWord(
                        level,
                        word,
                        state.daily ? dataAttrs('bfarm', state.daily.abgerufen) : {},
                    ),
                ),
                end ? el('span', { class: 'meta' }, endText(end)) : null,
                // An earlier free-text strength: say so in the row too, not only in the detail view (visible and read
                // out with the button; data-hinweis alone is invisible).
                strengthHint(a)
                    ? el(
                          'span',
                          { class: 'meta', 'data-testid': 'staerke-neu-kurz' },
                          t('staerkeNeuKurz'),
                      )
                    : null,
            ),
            arrow(),
        ),
    );
    const li = tile(e, row, i, 1);
    li.dataset.art = 'staerke';
    li.dataset.nr = String(i);
    li.dataset.name = name;
    li.querySelector('.kachel-flaeche').append(planRow(e, a, renderMedicine));
    // Without swiping (keyboard, VoiceOver): „75 µg entfernen“, visible once it has the focus.
    if (strengthsOf(e).length > 1)
        li.append(
            el(
                'button',
                {
                    type: 'button',
                    class: 'knopf zweit staerke-entfernen',
                    'aria-label': t('meineEntfernenName', { name }),
                    onclick: () => removeStrength(e, i, true),
                },
                t('meineEntfernen'),
            ),
        );
    return li;
}
// Removes one strength (swipe, the button for the keyboard, or the sheet „…“) and offers „Rückgängig“ (#74).
export function removeStrength(e, i, focusUndo) {
    const name = strengthName(strengthsOf(e)[i]);
    const gone = takeStrength(entryKey(e), i);
    if (!gone) return;
    renderMedicine();
    offerUndo(
        t('meineEntfernt', { name }),
        () => {
            if (putBack(gone)) renderMedicine();
            const back = document.querySelectorAll('#kern [data-testid="medikament-staerke"]')[
                gone.index
            ];
            if (back) back.focus();
            announce(t('meineWiederDa', { name }));
        },
        { focusUndo, owner: `med:${state.medicine}` },
    );
    if (!focusUndo) {
        const heading = $('#kern h1');
        if (heading) focusHeading(heading);
    }
}
