// What the dosing box (#25) keeps on this device, in ew.dosierer – nothing of it leaves the device:
//   { v: 1,
//     zeiten:   [{ id, name, zeit: "07:00" }, …]            the times of the day (shown sorted by time)
//     plan:     { "<strength key>": { "<time id>": 1.5 } }  how many per strength and time, in half steps
//     genommen: { datum: "2026-11-29", erledigt: ["<time id>", …] }  times ticked off today (local date) }
// The strength key comes from strengths.js. Until something is changed the default times come from regeln.json and are
// not stored. The format is described in FORTSCHRITT.md; the Swift app takes it over.

import { STORAGE_KEYS } from './state.js';
import { readSetting, saveSetting, t } from './dom.js';
import {
    amountText,
    cleanDosing,
    keepPlans,
    MAX_TIMES,
    mergePlan,
    planOf as planIn,
    putPlan,
    sortTimes,
} from './dosing-model.js';

export { amountOk, amountText, atTime, newTimeId, sortTimes, today } from './dosing-model.js';

// The four times of the approved design: Morgens 07:00, Mittags 13:00, Abends 19:00, Nacht 22:00.
const DEFAULT_TIMES = [
    ['morgens', 'dosiererMorgens', '07:00'],
    ['mittags', 'dosiererMittags', '13:00'],
    ['abends', 'dosiererAbends', '19:00'],
    ['nacht', 'dosiererNacht', '22:00'],
];
const defaults = () => DEFAULT_TIMES.map(([id, key, clock]) => ({ id, name: t(key), zeit: clock }));

// The stored dosing box, checked: anything broken is left out instead of breaking the view (dosing-model.js).
export const readDosing = () => cleanDosing(readSetting(STORAGE_KEYS.dosierer, null), defaults);
export function saveDosing(d) {
    saveSetting(STORAGE_KEYS.dosierer, { ...d, zeiten: sortTimes(d.zeiten) });
}
export const canAddTime = (d) => d.zeiten.length < MAX_TIMES;

// An amount for VoiceOver, which reads „1½“ unclearly: „1 und ein halb“, „ein halb“, „2“.
export function amountSpoken(n) {
    if (!n) return t('mengeKeine');
    const whole = Math.floor(n);
    if (!(n % 1)) return String(whole);
    return whole ? t('mengeUndHalb', { zahl: whole }) : t('mengeHalb');
}
// The plan of one strength: [{ time, amount }] in the order of the day, only times with an amount.
export const planOf = (key, d = readDosing()) => planIn(key, d);
// „Morgens 1 · Mittags 2“, or '' when the strength is not in the dosing box.
export const planLine = (key, d) =>
    planOf(key, d)
        .map(({ time, amount }) => `${time.name || time.zeit} ${amountText(amount)}`)
        .join(' · ');
// The same for VoiceOver.
export const planSpoken = (key, d) =>
    planOf(key, d)
        .map(({ time, amount }) => `${time.name || time.zeit} ${amountSpoken(amount)}`)
        .join(', ');
// Sets the amounts of one strength (time id → amount); zero or nothing takes it out of the plan.
export function setPlan(key, amounts) {
    const d = readDosing();
    putPlan(d, key, amounts);
    saveDosing(d);
}
// A changed strength takes its plan along (dosing-model.js → mergePlan).
export function movePlan(from, to) {
    const d = readDosing();
    if (mergePlan(d, from, to)) saveDosing(d);
}
// Leaves out the plan of strengths that are no longer in „Meine“ (at start and when „Rückgängig“ is gone, so it still
// brings the plan back).
export function prunePlan(keys) {
    if (!readSetting(STORAGE_KEYS.dosierer, null)) return;
    const d = readDosing();
    if (keepPlans(d, keys)) saveDosing(d);
}
