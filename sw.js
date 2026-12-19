// Service worker of the Engpass-Wächter: keeps the app shell and the master data ready offline (cache first). It does
// not handle daily data (daten/) and foreign addresses: the page loads the daily data itself and stores it in the
// offline cache itself. So the service worker never has to go to the network without network – in WebKit it
// otherwise sometimes hung under load (see FORTSCHRITT.md, Etappe 3). Updating (issue #27): the name HUELLE is stamped
// on publishing ('ew-huelle-<commit>-<time>'). A new version loads all files past the HTTP cache (cache: 'reload') and
// then waits until the page lets it take over with postMessage({ typ: 'aktivieren' }) – nobody is interrupted while
// reading or typing. Exceptions that activate at once: first installation (no active service worker yet, otherwise no
// offline start) and the step from a version without the notice in the page (its cache does not carry the marker MARKE
// yet).
const HUELLE = 'ew-huelle-e72519e-202612012323';
// Channel (kanal.js, #76): a preview of a pull request runs under the same origin as the app (other path). It keeps
// its own caches („ew-vorab-huelle-…“), so neither deletes the caches of the other when it updates.
importScripts('kanal.js');
const PREFIX = self.EWKanal ? 'ew-vorab-huelle-' : 'ew-huelle-';
const CACHE = PREFIX + HUELLE.slice('ew-huelle-'.length);
const SHELL_FILES = [
    './',
    'index.html',
    'stil.css',
    'kanal.js',
    'thema.js',
    'staerke.js',
    'einordnung.js',
    'oeffnungszeiten.js',
    'app.js',
    'js/choose.js',
    'js/data.js',
    'js/detail-parts.js',
    'js/detail.js',
    'js/dom.js',
    'js/guided-choice.js',
    'js/guided-result.js',
    'js/infections.js',
    'js/keyboard.js',
    'js/main.js',
    'js/matching.js',
    'js/mine.js',
    'js/mine-gestures.js',
    'js/mine-tiles.js',
    'js/entries.js',
    'js/dosing.js',
    'js/dosing-data.js',
    'js/dosing-model.js',
    'js/dosing-sheet.js',
    'js/medicine.js',
    'js/medicine-menu.js',
    'js/sheet.js',
    'js/strengths.js',
    'js/strength-model.js',
    'js/more.js',
    'js/navigation.js',
    'js/news.js',
    'js/pharmacies-entry.js',
    'js/pharmacies-view.js',
    'js/pharmacies.js',
    'js/places.js',
    'js/pzn-detail.js',
    'js/pzn-search.js',
    'js/pzn.js',
    'js/scan.js',
    'js/search.js',
    'js/search-core.js',
    'js/text.js',
    'js/state.js',
    'js/sw-state.js',
    'js/testdata-view.js',
    'js/testdata.js',
    'js/ui.js',
    'js/update.js',
    'js/watchlist.js',
    'js/whats-new.js',
    'manifest.webmanifest',
    'pruefvertrag.json',
    'neu.json',
    'stamm/regeln.json',
    'stamm/wirkstoffe.json',
    'stamm/handelsnamen.json',
    'symbole/symbol-180.png',
    'symbole/symbol-192.png',
    'symbole/symbol-512.png',
];
// Internal marker in the cache: „this version waits for the page to release it“. Never requested from the network.
const MARKER = new URL('__ew-wartet-auf-freigabe', self.registration.scope).href;

// True when a new version may wait for the page to release it (see the header).
async function canWait() {
    // If there is an older cache with a marker, the running page understands the notice „Neue Version da.“.
    for (const k of await caches.keys()) {
        if (!k.startsWith(PREFIX) || k === CACHE) continue;
        if (await (await caches.open(k)).match(MARKER)) return true;
    }
    return false;
}

// Loads all files of the shell fresh into the cache of this version.
async function install() {
    const c = await caches.open(CACHE);
    // Every file fresh from the server, never from the HTTP cache (GitHub Pages: about 10 minutes).
    // One more try per file (#39): under load a single failed request made the whole installation fail, and the app
    // stayed without offline use until the next start.
    const load = async (req) => {
        try {
            return await fetch(req);
        } catch {
            return fetch(req);
        }
    };
    await Promise.all(
        SHELL_FILES.map(async (d) => {
            const req = new Request(new URL(d, self.registration.scope).href, { cache: 'reload' });
            const res = await load(req);
            if (!res.ok) throw new Error(`${d}: HTTP ${res.status}`);
            await c.put(req, res);
        }),
    );
    await c.put(
        MARKER,
        new Response(CACHE, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } }),
    );
    if (!self.registration.active || !(await canWait())) await self.skipWaiting();
}

self.addEventListener('install', (e) => e.waitUntil(install()));
self.addEventListener('activate', (e) =>
    e.waitUntil(
        caches
            .keys()
            .then((ks) =>
                Promise.all(
                    ks
                        .filter((k) => k.startsWith(PREFIX) && k !== CACHE)
                        .map((k) => caches.delete(k)),
                ),
            )
            .then(() => self.clients.claim()),
    ),
);
self.addEventListener('message', (e) => {
    if (e.data && e.data.typ === 'aktivieren') self.skipWaiting();
});

// Answers from the own cache of this version first, otherwise from the network. Only the own cache: the app and its
// preview share one origin, neither answers with the files of the other (#76, review on security).
// A failed access to the cache is no error of the page (#39): then the network, and without network the own cache once
// more – never the cache of another channel.
async function shell(req) {
    // Looks the request up in the own cache; a failed access counts as „not there“.
    const readOwnCache = async () => {
        try {
            return await (await caches.open(CACHE)).match(req, { ignoreSearch: true });
        } catch {
            return undefined;
        }
    };
    const hit = await readOwnCache();
    if (hit) return hit;
    try {
        return await fetch(req);
    } catch (error) {
        const again = await readOwnCache();
        if (again) return again;
        throw error;
    }
}

self.addEventListener('fetch', (e) => {
    const url = new URL(e.request.url);
    if (
        url.origin !== location.origin ||
        e.request.method !== 'GET' ||
        url.pathname.includes('/daten/')
    )
        return;
    e.respondWith(shell(e.request));
});
