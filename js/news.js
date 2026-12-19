// The view „Neuigkeiten“: what changed in the reports, grouped by week, with the history (#56).

import { CLASSIFY, state, STORAGE_KEYS } from './state.js';
import { choose } from './choose.js';
import { staleNotice } from './data.js';
import { $, el, formatDate, locale, plural, readSetting, saveSetting, t } from './dom.js';
import { renderInfections } from './infections.js';
import { matches, strengthOf } from './matching.js';
import { noDataCard } from './mine.js';
import { isPznEntry, pznRow, sinceLastSeenPzn } from './pzn.js';
import { arrow, badge, dataAttrs, levelFor, statusAttrs, sym } from './ui.js';
import { lastSeenText, myList, sinceLastSeen } from './watchlist.js';

// Draws „Neuigkeiten“: what changed in the reports and the infection figures.
export function renderNews() {
    const core = $('#kern');
    core.textContent = '';
    core.append(el('h1', { class: 'titel' }, t('titelNeu')));
    if (!state.daily) {
        core.append(noDataCard());
        return;
    }
    // „Lage heute“ first, as a compact card (#93; it was in „Meine“ before).
    core.append(situationCard());
    core.append(el('h2', { class: 'abschnitt-titel' }, t('neuFuerDeine')));
    const list = myList();
    if (!list.length) {
        core.append(
            el(
                'div',
                { class: 'karte leer' },
                el('span', { class: 'bild' }, sym('glocke')),
                el('p', {}, t('neuLeer')),
            ),
        );
    } else {
        const changed = list
            .map((w) => [w, isPznEntry(w) ? sinceLastSeenPzn(w.pzn) : sinceLastSeen(w)])
            .filter(([, b]) => b);
        if (!changed.length) {
            core.append(
                el(
                    'div',
                    { class: 'karte leer' },
                    el('span', { class: 'bild' }, sym('haken')),
                    el('p', {}, t('neuNichts')),
                ),
            );
        } else {
            const ul = el('ul', { class: 'zeilen' });
            for (const [w, b] of changed) {
                if (isPznEntry(w)) {
                    ul.append(pznRow(w, b));
                    continue;
                }
                const [level, word] = levelFor(w);
                ul.append(
                    el(
                        'li',
                        {},
                        el(
                            'button',
                            {
                                type: 'button',
                                class: 'zeile',
                                // Änderung 11 (tests/AENDERUNGEN.md): the same level as the badge.
                                ...statusAttrs(level),
                                onclick: () => choose(w),
                            },
                            el(
                                'span',
                                { class: 'mitte' },
                                el('span', { class: 'name' }, w.n),
                                el(
                                    'span',
                                    { class: 'meta', ...dataAttrs('bfarm', state.daily.abgerufen) },
                                    lastSeenText(b),
                                ),
                                badge(level, word),
                            ),
                            arrow(),
                        ),
                    ),
                );
            }
            core.append(el('div', { class: 'karte liste' }, staleNotice(), ul));
        }
    }
    const general = el(
        'details',
        { class: 'karte aufklapp', open: state.generalOpen },
        // „Allgemein“ is a heading of its own (#22): the lists and figures inside belong to it, not to „Für deine
        // Medikamente“.
        el('summary', {}, el('h2', { class: 'aufklapp-titel' }, t('neuAllgemein'))),
        // The changes since the day before stand in „Lage heute“ above (#93), not twice on one page.
        historyWeek() || el('p', { class: 'leise' }, t('neuVerlaufFehlt')),
        el('div', { id: 'zusatz', class: 'abschnitt' }),
    );
    general.addEventListener('toggle', () => {
        state.generalOpen = general.open;
    });
    core.append(general);
    renderInfections();
}
// History of the last 7 days (requirement 3): new, no longer reported, end postponed – with a jump to the substance.
function historyWeek() {
    if (
        !state.history ||
        !state.history.meldungen ||
        !state.history.tage ||
        state.history.tage.length < 2
    )
        return null;
    const limit = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10);
    const entries = Object.values(state.history.meldungen);
    const added = entries.filter(
        (v) => v.erstGesehen > state.history.seit && v.erstGesehen >= limit,
    );
    const removed = entries.filter((v) => v.entferntAm && v.entferntAm >= limit);
    const shifted = entries.filter(
        (v) => v.endeVerlauf.length > 1 && v.endeVerlauf[v.endeVerlauf.length - 1][0] >= limit,
    );
    const box = el(
        'div',
        {},
        el(
            'p',
            {},
            t('letzteTage', {
                neu: added.length,
                entfernt: removed.length,
                verschoben: shifted.length,
            }),
        ),
    );
    // A titled list of at most 6 substances with their number of reports; null when empty.
    const list = (title, vs) => {
        if (!vs.length) return null;
        const names = new Map();
        for (const v of vs) {
            const target = state.searchIndex.find((e) => e.typ === 'wirkstoff' && matches(e.w, v));
            const k = target ? target.w.n : v.wirkstoffe || v.name;
            if (!names.has(k)) names.set(k, { w: target && target.w, n: 0 });
            names.get(k).n++;
        }
        const ul = el('ul', { class: 'zeilen' });
        for (const [name, { w, n }] of [...names].slice(0, 6)) {
            const count = `${n} ${plural(n, t('wortMeldung'), t('wortMeldungen'))}`;
            ul.append(
                el(
                    'li',
                    {},
                    w
                        ? el(
                              'button',
                              { type: 'button', class: 'zeile', onclick: () => choose(w) },
                              el(
                                  'span',
                                  { class: 'mitte' },
                                  el('span', { class: 'name' }, name),
                                  el('span', { class: 'meta' }, count),
                              ),
                              arrow(),
                          )
                        : el('p', { class: 'zeile' }, `${name} (${count})`),
                ),
            );
        }
        return el(
            'div',
            {},
            el('h3', { class: 'abschnitt' }, title),
            ul,
            names.size > 6
                ? el('p', { class: 'leise' }, t('verlaufWeitere', { anzahl: names.size - 6 }))
                : null,
        );
    };
    box.append(
        list(t('verlaufNeu'), added) || '',
        list(t('verlaufWeg'), removed) || '',
        list(t('verlaufVerschoben'), shifted) || '',
    );
    return box;
}
// Groups by strength and form; with w also combinations separately („Kombination mit Codein und Coffein“).
export function groupBy(reports, w = null) {
    const groups = new Map();
    for (const m of reports) {
        const st = strengthOf(m.name) || t('staerkeFehlt');
        const form = m.form || t('formFehlt');
        const partner =
            w && CLASSIFY.istKombination(m, w, state.rules)
                ? CLASSIFY.partner(m, w, state.rules)
                : null;
        const k = `${st} · ${form}${partner ? ` · ${partner.join('+')}` : ''}`;
        if (!groups.has(k))
            groups.set(k, {
                titel: partner ? t('gruppeKombination', { staerke: st, form }) : `${st} · ${form}`,
                meldungen: [],
                kombination: partner,
            });
        groups.get(k).meldungen.push(m);
    }
    return [...groups.values()].sort(
        (a, b) => !!a.kombination - !!b.kombination || b.meldungen.length - a.meldungen.length,
    );
}
export function historyOf(m) {
    return state.history && state.history.meldungen ? state.history.meldungen[m.id] : null;
}

