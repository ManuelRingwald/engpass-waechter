// The stored list „Meine“ without DOM and storage (#96): what a strength is, when two are the same, and the migration
// at start (free text, several strengths, own name). strengths.js and watchlist.js use it on ew.meine; tests/einheit/
// loads it in Node. The format is described in FORTSCHRITT.md.

import { norm } from './text.js';

export const NAME_MAX = 60; // characters of an own name
// Strengths of one medicine: a guard against broken data, not a limit anyone reaches.
const MAX_STRENGTHS = 12;

// A pack by PZN (#87) is one strength of its own.
const isPack = (e) => !!e && e.typ === 'pzn';
// A strength as stored: number and unit in „staerke“, the form, v: 3 (entered with the number field), and for earlier
// free text „alt“ and „neuEingeben“. null when nothing is given.
const valid = (a) => !!a && typeof a === 'object' && (!!a.staerke || !!a.form || !!a.neuEingeben);
// Two strengths are the same when strength and form are (case and spaces aside).
export const sameStrength = (a, b) =>
    !!a &&
    !!b &&
    norm(a.staerke || '') === norm(b.staerke || '') &&
    norm(a.form || '') === norm(b.form || '');

// Puts a stored entry in order: „weitere“ only with valid strengths and none twice, the first strength always in
// „auswahl“, an own name only as short text. Returns whether it changed.
export function tidyEntry(e) {
    if (isPack(e)) return false;
    const before = JSON.stringify(e);
    if (e.weitere !== undefined) {
        const rest = [];
        for (const a of Array.isArray(e.weitere) ? e.weitere : [])
            if (
                valid(a) &&
                !sameStrength(a, e.auswahl) &&
                !rest.some((b) => sameStrength(a, b)) &&
                rest.length < MAX_STRENGTHS
            )
                rest.push(a);
        if (!e.auswahl && rest.length) e.auswahl = rest.shift();
        if (rest.length) e.weitere = rest;
        else delete e.weitere;
    }
    if (e.eigenerName !== undefined) {
        const name = typeof e.eigenerName === 'string' ? e.eigenerName.trim() : '';
        if (name) e.eigenerName = name.slice(0, NAME_MAX);
        else delete e.eigenerName;
    }
    return JSON.stringify(e) !== before;
}

// The migration at start, on the list itself; returns whether it changed (regeln.json → abgleich.eingabe):
// - earlier free-text strengths („16 mg Tabletten“) are not guessed but dropped, the app asks for number and unit;
// - values from the number field (v: 2) stay, a decimal point becomes a comma; result: marker v: 3;
// - several strengths (#74): „weitere“ and „eigenerName“ checked, the first strength always in „auswahl“.
export function migrateList(list) {
    let changed = false;
    for (const e of list) {
        const a = e.auswahl;
        if (!a || a.v === 3) continue;
        if (a.v === 2) a.staerke = a.staerke ? a.staerke.replace(/(\d)\.(\d)/g, '$1,$2') : null;
        else if (a.staerke) {
            a.alt = a.staerke;
            a.staerke = null;
            a.neuEingeben = true;
        }
        a.v = 3;
        if (!a.staerke && !a.form && !a.neuEingeben) e.auswahl = null;
        changed = true;
    }
    for (const e of list) if (tidyEntry(e)) changed = true;
    return changed;
}
