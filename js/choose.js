// Opening a substance or a PZN and going back to the overview (#56).

import { state } from './state.js';
import { renderSubstance } from './detail.js';
import { $ } from './dom.js';
import { openGuide, singleOf } from './guided-choice.js';
import { overview } from './mine.js';
import { renderPzn } from './pzn-detail.js';
import { markSeen, myEntry } from './watchlist.js';

// Goes back to the overview; through the browser history when a detail page was pushed.
export function toOverview() {
    if (history.state && history.state.ew === 'detail') history.back();
    else {
        overview();
        window.scrollTo(0, 0);
    }
}
// Opens a substance: the guided choice when there is something to choose, otherwise the detail page.
export function choose(w) {
    $('#suche').blur();
    // Not from the page of a medicine (#74): the first strength, as before.
    state.medicine = null;
    state.strength = 0;
    if (!(history.state && history.state.ew === 'detail')) history.pushState({ ew: 'detail' }, '');
    // Guided choice (#18) when there is something to choose: single products reported, no own choice saved yet and no
    // strength from the search. Otherwise straight to the detail page as before.
    const entry = myEntry(w);
    const suggestion = state.strengthHint && state.strengthHint.w === w ? state.strengthHint : null;
    if (
        state.daily &&
        state.rules &&
        !(suggestion && suggestion.staerke) &&
        !(entry && entry.auswahl) &&
        singleOf(w).length
    ) {
        openGuide(w, { form: suggestion ? suggestion.form : null });
        return;
    }
    renderSubstance(w);
    markSeen(w);
    window.scrollTo(0, 0);
}
// Opens the page of a PZN (saved as „Mein Produkt“ or typed/scanned in the search): pzn-detail.js (#87).
export function choosePzn(p) {
    $('#suche').blur();
    if (!(history.state && history.state.ew === 'detail')) history.pushState({ ew: 'detail' }, '');
    state.selected = null;
    state.pznNumber = p;
    state.guide = null;
    state.newPzn = null;
    state.pharmacyView = null;
    renderPzn(p);
    window.scrollTo(0, 0);
}
