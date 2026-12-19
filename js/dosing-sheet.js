// Parts of the dosing box (#25) used on several pages: how a strength is named in the plan, the step button in half
// steps, the line „Morgens 1 · Mittags 2“ with „Ändern“/„Einplanen“, and the sheet „Einplanen“ for one strength (from
// the page of a medicine or of a pack): one step button per time, „Speichern“; tapping outside closes without saving.

import { announce, el, t } from './dom.js';
import {
    amountSpoken,
    amountText,
    planLine,
    planOf,
    planSpoken,
    readDosing,
    setPlan,
} from './dosing-data.js';
import { entryTitle, strengthsOf } from './entries.js';
import { isPznEntry } from './pzn.js';
import { openSheet } from './sheet.js';
import { strengthKey } from './strengths.js';
import { sym } from './ui.js';
import { myList } from './watchlist.js';

const STEP = 0.5; // half steps
const MAX_STEP = 20; // pieces per time

// How a strength is named in the plan: „L-Thyroxin 75 µg“; a pack or a medicine without strength by its name.
export function doseName(e, a) {
    const detail = a && !isPznEntry(e) ? a.staerke || a.form : null;
    // Number and unit stay together on one line („75 µg“).
    return detail
        ? t('dosisName', { name: entryTitle(e), staerke: detail.replace(/ /g, '\u00a0') })
        : entryTitle(e);
}
// Every strength in „Meine“, in the order of the list: [{ e, a, key, name }].
export const allStrengths = () =>
    myList().flatMap((e) =>
        strengthsOf(e).map((a) => ({ e, a, key: strengthKey(e, a), name: doseName(e, a) })),
    );
