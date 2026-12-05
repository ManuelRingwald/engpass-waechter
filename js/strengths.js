// The strengths of an own medicine (#74). A substance entry in ew.meine keeps its first strength in „auswahl“ as before
// (check 9 reads it; older versions of the app read only that one), further strengths in „weitere“ beside it, and an
// own name in „eigenerName“ (only on this device). A pack by PZN (#87) is one strength. The format is described in
// FORTSCHRITT.md; the Swift app takes it over.

import { state, STORAGE_KEYS } from './state.js';
import { norm, readSetting, saveSetting } from './dom.js';
import { movePlan, prunePlan } from './dosing-data.js';
import { strengthsOf } from './entries.js';
import { entryKey } from './mine-tiles.js';
import { isPznEntry } from './pzn.js';
import { NAME_MAX, sameStrength, tidyEntry } from './strength-model.js';

export { sameStrength, tidyEntry };

// The key of one strength of an entry, e.g. „w:levothyroxin|75 µg/tablette“: the dosing plan (#25) is stored under it.
export const strengthKey = (entry, a) =>
    `${entryKey(entry)}|${a && !isPznEntry(entry) ? norm(`${a.staerke || ''}/${a.form || ''}`) : ''}`;

// Which strength the detail page of a substance shows and saves: 0 = „auswahl“, 1 … = „weitere“, 'neu' = a new one
// (from „+ Stärke hinzufügen“). The entry with that strength as „auswahl“, so the detail page works as before.
export function shownEntry(entry) {
    if (!entry) return null;
    const slot = state.strength;
    if (slot === 'neu') return { ...entry, auswahl: null };
    if (!slot) return entry;
    return { ...entry, auswahl: (entry.weitere || [])[slot - 1] || null };
}
// Saves a strength at the shown place (see shownEntry); returns the place it has now. „auswahl“ stays the first
// strength: clearing it moves the next one up. Adding a strength that is there already shows that one.
export function putStrength(e, a) {
    const slot = state.strength;
    const list = e.weitere ? [...e.weitere] : [];
    const all = [e.auswahl, ...list];
    const before = slot === 'neu' ? null : all[slot || 0] || null;
    if (slot === 'neu') {
        if (!a) return 'neu';
        const there = all.findIndex((b) => sameStrength(a, b));
        if (there >= 0) return there;
        if (!e.auswahl) e.auswahl = a;
        else list.push(a);
    } else if (!slot) {
        e.auswahl = a || list.shift() || null;
    } else if (a) list[slot - 1] = a;
    else list.splice(slot - 1, 1);
    if (list.length) e.weitere = list;
    else delete e.weitere;
    tidyEntry(e);
    // The plan of a changed strength goes with it (#25).
    if (before && a && !sameStrength(before, a))
        movePlan(strengthKey(e, before), strengthKey(e, a));
    if (!a) return 0;
    // Not there after tidying (more strengths than MAX_STRENGTHS): show the first one.
    return Math.max(
        0,
        [e.auswahl, ...(e.weitere || [])].findIndex((b) => sameStrength(a, b)),
    );
}
// Removes strength number i of an entry; returns what is needed to put it back (or null).
export function takeStrength(key, i) {
    const list = readSetting(STORAGE_KEYS.meine, []);
    const e = list.find((x) => entryKey(x) === key);
    if (!e || isPznEntry(e)) return null;
    const all = [e.auswahl, ...(e.weitere || [])];
    if (all.length < 2 || !all[i]) return null;
    const [gone] = all.splice(i, 1);
    e.auswahl = all.shift() || null;
    if (all.length) e.weitere = all;
    else delete e.weitere;
    saveSetting(STORAGE_KEYS.meine, list);
    return { key, index: i, strength: gone };
}
// Puts a removed strength back at its old place.
export function putBack({ key, index, strength }) {
    const list = readSetting(STORAGE_KEYS.meine, []);
    const e = list.find((x) => entryKey(x) === key);
    if (!e) return false;
    const all = [e.auswahl, ...(e.weitere || [])].filter(Boolean);
    if (all.some((b) => sameStrength(b, strength))) return false;
    all.splice(Math.min(index, all.length), 0, strength);
    e.auswahl = all.shift();
    if (all.length) e.weitere = all;
    else delete e.weitere;
    saveSetting(STORAGE_KEYS.meine, list);
    return true;
}
// Leaves out the dosing plan of strengths that are no longer in „Meine“ (#25).
export function pruneDosingPlan() {
    // A list that cannot be read is no reason to drop the plan.
    const list = readSetting(STORAGE_KEYS.meine, null);
    if (!Array.isArray(list)) return;
    prunePlan(list.flatMap((e) => strengthsOf(e).map((a) => strengthKey(e, a))));
}
// Gives an entry an own name (only on this device); an empty name goes back to the usual naming.
export function renameEntry(key, name) {
    const list = readSetting(STORAGE_KEYS.meine, []);
    const e = list.find((x) => entryKey(x) === key);
    if (!e) return;
    const own = name.trim().slice(0, NAME_MAX);
    if (own && own !== (isPznEntry(e) ? e.name : e.n)) e.eigenerName = own;
    else delete e.eigenerName;
    saveSetting(STORAGE_KEYS.meine, list);
}
