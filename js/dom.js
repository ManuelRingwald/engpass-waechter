// DOM and text helpers: creating elements, texts from regeln.json, dates, normalising names and reading/writing
// settings in localStorage (#56).

import { state, storageKey } from './state.js';

export const $ = (s) => document.querySelector(s);
// Creates an element with attributes, event handlers and children; texts are always set as text, never as HTML.
export function el(tag, attrs = {}, ...children) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
        if (v === null || v === undefined || v === false) continue;
        if (k === 'class') e.className = v;
        else if (k === 'text') e.textContent = v;
        else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v);
        else e.setAttribute(k, v === true ? '' : v);
    }
    for (const k of children.flat())
        if (k !== null && k !== undefined && k !== false)
            e.append(k.nodeType ? k : document.createTextNode(String(k)));
    return e;
}
// A text of the surface from regeln.json, with its {placeholders} filled. Without rules (they could not be loaded)
// the key itself comes back instead of an error.
export const t = (key, values = {}) =>
    ((state.rules && state.rules.texte[key]) || key).replace(
        /\{(\w+)\}/g,
        (_, k) => values[k] ?? `{${k}}`,
    );
// The language of the page (<html lang>): dates, numbers and sorting follow it (#21), nothing is fixed to German.
export const locale = () => document.documentElement.lang || 'de';
const DAY = { day: '2-digit', month: '2-digit', year: 'numeric' };
// Formats an ISO date (only its day, whatever the time zone of the device) in the way of the language, e.g. 31.12.2026.
export const formatDate = (iso) => {
    if (!iso) return '–';
    const day = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
    if (Number.isNaN(day.getTime())) return '–';
    return new Intl.DateTimeFormat(locale(), { ...DAY, timeZone: 'UTC' }).format(day);
};
// Formats a point in time as date with time in the way of the language.
export const formatDateTime = (time) =>
    new Intl.DateTimeFormat(locale(), { ...DAY, hour: '2-digit', minute: '2-digit' }).format(
        new Date(time),
    );
// Formats a recent point in time briefly (#99): „heute 05:51“, „gestern 23:10“, otherwise „28.11., 03:21“ – in the
// time zone and the language of the device.
export function formatRecent(time) {
    const d = new Date(time);
    const clock = new Intl.DateTimeFormat(locale(), { hour: '2-digit', minute: '2-digit' }).format(
        d,
    );
    const day = (x) => `${x.getFullYear()}-${x.getMonth()}-${x.getDate()}`;
    const now = new Date();
    if (day(d) === day(now)) return t('zeitHeute', { zeit: clock });
    if (day(d) === day(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)))
        return t('zeitGestern', { zeit: clock });
    return new Intl.DateTimeFormat(locale(), {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
    }).format(d);
}
export { norm } from './text.js';
// Reads a stored setting; the fallback when it is missing or storage is not usable.
export const readSetting = (k, fallback) => {
    try {
        const v = localStorage.getItem(storageKey(k));
        return v ? JSON.parse(v) : fallback;
    } catch {
        return fallback;
    }
};
// Stores a setting on this device; silently does nothing when storage is not usable.
export const saveSetting = (k, v) => {
    try {
        localStorage.setItem(storageKey(k), JSON.stringify(v));
    } catch {
        /* Storage not usable */
    }
};
// Says a short feedback through the permanent status region (#22, WCAG 4.1.3): it exists from the start and is empty,
// so screen readers announce what is written into it. Cleared first, so the same text is announced again.
// The one place that writes into it (#100): every new announcement cancels the ones still waiting (announceLater), so
// an older announcement never replaces a newer one.
let announceTimer = null;
// The announcement still waiting: { timer, dropped } – dropped() is called when a newer one cancels it.
let later = null;
// Cancels the announcement still waiting and tells its source (e.g. to forget the prefix „PZN erkannt.“).
function dropLater() {
    if (!later) return;
    clearTimeout(later.timer);
    const dropped = later.dropped;
    later = null;
    if (dropped) dropped();
}
export function announce(text) {
    dropLater();
    const region = document.getElementById('ansage');
    if (!region) return;
    region.textContent = '';
    clearTimeout(announceTimer);
    announceTimer = setTimeout(() => {
        region.textContent = text || '';
        // Empty again after a while, so an old message is not read later in the flow of the page (#22).
        announceTimer = setTimeout(() => {
            region.textContent = '';
        }, 7000);
    }, 60);
}
// Says something after a pause (e.g. the number of hits once typing pauses), unless another announcement comes first:
// that one is newer and wins (#100); then dropped() is called. text may be a function, asked only when the time has
// come. A new waiting announcement replaces the one still waiting (e.g. typing on).
export function announceLater(text, ms, dropped = null) {
    if (later) clearTimeout(later.timer);
    later = {
        dropped,
        timer: setTimeout(() => {
            later = null;
            announce(typeof text === 'function' ? text() : text);
        }, ms),
    };
}
// Drops an announcement that is still waiting (e.g. the hits of a search that was emptied or left).
export const cancelLater = dropLater;
// A visible feedback line (e.g. „Gemerkt.“) that is also announced once through the status region.
export function feedbackLine(text) {
    announce(text);
    return el('p', { class: 'rueckmeldung' }, text);
}
// Removes a setting from this device; silently does nothing when storage is not usable.
export const removeSetting = (k) => {
    try {
        localStorage.removeItem(storageKey(k));
    } catch {
        /* Storage not usable */
    }
};
export const plural = (n, one, many) => (n === 1 ? one : many);
// Today as YYYY-MM-DD in local time; an expected end before that is past (regeln.json → abgleich.endeVorbei, #4).
const today = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
export const isPast = (iso) => !!iso && iso.slice(0, 10) < today();
// Text for the expected end of a shortage; marked as past when the date is before today.
export const endText = (iso) =>
    isPast(iso)
        ? t('endeVorbei', { datum: formatDate(iso) })
        : t('ende', { datum: formatDate(iso) });
// Replaces the content of a container but keeps what was typed into its fields, the cursor and the focus (#65): used
// when a view is redrawn with reloaded daily data while someone is working in it.
export function replaceKeepingInput(target, fresh) {
    const fields = new Map();
    for (const f of target.querySelectorAll('input[id], select[id], textarea[id]'))
        fields.set(f.id, { value: f.value, start: f.selectionStart, end: f.selectionEnd });
    const active = document.activeElement;
    const focused = active && active.id && target.contains(active) ? active.id : null;
    target.replaceChildren(...fresh.childNodes);
    for (const [id, kept] of fields) {
        const f = target.querySelector(`#${CSS.escape(id)}`);
        if (f) f.value = kept.value;
    }
    const again = focused && target.querySelector(`#${CSS.escape(focused)}`);
    if (again) {
        again.focus({ preventScroll: true });
        const kept = fields.get(focused);
        if (kept && kept.start !== null && typeof again.setSelectionRange === 'function') {
            try {
                again.setSelectionRange(kept.start, kept.end);
            } catch {
                /* Field without a text cursor (e.g. a select) */
            }
        }
    }
}
