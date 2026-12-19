// Extra: infection figures of the RKI (influenza, RSV) in „Neuigkeiten → Allgemein“ (#56).
// The figures come with the daily data from the own mirror (daten/rki.json, werkzeuge/rki-spiegel.mjs, #39): no request
// to a foreign host from the device, usable offline. Without the file, or when it cannot be read, the section is
// simply left out – no message, the app stays calm.

import { state, STORAGE_KEYS } from './state.js';
import { fetchDailyData, isDate, LEFT } from './data.js';
import { el, locale, plural, readSetting, saveSetting, t } from './dom.js';
import { dataAttrs } from './ui.js';

// Text key (regeln.json) of the name per infection, in the order shown.
const NAMES = { influenza: 'infektGrippe', rsv: 'infektRsv' };
// Source of each infection in the contract (pruefvertrag.json): two data sets of the RKI, each with its own licence
// note.
const SOURCE_IDS = { influenza: 'rki', rsv: 'rki-rsv' };
const MIRROR_URL = 'daten/rki.json';
const GERMANY = 'Deutschland';
// The checked figures of the mirror; null as long as there are none.
let figures = null;

// Returns the Sunday of an ISO week („2025-W03“) as YYYY-MM-DD.
function isoWeekEnd(w) {
    const [j, k] = w.split('-W').map(Number);
    const jan4 = new Date(Date.UTC(j, 0, 4));
    const monday = new Date(
        jan4.getTime() - ((jan4.getUTCDay() + 6) % 7) * 864e5 + (k - 1) * 7 * 864e5,
    );
    return new Date(monday.getTime() + 6 * 864e5).toISOString().slice(0, 10);
}
// „2026-W47“ as words (#22): „Kalenderwoche 47/2026“ – no abbreviation that VoiceOver spells out.
const weekText = (w) => {
    const [year, week] = w.split('-W');
    return t('kalenderwoche', { woche: Number(week), jahr: year });
};
// Checks the mirrored figures (daten/rki.json); returns the reason they are unusable, or null.
function validateMirror(j) {
    if (!j || typeof j !== 'object' || !j.reihen || !isDate(j.abgerufen)) return 'Format unbekannt';
    for (const k of Object.keys(NAMES)) {
        const regions = j.reihen[k] && j.reihen[k].regionen;
        const germany = regions && regions.Deutschland;
        if (!Array.isArray(germany) || germany.length < 2) return 'Zu wenige RKI-Werte';
        for (const series of Object.values(regions))
            if (
                !Array.isArray(series) ||
                series.some(
                    (x) => !x || !/^\d{4}-W\d{2}$/.test(x.woche) || !Number.isFinite(x.faelle),
                )
            )
                return 'RKI-Werte nicht lesbar';
    }
    return null;
}
// The last two weeks of one infection for a region; throws when the region has too few weeks.
function evaluate(row, region) {
    const series = Object.hasOwn(row.regionen, region) ? row.regionen[region] : null;
    if (!Array.isArray(series) || series.length < 2) throw new Error('Zu wenige RKI-Werte');
    return {
        laender: Object.keys(row.regionen).sort((a, b) => a.localeCompare(b, locale())),
        jetzt: series[series.length - 1],
        vorher: series[series.length - 2],
    };
}
const valuesFor = (region) =>
    Object.fromEntries(Object.keys(NAMES).map((k) => [k, evaluate(figures.reihen[k], region)]));
// Loads and checks the RKI figures for influenza and RSV: from the own host, without network the last checked copy.
export async function loadInfections() {
    const r = await fetchDailyData(MIRROR_URL, validateMirror);
    // The page is being replaced: keep what is shown.
    if (r.grund === LEFT) return;
    figures = r.json;
    renderInfections();
}
// One line on influenza and RSV in „Lage heute“ (#93): the figures of this week for Germany, with source and date.
function renderSummary() {
    const line = document.getElementById('lage-infekte');
    if (!line) return;
    let values = null;
    try {
        values = figures ? valuesFor(GERMANY) : null;
    } catch {
        /* Not readable: the line stays away like missing figures */
    }
    line.hidden = !values;
    if (!values) return;
    const now = values.influenza.jetzt;
    line.replaceChildren(
        el(
            'span',
            dataAttrs(SOURCE_IDS.influenza, isoWeekEnd(now.woche)),
            t('lageInfekte', {
                grippe: now.faelle.toLocaleString(locale()),
                rsv: values.rsv.jetzt.faelle.toLocaleString(locale()),
                woche: weekText(now.woche),
            }),
        ),
    );
}
// Draws the infection figures under „Neuigkeiten“ with source and date.
export function renderInfections() {
    renderSummary();
    const box = document.getElementById('zusatz');
    if (!box) return;
    box.textContent = '';
    // The chosen region; if the figures do not hold it (any more), those of Germany as a whole.
    let region = readSetting(STORAGE_KEYS.land, GERMANY);
    let values = null;
    if (figures) {
        try {
            values = valuesFor(region);
        } catch {
            region = GERMANY;
            try {
                values = valuesFor(region);
            } catch {
                /* Not readable at all: left out like missing figures */
            }
        }
    }
    // No figures (yet): the section is left out, nothing to report.
    box.hidden = !values;
    if (!values) return;
    box.append(el('h3', {}, t('infektTitel')));
    const demand = state.daily
        ? state.daily.meldungen.filter((m) => m.grund === 'Erhöhte Nachfrage').length
        : null;
    const selection = el(
        'select',
        {
            id: 'land',
            onchange: (e) => {
                saveSetting(STORAGE_KEYS.land, e.target.value);
                renderInfections();
                // The choice was drawn anew: the focus goes back to it, not to the top of the page (#22).
                const again = document.getElementById('land');
                if (again) again.focus({ preventScroll: true });
            },
        },
        values.influenza.laender.map((l) => el('option', { value: l, selected: l === region }, l)),
    );
    // One line per infection: this week compared with the week before.
    const row = (k) => {
        const { jetzt: now, vorher: previous } = values[k];
        const direction =
            now.faelle > previous.faelle
                ? t('vergleichMehr')
                : now.faelle < previous.faelle
                  ? t('vergleichWeniger')
                  : t('vergleichGleich');
        return el(
            'p',
            dataAttrs(SOURCE_IDS[k], isoWeekEnd(now.woche)),
            t('infektZeile', {
                name: t(NAMES[k]),
                woche: weekText(now.woche),
                faelle: now.faelle.toLocaleString(locale()),
                fallWort: plural(now.faelle, t('wortFall'), t('wortFaelle')),
                vergleich: direction,
                vorwoche: previous.faelle.toLocaleString(locale()),
            }),
        );
    };
    box.append(
        el('label', { class: 'feldtitel', for: 'land' }, t('infektLand')),
        selection,
        row('influenza'),
        row('rsv'),
        el('p', { class: 'leise' }, `${t('infektQuelle')} ${t('rkiVeraendert')}`),
        demand !== null
            ? el('p', { class: 'leise' }, t('infektNachfrage', { anzahl: demand }))
            : null,
    );
}