// „Lage heute“ (#93): number of affected substances, reports and how many are critical, the changes since the day
// before and a line on influenza and RSV – with the stale-data mark right at it. „Was heißt das?“ explains it.
function situationCard() {
    // Substances and reports kept apart (regeln.json → abgleich.gesamtlage).
    const critical = state.daily.meldungen.filter((m) => m.einstufung === 'verskri (auch versrel)');
    // Substances by shortened name; combinations count for each component (regeln.json → abgleich.gesamtlage, #3).
    const tally = (ms) =>
        new Set(ms.flatMap((m) => CLASSIFY.kurzNamen(m, state.rules).map((k) => k.toLowerCase())))
            .size;
    const substances = tally(state.daily.meldungen);
    return el(
        'section',
        { class: 'karte lage', 'aria-labelledby': 'lage-titel' },
        el('h2', { id: 'lage-titel' }, t('lageTitel')),
        staleNotice(),
        // Number and words in one paragraph (#22): VoiceOver reads „282 Wirkstoffe betroffen …“ together.
        el(
            'p',
            { class: 'kennzahl-satz' },
            el(
                'span',
                { class: 'kennzahl', ...dataAttrs('bfarm', state.daily.abgerufen) },
                substances.toLocaleString(locale()),
            ),
            ' ',
            el(
                'span',
                { class: 'kennzahl-text' },
                el(
                    'span',
                    { class: 'status' },
                    t('lageBetroffen', {
                        wirkstoffWort: plural(substances, t('wortWirkstoff'), t('wortWirkstoffe')),
                    }),
                ),
                ' ',
                el(
                    'span',
                    { class: 'leise' },
                    t('lageZahlen', {
                        anzahl: state.daily.anzahl.toLocaleString(locale()),
                        meldungWort: plural(
                            state.daily.anzahl,
                            t('wortMeldung'),
                            t('wortMeldungen'),
                        ),
                        kritisch: tally(critical).toLocaleString(locale()),
                    }),
                ),
            ),
        ),
        historyRow(),
        el('p', { class: 'leise', id: 'lage-infekte', hidden: true }),
        reassurance(),
    );
}
// Line on the changes since the day before: new, no longer reported, expected end postponed.
export function historyRow() {
    const today =
        state.history && state.history.tage && state.history.tage[state.history.tage.length - 1];
    return state.history && state.history.tage && state.history.tage.length > 1
        ? el(
              'p',
              { class: 'leise' },
              t('lageVerlauf', {
                  neu: today.neu,
                  entfernt: today.entfernt,
                  verschoben: today.endeVerschoben,
              }),
          )
        : el(
              'p',
              { class: 'leise' },
              t('lageVerlaufStart', {
                  seit: formatDate(state.history ? state.history.seit : state.daily.abgerufen),
              }),
          );
}
// Explanation „Lieferengpass ≠ Versorgungsengpass“ (at most once per page): open in the first session, collapsible
// afterwards.
let explainedAtStart = null;
// Explanation „Lieferengpass ≠ Versorgungsengpass“: open the first time, collapsible afterwards.
export function reassurance() {
    if (explainedAtStart === null) explainedAtStart = readSetting(STORAGE_KEYS.erklaert, false);
    if (!explainedAtStart) {
        saveSetting(STORAGE_KEYS.erklaert, true);
        return el('p', {}, t('lieferVsVersorgung'));
    }
    return el(
        'details',
        { class: 'aufklapp' },
        el('summary', {}, t('wasHeisstDas')),
        el('p', {}, t('lieferVsVersorgung')),
    );
}
