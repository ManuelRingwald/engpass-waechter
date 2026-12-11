// Tiles in „Meine“ (#86): every own entry is a tile. Tapping opens it; „Bearbeiten“ shows „Nach oben“, „Nach unten“
// and „Entfernen“ for each tile (the way without gestures, also for VoiceOver); removing shows „Rückgängig“ for 10 s.
// The order is the order of the stored list (ew.meine) and stays on the device. The gestures are in mine-gestures.js.

import { state, STORAGE_KEYS } from './state.js';
import { announce, el, norm, saveSetting, t } from './dom.js';
import { entryLevel, entryTitle } from './entries.js';
import { renderMine } from './mine.js';
import { isPznEntry } from './pzn.js';
import { endDosingEdit } from './dosing.js';
import { pruneDosingPlan } from './strengths.js';
import { openSheet } from './sheet.js';
import { sym } from './ui.js';
import { myList } from './watchlist.js';

// How long „Rückgängig“ stays (ms): 10 s, decided after the review on accessibility (the concept had 5 s).
const UNDO_MS = 10000;
// Edit mode („Bearbeiten“ pressed).
let editing = false;
export const isEditing = () => editing;

// A stable key of an entry: a PZN entry by its PZN, a substance by its normalised name.
export const entryKey = (e) => (isPznEntry(e) ? `p:${e.pzn}` : `w:${norm(e.n)}`);
// The name shown for an entry.
export const entryName = (e) => entryTitle(e);

// Saves the list and draws „Meine“ again.
function store(list) {
    saveSetting(STORAGE_KEYS.meine, list);
    renderMine();
}
// Puts the focus on an element of the redrawn view, found by a selector.
function focusLater(selector, fallback) {
    const target =
        document.querySelector(selector) || (fallback && document.querySelector(fallback));
    if (target) target.focus();
}
// Moves an entry to another place (index in the list) and says where it is now.
export function moveEntry(key, to, { focus = null } = {}) {
    const list = myList();
    const from = list.findIndex((e) => entryKey(e) === key);
    if (from < 0) return;
    const target = Math.max(0, Math.min(list.length - 1, to));
    if (target === from) return;
    const [entry] = list.splice(from, 1);
    list.splice(target, 0, entry);
    store(list);
    announce(
        t('meineVerschoben', {
            name: entryName(entry),
            platz: target + 1,
            anzahl: list.length,
        }),
    );
    // Keep the focus on the same action of the moved tile; at the top or bottom that action is off, so the other.
    if (focus) {
        const tile = `#kern li.kachel[data-key="${CSS.escape(key)}"]`;
        focusLater(
            `${tile} [data-aktion="${focus}"]:not([disabled])`,
            `${tile} .kachel-aktionen [data-aktion]:not([disabled])`,
        );
    }
}
// Removes an entry from „Meine“ and offers „Rückgängig“. focusUndo: the focus goes to „Rückgängig“ (when the removed
// tile had it, e.g. from the edit mode).
export function removeEntry(key, { focusUndo = false } = {}) {
    const list = myList();
    const index = list.findIndex((e) => entryKey(e) === key);
    if (index < 0) return;
    const [entry] = list.splice(index, 1);
    store(list);
    offerUndo(t('meineEntfernt', { name: entryName(entry) }), () => restore(entry, index), {
        focusUndo,
    });
}
// Removes what a tile stands for: an entry of „Meine“, or a strength on the page of a medicine (#74), whose page
// listens for the event „entfernen“ on the tile.
export function removeTile(li, focusUndo = false) {
    if (li.dataset.art === 'staerke')
        li.dispatchEvent(new CustomEvent('entfernen', { bubbles: true, detail: { focusUndo } }));
    else removeEntry(li.dataset.key, { focusUndo });
}

