// A sheet from below (#74, #25), like the one behind „…“ on the page of a PZN: while it is open the rest is inert;
// tapping outside, Escape or the back gesture closes it, and the focus returns to where it was (#22). The focus starts
// at the title: the keyboard opens only when a field is tapped, so it never hides the buttons.

import { $, el } from './dom.js';

// Opens a sheet with a title and content; returns the function that closes it. onClose runs once after closing.
export function openSheet({ title, testid, content, onClose = null }) {
    const opener = document.activeElement;
    let open = true;
    const close = () => {
        if (!open) return;
        open = false;
        backdrop.remove();
        for (const id of ['inhalt', 'dock', 'rueckgaengig'])
            if ($(`#${id}`)) $(`#${id}`).inert = false;
        document.removeEventListener('keydown', onKey);
        window.removeEventListener('popstate', close);
        window.removeEventListener('pagehide', close);
        if (onClose) onClose();
        if (opener && opener.isConnected && typeof opener.focus === 'function') opener.focus();
    };
    const onKey = (e) => {
        if (e.key === 'Escape') close();
    };
    const id = `${testid}-titel`;
    const backdrop = el(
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
                'aria-labelledby': id,
                'data-testid': testid,
            },
            el('h2', { class: 'zwischentitel', id, tabindex: '-1' }, title),
            ...content(() => close()),
        ),
    );
    // „Rückgängig“ stands beside the thumb bar: inert as well, so nothing behind the sheet can be reached (WCAG
    // 2.4.11).
    for (const x of ['inhalt', 'dock', 'rueckgaengig']) if ($(`#${x}`)) $(`#${x}`).inert = true;
    document.body.append(backdrop);
    document.addEventListener('keydown', onKey);
    window.addEventListener('popstate', close);
    window.addEventListener('pagehide', close);
    backdrop.querySelector(`#${id}`).focus();
    return close;
}
