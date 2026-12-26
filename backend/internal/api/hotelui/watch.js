// The parts of the page's background work that can be tested with Node (../jstest/watch.test.js): noticing booking requests that wait for
// the hotel's answer, and renewing the sign-in. app.js does the looking, the notice and the sound.
(function (root) {
  'use strict';
  function createWatch() {
    var known = null; // the ids waiting at the last look; null until the first one
    var spoke = {}; // unread guest messages per booking at the last look
    return function look(bookings) {
      var waiting = bookings.filter(function (b) { return b.status === 'PAID_AWAITING_HOTEL'; });
      var ids = waiting.map(function (b) { return b.id; });
      var before = known;
      known = ids;
      var fresh = before === null ? [] : waiting.filter(function (b) { return before.indexOf(b.id) < 0; });
      var changed = fresh.length > 0 || (before !== null && before.some(function (id) { return ids.indexOf(id) < 0; }));
      // Guests' messages: what is unread now, and which bookings have more than at the last look.
      var unread = 0, messaged = [], now = {};
      bookings.forEach(function (b) {
        var n = b.unread_messages || 0;
        unread += n;
        now[b.id] = n;
        if (before !== null && n > (spoke[b.id] || 0)) messaged.push(b);
      });
      spoke = now;
      return { waiting: waiting, fresh: fresh, changed: changed || messaged.length > 0, messaged: messaged, unread: unread };
    };
  }
  // Renews the signed-in session. A refresh token works once, and the server signs everything out when it sees one twice, so the tabs of
  // one browser take turns (the browser's lock), and a tab that finds a newer token stored takes it instead of spending its old one.
  // o: mine {token, refresh} (updated in place), stored(), keep(pair), exchange(refresh) -> pair or null, locks (may be missing).
  function createRenewer(o) {
    var running = null;
    function renew() {
      var newer = o.stored();
      if (newer.token && newer.refresh && newer.refresh !== o.mine.refresh) { o.mine.token = newer.token; o.mine.refresh = newer.refresh; return Promise.resolve(true); }
      if (!o.mine.refresh) return Promise.resolve(false);
      return o.exchange(o.mine.refresh).then(function (pair) {
        if (!pair) return false;
        o.mine.token = pair.token; o.mine.refresh = pair.refresh;
        o.keep(pair);
        return true;
      });
    }
    function done() { running = null; }
    return function () {
      if (!running) {
        running = o.locks ? o.locks.request('hp-refresh', renew) : renew();
        running.then(done, done);
      }
      return running;
    };
  }
  if (typeof module === 'object' && module.exports) module.exports = { createWatch: createWatch, createRenewer: createRenewer };
  else { root.createWatch = createWatch; root.createRenewer = createRenewer; }
})(this);
