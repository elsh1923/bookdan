// The hotel website's watch for new booking requests. Run by TestHotelPortalRequestWatch (go test), or: node --test jstest/watch.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createWatch, createRenewer } = require('../hotelui/watch.js');

const waiting = (id) => ({ id, status: 'PAID_AWAITING_HOTEL' });
const ids = (list) => list.map((b) => b.id);

test('the first look counts who is waiting and rings for nobody', () => {
  const seen = createWatch()([waiting('a'), { id: 'b', status: 'CONFIRMED' }]);
  assert.deepEqual(ids(seen.waiting), ['a']);
  assert.deepEqual(seen.fresh, []);
  assert.equal(seen.changed, false);
});

test('a request that arrives later is new once', () => {
  const look = createWatch();
  look([]);
  const first = look([waiting('a')]);
  assert.deepEqual(ids(first.fresh), ['a']);
  assert.equal(first.changed, true);
  const again = look([waiting('a')]);
  assert.deepEqual(again.fresh, []);
  assert.equal(again.changed, false);
});

test('a request answered elsewhere changes the list without ringing', () => {
  const look = createWatch();
  look([waiting('a')]);
  const seen = look([{ id: 'a', status: 'CONFIRMED' }]);
  assert.deepEqual(seen.waiting, []);
  assert.deepEqual(seen.fresh, []);
  assert.equal(seen.changed, true);
});

// The server lets a refresh token be used once, and signs the whole session out when it sees one again.
test('two tabs renewing at the same moment do not spend the same token twice', async () => {
  const shared = { token: 'access1', refresh: 'r1' }; // what the browser stores for every tab
  const spent = [];
  const exchange = async (refresh) => {
    if (spent.includes(refresh)) return null; // the server: seen before, signed out
    spent.push(refresh);
    await new Promise((resolve) => setImmediate(resolve));
    return { token: 'access2', refresh: 'r2' };
  };
  let queue = Promise.resolve(); // the browser's lock: one holder at a time
  const locks = { request: (name, job) => (queue = queue.then(job)) };
  const tab = () => {
    const mine = { ...shared };
    const renew = createRenewer({ locks, mine, stored: () => ({ ...shared }), keep: (pair) => Object.assign(shared, pair), exchange });
    return { mine, renew };
  };
  const one = tab(), two = tab();

  assert.deepEqual(await Promise.all([one.renew(), two.renew()]), [true, true]);
  assert.deepEqual(spent, ['r1']);
  assert.deepEqual(two.mine, { token: 'access2', refresh: 'r2' });
});

test('a renewal the server refuses says so, and the next one asks again', async () => {
  const mine = { token: 'old', refresh: 'r1' };
  let asked = 0;
  const renew = createRenewer({ mine, stored: () => ({ ...mine }), keep: () => {}, exchange: async () => { asked++; return null; } });
  assert.equal(await renew(), false);
  assert.equal(await renew(), false);
  assert.equal(asked, 2);
});

test('a guest\'s new message is noticed once, and the unread ones are counted', () => {
  const look = createWatch();
  const first = look([{ id: 'a', status: 'CONFIRMED', unread_messages: 1 }]);
  assert.deepEqual(first.messaged, []); // already there when the page opened: the count says so, nothing rings
  assert.equal(first.unread, 1);
  const more = look([{ id: 'a', status: 'CONFIRMED', unread_messages: 2 }, { id: 'b', status: 'CHECKED_IN', unread_messages: 1 }]);
  assert.deepEqual(ids(more.messaged), ['a', 'b']);
  assert.equal(more.unread, 3);
  assert.equal(more.changed, true);
  const read = look([{ id: 'a', status: 'CONFIRMED', unread_messages: 0 }, { id: 'b', status: 'CHECKED_IN', unread_messages: 1 }]);
  assert.deepEqual(read.messaged, []);
  assert.equal(read.unread, 1);
});
