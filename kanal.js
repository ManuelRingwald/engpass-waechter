// Channel of this build (#76). In the app that is live this stays null. The build of a preview („Vorabversion“ of a
// pull request, werkzeuge/vorab-bauen.sh) replaces this file with { name: 'vorab', pr, stand }. The preview then keeps
// its own storage keys, caches and test data and shows „Vorabversion“. Read by the page and by the service worker.
'use strict';
self.EWKanal = null;
