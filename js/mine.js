// The view „Meine“ (#56, #93): the own medicines as rows with their status, or the dosing box (#25).

import { notices, state, STORAGE_KEYS } from './state.js';
import { staleNotice } from './data.js';
import { $, el, plural, readSetting, saveSetting, t } from './dom.js';
import { dosingView } from './dosing.js';
import {
    entryLevel,
    entryTitle,
    fromTestData,
    statusCircle,
    statusWord,
    strengthsOf,
} from './entries.js';
import { dataReason } from './main.js';
import { editButton, endEditing, isEditing, sublineText, tile } from './mine-tiles.js';
import { renderView, setView } from './navigation.js';
import { groupBy, renderNews } from './news.js';
import { openMedicine } from './medicine.js';
import { isPznEntry } from './pzn.js';
import { canScan } from './scan.js';
import { arrow, dataAttrs, statusAttrs, strengthHint, sym } from './ui.js';
import { myList } from './watchlist.js';
import { showWhatsNewCard, whatsNewCard, whatsNewEntry } from './whats-new.js';

// Closes every detail page and draws the current main view.
export function overview() {
    state.medicine = null;
    state.strength = 0;
    state.selected = null;
    state.pznNumber = null;
    state.guide = null;
    state.newPzn = null;
    state.pharmacyView = null;
    if (state.view === 'neu') renderNews();
    else renderMine();
    renderView();
}
// Card shown when no daily data could be loaded yet.
export function noDataCard() {
    return el(
        'div',
        { class: 'karte' },
        el(
            'p',
            {},
            dataReason === 'defekt'
                ? t('datenFehlerhaftOhne')
                : notices.ausfall.size || notices.offline
                  ? t('datenFehlen')
                  : t('datenLaden'),
        ),
    );
}
// Last drawn „Meine“: the signature of the built content and its first element, to tell whether it is still shown.
let lastMine = null;
// Draws „Meine“ – but only when the content really changed. Reloading the daily data redraws everything; replacing an
// unchanged list would drop a tap that is just landing on an entry (or the focus), so the old elements stay.
export function renderMine() {
    const core = $('#kern');
    const fresh = el('div');
    buildMine(fresh);
    // Compare with the last built content, not with the DOM (protectUnderBar() adds classes there afterwards).
    const sig = fresh.innerHTML;
    if (lastMine && lastMine.sig === sig && core.firstElementChild === lastMine.first) return;
    core.replaceChildren(...fresh.childNodes);
    lastMine = { sig, first: core.firstElementChild };
}
// Which part of „Meine“ is shown: the list or the dosing box (#25); remembered on the device.
export const mineMode = () =>
    readSetting(STORAGE_KEYS.ansicht, 'liste') === 'dosierer' ? 'dosierer' : 'liste';
