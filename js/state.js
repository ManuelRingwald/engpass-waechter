// Shared state of the app (#56): one object for everything that several modules write, plus storage keys, the
// helpers that the classic scripts put on window (strength, classification, opening hours) and the notices.

// Shared state that several modules write.
export const state = {
    // Rules from stamm/regeln.json
    rules: null,
    // Substance list (stamm/wirkstoffe.json)
    substanceList: [],
    // Trade names (own compilation) → substance
    tradeNames: [],
    // Daily data: current reports (daten/aktuell.json)
    daily: null,
    // History of the reports (daten/verlauf.json)
    history: null,
    // The stand of the daily data with its sha256 (daten/stand.json, #99)
    stand: null,
    // The last check of the mirror (daten/geprueft.json = { geprueft, sha256 }, #99); counts only through checkedAt()
    checked: null,
    // Search index over substances and trade names
    searchIndex: [],
    // Substance whose detail page is open
    selected: null,
    // Strength taken over from the search input
    strengthHint: null,
    // Pattern of salt and hydrate forms (regeln.json → abgleich.kurzname)
    saltPattern: /^$/,
    // Current view
    view: 'meine',
    // PZN whose detail page is open
    pznNumber: null,
    // Key of the own medicine whose page is open (#74); stays while one of its strengths is shown
    medicine: null,
    // Which strength of an own substance the detail page shows: 0 = „auswahl“, 1 … = „weitere“, 'neu' = a new one
    strength: 0,
    // The general explanation was opened in this session
    generalOpen: false,
    // Progress of the guided choice
    guide: null,
    // PZN entry being added
    newPzn: null,
    // State of the pharmacy view
    pharmacyView: null,
    // Feedback to show once after the next drawing
    feedback: null,
    // Test data of this device (#79): { hinweis, quellen, anzahl, produkte, sorted } or null.
    testData: null,
    // Position for this session only, never stored or sent
    pharmacyPosition: null,
    // Place or postcode entered for pharmacies
    pharmacyPlace: null,
    // Version found at the last check
    lastVersion: null,
    // The page reloads after „Jetzt laden“
    reloading: false,
};

// The key really used on this device: the app uses „ew.*“, a preview of a pull request (kanal.js, #76) „ew-vorab.*“,
// so it never changes what the app stored (same origin manuelringwald.github.io).
export const storageKey = (k) => (self.EWKanal ? k.replace(/^ew\./, 'ew-vorab.') : k);
export const STORAGE_KEYS = {
    meine: 'ew.meine',
    land: 'ew.land',
    gesehen: 'ew.gesehen',
    erklaert: 'ew.erklaert',
    thema: 'ew.thema',
    neu: 'ew.neuGesehen',
    apoOrt: 'ew.apoOrt',
    karte: 'ew.karte',
    // „Liste“ or „Dosierer“ in „Meine“ (#93)
    ansicht: 'ew.meineAnsicht',
    // The plan of the dosing box and what was ticked off (#25)
    dosierer: 'ew.dosierer',
};
// Was the app already used on this device? (Determined before the first drawing; for „Neu in dieser Version“.)
export const usedBefore = ['ew.meine', 'ew.erklaert', 'ew.gesehen'].some((k) => {
    try {
        return localStorage.getItem(storageKey(k)) !== null;
    } catch {
        return false;
    }
});
// Reading and comparing strengths (staerke.js)
export const STRENGTH = window.EWStaerke;
// Classifying a report against „my medicine“ (einordnung.js)
export const CLASSIFY = window.EWEinordnung;
// Opening hours from OpenStreetMap (oeffnungszeiten.js)
export const OPENING_HOURS = window.EWOeffnungszeiten;
export const notices = { offline: null, ausfall: new Map() };
