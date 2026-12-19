// The state of the service worker for the update notice „Neue Version da.“ (#27, #103). No DOM, so it is also checked
// as a unit test (tests/einheit/sw-state.test.mjs).

// True when another version than the one running waits. Right after the first installation WebKit can report the
// worker as „installed“ only once it already controls the page, with reg.waiting still naming that same worker – that
// is no new version (seen under load in the checks, #103; the notice pushed the page down under a tap).
export const newVersionWaits = (reg, running) =>
    !!(reg && reg.waiting && reg.active && running && reg.waiting !== running);
