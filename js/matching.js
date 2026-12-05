// Matching reports to substances, strength and form (regeln.json → abgleich): search index, search and helpers that
// group reports (#56).

import { CLASSIFY, state, STRENGTH } from './state.js';
import { plural, t } from './dom.js';
import { buildSearchIndex, reportMatches, searchIndexFor, splitSearch } from './search-core.js';

// Display, e.g. „70 µg/h“ or „100 (Einheit nicht angegeben)“
export const strengthOf = (name) => STRENGTH.anzeige(STRENGTH.staerkeVon(name));
// True when a report belongs to a substance (by ATC code or by name; search-core.js).
export const matches = (w, m) => reportMatches(w, m, state.saltPattern);
export const reportsFor = (w) =>
    state.daily ? state.daily.meldungen.filter((m) => matches(w, m)) : [];
// Form groups and own choice (regeln.json → formGruppen, abgleich.auswahl, abgleich.einordnung)
export const formGroup = (form) => CLASSIFY.formGruppe(form, state.rules);
export const selectionOf = (w) =>
    w && w.auswahl && (w.auswahl.staerke || w.auswahl.form) ? w.auswahl : null;
// Grouping of the reports of a substance (einordnung.js): passt, unklar, andereForm, kombination, andereStaerke.
// betroffen = passt + unklar (show when in doubt); getrennt = combinations and other forms (name the product).
export function grouping(w, a = selectionOf(w)) {
    const r = CLASSIFY.teile(reportsFor(w), { ...w, auswahl: a }, state.rules);
    r.betroffen = [...r.passt, ...r.unklar];
    r.getrennt = [...r.kombination, ...r.andereForm];
    r.einzel = reportsFor(w).filter((m) => !CLASSIFY.istKombination(m, w, state.rules));
    return r;
}
const formUnclear = (m, a) => a.form && (!m.form || formGroup(m.form) === 'Sonstige');
// Text for reports that cannot be assigned safely, naming what is unclear (strength or form).
export function unclearText(unclear, a, template = 'auswahlUnklar', values = {}) {
    const withoutForm = unclear.some((m) => formUnclear(m, a));
    const strengthUnclear = unclear.some((m) => !formUnclear(m, a));
    const what =
        strengthUnclear && withoutForm
            ? t('unklarStaerkeOderForm')
            : withoutForm
              ? t('unklarForm')
              : t('unklarStaerke');
    // „erkennbare“ if the report names no strength; „sicher zuordenbare“ if it names one but the comparison is
    // uncertain.
    const unreadable = (m) => {
        const st = STRENGTH.staerkeVon(m.name);
        return !st || st.unsicher;
    };
    const kind = unclear.every((m) => unreadable(m) || formUnclear(m, a))
        ? t('unklarErkennbare')
        : t('unklarZuordenbare');
    return t(template, {
        anzahl: unclear.length,
        meldungWort: plural(unclear.length, t('wortMeldung'), t('wortMeldungen')),
        was: what,
        art: kind,
        ...values,
    });
}
// List „A, B und C“.
export const andList = (xs) =>
    xs.length <= 1
        ? xs.join('')
        : t('listeUnd', { anfang: xs.slice(0, -1).join(', '), letztes: xs[xs.length - 1] });
// Product to compare with the pack (#13): name, form, for a combination the other substances, PZN.
function productText(m, w, { pzn = true } = {}) {
    const details = [];
    if (CLASSIFY.istKombination(m, w, state.rules))
        details.push(
            t('kombinationMit', { partner: andList(CLASSIFY.partner(m, w, state.rules)) }),
        );
    if (pzn && m.pzn) details.push(`PZN ${m.pzn}`);
    return details.length
        ? `${CLASSIFY.produktName(m)} (${details.join(', ')})`
        : CLASSIFY.produktName(m);
}
// Name several reports of the same product (same name, form and substances) only once.
export function products(ms, w, opt, max = 4) {
    const byKey = new Map();
    for (const m of ms) {
        const k = `${CLASSIFY.produktName(m)}|${m.wirkstoffe}`;
        if (!byKey.has(k)) byKey.set(k, m);
    }
    const xs = [...byKey.values()].map((m) => productText(m, w, opt));
    return xs.length > max
        ? t('listeUndWeitere', { liste: xs.slice(0, max).join('; '), anzahl: xs.length - max })
        : xs.join('; ');
}
// Without an own form and with single products in several form groups: ask once for the form (regeln.json →
// abgleich.formFrage).
export function formsToAsk(w, entry, e) {
    if (!entry || entry.formGefragt || (entry.auswahl && entry.auswahl.form)) return [];
    const g = [
        ...new Set(e.betroffen.map((m) => formGroup(m.form)).filter((x) => x !== 'Sonstige')),
    ];
    return g.length > 1 ? g : [];
}
export const selectionText = (a) => [a.staerke, a.form].filter(Boolean).join(' · ');
// Builds the search index from the master data and the daily data (search-core.js).
export function buildIndex() {
    state.searchIndex = buildSearchIndex({
        substanceList: state.substanceList,
        reports: state.daily ? state.daily.meldungen : [],
        tradeNames: state.tradeNames,
        saltPattern: state.saltPattern,
    });
}
// Splits a search input into name, strength and form (search-core.js).
export const splitQuery = (q) =>
    splitSearch(q, { rules: state.rules, strength: STRENGTH, formGroup });
// Searches substances and products; returns the ranked hits (search-core.js).
export const search = (input) =>
    searchIndexFor(input, {
        index: state.searchIndex,
        rules: state.rules,
        strength: STRENGTH,
        formGroup,
        saltPattern: state.saltPattern,
        hasReports: (w) => reportsFor(w).length > 0,
    });
// Checks a PZN: 8 digits and the check digit (modulo 11).
export function pznValid(p) {
    if (!/^\d{8}$/.test(p) || /^0+$|^9+$/.test(p)) return false;
    let sum = 0;
    for (let i = 0; i < 7; i++) sum += Number(p[i]) * (i + 1);
    const check = sum % 11;
    return check !== 10 && check === Number(p[7]);
}
