// The page of a PZN (#87): „Kachel = Antwort auf einen Blick, Detailseite nur Zusätzliches“. One card: the mark
// „Testdaten“ (only when the details come from the test data of this device), the name, the line „Wirkstoff · Form ·
// Packung“ (as far as known), the status (symbol and word) and quietly „PZN … · Stand …“. Only with a reported
// shortage one sentence more (expected end, an equivalent product) and „Apotheke finden“ in the bar. Without any
// details: the own name, „Mehr Angaben haben wir zu dieser PZN nicht.“ and „Angaben ergänzen“. The bar: „Zurück“ and
// „…“ (Umbenennen, Angaben ändern, Nicht mehr merken).

import { state } from './state.js';
import { choosePzn } from './choose.js';
import { staleNotice } from './data.js';
import { $, el, endText, feedbackLine, formatDateTime, t } from './dom.js';
import { pznValid } from './matching.js';
import { focusHeading, renderView } from './navigation.js';
import { planRow } from './dosing-sheet.js';
import { openPharmacies } from './pharmacies.js';
import { markSeenPzn, myPzn, openNewPzn, removePzn, renamePzn, reportForPzn } from './pzn.js';
import { testProduct } from './testdata.js';
import { badge, dataAttrs, levelOf, statusAttrs, sym } from './ui.js';

// What is known about the pack of a PZN: substance, form and pack size (from the test data of this device, otherwise
// from the report, otherwise the substance stored with the entry); fromTest when the line comes from the test data.
export function productLine(pzn, saved = myPzn(pzn)) {
    const tp = testProduct(pzn);
    const m = reportForPzn(pzn);
    const parts = tp
        ? [tp.w, tp.f, tp.p]
        : [m ? m.wirkstoffe : saved && saved.wirkstoff, m ? m.form : null];
    const text = parts.filter(Boolean).join(' · ');
    return { text, fromTest: !!tp && !!text, product: tp };
}
// The mark „Testdaten“: the details come from the test data of this device, not from the BfArM.
// Shown above the name; VoiceOver hears it with the name instead (the focus goes to the heading, #22), see renderPzn.
export const testMark = ({ hidden = false } = {}) =>
    el(
        'span',
        { class: 'marke info testdaten-marke', ...(hidden ? { 'aria-hidden': 'true' } : {}) },
        sym('kolben'),
        t('produktTestdaten'),
    );

// Draws the page of a PZN into the content.
export function renderPzn(p) {
    const core = $('#kern');
    core.textContent = '';
    const saved = myPzn(p);
    const valid = pznValid(p);
    const m = valid ? reportForPzn(p) : null;
    const line = valid ? productLine(p, saved) : { text: '', fromTest: false, product: null };
    const title =
        (saved && saved.name) ||
        (line.product && line.product.n) ||
        (m && m.name) ||
        t('pznKurz', { pzn: p });
    // Nothing known about the pack: say so instead of the line (and offer to add details, below).
    const unknown = valid && !line.text && !m;
    // The level of the statement (none for an invalid PZN); badge and mark come from it (Änderung 11).
    const level = !valid ? null : !state.daily ? 'info' : m ? levelOf([m]) : 'gut';
    const card = el(
        'div',
        {
            class: 'karte statuskarte produktkarte',
            'data-testid': 'pzn-karte',
            ...(level ? statusAttrs(level) : {}),
        },
        // The mark stands above the name, but the focus starts at the heading: the heading says it as well (#22).
        line.fromTest ? testMark({ hidden: true }) : null,
        el(
            'h1',
            {},
            title,
            line.fromTest
                ? el('span', { class: 'nur-vorlesen' }, `, ${t('produktTestdaten')}`)
                : null,
        ),
        line.text || unknown
            ? el(
                  'p',
                  { class: 'leise produkt-zeile', 'data-testid': 'pzn-zeile' },
                  line.text || t('pznKeineAngaben'),
              )
            : null,
    );
    if (!valid) card.append(el('p', {}, t('pznUngueltigSeite')));
    else if (!state.daily) card.append(badge(level), el('p', {}, t('datenFehlen')));
    else {
        card.append(badge(level));
        if (m)
            card.append(
                el(
                    'p',
                    { class: 'produkt-satz' },
                    m.ende
                        ? t('pznSatzMitEnde', { ende: capitalised(endText(m.ende)) })
                        : t('pznGleichwertig'),
                ),
            );
    }
    // Without details: „Angaben ergänzen“ (for now the PZN entry; later #81).
    if (unknown && saved) {
        card.append(
            el(
                'button',
                {
                    type: 'button',
                    class: 'link-knopf',
                    'data-testid': 'pzn-angaben-ergaenzen',
                    onclick: () => changeDetails(p, saved),
                },
                t('pznAngabenErgaenzen'),
            ),
        );
    }
    card.append(
        el(
            'p',
            {
                class: 'leise produkt-meta',
                ...(state.daily ? dataAttrs('bfarm', state.daily.abgerufen) : {}),
            },
            state.daily
                ? t('pznMetaStand', { pzn: p, stand: formatDateTime(state.daily.abgerufen) })
                : t('pznKurz', { pzn: p }),
        ),
    );
    // Only when the data is older than usual (null otherwise – never appended as text).
    const stale = staleNotice();
    if (stale) card.append(stale);
    // A saved pack in the dosing box (#25): „Nicht im Dosierer“ / „Morgens 1“ with „Einplanen“ / „Ändern“.
    if (saved) card.append(planRow(saved, null, () => choosePzn(p)));
    core.append(card);
    if (saved) markSeenPzn(p);
    if (state.feedback) {
        core.append(feedbackLine(state.feedback));
        state.feedback = null;
    }
    renderView();
    bar(p, saved, !!m, valid);
}
// A sentence starts with a capital letter („voraussichtlich bis …“ → „Voraussichtlich bis …“).
const capitalised = (s) => s.charAt(0).toUpperCase() + s.slice(1);
// The bar below the page: „Apotheke finden“ with a reported shortage; „…“ for a saved product; „Merken“ otherwise.
// Only one main button: next to „Apotheke finden“ „Merken“ is a secondary one (design review).
function bar(p, saved, reported, valid) {
    const find = $('#apotheke-finden');
    find.hidden = !(reported && state.daily);
    find.textContent = t('apothekeFinden');
    find.onclick = () => openPharmacies({ zurueck: () => choosePzn(p) });
    const more = $('#weitere');
    more.hidden = !saved;
    more.setAttribute('aria-label', t('weitereAktionen'));
    more.onclick = () => openMenu(p, saved);
    // Not saved yet: „Merken“ opens the PZN entry with this PZN (main.js, button #merken).
    const keep = $('#merken');
    keep.hidden = !!saved || !valid || !state.daily;
    keep.classList.remove('gemerkt');
    keep.classList.toggle('zweit', !find.hidden);
}
// „Merken“ on the page of a PZN that is not saved yet: the PZN entry with this PZN and the name of the report.
export function keepPzn(p) {
    const m = reportForPzn(p);
    openNewPzn({ pzn: p, name: m ? m.name : '', zurueck: () => choosePzn(p) });
}
// „Angaben ändern“ / „Angaben ergänzen“: the PZN entry with this PZN and name; the entry keeps its place in „Meine“.
function changeDetails(p, saved) {
    openNewPzn({
        pzn: p,
        name: saved ? saved.name : '',
        zurueck: () => choosePzn(p),
        ersetzt: saved ? p : null,
    });
}

