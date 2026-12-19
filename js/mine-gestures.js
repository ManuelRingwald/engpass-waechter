// Gestures on the tiles in „Meine“ (#86) and on the strengths of a medicine (#74, swiping only), like lists in iOS:
// - swipe towards the start (left; right in right-to-left languages) opens „Entfernen“ at the end; a long swipe removes
//   at once. As in iOS (#90) the dark area fills everything the tile leaves and grows with the finger, snaps to 112 px
//   flush with the tile and covers the whole width past the threshold for removing;
// - press and hold (0.45 s) lifts a tile; dragging sorts it, at the edge of the screen the page scrolls along.
// Vertical moves stay normal scrolling; after a gesture a tap does not open the entry. Everything also works without
// gestures through „Bearbeiten“ (mine-tiles.js). Thresholds from the approved design concept.

import { $ } from './dom.js';
import { myList } from './watchlist.js';
import {
    entryKey,
    entryName,
    isEditing,
    moveEntry,
    removeTile,
    swipeAction,
} from './mine-tiles.js';

const HOLD_MS = 450; // press and hold until the tile lifts
const SLOP = 8; // px of movement that still counts as holding still
// px the tile moves aside when „Entfernen“ is open, flush with it: --wisch-breite in stil.css (112 px), wider when the
// word needs more room (large text, other languages); see openWidth().
const OPEN = 112;
const OPEN_FROM = 56; // a swipe further than this opens „Entfernen“
// a swipe further than this removes at once (always clearly further than „Entfernen“, see removeFrom)
const REMOVE_FROM = 240;
const EDGE = 72; // px from the top or the thumb bar where the page scrolls along while dragging
const SCROLL_STEP = 8; // px per frame while scrolling along
const PASS = 2; // px of tolerance for passing a neighbour while dragging

let gesture = null; // the gesture in progress
let openTile = null; // the tile whose „Entfernen“ is open
// Until then a click on the tile of the last gesture does not open it: the touch was a gesture.
let quietUntil = 0;
let quietTile = null;
// This touch closed an open „Entfernen“: its tap does nothing else.
let closedOnDown = false;

// +1 for left-to-right, -1 for right-to-left: a swipe „towards the start“ is negative after multiplying.
const direction = () => (getComputedStyle(document.documentElement).direction === 'rtl' ? -1 : 1);
const surface = (li) => li.querySelector('.kachel-flaeche');
const moveX = (li, x) => {
    surface(li).style.transform = x ? `translateX(${x * direction()}px)` : '';
};

const SETTLE_MS = 200; // a little longer than the transition of the tile (0.18 s, stil.css)
const LABEL_PAD = 32; // px of room beside the word in „Entfernen“ (2 × --a-4)
// The width of „Entfernen“ when open: the token --wisch-breite, or more when the word needs it.
function openWidth(li) {
    const token = parseFloat(getComputedStyle(li).getPropertyValue('--wisch-breite')) || OPEN;
    const word = li.querySelector('.wisch-entfernen > span');
    return Math.max(token, word ? Math.ceil(word.scrollWidth) + LABEL_PAD : 0);
}
// How far a swipe must go to remove at once: never less than the width of „Entfernen“ plus the way to open it.
const removeFrom = (li) => Math.max(REMOVE_FROM, openWidth(li) + OPEN_FROM);
// How far „Entfernen“ reaches (px): never less than its own width, otherwise exactly as far as the tile moved. Less
// than its width: it slides in with the edge of the tile (as in iOS) – the tile never covers the trash can and word.
function reveal(li, px) {
    const open = openWidth(li);
    const shown = Math.round(px);
    li.style.setProperty('--wisch-weite', `${Math.max(open, shown)}px`);
    li.style.setProperty('--wisch-schub', `${Math.max(0, open - shown) * direction()}px`);
}
// The tile slides back and „Entfernen“ slides out with it; then it goes (at once without animations). A focus on
// „Entfernen“ moves to the tile first, so it is never lost (#22).
function settle(li) {
    li.classList.remove('offen', 'ganz');
    li.classList.add('zu');
    moveX(li, 0);
    reveal(li, 0);
    const behind = li.querySelector('.kachel-hinter');
    if (behind && behind.contains(document.activeElement)) {
        const own = li.querySelector('button.zeile');
        if (own) own.focus({ preventScroll: true });
    }
    if (behind) behind.inert = true;
    const done = () => {
        if (!li.classList.contains('zu')) return;
        li.classList.remove('zu');
        li.style.removeProperty('--wisch-weite');
        li.style.removeProperty('--wisch-schub');
        const b = li.querySelector('.kachel-hinter');
        if (b) b.remove();
    };
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) done();
    else setTimeout(done, SETTLE_MS);
}
// Closes an open „Entfernen“.
function closeOpen() {
    if (!openTile) return;
    const li = openTile;
    openTile = null;
    settle(li);
}
// The name of a tile for VoiceOver: a strength on the page of a medicine (#74) brings it along, an entry from the list.
function nameOf(li) {
    if (li.dataset.name) return li.dataset.name;
    const entry = myList().find((e) => entryKey(e) === li.dataset.key);
    return entry ? entryName(entry) : null;
}
// A strength on the page of a medicine can be swiped away when there is another one; it is not sorted (#74).
const isStrength = (li) => li.dataset.art === 'staerke';

