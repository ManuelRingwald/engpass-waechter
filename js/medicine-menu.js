// The sheet behind „…“ on the page of a medicine (#74): Umbenennen (an own name, only on this device; empty goes back
// to the usual naming), Stärke hinzufügen, Nicht mehr merken (with „Rückgängig“ in „Meine“).

import { state } from './state.js';
import { $, el, t } from './dom.js';
import { entryTitle, strengthName, strengthsOf } from './entries.js';
import { openStrength, removeStrength, renderMedicine } from './medicine.js';
import { entryKey, removeEntry } from './mine-tiles.js';
import { overview } from './mine.js';
import { focusHeading } from './navigation.js';
import { openSheet } from './sheet.js';
import { renameEntry } from './strengths.js';
import { sym } from './ui.js';

// Opens the sheet „…“ for an own medicine: the field for an own name with „Umbenennen“, „Stärke hinzufügen“, with
// several strengths one „… entfernen“ each, „Nicht mehr merken“ and „Abbrechen“.
export function openMedicineMenu(e) {
    const key = entryKey(e);
    const field = el('input', {
        type: 'text',
        id: 'med-umbenennen',
        // „search“ in the name: Safari offers no contact data (AutoFill) for it (#85).
        name: 'label-search',
        autocomplete: 'off',
        enterkeyhint: 'done',
        maxlength: '60',
        value: e.eigenerName || '',
        'aria-describedby': 'med-umbenennen-hilfe',
    });
    openSheet({
        title: entryTitle(e),
        testid: 'med-blatt',
        content: (close) => {
            const form = el(
                'form',
                { class: 'pzn-umbenennen', method: 'dialog' },
                el('label', { class: 'feldtitel', for: 'med-umbenennen' }, t('medName')),
                field,
                el(
                    'p',
                    { class: 'leise', id: 'med-umbenennen-hilfe' },
                    t('medNameHilfe', { wirkstoff: e.n }),
                ),
                el(
                    'button',
                    { type: 'submit', class: 'knopf breit', 'data-testid': 'med-umbenennen-knopf' },
                    t('pznUmbenennen'),
                ),
            );
            // „Umbenennen“ and Return in the field: the new name, then the focus on the heading with the new name.
            form.addEventListener('submit', (ev) => {
                ev.preventDefault();
                close();
                renameEntry(key, field.value);
                state.feedback = t('pznUmbenannt');
                renderMedicine();
                const heading = $('#kern h1');
                if (heading) focusHeading(heading);
            });
            return [
                form,
                el(
                    'button',
                    {
                        type: 'button',
                        class: 'knopf zweit breit',
                        'data-testid': 'med-staerke-hinzufuegen',
                        onclick: () => {
                            close();
                            openStrength(e, 'neu');
                        },
                    },
                    sym('plus'),
                    t('staerkeHinzufuegen'),
                ),
                // With several strengths: remove one by a tap (WCAG 2.5.1, swiping is not the only way).
                ...(strengthsOf(e).length > 1
                    ? strengthsOf(e).map((a, i) =>
                          el(
                              'button',
                              {
                                  type: 'button',
                                  class: 'knopf zweit breit',
                                  'data-testid': 'med-staerke-entfernen',
                                  onclick: () => {
                                      close();
                                      removeStrength(e, i, true);
                                  },
                              },
                              sym('papierkorb'),
                              t('meineEntfernenName', { name: strengthName(a) }),
                          ),
                      )
                    : []),
                el(
                    'button',
                    {
                        type: 'button',
                        class: 'knopf zweit breit gefahr',
                        'data-testid': 'med-entfernen',
                        onclick: () => {
                            close();
                            forget(key);
                        },
                    },
                    sym('papierkorb'),
                    t('pznEntfernen'),
                ),
                el(
                    'button',
                    { type: 'button', class: 'link-knopf', onclick: close },
                    t('abbrechen'),
                ),
            ];
        },
    });
}
// „Nicht mehr merken“: back to „Meine“, the entry goes, „Rückgängig“ brings it back (with its strengths and plan).
function forget(key) {
    // Back without the browser history (history.back() would draw once more afterwards and hide „Rückgängig“).
    if (history.state && history.state.ew === 'detail') history.replaceState(null, '');
    state.medicine = null;
    overview();
    window.scrollTo(0, 0);
    removeEntry(key, { focusUndo: true });
}
