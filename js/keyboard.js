// The on-screen keyboard (#85, #22): keeps the thumb bar above it, locks the page while it is open, closes it when the
// finger swipes the content, and keeps the field with the focus in view. Used by navigation.js (setupBars).

// How far a finger must move up or down before it counts as swiping, not tapping (px).
const SWIPE_MIN = 12;
// Swiping the content while a field has the focus closes the on-screen keyboard, in both directions, as in iOS (Mail,
// Nachrichten): the field loses the focus and the thumb bar goes back to the bottom (#85). At the top of the page iOS
// lets the bar float far above the keyboard while the page bounces; closing the keyboard ends that. A tap (smaller
// movement) stays a tap, e.g. on a hit; swiping on the thumb bar itself (field, scan, tabs) never closes it. Only with
// the on-screen keyboard open: with a hardware keyboard the field keeps the focus while the finger scrolls (#22).
// It listens to the finger (touchmove), not to scrolling: it also works where there is nothing to scroll, e.g. under
// „Suchen“ – there the page cannot move at all while the keyboard is open (stil.css → data-tastatur).
export function closeKeyboardOnSwipe(dock) {
    let start = null;
    // Fingers on the screen. With a second finger it is zooming, never swiping: the keyboard stays (#22).
    let fingers = 0;
    // Remembers where a finger went down (touch or pen; a mouse never swipes content).
    const down = (x, y, target) => {
        start = target && !dock.contains(target) ? { x, y } : null;
    };
    // Closes the keyboard once the finger moved far enough up or down.
    const move = (x, y) => {
        if (!start) return;
        if (Math.abs(y - start.y) < SWIPE_MIN || Math.abs(y - start.y) < Math.abs(x - start.x))
            return;
        start = null;
        if (keyboardOpen()) document.activeElement.blur();
    };
    document.addEventListener(
        'touchstart',
        (e) => {
            if (e.touches.length === 1) down(e.touches[0].clientX, e.touches[0].clientY, e.target);
            else start = null;
        },
        { passive: true },
    );
    document.addEventListener(
        'touchmove',
        (e) => e.touches.length === 1 && move(e.touches[0].clientX, e.touches[0].clientY),
        { passive: true },
    );
    // Pointer events as well (e.g. a pen, and touches in browsers that end touch events early).
    document.addEventListener('pointerdown', (e) => {
        if (e.pointerType === 'mouse') return;
        fingers += 1;
        if (fingers === 1 && e.isPrimary) down(e.clientX, e.clientY, e.target);
        else start = null;
    });
    document.addEventListener('pointermove', (e) => {
        if (e.pointerType !== 'mouse' && e.isPrimary && fingers === 1) move(e.clientX, e.clientY);
    });
    const end = () => {
        start = null;
    };
    // A finger left the screen (or the browser took the gesture over).
    const up = (e) => {
        if (e.pointerType !== 'mouse') fingers = Math.max(0, fingers - 1);
        end();
    };
    document.addEventListener('touchend', end, { passive: true });
    document.addEventListener('pointerup', up);
    document.addEventListener('pointercancel', up);
}
// Distance kept between the field with the focus and the raised bar or the top of the screen (px).
const REVEAL_GAP = 12;
// How much smaller the visible area must be before it counts as an open keyboard (px). Smaller changes come from the
// rubber band at the end of the page or from the address bar, not from a keyboard (#85).
const KEYBOARD_MIN = 100;
// Fields that open the on-screen keyboard.
const TYPING =
    'input:not([type]), input[type="text"], input[type="search"], input[type="number"], input[type="tel"], ' +
    'input[type="email"], input[type="url"], input[type="password"], textarea, [contenteditable="true"]';
