// The rules of the dosing box (#25) without DOM, storage and texts (#96): checking stored data, the day, amounts in
// half steps, sorting times and changing the plan. dosing-data.js uses them with ew.dosierer; tests/einheit/ loads them
// in Node. The format is described in FORTSCHRITT.md.

const MAX_AMOUNT = 20; // pieces per time, a guard against broken data
export const MAX_TIMES = 12; // times of a day, the same
const MAX_NAME = 30; // characters of the name of a time (as the field allows)
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

// Today as „YYYY-MM-DD“ in local time: a new day starts with everything open.
export function today(now = new Date()) {
    const p = (n) => String(n).padStart(2, '0');
    return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}
// An amount in half steps, more than nothing and not more than MAX_AMOUNT.
export const amountOk = (n) =>
    typeof n === 'number' && n > 0 && n <= MAX_AMOUNT && (n * 2) % 1 === 0;
const timeOk = (z) =>
    z && typeof z.id === 'string' && typeof z.name === 'string' && TIME.test(z.zeit);
// Times always in the order of the day.
export const sortTimes = (times) => [...times].sort((a, b) => a.zeit.localeCompare(b.zeit));
// The stored dosing box (raw, may be broken), checked: anything broken is left out. defaults: the times when none are
// stored (a list, or a function that gives it, called only then); now: the moment that decides which ticks still
// count (only those of today).
export function cleanDosing(raw, defaults, now = new Date()) {
    const d = raw && typeof raw === 'object' ? raw : {};
    const times = Array.isArray(d.zeiten)
        ? d.zeiten
              .filter(timeOk)
              .slice(0, MAX_TIMES)
              .map((z) => ({ id: z.id, name: z.name.slice(0, MAX_NAME), zeit: z.zeit }))
        : typeof defaults === 'function'
          ? defaults()
          : defaults;
    const ids = new Set(times.map((z) => z.id));
    const plan = {};
    for (const [key, row] of Object.entries(d.plan && typeof d.plan === 'object' ? d.plan : {})) {
        const clean = {};
        for (const [id, n] of Object.entries(row && typeof row === 'object' ? row : {}))
            if (ids.has(id) && amountOk(n)) clean[id] = n;
        if (Object.keys(clean).length) plan[key] = clean;
    }
    const day = today(now);
    const taken = d.genommen && d.genommen.datum === day ? d.genommen.erledigt : [];
    return {
        v: 1,
        zeiten: sortTimes(times),
        plan,
        genommen: {
            datum: day,
            erledigt: Array.isArray(taken) ? [...new Set(taken)].filter((id) => ids.has(id)) : [],
        },
    };
}
// A new id for a time that is not one of the defaults; unique also against a time that was just removed and may still
// come back with „Rückgängig“.
export function newTimeId(times, now = Date.now()) {
    let id = `z${now.toString(36)}`;
    while (times.some((z) => z.id === id)) id += 'x';
    return id;
}
// An amount as shown: „½“, „1“, „1½“, „2“ (no amount: „–“).
export function amountText(n) {
    if (!n) return '–';
    const whole = Math.floor(n);
    return `${whole || ''}${n % 1 ? '½' : ''}`;
}
// The plan of one strength: [{ time, amount }] in the order of the day, only times with an amount.
export function planOf(key, d) {
    const row = d.plan[key] || {};
    return d.zeiten.filter((z) => row[z.id]).map((z) => ({ time: z, amount: row[z.id] }));
}
// The medicines planned at one time: [{ key, amount }] in the order they were planned.
export const atTime = (d, id) =>
    Object.entries(d.plan)
        .filter(([, row]) => row[id])
        .map(([key, row]) => ({ key, amount: row[id] }));
// Sets the amounts of one strength (time id → amount) in d; zero or nothing takes it out of the plan.
export function putPlan(d, key, amounts) {
    const row = {};
    for (const [id, n] of Object.entries(amounts)) if (amountOk(n)) row[id] = n;
    if (Object.keys(row).length) d.plan[key] = row;
    else delete d.plan[key];
}
// Moves the plan of a changed strength in d; true when something changed. Has the new strength a plan already (it
// became the same as another one), that plan stays and only times it does not have yet are added.
export function mergePlan(d, from, to) {
    if (!d.plan[from] || from === to) return false;
    d.plan[to] = { ...d.plan[from], ...(d.plan[to] || {}) };
    delete d.plan[from];
    return true;
}
// Leaves out in d the plan of strengths whose key is not in keys; true when something went.
export function keepPlans(d, keys) {
    const keep = new Set(keys);
    const gone = Object.keys(d.plan).filter((key) => !keep.has(key));
    for (const key of gone) delete d.plan[key];
    return gone.length > 0;
}
