// The dosing box „Dosierer“ in „Meine“ (#25): which medicine at which time, ticked off per day – only on this device
// (dosing-data.js). Today: the times with something planned, each with „Abhaken“ / „✓ Genommen“, and „Heute noch N
// offen.“. „Bearbeiten“ on the same page: ⊖ removes a time (with „Rückgängig“), name and time of day as fields, a step
// button in half steps per medicine, „+ Medikament“ (a sheet), „+ Zeit hinzufügen“. Times always in the order of the
// day. No advice on doses, no notifications (#9 comes later).

import { announce, el, locale, t } from './dom.js';
import {
    amountSpoken,
    amountText,
    atTime,
    canAddTime,
    newTimeId,
    readDosing,
    saveDosing,
    sortTimes,
} from './dosing-data.js';
import { allStrengths, openPickSheet, stepper } from './dosing-sheet.js';
import { offerUndo } from './mine-tiles.js';
import { renderMine } from './mine.js';
import { sym } from './ui.js';

const NEW_TIME = '10:00'; // a new time starts here (approved design)
let editing = false;
// „Meine“ is left: the edit mode of the dosing box ends, as the one of the list does (mine-tiles.js → leaveMine).
export const endDosingEdit = () => {
    editing = false;
};

// Draws „Meine“ again and puts the focus on the element with this data-fokus (it is drawn anew).
function redraw(focus) {
    renderMine();
    if (!focus) return;
    const target = document.querySelector(`#kern [data-fokus="${CSS.escape(focus)}"]`);
    if (target) target.focus();
}
// Changes the stored dosing box and draws again.
function change(fn, focus) {
    const d = readDosing();
    fn(d);
    saveDosing(d);
    redraw(focus);
}
// The names of the strengths in „Meine“ by their key; a plan line of a strength no longer there is not shown.
const namesByKey = () => new Map(allStrengths().map((s) => [s.key, s.name]));
// „Heute, Samstag 28.11.“
function todayText(now = new Date()) {
    const day = new Intl.DateTimeFormat(locale(), { weekday: 'long' }).format(now);
    const date = new Intl.DateTimeFormat(locale(), { day: '2-digit', month: '2-digit' }).format(
        now,
    );
    return t('dosiererHeute', { tag: day, datum: date });
}

// The view „Dosierer“: the line with the day (or what the edit mode is for) and „Bearbeiten“, then the plan.
export function dosingView() {
    const d = readDosing();
    const names = namesByKey();
    const planned = d.zeiten.filter((z) => atTime(d, z.id).some((m) => names.has(m.key)));
    const head = el(
        'div',
        { class: 'meine-kopf-zeile' },
        el(
            'p',
            { class: 'leise unterzeile' },
            editing ? t('dosiererBearbeitenZeile') : todayText(),
        ),
        el(
            'button',
            {
                type: 'button',
                class: 'link-knopf bearbeiten',
                'data-testid': 'dosierer-bearbeiten',
                'data-fokus': 'bearbeiten',
                onclick: () => {
                    editing = !editing;
                    redraw('bearbeiten');
                },
            },
            editing ? t('meineFertig') : t('meineBearbeiten'),
        ),
    );
    if (editing) return [head, ...editView(d, names)];
    if (!planned.length)
        return [
            head,
            el(
                'div',
                { class: 'karte' },
                el('p', { 'data-testid': 'dosierer-leer' }, t('dosiererLeer')),
            ),
        ];
    const open = planned.filter((z) => !d.genommen.erledigt.includes(z.id)).length;
    return [
        head,
        el(
            'div',
            { class: 'karte meine-kacheln' },
            el(
                'ol',
                // role="list": Safari drops the role of a list without bullets (and its name with it).
                {
                    class: 'zeilen dosierer-heute',
                    role: 'list',
                    'aria-label': t('dosiererHeuteListe'),
                },
                planned.map((z) => todayRow(d, z, names)),
            ),
        ),
        el(
            'p',
            // Said once by announce() when it changes; no live region of its own (it is drawn anew).
            { class: 'leise dosierer-offen', 'data-testid': 'dosierer-offen' },
            open ? t('dosiererOffen', { anzahl: open }) : t('dosiererAllesGenommen'),
        ),
    ];
}
// One time today: „07:00 · Morgens“, the medicines („2 × L-Thyroxin 75 µg“) and „Abhaken“ / „✓ Genommen“.
function todayRow(d, z, names) {
    const taken = d.genommen.erledigt.includes(z.id);
    const meds = atTime(d, z.id).filter((m) => names.has(m.key));
    const line = (m) =>
        m.amount === 1
            ? el('span', {}, names.get(m.key))
            : el(
                  'span',
                  {},
                  el(
                      'span',
                      { 'aria-hidden': 'true' },
                      t('mengeMal', { menge: amountText(m.amount), name: names.get(m.key) }),
                  ),
                  el(
                      'span',
                      { class: 'nur-vorlesen' },
                      t('mengeMalVorlesen', {
                          menge: amountSpoken(m.amount),
                          name: names.get(m.key),
                      }),
                  ),
              );
    return el(
        'li',
        { class: `dosierer-zeit${taken ? ' genommen' : ''}`, 'data-testid': 'dosierer-zeit' },
        el(
            'span',
            { class: 'mitte', id: `zeit-${z.id}` },
            el(
                'span',
                { class: 'zeit-kopf' },
                z.name ? t('zeitKopf', { zeit: z.zeit, name: z.name }) : z.zeit,
            ),
            meds.map(line),
        ),
        el(
            'button',
            {
                type: 'button',
                class: `abhaken${taken ? ' genommen' : ''}`,
                'data-testid': 'abhaken',
                'data-fokus': `abhaken-${z.id}`,
                // The visible word is the name and says the state (WCAG 2.5.3, 4.1.2): „Abhaken“ / „Genommen“; the
                // time and its medicines describe it.
                'aria-describedby': `zeit-${z.id}`,
                onclick: () => {
                    change((x) => {
                        const done = new Set(x.genommen.erledigt);
                        if (taken) done.delete(z.id);
                        else done.add(z.id);
                        x.genommen.erledigt = [...done];
                    }, `abhaken-${z.id}`);
                    const now = readDosing();
                    const left = d.zeiten.filter(
                        (y) =>
                            atTime(now, y.id).some((m) => names.has(m.key)) &&
                            !now.genommen.erledigt.includes(y.id),
                    ).length;
                    const when = z.name ? `${z.zeit} ${z.name}` : z.zeit;
                    announce(
                        `${t(taken ? 'dosiererWiederOffen' : 'dosiererAbgehakt', { zeit: when })} ${
                            left ? t('dosiererOffen', { anzahl: left }) : t('dosiererAllesGenommen')
                        }`,
                    );
                },
            },
            taken ? sym('haken') : null,
            taken ? t('dosiererGenommen') : t('dosiererAbhaken'),
        ),
    );
}