// Switch „Liste | Dosierer“ under the title (#93): two segments, the current one marked (aria-current).
function modeSwitch() {
    const current = mineMode();
    const segment = (mode, word) =>
        el(
            'button',
            {
                type: 'button',
                'data-testid': `ansicht-${mode}`,
                'aria-current': current === mode ? 'true' : null,
                onclick: () => {
                    if (mineMode() === mode) return;
                    saveSetting(STORAGE_KEYS.ansicht, mode);
                    renderMine();
                    renderView();
                    const again = document.querySelector(`[data-testid="ansicht-${mode}"]`);
                    if (again) again.focus();
                },
            },
            word,
        );
    return el(
        'div',
        { class: 'segment ansicht', role: 'group', 'aria-label': t('meineAnsicht') },
        segment('liste', t('meineAnsichtListe')),
        segment('dosierer', t('meineAnsichtDosierer')),
    );
}
// Builds „Meine“ into a container (#93): title, the switch „Liste | Dosierer“, number and „Bearbeiten“, then the own
// medicines as rows in one card. No search field, no overall situation (that is in „Neuigkeiten“).
function buildMine(core) {
    const list = myList();
    if (!list.length) endEditing();
    const dosing = list.length > 0 && mineMode() === 'dosierer';
    core.append(
        el(
            'div',
            { class: 'meine-kopf' },
            el('h1', { class: 'titel' }, t('titelMeine')),
            list.length ? modeSwitch() : null,
            list.length && !dosing
                ? el(
                      'div',
                      { class: 'meine-kopf-zeile' },
                      el('p', { class: 'leise unterzeile' }, sublineText(list)),
                      editButton(),
                      // What „Bearbeiten“ is for, read with it by VoiceOver (#90, the hint above the tiles is gone).
                      el(
                          'span',
                          { class: 'nur-vorlesen', id: 'meine-bearbeiten-zweck' },
                          t('meineBearbeitenZeile'),
                      ),
                  )
                : null,
        ),
    );
    // „Neu in dieser Version“ stands below the list, not above it (#93: no notice above the list).
    const news = showWhatsNewCard && whatsNewEntry ? whatsNewCard() : null;
    if (!state.daily) core.append(noDataCard());
    if (!list.length) {
        core.append(emptyCard());
        if (news) core.append(news);
        return;
    }
    if (dosing) {
        core.append(...dosingView());
        if (news) core.append(news);
        return;
    }
    // Stale daily data: the mark stands right above the statements it concerns (check 9, #93: no other date line).
    const stale = staleNotice();
    if (stale) core.append(stale);
    // role="list": Safari drops the role of a list without bullets; VoiceOver then says „Liste, 5 Objekte“.
    const ul = el('ul', { class: 'zeilen kacheln', role: 'list', 'aria-label': t('meineListe') });
    list.forEach((e, i) => ul.append(tile(e, row(e), i, list.length)));
    core.append(el('div', { class: 'karte meine-kacheln' }, ul));
    if (isEditing())
        core.append(
            el(
                'button',
                {
                    type: 'button',
                    class: 'link-knopf plus',
                    'data-testid': 'meine-hinzufuegen',
                    onclick: () => setView('suchen', { fokus: true }),
                },
                sym('plus'),
                t('meineHinzufuegen'),
            ),
        );
    if (news) core.append(news);
}
// The empty list (#93): what to do, with „Medikament suchen“ and „Packung scannen“ (only where the camera can scan).
function emptyCard() {
    return el(
        'div',
        { class: 'karte leer' },
        el('span', { class: 'bild' }, sym('lesezeichen')),
        el('h2', {}, t('meineLeerTitel')),
        el('p', {}, t('meineLeer')),
        el(
            'div',
            { class: 'leer-knoepfe' },
            el(
                'button',
                {
                    type: 'button',
                    class: 'knopf breit',
                    'data-testid': 'meine-suchen',
                    onclick: () => setView('suchen', { fokus: true }),
                },
                sym('lupe'),
                t('meineSuchen'),
            ),
            canScan()
                ? el(
                      'button',
                      {
                          type: 'button',
                          class: 'knopf zweit breit',
                          'data-testid': 'meine-scannen',
                          onclick: () => {
                              setView('suchen');
                              const scan = $('#suche-scannen');
                              if (scan) scan.click();
                          },
                      },
                      sym('kamera'),
                      t('meineScannen'),
                  )
                : null,
        ),
    );
}
// One row of an own medicine (#93): status circle, name, the worst status of all its strengths in words (with the
// number of strengths and the mark „Testdaten“), arrow. Tapping opens the medicine.
function row(e) {
    const [level, word] = entryLevel(e);
    const count = strengthsOf(e).length;
    const test = fromTestData(e);
    return el(
        'li',
        {},
        el(
            'button',
            {
                type: 'button',
                class: 'zeile',
                // As before (#87): the row of a pack keeps its mark for the checks.
                'data-testid': isPznEntry(e) ? 'mein-produkt' : null,
                // The worst status of all strengths (Änderung 11); a hint if one is to be entered again.
                ...statusAttrs(level, strengthsOf(e).map(strengthHint).find(Boolean) || null),
                onclick: () => openMedicine(e),
            },
            statusCircle(level),
            el(
                'span',
                { class: 'mitte' },
                el('span', { class: 'name' }, entryTitle(e)),
                el(
                    'span',
                    { class: 'status-zeile' },
                    statusWord(
                        level,
                        word,
                        state.daily ? dataAttrs('bfarm', state.daily.abgerufen) : {},
                    ),
                    count > 1 ? `${t('trenner')}${t('meineStaerken', { anzahl: count })}` : '',
                    test ? t('trenner') : '',
                    test ? el('span', { class: 'testdaten-zusatz' }, t('produktTestdaten')) : null,
                ),
            ),
            arrow(),
        ),
    );
}

// Counting: strengths or forms and manufacturers first, reports (packs) only in brackets.
export function affected(ms) {
    const g = groupBy(ms).length;
    const h = new Set(ms.map((m) => m.inhaber).filter(Boolean)).size;
    return t('betroffen', {
        gruppen: g,
        gruppenWort: plural(g, t('wortStaerkeForm'), t('wortStaerkenFormen')),
        hersteller: h,
        herstellerWort: plural(h, t('wortHersteller'), t('wortHerstellern')),
        anzahl: ms.length,
        meldungWort: plural(ms.length, t('wortMeldung'), t('wortMeldungen')),
    }).replace(t('einsHerstellerRoh'), t('einsHerstellerText'));
}
