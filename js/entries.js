// What „Meine“ knows about one entry (#93, #74): its strengths, the worst status of all of them and how it is named.
// A substance entry has the strength in „auswahl“ (or none) and, from #74 on, further strengths in „weitere“; an entry
// by PZN (#87) is one pack. The rows in „Meine“, the hits in „Suchen“ and the medicine page take their status from
// here, so it is the same everywhere.

import { state } from './state.js';
import { el, t } from './dom.js';
import { grouping, selectionText } from './matching.js';
import { productLine } from './pzn-detail.js';
import { isPznEntry, reportForPzn } from './pzn.js';
import { levelFor, levelOf, sym } from './ui.js';

// Order of the levels: the worst first. „info“ (unclear, only in a combination, no data) counts before „Kein Engpass
// gemeldet“, so a row never says less than one of its strengths (in doubt rather „betroffen“/„unklar“).
const RANK = { kritisch: 3, achtung: 2, info: 1, gut: 0 };
// Symbol of a level in the status circle.
const SYMBOL = { gut: 'haken', achtung: 'uhr', kritisch: 'dreieck', info: 'info' };
// Word of a level when the level brings none of its own.
const WORD = {
    gut: 'statusGut',
    achtung: 'statusAchtung',
    kritisch: 'statusKritisch',
    info: 'statusInfo',
};

// The word of a level, unless the level brings its own.
export const levelWord = (level, word) => word || t(WORD[level]);
// The strengths of a substance entry: the first is „auswahl“ (null = no strength given), then the further ones.
export const strengthsOf = (entry) =>
    isPznEntry(entry) ? [null] : [entry.auswahl || null, ...(entry.weitere || [])];
// Level and word of one strength of an entry: [level, word].
export function strengthLevel(entry, selection) {
    if (!state.daily) return ['info', t('tagesdatenFehlen')];
    if (isPznEntry(entry)) {
        const m = reportForPzn(entry.pzn);
        const level = m ? levelOf([m]) : 'gut';
        return [level, levelWord(level)];
    }
    const [level, word] = levelFor({ ...entry, auswahl: selection });
    return [level, levelWord(level, word)];
}
// The worst status of all strengths of an entry: [level, word].
export function entryLevel(entry) {
    let worst = null;
    for (const a of strengthsOf(entry)) {
        const s = strengthLevel(entry, a);
        if (!worst || RANK[s[0]] > RANK[worst[0]]) worst = s;
    }
    return worst;
}
// The name of an entry: its own name if given, a PZN entry by its name, otherwise the substance as before.
export const entryTitle = (entry) =>
    entry.eigenerName || (isPznEntry(entry) ? entry.name : entry.n);
// Whether the line of a PZN entry comes from the test data of this device (then the mark „Testdaten“).
export const fromTestData = (entry) => isPznEntry(entry) && productLine(entry.pzn, entry).fromTest;
// Round status circle with the symbol of a level (the word stands next to it, never the colour alone).
export const statusCircle = (level) =>
    el('span', { class: `status-kreis ${level}`, 'aria-hidden': 'true' }, sym(SYMBOL[level]));
// The status word in the colour of its level.
export const statusWord = (level, word, attrs = {}) =>
    el('span', { class: `status-wort ${level}`, ...attrs }, word);

// The latest expected end of the reports that concern one strength (ISO date), or null.
export function strengthEnd(entry, a) {
    const shown = a && (a.staerke || a.form) ? a : null;
    const ends = grouping({ ...entry, auswahl: shown }, shown)
        .betroffen.map((m) => m.ende)
        .filter(Boolean)
        .sort();
    return ends.length ? ends[ends.length - 1] : null;
}
// How a strength is named: „75 µg · Tablette“; an earlier free text that is to be entered again by its old wording.
export function strengthName(a) {
    if (!a) return t('staerkeOhneAngabe');
    return selectionText(a) || a.alt || t('staerkeOhneAngabe');
}