// Starts a gesture on a tile (not on the „Entfernen“ behind it). In the edit mode (#93) only the handle ≡ works: it
// lifts the tile at once, without holding.
function down(e) {
    if (gesture || (e.pointerType === 'mouse' && e.button !== 0)) return;
    if (isEditing()) {
        const handle = e.target.closest('.griff');
        const li = handle && handle.closest('li.kachel');
        if (!li) return;
        e.preventDefault();
        gesture = { li, id: e.pointerId, x: e.clientX, y: e.clientY, lastY: e.clientY, mode: null };
        lift();
        return;
    }
    if (e.target.closest('.kachel-hinter')) return;
    const li = e.target.closest('li.kachel');
    closedOnDown = !!openTile && openTile !== li && !e.target.closest('.kachel-hinter');
    if (closedOnDown) closeOpen();
    if (!li || !surface(li)) return;
    if (isStrength(li) && li.parentElement.children.length < 2) return;
    gesture = {
        li,
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        lastY: e.clientY,
        mode: null,
        base: openTile === li ? -openWidth(li) : 0,
        dx: 0,
    };
    if (!isStrength(li)) gesture.timer = setTimeout(lift, HOLD_MS);
}
// Press and hold: the tile lifts and can be dragged.
function lift() {
    if (!gesture || gesture.mode) return;
    closeOpen();
    const tiles = [...gesture.li.parentElement.children];
    gesture.mode = 'drag';
    gesture.from = tiles.indexOf(gesture.li);
    gesture.to = gesture.from;
    gesture.tiles = tiles;
    gesture.scroll = window.scrollY;
    gesture.rects = tiles.map((t) => {
        const r = t.getBoundingClientRect();
        return { top: r.top + window.scrollY, height: r.height };
    });
    gesture.li.classList.add('angehoben');
    gesture.li.parentElement.classList.add('sortieren');
    // The pointer is captured only once the tile really moves: a slow tap stays a tap on the entry.
}
// Keeps the pointer on the tile while it moves (not possible for every pointer – then it simply goes on).
function capture() {
    try {
        gesture.li.setPointerCapture(gesture.id);
    } catch {
        /* No capture: the gesture still works while the finger stays on the list */
    }
}
// Follows the pointer: decides swipe or scroll, moves the tile.
function move(e) {
    if (!gesture || e.pointerId !== gesture.id) return;
    const dx = e.clientX - gesture.x;
    const dy = e.clientY - gesture.y;
    gesture.lastY = e.clientY;
    if (!gesture.mode) {
        if (Math.abs(dx) <= SLOP && Math.abs(dy) <= SLOP) return;
        clearTimeout(gesture.timer);
        if (Math.abs(dy) >= Math.abs(dx)) {
            // Vertical: normal scrolling, the gesture is over.
            gesture = null;
            return;
        }
        gesture.mode = 'swipe';
        capture();
        const behind = gesture.li.querySelector('.kachel-hinter');
        if (behind) behind.inert = false;
        else {
            const name = nameOf(gesture.li);
            if (name) gesture.li.append(swipeAction(name));
        }
        gesture.li.classList.remove('zu');
        gesture.li.classList.add('wischen');
    }
    if (gesture.mode === 'swipe') {
        gesture.dx = Math.min(0, gesture.base + dx * direction());
        moveX(gesture.li, gesture.dx);
        reveal(gesture.li, -gesture.dx);
        // Past the threshold „Entfernen“ covers the whole width: letting go now removes.
        gesture.li.classList.toggle('ganz', gesture.dx <= -removeFrom(gesture.li));
    } else if (gesture.mode === 'drag') {
        e.preventDefault();
        if (!gesture.dragged && Math.abs(dy) > SLOP) {
            gesture.dragged = true;
            capture();
        }
        drag();
        edgeScroll();
    }
}
// Moves the lifted tile with the pointer and makes room at the place where it would land.
function drag() {
    const dy = gesture.lastY - gesture.y + (window.scrollY - gesture.scroll);
    const own = gesture.rects[gesture.from];
    const middle = own.top + own.height / 2 + dy;
    // A neighbour is passed when the middle of the lifted tile reaches its middle; the lines between the rows (#93)
    // shift the middles by a pixel, so reaching them within PASS px counts.
    let to = 0;
    gesture.rects.forEach((r, i) => {
        const centre = r.top + r.height / 2;
        if (i > gesture.from ? centre <= middle + PASS : i < gesture.from && centre < middle - PASS)
            to += 1;
    });
    gesture.to = to;
    const gap =
        gesture.rects.length > 1
            ? Math.abs(gesture.rects[1].top - gesture.rects[0].top - gesture.rects[0].height)
            : 0;
    const room = own.height + gap;
    gesture.tiles.forEach((t, i) => {
        let y = 0;
        if (i === gesture.from) y = dy;
        else if (i > gesture.from && i <= to) y = -room;
        else if (i < gesture.from && i >= to) y = room;
        t.style.transform = y ? `translateY(${y}px)` : '';
    });
}
// Near the top of the screen or the thumb bar the page scrolls along while dragging.
function edgeScroll() {
    if (gesture.scrolling) return;
    const step = () => {
        if (!gesture || gesture.mode !== 'drag') return;
        const bottom = window.innerHeight - ($('#dock') ? $('#dock').offsetHeight : 0);
        const by =
            gesture.lastY < EDGE ? -SCROLL_STEP : gesture.lastY > bottom - EDGE ? SCROLL_STEP : 0;
        if (!by) {
            gesture.scrolling = false;
            return;
        }
        const before = window.scrollY;
        window.scrollBy(0, by);
        if (window.scrollY !== before) drag();
        gesture.scrolling = requestAnimationFrame(step);
    };
    gesture.scrolling = requestAnimationFrame(step);
}
// Ends a gesture: open, close or remove after a swipe; sort after dragging.
function up(e) {
    if (!gesture || e.pointerId !== gesture.id) return;
    clearTimeout(gesture.timer);
    const done = gesture;
    gesture = null;
    if (!done.mode) return;
    // Lifted but not moved (e.g. a slow tap): the tap opens the entry as usual.
    if (!(done.mode === 'drag' && !done.dragged)) {
        quietUntil = Date.now() + 400;
        quietTile = done.li;
    }
    const li = done.li;
    li.classList.remove('wischen');
    if (done.mode === 'swipe') {
        if (done.dx <= -removeFrom(li)) removeTile(li);
        else if (done.dx <= -OPEN_FROM) {
            // Snaps to its width (112 px), the tile flush with „Entfernen“.
            const open = openWidth(li);
            openTile = li;
            li.classList.remove('ganz');
            li.classList.add('offen');
            moveX(li, -open);
            reveal(li, open);
        } else {
            if (openTile === li) openTile = null;
            settle(li);
        }
        return;
    }
    cancelAnimationFrame(done.scrolling);
    for (const t of done.tiles) t.style.transform = '';
    li.classList.remove('angehoben');
    li.parentElement.classList.remove('sortieren');
    if (done.to !== done.from) moveEntry(li.dataset.key, done.to);
}
// The browser took over (e.g. scrolling): back to the start, nothing changes.
function cancel(e) {
    if (!gesture || e.pointerId !== gesture.id) return;
    clearTimeout(gesture.timer);
    const done = gesture;
    gesture = null;
    if (done.mode === 'drag') {
        cancelAnimationFrame(done.scrolling);
        for (const t of done.tiles) t.style.transform = '';
        done.li.classList.remove('angehoben');
        done.li.parentElement.classList.remove('sortieren');
    } else if (done.mode === 'swipe') {
        done.li.classList.remove('wischen', 'ganz');
        if (openTile === done.li) {
            const open = openWidth(done.li);
            moveX(done.li, -open);
            reveal(done.li, open);
        } else settle(done.li);
    }
}
// A tap on a tile right after a gesture does not open it; a tap on a tile while „Entfernen“ is open only closes it.
// Other buttons (e.g. „Bearbeiten“) work as usual and close an open „Entfernen“ on the way.
function click(e) {
    // „Entfernen“ behind a tile is always a tap of its own.
    if (e.target.closest('.kachel-hinter')) return;
    const onTile = e.target.closest('li.kachel');
    // The click that ends the gesture itself: nothing else happens (the tile stays open if it was swiped open).
    if (onTile && onTile === quietTile && Date.now() < quietUntil) {
        e.preventDefault();
        e.stopPropagation();
        return;
    }
    const wasOpen = !!openTile || closedOnDown;
    closedOnDown = false;
    closeOpen();
    if (onTile && wasOpen) {
        e.preventDefault();
        e.stopPropagation();
    }
}
// Binds the gestures once to the content area (the tiles are drawn again and again).
export function setupTileGestures() {
    const core = $('#kern');
    core.addEventListener('pointerdown', down);
    core.addEventListener('pointermove', move);
    core.addEventListener('pointerup', up);
    core.addEventListener('pointercancel', cancel);
    core.addEventListener('click', click, true);
    // While a tile is lifted, the finger moves it instead of the page (touch-action alone cannot change mid-touch).
    core.addEventListener(
        'touchmove',
        (e) => {
            if (gesture && gesture.mode === 'drag' && e.cancelable) e.preventDefault();
        },
        { passive: false },
    );
    // A long press must not open the context menu of the system on a tile.
    core.addEventListener('contextmenu', (e) => {
        if (e.target.closest('li.kachel')) e.preventDefault();
    });
    // „Entfernen“ closes when the view is redrawn or left.
    new MutationObserver(() => {
        if (openTile && !openTile.isConnected) openTile = null;
    }).observe(core, { childList: true });
}