// The height of the window while no field has the focus. Some browsers make the window itself smaller for the
// keyboard; then only this height shows that a keyboard is open. With another width (the device was turned) it
// starts anew.
let heightAtRest = window.innerHeight;
let widthAtRest = window.innerWidth;
// A field for typing has the focus.
const typing = () => !!document.activeElement && document.activeElement.matches(TYPING);
// Zoomed in with two fingers: then the visible area is smaller for that reason, not for a keyboard.
const zoomed = (vv) => Number.isFinite(vv.scale) && Math.abs(vv.scale - 1) > 0.01;
// The on-screen keyboard is open: a field has the focus and the visible area is clearly smaller than the window (with
// a hardware keyboard it is not). Never while zoomed in (#22): a zoomed page must stay free to be moved with one
// finger, so it is neither locked nor is the bar moved then.
function keyboardOpen() {
    const vv = window.visualViewport;
    if (!vv || !typing() || zoomed(vv)) return false;
    return Math.max(window.innerHeight, heightAtRest) - vv.height > KEYBOARD_MIN;
}
// On-screen keyboard (iOS): keeps the thumb bar above the keyboard – but only while a field has the focus and the
// visible area is clearly smaller. Without that, iOS leaves the bar floating after the keyboard closed or while the
// page bounces at its end (#85). The place comes only from visualViewport and from where the bar really is, and it
// has limits: never below the bottom of the page, never further up than the keyboard is high. While the keyboard is
// open the page is marked (data-tastatur): it cannot be moved or bounce then (stil.css), so iOS reports calm values.
export function keepAboveKeyboard(dock, protectUnderBar) {
    const vv = window.visualViewport;
    if (!vv) return;
    let shift = 0;
    // Moves the bar by value px (0 = at the bottom), only when it changes.
    const apply = (value) => {
        if (value === shift) return;
        shift = value;
        dock.style.transform = value ? `translateY(${-value}px)` : '';
        protectUnderBar();
    };
    // Marks the page while the on-screen keyboard is open.
    const mark = (open) => {
        if (open) document.documentElement.dataset.tastatur = 'offen';
        else delete document.documentElement.dataset.tastatur;
    };
    // The field with the focus stays visible above the raised bar (#22): the page cannot be moved by hand while the
    // keyboard is open, and at large text the bar is high. The content gets room at its end for that (stil.css →
    // --tastatur-hub), then the page is scrolled just far enough.
    const reveal = () => {
        const field = document.activeElement;
        if (!field || dock.contains(field) || !field.matches(TYPING)) return;
        const top = dock.getBoundingClientRect().top;
        const r = field.getBoundingClientRect();
        if (r.bottom > top - REVEAL_GAP) window.scrollBy(0, r.bottom - top + REVEAL_GAP);
        else if (r.top < REVEAL_GAP) window.scrollBy(0, r.top - REVEAL_GAP);
    };
    // Moves the bar for an open keyboard, otherwise back to the bottom.
    const adjust = () => {
        if (!typing() || window.innerWidth !== widthAtRest) {
            heightAtRest = window.innerHeight;
            widthAtRest = window.innerWidth;
        }
        const open = keyboardOpen();
        mark(open);
        if (!open) {
            document.documentElement.style.removeProperty('--tastatur-hub');
            apply(0);
            return;
        }
        // Where the bar is without being moved (the bottom of the page as the browser lays it out).
        const rest = dock.getBoundingClientRect().bottom + shift;
        const most = Math.max(0, rest - vv.height);
        // A value that is no number counts as 0 (the top of the page).
        const top = Math.min(Math.max(0, Number.isFinite(vv.offsetTop) ? vv.offsetTop : 0), most);
        const value = Math.round(Math.min(Math.max(0, rest - (top + vv.height)), most));
        apply(value > 1 ? value : 0);
        document.documentElement.style.setProperty('--tastatur-hub', `${shift}px`);
        reveal();
    };
    vv.addEventListener('resize', adjust);
    vv.addEventListener('scroll', adjust);
    document.addEventListener('focusin', adjust);
    // The keyboard closes: back to the bottom at once, then check again when the focus has settled.
    document.addEventListener('focusout', () => {
        apply(0);
        mark(false);
        document.documentElement.style.removeProperty('--tastatur-hub');
        setTimeout(adjust, 0);
    });
    // At the end of scrolling (iOS has no reliable „scrollend“): check again.
    let timer = 0;
    window.addEventListener(
        'scroll',
        () => {
            clearTimeout(timer);
            timer = setTimeout(adjust, 150);
        },
        { passive: true },
    );
}