let undo = null;
// Removed outside of „Rückgängig“ (e.g. „Nicht mehr merken“ on a detail page): the dosing plan goes at once, unless a
// „Rückgängig“ is shown that could still bring something back (then it goes when that bar does).
export function prunePlanNow() {
    if (!undo) pruneDosingPlan();
}
// Shows „<Name> entfernt.“ with „Rückgängig“ above the thumb bar for 10 s and announces it once. The bar stands before
// the thumb bar in the reading order; while it is shown, the page keeps room for it, so nothing focused hides below.
// owner: the page it belongs to („meine“ or the page of a medicine, „med:<key>“); leaving that page hides it.
export function offerUndo(text, restoreIt, { focusUndo = false, owner = 'meine' } = {}) {
    hideUndo(false);
    const button = el(
        'button',
        {
            type: 'button',
            class: 'rueckgaengig-knopf',
            'data-testid': 'rueckgaengig',
            // „Ibuprofen entfernt.“ is read with the button, also when the announcement is cut off.
            'aria-describedby': 'rueckgaengig-text',
            onclick: () => {
                hideUndo(false, { restored: true });
                restoreIt();
            },
        },
        t('rueckgaengig'),
    );
    const bar = el(
        'div',
        { class: 'rueckgaengig', id: 'rueckgaengig' },
        el('span', { id: 'rueckgaengig-text' }, text),
        button,
    );
    const current = { bar, timer: 0, owner };
    const restart = () => {
        clearTimeout(current.timer);
        current.timer = setTimeout(() => {
            if (undo === current) hideUndo(true);
        }, UNDO_MS);
    };
    // While the focus or a finger is on „Rückgängig“ the time stands still (WCAG 2.2.1), afterwards it starts again.
    const hold = () => clearTimeout(current.timer);
    bar.addEventListener('focusin', hold);
    bar.addEventListener('pointerdown', hold);
    bar.addEventListener('pointerenter', hold);
    bar.addEventListener('focusout', () => undo === current && restart());
    bar.addEventListener('pointerleave', () => {
        if (undo === current && !bar.contains(document.activeElement)) restart();
    });
    const dock = document.getElementById('dock');
    if (dock) dock.before(bar);
    else document.body.append(bar);
    undo = current;
    document.documentElement.style.setProperty(
        '--rueckgaengig-hoehe',
        `calc(${bar.offsetHeight}px + var(--a-3))`,
    );
    restart();
    announce(`${text} ${t('meineRueckgaengigHinweis')}`);
    if (focusUndo) button.focus();
}
// Hides „Rückgängig“; a focus inside goes back to „Bearbeiten“ (or the title) so it is never lost. Without
// „Rückgängig“ the removed things are gone for good: their dosing plan goes too (#25).
function hideUndo(keepFocus, { restored = false } = {}) {
    if (!undo) return;
    const { bar, timer } = undo;
    undo = null;
    clearTimeout(timer);
    const hadFocus = bar.contains(document.activeElement);
    bar.remove();
    document.documentElement.style.removeProperty('--rueckgaengig-hoehe');
    if (!restored) pruneDosingPlan();
    if (keepFocus && hadFocus) focusLater('#meine-bearbeiten', '#kern h1');
}
// Puts a removed entry back at its old place.
function restore(entry, index) {
    const list = myList();
    if (list.some((e) => entryKey(e) === entryKey(entry))) return;
    list.splice(Math.min(index, list.length), 0, entry);
    store(list);
    announce(t('meineWiederDa', { name: entryName(entry) }));
    // The row again, in the edit mode a move button (not ⊖: a second Enter would remove it again).
    const tile = `#kern li.kachel[data-key="${CSS.escape(entryKey(entry))}"]`;
    focusLater(
        `${tile} button.zeile, ${tile} .kachel-aktionen button:not([disabled])`,
        '#meine-bearbeiten',
    );
}

// „Bearbeiten“ / „Fertig“ next to the title.
export function editButton() {
    return el(
        'button',
        {
            type: 'button',
            class: 'link-knopf bearbeiten',
            id: 'meine-bearbeiten',
            'data-testid': 'meine-bearbeiten',
            // Without the hint above the tiles (#90): VoiceOver hears what „Bearbeiten“ is for.
            'aria-describedby': editing ? null : 'meine-bearbeiten-zweck',
            onclick: () => {
                editing = !editing;
                renderMine();
                focusLater('#meine-bearbeiten');
            },
        },
        editing ? t('meineFertig') : t('meineBearbeiten'),
    );
}
// Leaves the edit mode without drawing (when the list becomes empty).
export function endEditing() {
    editing = false;
}
// „Meine“ is left for another view: „Rückgängig“ disappears and the edit mode ends, so neither can draw „Meine“ over
// the other view. keep: the page now shown, whose own „Rückgängig“ stays (a strength on the page of a medicine, #74).
export function leaveMine(keep = null) {
    editing = false;
    endDosingEdit();
    if (!undo || undo.owner !== keep) hideUndo(false);
}
// The line under the title (#93): number of medicines and how many of them have a report („4 Medikamente · 2 mit
// Meldung“), or what the edit mode is for.
export function sublineText(list) {
    if (editing) return t('meineBearbeitenZeile');
    const n = list.length;
    const count = n === 1 ? t('meineAnzahlEins') : t('meineAnzahl', { anzahl: n });
    const reported = state.daily
        ? list.filter((e) => ['achtung', 'kritisch'].includes(entryLevel(e)[0])).length
        : 0;
    return reported ? `${count} · ${t('meineMitMeldung', { anzahl: reported })}` : count;
}