// The edit mode: every time (also empty ones) with ⊖, name, time of day, its medicines with step buttons and
// „+ Medikament“; below „+ Zeit hinzufügen“ and the sentence that the practice decides the amount.
function editView(d, names) {
    const list = el(
        'ol',
        { class: 'zeilen dosierer-bearbeiten', role: 'list', 'aria-label': t('dosiererPlanListe') },
        d.zeiten.map((z) => editRow(d, z, names)),
    );
    return [
        el('div', { class: 'karte meine-kacheln' }, list),
        canAddTime(d)
            ? el(
                  'button',
                  {
                      type: 'button',
                      class: 'link-knopf plus',
                      'data-testid': 'zeit-hinzufuegen',
                      onclick: () => {
                          let id = '';
                          change((x) => {
                              id = newTimeId(x.zeiten);
                              x.zeiten.push({ id, name: '', zeit: NEW_TIME });
                          });
                          const field = document.querySelector(`#kern [data-fokus="name-${id}"]`);
                          if (field) field.focus();
                      },
                  },
                  sym('plus'),
                  t('zeitHinzufuegen'),
              )
            : null,
        el('p', { class: 'leise' }, t('dosiererHinweis')),
    ];
}
// One time in the edit mode: ⊖, its name and time of day as fields (saved as typed, sorted when the wheel closes), its
// medicines with step buttons and „+ Medikament“.
function editRow(d, z, names) {
    const label = z.name || z.zeit;
    const meds = atTime(d, z.id).filter((m) => names.has(m.key));
    const name = el('input', {
        type: 'text',
        class: 'zeit-name',
        'data-fokus': `name-${z.id}`,
        // „search“ in the name: Safari offers no contact data (AutoFill) for it (#85).
        name: 'label-search',
        autocomplete: 'off',
        enterkeyhint: 'done',
        maxlength: '30',
        value: z.name,
        placeholder: t('zeitNamePlatzhalter'),
        'aria-label': t('zeitNameName', { zeit: z.zeit }),
    });
    // The name is saved as it is typed; the page is not drawn again for it (the keyboard stays).
    name.addEventListener('input', () => {
        const x = readDosing();
        const time = x.zeiten.find((y) => y.id === z.id);
        if (!time) return;
        time.name = name.value.trim().slice(0, 30);
        saveDosing(x);
    });
    // No redraw when the field is left: that would swallow the tap that left it (M3, accessibility review). The label
    // of the time field follows the name in place.
    name.addEventListener('change', () => {
        const label = name.value.trim() || z.zeit;
        clock.setAttribute('aria-label', t('zeitUhrName', { name: label }));
        const row = name.closest('li');
        const plus = row && row.querySelector(`[data-fokus="plus-${z.id}"]`);
        if (plus) plus.setAttribute('aria-label', t('medikamentFuerName', { name: label }));
        const remove = row && row.querySelector('[data-testid="zeit-entfernen"]');
        if (remove) remove.setAttribute('aria-label', t('meineEntfernenName', { name: label }));
    });
    const clock = el('input', {
        type: 'time',
        class: 'zeit-uhr',
        'data-fokus': `uhr-${z.id}`,
        value: z.zeit,
        // whole minutes: no seconds in the field
        step: '60',
        required: true,
        'aria-label': t('zeitUhrName', { name: label }),
    });
    // A new time of day sorts the times again (when the wheel is closed, not while it turns).
    // Drawn again only when the order changes; then the focus stays on this field.
    clock.addEventListener('change', () => {
        if (!/^\d\d:\d\d$/.test(clock.value)) return;
        const x = readDosing();
        const before = x.zeiten.map((y) => y.id).join();
        const time = x.zeiten.find((y) => y.id === z.id);
        if (time) time.zeit = clock.value;
        x.zeiten = sortTimes(x.zeiten);
        saveDosing(x);
        if (x.zeiten.map((y) => y.id).join() !== before) redraw(`uhr-${z.id}`);
    });
    return el(
        'li',
        { class: 'dosierer-zeit bearbeiten', 'data-testid': 'dosierer-zeit' },
        el(
            'div',
            { class: 'zeit-felder' },
            el(
                'button',
                {
                    type: 'button',
                    class: 'entfernen-rund',
                    'data-testid': 'zeit-entfernen',
                    'aria-label': t('meineEntfernenName', { name: label }),
                    onclick: () => removeTime(z),
                },
                sym('minusKreis'),
            ),
            name,
            clock,
        ),
        meds.map((m) =>
            el(
                'div',
                { class: 'dosis-zeile' },
                el('span', { class: 'name' }, names.get(m.key)),
                stepper(
                    m.amount,
                    t('mengeUm', { name: names.get(m.key), zeit: z.zeit }),
                    (n, focus) => {
                        announceAmount(names.get(m.key), z, n);
                        change(
                            (x) => {
                                const row = x.plan[m.key] || (x.plan[m.key] = {});
                                if (n) row[z.id] = n;
                                else delete row[z.id];
                                if (!Object.keys(row).length) delete x.plan[m.key];
                            },
                            // At zero the medicine leaves this time: the focus goes to „+ Medikament“.
                            n ? focus : `plus-${z.id}`,
                        );
                    },
                    `schritt-${z.id}-${m.key}`,
                ),
            ),
        ),
        el(
            'button',
            {
                type: 'button',
                class: 'link-knopf plus',
                'data-testid': 'medikament-einplanen',
                'data-fokus': `plus-${z.id}`,
                'aria-label': t('medikamentFuerName', { name: label }),
                onclick: () =>
                    // The time as stored now (its name may have changed without drawing again).
                    openPickSheet(readDosing().zeiten.find((y) => y.id === z.id) || z, (key) =>
                        change((x) => {
                            x.plan[key] = { ...(x.plan[key] || {}), [z.id]: 1 };
                        }, `plus-${z.id}`),
                    ),
            },
            sym('plus'),
            t('medikamentKurz'),
        ),
    );
}
// Removes a time with what is planned at it; „Rückgängig“ brings both back.
function removeTime(drawn) {
    const before = readDosing();
    // Name and time of day may have changed without drawing again: the stored time counts (review).
    const z = before.zeiten.find((y) => y.id === drawn.id) || drawn;
    const amounts = Object.fromEntries(
        Object.entries(before.plan)
            .filter(([, row]) => row[z.id])
            .map(([key, row]) => [key, row[z.id]]),
    );
    change((x) => {
        x.zeiten = x.zeiten.filter((y) => y.id !== z.id);
        for (const key of Object.keys(amounts)) {
            delete x.plan[key][z.id];
            if (!Object.keys(x.plan[key]).length) delete x.plan[key];
        }
    });
    offerUndo(
        t('meineEntfernt', { name: z.name || z.zeit }),
        () => {
            change((x) => {
                if (!x.zeiten.some((y) => y.id === z.id)) x.zeiten.push(z);
                for (const [key, n] of Object.entries(amounts))
                    x.plan[key] = { ...(x.plan[key] || {}), [z.id]: n };
            }, `plus-${z.id}`);
            announce(t('meineWiederDa', { name: z.name || z.zeit }));
        },
        { focusUndo: true },
    );
}
// A new day while the app was in the background: back in front, the day view starts open again.
document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && document.querySelector('#kern .dosierer-offen'))
        renderMine();
});

// Says the new amount after a step (the value is drawn anew, a new live region is often not read): „Candesartan 8 mg
// um 07:00: 1 und ein halb“, or that it is no longer planned at this time.
function announceAmount(name, z, n) {
    announce(
        n
            ? t('mengeNeu', { name, zeit: z.zeit, menge: amountSpoken(n) })
            : t('mengeWeg', { name, zeit: z.zeit }),
    );
}
