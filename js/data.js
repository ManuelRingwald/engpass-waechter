// Loading and checking data: JSON files, the daily data with its rules (regeln.json → pruefung), the offline cache,
// notices about outages and the age of the data (#56).

import { notices, state } from './state.js';
import { $, el, formatDate, formatDateTime, formatRecent, t } from './dom.js';
import { sym } from './ui.js';

// Requests of this page can be cancelled by the app itself (#39), so they end as an ordinary, handled abort instead of
// being stopped by WebKit half-way.
let pageLife = new AbortController();
export const pageSignal = () => pageLife.signal;
// Cancels all running requests now; later requests get a fresh signal.
export const abortRequests = () => {
    pageLife.abort();
    pageLife = new AbortController();
};
// The page is being replaced (opened again, reloaded for „Jetzt laden“, closed): running requests are cancelled, and
// from now on no new request and no new access to the offline cache is started. WebKit reports a request begun in such
// a page as an error of the page („… due to access control checks“) and a cache access as „Context is stopped“,
// although nothing is wrong (#39). That happened when a cancelled request went on to its next step: the copy from the
// cache, then the next file.
let leaving = false;
// True from the announced change of page until the page is shown again.
export const isLeaving = () => leaving;
// Marks the page as leaving and cancels its running requests.
export function leavePage() {
    leaving = true;
    abortRequests();
}
// After beforeunload: if the page is still shown after this time, it was not replaced and loads again.
const STILL_HERE_MS = 5000;
// Watches the page going away and coming back (#39). WebKit cancels the running requests already when a navigation
// starts – beforeunload comes before that, pagehide only after it (measured: about 50 ms later, enough for a cancelled
// refresh to start its next request). Only real events of the browser count. iOS does not send beforeunload; there
// only pagehide remains, which is harmless for people (the notes of WebKit appear in the console only).
// If the page is still there afterwards (the navigation led to another app or failed) or is shown again (back from
// the page cache, back in the foreground), loading may go on: onReturn() is called once.
export function watchPageLeave(onReturn) {
    let stillHere = 0;
    const comeBack = () => {
        if (!leaving || document.visibilityState !== 'visible') return;
        clearTimeout(stillHere);
        leaving = false;
        onReturn();
    };
    window.addEventListener('beforeunload', (e) => {
        if (!e.isTrusted) return;
        leavePage();
        clearTimeout(stillHere);
        stillHere = setTimeout(comeBack, STILL_HERE_MS);
    });
    window.addEventListener('pagehide', (e) => {
        if (e.isTrusted) leavePage();
    });
    window.addEventListener('pageshow', comeBack);
    document.addEventListener('visibilitychange', comeBack);
}
// Reason of fetchDailyData when nothing was loaded because the page is being replaced: the caller keeps what it has.
export const LEFT = 'verlassen';
// Loads a JSON file from the own host, past the HTTP cache.
export async function fetchJson(url) {
    if (leaving) throw new Error('page is being replaced');
    const r = await fetch(url, { cache: 'no-store', signal: pageSignal() });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return { json: await r.json(), ausSpeicher: false };
}
// The contract of the checks (pruefvertrag.json): the sources with their licences, and whether a source is asked live
// or comes with the daily data. Loaded once; null when it cannot be read.
let contractLoading = null;
export function loadContract() {
    contractLoading ||= fetchJson('pruefvertrag.json')
        .then((r) => r.json)
        .catch(() => {
            // Not remembered: the next call tries again.
            contractLoading = null;
            return null;
        });
    return contractLoading;
}
// Daily data: from the network first; the page checks it (regeln.json → pruefung) and stores only checked data in the
// offline cache. Without network, on errors or with broken data: the last checked data, with the reason.
// A preview of a pull request (kanal.js, #76) keeps its own cache.
const DATA_CACHE = self.EWKanal ? 'ew-vorab-daten' : 'ew-daten';
export const isDate = (x) => typeof x === 'string' && !Number.isNaN(Date.parse(x));
// Not an error, but never take it over (regeln.json → pruefung.nieAelter)
const OLDER = 'älter als der gespeicherte Stand';
// A stored timestamp in the future (wrong clock, faulty delivery) is no reference for „older“.
const usableAsReference = (x) => isDate(x) && Date.parse(x) <= Date.now() + 10 * 60e3;
// Checks the daily reports (regeln.json → pruefung); returns the reason they are unusable, or null.
export function validateDaily(j, previous) {
    const P = state.rules.pruefung;
    if (!j || typeof j !== 'object' || Array.isArray(j) || !Array.isArray(j.meldungen))
        return 'Format unbekannt';
    if (!isDate(j.abgerufen) || Date.parse(j.abgerufen) > Date.now() + 864e5)
        return 'Abrufdatum ungültig';
    if (j.meldungen.length < P.minMeldungen) return `nur ${j.meldungen.length} Meldungen`;
    if (typeof j.anzahl !== 'number' || j.anzahl !== j.meldungen.length)
        return 'Anzahl passt nicht';
    if (
        j.meldungen.some(
            (m) =>
                !m ||
                typeof m !== 'object' ||
                (typeof m.id !== 'string' && typeof m.id !== 'number') ||
                (typeof m.name !== 'string' && typeof m.wirkstoffe !== 'string'),
        )
    )
        return 'Meldung ohne Kennung oder Namen';
    if (
        previous &&
        previous.meldungen &&
        j.meldungen.length < previous.meldungen.length * P.minAnteilVorher
    )
        return 'unplausibel wenige Meldungen';
    if (
        previous &&
        usableAsReference(previous.abgerufen) &&
        Date.parse(j.abgerufen) < Date.parse(previous.abgerufen)
    )
        return OLDER;
    return null;
}
// #99, Änderung 12: the last check of the mirror (daten/geprueft.json = { geprueft, sha256 }) and the stand it refers
// to (daten/stand.json, whose sha256 names the stand). Here only the form is checked; whether a check belongs to the
// loaded daily data decides checkedAt(). In doubt it does not count, and the app warns after „abgerufen“ as before.
const SHA256 = /^[0-9a-f]{64}$/;
// Checks daten/geprueft.json; returns the reason it is unusable, or null. A time in the future is never taken over.
export function validateChecked(j) {
    if (
        !j ||
        typeof j !== 'object' ||
        Array.isArray(j) ||
        !isDate(j.geprueft) ||
        typeof j.sha256 !== 'string' ||
        !SHA256.test(j.sha256)
    )
        return 'Format unbekannt';
    if (!usableAsReference(j.geprueft)) return 'Zeitpunkt fehlt oder ungültig';
    return null;
}
// Checks daten/stand.json (only what the check needs); returns the reason it is unusable, or null.
export function validateStand(j) {
    if (
        !j ||
        typeof j !== 'object' ||
        Array.isArray(j) ||
        !isDate(j.abgerufen) ||
        typeof j.sha256 !== 'string' ||
        !SHA256.test(j.sha256)
    )
        return 'Format unbekannt';
    return null;
}
// Loads the stand and the last check from the network (offline from the same cache), or only from the cache. A failure
// is no notice: then „abgerufen“ counts (checkedAt). keepCheck takes both over (null when missing).
export const keepCheck = (stand, checked) => Object.assign(state, { stand, checked });
export const fetchCheck = () =>
    Promise.all([
        fetchDailyData('daten/stand.json', validateStand),
        fetchDailyData('daten/geprueft.json', validateChecked),
    ]);