// Turns a row of the list (li with a button) into a tile. In the edit mode (iOS style, #93) the row is no button but
// plain content: ⊖ at the start removes, ≡ at the end is the handle for dragging. For keyboards and VoiceOver there are
// „nach oben“ and „nach unten“ as buttons; they appear when they get the focus.
export function tile(entry, row, index, count) {
    const key = entryKey(entry);
    const name = entryName(entry);
    const button = row.querySelector('button.zeile');
    const li = el('li', { class: 'kachel', 'data-key': key });
    if (!editing) {
        li.append(el('div', { class: 'kachel-flaeche' }, button));
        return li;
    }
    // One button of the edit mode: content, kind (for the focus), name for VoiceOver, action, off at the edge.
    const action = (content, kind, label, onclick, disabled, cls) =>
        el(
            'button',
            {
                type: 'button',
                class: cls,
                'data-aktion': kind,
                'aria-label': label,
                disabled,
                onclick,
            },
            content,
        );
    // The same content without the status circle and the arrow, not clickable.
    const content = el(
        'div',
        { class: 'zeile ruhig' },
        action(
            sym('minusKreis'),
            'entfernen',
            t('meineEntfernenName', { name }),
            () => removeEntry(key, { focusUndo: true }),
            false,
            'entfernen-rund',
        ),
        button.querySelector('.mitte'),
        // ≡: dragging sorts (mine-gestures.js); a tap opens „Nach oben“ / „Nach unten“, so sorting never needs a drag
        // (WCAG 2.5.7).
        action(
            sym('griff'),
            'schieben',
            t('verschiebenName', { name }),
            () => openMoveSheet(key, name, index, count),
            false,
            'griff',
        ),
    );
    li.append(
        el('div', { class: 'kachel-flaeche' }, content),
        el(
            'div',
            { class: 'kachel-aktionen' },
            action(
                t('nachOben'),
                'hoch',
                t('nachObenName', { name }),
                () => moveEntry(key, index - 1, { focus: 'hoch' }),
                index === 0,
                'knopf zweit',
            ),
            action(
                t('nachUnten'),
                'runter',
                t('nachUntenName', { name }),
                () => moveEntry(key, index + 1, { focus: 'runter' }),
                index === count - 1,
                'knopf zweit',
            ),
        ),
    );
    return li;
}
// The action behind a swiped tile: dark area with trash can and word (no red: it is an action, not a status).
export function swipeAction(name) {
    return el(
        'div',
        { class: 'kachel-hinter' },
        el(
            'button',
            {
                type: 'button',
                class: 'wisch-entfernen',
                'data-testid': 'wisch-entfernen',
                'aria-label': t('meineEntfernenName', { name }),
                // From the keyboard (no pointer, detail 0) the focus goes on to „Rückgängig“.
                onclick: (e) => removeTile(e.currentTarget.closest('li.kachel'), e.detail === 0),
            },
            sym('papierkorb'),
            el('span', {}, t('meineEntfernen')),
        ),
    );
}

// The sheet behind ≡ in the edit mode: „Nach oben“, „Nach unten“ (off at the edge), „Abbrechen“.
function openMoveSheet(key, name, index, count) {
    openSheet({
        title: t('verschiebenTitel', { name }),
        testid: 'verschieben-blatt',
        content: (close) => {
            const move = (word, to, off) =>
                el(
                    'button',
                    {
                        type: 'button',
                        class: 'knopf zweit breit',
                        disabled: off,
                        onclick: () => {
                            close();
                            moveEntry(key, to, { focus: 'schieben' });
                        },
                    },
                    word,
                );
            return [
                move(t('nachOben'), index - 1, index === 0),
                move(t('nachUnten'), index + 1, index === count - 1),
                el(
                    'button',
                    { type: 'button', class: 'link-knopf', onclick: close },
                    t('abbrechen'),
                ),
            ];
        },
    });
}