// An amount shown („1½“) with its words for VoiceOver („1 und ein halb“).
export const amountNode = (n) => [
    el('span', { 'aria-hidden': 'true' }, amountText(n)),
    el('span', { class: 'nur-vorlesen' }, amountSpoken(n)),
];
// The step button „− 1 +“ in half steps (0 shows „–“, quietly). label: what it counts, for VoiceOver. change gets the
// new amount and the data-fokus of the button pressed (base-weniger, base-mehr), to find it again after drawing.
export function stepper(n, label, change, base = 'schritt') {
    return el(
        'span',
        { class: 'stepper', role: 'group', 'aria-label': label },
        el(
            'button',
            {
                type: 'button',
                class: 'stepper-knopf',
                'data-schritt': 'weniger',
                'data-fokus': `${base}-weniger`,
                'aria-label': t('wenigerName', { name: label }),
                disabled: n <= 0,
                onclick: () => change(Math.max(0, n - STEP), `${base}-weniger`),
            },
            '−',
        ),
        el(
            'span',
            { class: `stepper-wert${n ? '' : ' ohne'}`, 'aria-live': 'polite' },
            ...amountNode(n),
        ),
        el(
            'button',
            {
                type: 'button',
                class: 'stepper-knopf',
                'data-schritt': 'mehr',
                'data-fokus': `${base}-mehr`,
                'aria-label': t('mehrName', { name: label }),
                disabled: n >= MAX_STEP,
                onclick: () => change(Math.min(MAX_STEP, n + STEP), `${base}-mehr`),
            },
            '+',
        ),
    );
}
// „Morgens 1 · Mittags 2“ or „Nicht im Dosierer“, with „Ändern“ or „Einplanen“. after: draws the page again.
export function planRow(e, a, after) {
    const d = readDosing();
    const key = strengthKey(e, a);
    const line = planLine(key, d);
    const name = doseName(e, a);
    return el(
        'div',
        { class: 'plan-zeile' },
        sym('kapsel'),
        el('span', { class: 'plan-text', 'aria-hidden': 'true' }, line || t('planNicht')),
        el(
            'button',
            {
                type: 'button',
                class: 'link-knopf',
                'data-testid': 'plan-oeffnen',
                'data-plan': key,
                // Starts with the visible word (WCAG 2.5.3): „Ändern: L-Thyroxin 75 µg, Morgens 1 und ein halb“.
                'aria-label': t('planName', {
                    name,
                    plan: planSpoken(key, d) || t('planNicht'),
                    aktion: line ? t('planAendern') : t('planEinplanen'),
                }),
                onclick: () => openPlanSheet(e, a, after),
            },
            line ? t('planAendern') : t('planEinplanen'),
        ),
    );
}
// The sheet „Einplanen“ for one strength: one step button per time of the dosing box, „Speichern“.
export function openPlanSheet(e, a, after) {
    const d = readDosing();
    const key = strengthKey(e, a);
    const name = doseName(e, a);
    const draft = Object.fromEntries(planOf(key, d).map(({ time, amount }) => [time.id, amount]));
    const rows = el('ul', { class: 'zeilen plan-blatt', role: 'list' });
    // One row per time; a changed amount draws only its own row (the focus stays on the button).
    const row = (z) => {
        const li = el(
            'li',
            { class: 'plan-blatt-zeile' },
            el(
                'span',
                { class: 'mitte' },
                el('span', { class: 'name' }, z.name || z.zeit),
                z.name ? el('span', { class: 'meta' }, z.zeit) : null,
            ),
            stepper(
                draft[z.id] || 0,
                z.name ? t('mengeUm', { name: z.name, zeit: z.zeit }) : z.zeit,
                (n) => {
                    draft[z.id] = n;
                    announce(t('mengeNeu', { name, zeit: z.zeit, menge: amountSpoken(n) }));
                    const again = row(z);
                    const focus = document.activeElement && document.activeElement.dataset.schritt;
                    li.replaceWith(again);
                    const target = again.querySelector(`[data-schritt="${focus}"]:not([disabled])`);
                    (target || again.querySelector('.stepper-knopf:not([disabled])')).focus();
                },
            ),
        );
        return li;
    };
    for (const z of d.zeiten) rows.append(row(z));
    openSheet({
        title: name,
        testid: 'plan-blatt',
        content: (close) => [
            rows,
            el(
                'button',
                {
                    type: 'button',
                    class: 'knopf breit',
                    'data-testid': 'plan-speichern',
                    onclick: () => {
                        setPlan(key, draft);
                        close();
                        if (after) after();
                        // Back on the page: the focus on „Ändern“ of this strength, „Gespeichert.“ said once.
                        const again = document.querySelector(
                            `#kern [data-plan="${CSS.escape(key)}"]`,
                        );
                        if (again) again.focus();
                        announce(t('planGespeichert'));
                    },
                },
                t('speichern'),
            ),
            // A way out without saving, also for VoiceOver (no Escape, tapping outside is hard).
            el('button', { type: 'button', class: 'link-knopf', onclick: close }, t('abbrechen')),
            el('p', { class: 'leise' }, t('dosiererHinweis')),
        ],
    });
}
// The sheet „+ Medikament“ in the edit mode of the dosing box: every strength in „Meine“ that is not at this time yet.
export function openPickSheet(time, pick) {
    const d = readDosing();
    const there = new Set(Object.keys(d.plan).filter((key) => d.plan[key][time.id]));
    const choices = allStrengths().filter((s) => !there.has(s.key));
    openSheet({
        title: time.name
            ? t('fuerZeitName', { name: time.name, zeit: time.zeit })
            : t('fuerZeit', { zeit: time.zeit }),
        testid: 'dosierer-wahl',
        content: (close) => [
            choices.length
                ? el(
                      'ul',
                      { class: 'zeilen wahl-liste', role: 'list' },
                      choices.map((s) =>
                          el(
                              'li',
                              {},
                              el(
                                  'button',
                                  {
                                      type: 'button',
                                      class: 'zeile',
                                      'aria-label': t('hinzufuegenName', { name: s.name }),
                                      onclick: () => {
                                          close();
                                          pick(s.key);
                                      },
                                  },
                                  el(
                                      'span',
                                      { class: 'mitte' },
                                      el('span', { class: 'name' }, s.name),
                                  ),
                                  sym('plus'),
                              ),
                          ),
                      ),
                  )
                : el('p', {}, t('dosiererAllesDa')),
            el('button', { type: 'button', class: 'link-knopf', onclick: close }, t('abbrechen')),
        ],
    });
}