// The sheet behind „…“: Umbenennen, Angaben ändern, Nicht mehr merken. While it is open the rest is inert; Escape,
// „Abbrechen“ or the back gesture closes it and the focus returns to „…“ (#22). The focus starts at the title: the
// keyboard opens only when the field is tapped, so it never hides the buttons (review on accessibility).
function openMenu(p, saved) {
    let open = true;
    const close = () => {
        if (!open) return;
        open = false;
        sheet.remove();
        for (const id of ['inhalt', 'dock']) $(`#${id}`).inert = false;
        document.removeEventListener('keydown', onKey);
        window.removeEventListener('popstate', close);
        window.removeEventListener('pagehide', close);
        const more = $('#weitere');
        if (more && !more.hidden) more.focus();
        else {
            const heading = $('#kern h1');
            if (heading) focusHeading(heading);
        }
    };
    const onKey = (e) => {
        if (e.key === 'Escape') close();
    };
    const field = el('input', {
        type: 'text',
        id: 'pzn-umbenennen',
        // „search“ in the name: Safari offers no contact data (AutoFill) for it (#85).
        name: 'label-search',
        autocomplete: 'off',
        enterkeyhint: 'done',
        value: saved.name,
    });
    // „Umbenennen“ and Return in the field: the new name, then the focus on the heading with the new name.
    const rename = () => {
        close();
        renamePzn(p, field.value);
        const heading = $('#kern h1');
        if (heading) focusHeading(heading);
    };
    const form = el(
        'form',
        { class: 'pzn-umbenennen', method: 'dialog' },
        el('label', { class: 'feldtitel', for: 'pzn-umbenennen' }, t('pznName')),
        field,
        el(
            'button',
            { type: 'submit', class: 'knopf breit', 'data-testid': 'pzn-umbenennen-knopf' },
            t('pznUmbenennen'),
        ),
    );
    form.addEventListener('submit', (e) => {
        e.preventDefault();
        rename();
    });
    const action = (text, testid, onclick) =>
        el(
            'button',
            {
                type: 'button',
                class: `knopf zweit breit${testid === 'pzn-entfernen' ? ' gefahr' : ''}`,
                'data-testid': testid,
                onclick,
            },
            testid === 'pzn-entfernen' ? sym('papierkorb') : null,
            text,
        );
    const sheet = el(
        'div',
        {
            class: 'blatt-hintergrund',
            onclick: (e) => {
                if (e.target === e.currentTarget) close();
            },
        },
        el(
            'div',
            {
                class: 'blatt',
                role: 'dialog',
                'aria-modal': 'true',
                'aria-labelledby': 'pzn-blatt-titel',
                'data-testid': 'pzn-blatt',
            },
            el('h2', { class: 'zwischentitel', id: 'pzn-blatt-titel', tabindex: '-1' }, saved.name),
            form,
            action(t('pznAngabenAendern'), 'pzn-angaben-aendern', () => {
                close();
                changeDetails(p, saved);
            }),
            // „Nicht mehr merken“ in dark red with the trash can, as on the page of a medicine (#74).
            action(t('pznEntfernen'), 'pzn-entfernen', () => {
                close();
                removePzn(p);
            }),
            el('button', { type: 'button', class: 'link-knopf', onclick: close }, t('abbrechen')),
        ),
    );
    for (const id of ['inhalt', 'dock']) $(`#${id}`).inert = true;
    document.body.append(sheet);
    document.addEventListener('keydown', onKey);
    window.addEventListener('popstate', close);
    window.addEventListener('pagehide', close);
    sheet.querySelector('#pzn-blatt-titel').focus();
}