export const readCheck = () =>
    Promise.all([
        readFromCache('daten/stand.json', validateStand),
        readFromCache('daten/geprueft.json', validateChecked),
    ]);
// The time of the last check of the loaded daily data, or null. It counts only if stand.json belongs to the loaded
// daily data (same „abgerufen“), geprueft.json names the same stand (same sha256), and its time is not in the future
// and later than „abgerufen“.
export function checkedAt() {
    const { daily, stand, checked } = state;
    if (!daily || !stand || !checked || validateStand(stand) || validateChecked(checked))
        return null;
    if (stand.abgerufen !== daily.abgerufen || checked.sha256 !== stand.sha256) return null;
    return Date.parse(checked.geprueft) > Date.parse(daily.abgerufen) ? checked.geprueft : null;
}
// Checks the history of the reports; returns the reason it is unusable, or null.
export function validateHistory(j, previous) {
    if (
        !j ||
        typeof j !== 'object' ||
        !isDate(j.seit) ||
        !Array.isArray(j.tage) ||
        !j.meldungen ||
        typeof j.meldungen !== 'object'
    )
        return 'Format unbekannt';
    if (!isDate(j.aktualisiert) || Date.parse(j.aktualisiert) > Date.now() + 864e5)
        return 'Zeitpunkt fehlt oder ungültig';
    if (
        previous &&
        usableAsReference(previous.aktualisiert) &&
        Date.parse(j.aktualisiert) < Date.parse(previous.aktualisiert)
    )
        return OLDER;
    return null;
}
// Reads checked daily data from the offline cache; null when it is missing or broken.
export async function readFromCache(url, validate) {
    if (leaving) return null;
    try {
        const cache = await caches.open(DATA_CACHE);
        const r = await cache.match(url);
        if (!r) return null;
        let json = null;
        try {
            json = await r.json();
        } catch {
            /* broken */
        }
        if (json && !validate(json)) return json;
        // Never reuse a broken copy (e.g. from an older version of the app)
        await cache.delete(url);
        return null;
    } catch {
        return null;
    }
}
// Result: { json, grund } – grund: null (fresh and checked) | 'netz' | 'http' | 'defekt' | 'aelter'; json then from the
// cache (or null). While the page is being replaced: { json: null, grund: LEFT }, nothing loaded and nothing read.
export async function fetchDailyData(url, validate) {
    if (leaving) return { json: null, grund: LEFT };
    let reason;
    try {
        const r = await fetch(url, { cache: 'no-store', signal: pageSignal() });
        if (!r.ok) reason = 'http';
        else {
            const text = await r.text();
            let json = null;
            try {
                json = JSON.parse(text);
            } catch {
                /* broken */
            }
            const error = json ? validate(json) : 'kein JSON';
            if (!error) {
                // Fresh data that arrives while the page is being replaced is not stored: the next start loads it.
                if (leaving) return { json: null, grund: LEFT };
                try {
                    await (
                        await caches.open(DATA_CACHE)
                    ).put(
                        url,
                        new Response(text, { headers: { 'Content-Type': 'application/json' } }),
                    );
                } catch {
                    /* Offline cache not usable */
                }
                return { json, grund: null };
            }
            reason = error === OLDER ? 'aelter' : 'defekt';
        }
    } catch {
        reason = 'netz';
    }
    if (leaving) return { json: null, grund: LEFT };
    return { json: await readFromCache(url, validate), grund: reason };
}
// Shows the notices for offline mode and for sources that failed.
export function renderNotices() {
    // Symbol and word, as everywhere (#22, project rule): the banners never rely on colour alone.
    const fill = (box, symbol, text) => {
        if (text) box.replaceChildren(sym(symbol), el('span', {}, text));
        else box.textContent = '';
        box.hidden = !text;
    };
    fill($('[data-testid="offline-hinweis"]'), 'info', notices.offline || '');
    // „info“, not the triangle: that one means „versorgungskritisch“ everywhere else.
    fill($('[data-testid="hinweis-ausfall"]'), 'info', [...notices.ausfall.values()].join(' '));
}
// The time the warning counts from (#99): the last valid check, otherwise „abgerufen“ (the last new stand).
const lastCheck = () => checkedAt() || state.daily.abgerufen;
const ageHours = () => (state.daily ? (Date.now() - Date.parse(lastCheck())) / 36e5 : 0);
// Mark stale data right at the statement (regeln.json → pruefung.veraltetNachStunden): when the last check is older.
export function staleNotice() {
    if (!state.daily || ageHours() <= state.rules.pruefung.veraltetNachStunden) return null;
    const h = Math.round(ageHours());
    const age =
        h < 48 ? t('alterStunden', { anzahl: h }) : t('alterTage', { anzahl: Math.floor(h / 24) });
    // Symbol and word (project rule, #22); „info“, never the triangle of „versorgungskritisch“.
    return el(
        'p',
        { class: 'marke alt', 'data-testid': 'daten-veraltet', role: 'status' },
        sym('info'),
        // With a valid check it names the check; without one the stand („abgerufen“), never mixing the two (#99).
        el(
            'span',
            {},
            t(checkedAt() ? 'veraltetGeprueft' : 'veraltet', {
                datum: formatDateTime(lastCheck()),
                alter: age,
            }),
        ),
    );
}
// Shows when the daily data was fetched (the stand) and, with a valid check, when it was last checked (#99): „Stand
// 28.11., 03:21 · geprüft heute 05:51“; since when the history runs. data-geprueft names the check that counts.
export function renderAsOf() {
    const s = $('#stand');
    const checked = checkedAt();
    if (checked) s.dataset.geprueft = checked;
    else delete s.dataset.geprueft;
    if (!state.daily) {
        s.textContent = '';
        return;
    }
    s.textContent =
        (checked
            ? t('standZeileGeprueft', {
                  stand: formatRecent(state.daily.abgerufen),
                  geprueft: formatRecent(checked),
              })
            : t('standZeile', { zeit: formatDateTime(state.daily.abgerufen) })) +
        (state.history ? t('standVerlauf', { datum: formatDate(state.history.seit) }) : '') +
        (ageHours() > state.rules.pruefung.veraltetNachStunden
            ? t(checked ? 'standAelterGeprueft' : 'standAelter')
            : '');
}
