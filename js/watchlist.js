// The personal list „Meine“: stored entries, watching a substance, saving a strength/form and what was new since the
// last look (#56).

import { state, STORAGE_KEYS } from './state.js';
import { renderSubstance } from './detail.js';
import { formatDate, norm, readSetting, saveSetting, t } from './dom.js';
import { grouping, selectionOf } from './matching.js';
import { prunePlanNow } from './mine-tiles.js';
import { migrateList } from './strength-model.js';
import { putStrength } from './strengths.js';

export function myList() {
    return readSetting(STORAGE_KEYS.meine, []);
}
// Once at start: the stored list in order (strength-model.js → migrateList).
export function migrateSelections() {
    const list = myList();
    if (migrateList(list)) saveSetting(STORAGE_KEYS.meine, list);
}
export const myEntry = (w) => myList().find((x) => norm(x.n) === norm(w.n)) || null;
export function isMine(w) {
    return !!myEntry(w);
}
let lastToggle = 0;
// Adds a substance to „Meine“ or removes it.
export function toggleWatch(w) {
    // An accidental double tap must not remove what was just saved.
    if (Date.now() - lastToggle < 800) return;
    lastToggle = Date.now();
    state.feedback = isMine(w) ? t('entfernt') : t('hinzugefuegt');
    const list = myList();
    const i = list.findIndex((x) => norm(x.n) === norm(w.n));
    if (i >= 0) list.splice(i, 1);
    else list.push({ n: w.n, atc: w.atc, a: (w.a || []).slice(0, 8), auswahl: null });
    saveSetting(STORAGE_KEYS.meine, list);
    if (i >= 0) prunePlanNow();
    markSeen(w);
    renderSubstance(w);
}
// Saves the own strength and form for a substance in „Meine“.
export function saveSelection(w, selection) {
    const list = myList();
    let e = list.find((x) => norm(x.n) === norm(w.n));
    if (!e) {
        e = { n: w.n, atc: w.atc, a: (w.a || []).slice(0, 8) };
        list.push(e);
    }
    // The strength shown on the page (#74): the first („auswahl“), a further one or a new one.
    state.strength = putStrength(
        e,
        selection && (selection.staerke || selection.form)
            ? { staerke: selection.staerke || null, form: selection.form || null, v: 3 }
            : null,
    );
    if (state.strengthHint && state.strengthHint.w === w) state.strengthHint = null;
    saveSetting(STORAGE_KEYS.meine, list);
    if (!selection) prunePlanNow();
    markSeen(w);
    // „Auswahl speichern“ confirms it (#22, WCAG 3.3.1/4.1.3): visible and announced once.
    state.feedback = t('auswahlGespeichert');
    renderSubstance(w);
}
// „Weiß nicht“ to the question for the form: remember it, do not ask again.
export function formUnknown(w) {
    const list = myList();
    const e = list.find((x) => norm(x.n) === norm(w.n));
    if (e) {
        e.formGefragt = true;
        saveSetting(STORAGE_KEYS.meine, list);
    }
    renderSubstance(w);
}
// Affected reports of an own substance under its own choice: the basis for „Seit deinem letzten Blick“
// (regeln.json → abgleich.seitLetztemBlick), stored only on the device.
function ownReports(w) {
    const e = myEntry(w);
    return grouping(w, selectionOf(e)).betroffen;
}
// Remembers which reports of an own substance were seen now.
export function markSeen(w) {
    if (!state.daily || !isMine(w)) return;
    const g = readSetting(STORAGE_KEYS.gesehen, {});
    const ms = ownReports(w);
    g[norm(w.n)] = {
        am: new Date().toISOString(),
        ids: ms.map((m) => m.id),
        enden: Object.fromEntries(ms.map((m) => [m.id, m.ende])),
    };
    saveSetting(STORAGE_KEYS.gesehen, g);
}
// What changed for an own substance since the last look; null when nothing.
export function sinceLastSeen(w) {
    const g = readSetting(STORAGE_KEYS.gesehen, {})[norm(w.n)];
    if (!g || !state.daily) return null;
    const ms = ownReports(w);
    const now = new Set(ms.map((m) => m.id));
    const added = ms.filter((m) => !g.ids.includes(m.id)).length;
    const removed = g.ids.filter((id) => !now.has(id)).length;
    const postponed = ms.filter((m) => g.ids.includes(m.id) && g.enden[m.id] !== m.ende).length;
    return added || removed || postponed
        ? { am: g.am, neu: added, weg: removed, verschoben: postponed }
        : null;
}
// Text for the changes since the last look.
export function lastSeenText(b) {
    const parts = [];
    if (b.neu) parts.push(t('blickNeu', { anzahl: b.neu }));
    if (b.weg) parts.push(t('blickWeg', { anzahl: b.weg }));
    if (b.verschoben) parts.push(t('blickVerschoben', { anzahl: b.verschoben }));
    return `${t('seitBlick', { datum: formatDate(b.am) })} ${parts.join(', ')}.`;
}
