// The mock server's sign-in rules follow the real server's: codes, passwords, Google, the wait between codes, other devices.
// Run with: npm test (from frontend/).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createMockApi } from './mock.ts';
import { MOCK_HOTEL_GOOGLE_EMAIL, MOCK_OTP, mockGoogleToken } from './mockAuth.ts';
import { createMockPartnerApi } from './mockPartner.ts';
import { ApiError } from './types.ts';

const email = (name: string) => ({ type: 'email' as const, value: `${name}@example.com` });

async function fails(p: Promise<unknown>, code: string) {
  await assert.rejects(p, (e: unknown) => e instanceof ApiError && e.code === code);
}

const fresh = (cooldownMs = 0) => createMockApi({ latencyMs: 0, otpCooldownMs: cooldownMs });

test('mock: a second code waits 30 seconds, and says how long', async () => {
  const api = fresh(30_000);
  const me = email('wait');
  await api.requestOtp(me);
  await assert.rejects(api.requestOtp(me), (e: unknown) => {
    assert.ok(e instanceof ApiError && e.code === 'TOO_MANY_REQUESTS');
    const left = (e.details as { retry_after_seconds: number }).retry_after_seconds;
    assert.ok(left > 0 && left <= 30, `retry after ${left}`);
    return true;
  });
  await api.requestOtp(email('someone-else')); // another address is not held up
});

test('mock: sign up with a code and a password, then sign in with the password', async () => {
  const api = fresh();
  const me = email('signup');
  await fails(api.registerWithPassword(me, MOCK_OTP, 'short'), 'WEAK_PASSWORD');
  await fails(api.registerWithPassword(me, '000000', 'a good password'), 'INVALID_OTP');
  const s = await api.registerWithPassword(me, MOCK_OTP, 'a good password');
  assert.equal(s.has_password, true);
  assert.deepEqual(s.identity, me);
  await fails(api.registerWithPassword(me, MOCK_OTP, 'another password'), 'PASSWORD_EXISTS');
  const again = await api.loginWithPassword(me, 'a good password');
  assert.equal(again.has_password, true);
  assert.ok(again.token);
});

test('mock: a wrong password says nothing about the account, and five lock it', async () => {
  const api = fresh();
  const me = email('lock');
  await api.registerWithPassword(me, MOCK_OTP, 'right password');
  await fails(api.loginWithPassword(email('nobody'), 'right password'), 'INVALID_CREDENTIALS');
  for (let i = 0; i < 5; i++) await fails(api.loginWithPassword(me, 'wrong password'), 'INVALID_CREDENTIALS');
  await fails(api.loginWithPassword(me, 'right password'), 'TOO_MANY_REQUESTS');
  // Forgot password: a code sets a new one and ends the lock.
  await fails(api.resetPassword(me, MOCK_OTP, 'tiny'), 'WEAK_PASSWORD');
  await fails(api.resetPassword(email('never-seen'), MOCK_OTP, 'new password!'), 'NO_ACCOUNT');
  await api.resetPassword(me, MOCK_OTP, 'new password!');
  await fails(api.loginWithPassword(me, 'right password'), 'INVALID_CREDENTIALS');
  assert.ok((await api.loginWithPassword(me, 'new password!')).token);
});

test('mock: a signed-in guest adds and changes a password; identities show it', async () => {
  const api = fresh();
  const me = email('setpw');
  const s = await api.verifyOtp(me, MOCK_OTP);
  assert.equal(s.has_password, false);
  api.setToken(s.token);
  assert.equal((await api.getIdentities()).has_password, false);
  assert.equal((await api.setPassword({ new_password: 'first password' })).has_password, true);
  await fails(api.setPassword({ new_password: 'second password' }), 'WRONG_PASSWORD');
  await fails(api.setPassword({ current_password: 'nope', new_password: 'second password' }), 'WRONG_PASSWORD');
  await api.setPassword({ current_password: 'first password', new_password: 'second password' });
  assert.ok((await api.loginWithPassword(me, 'second password')).token);
});

test('mock: Continue with Google makes or finds the account, and linking moves nothing', async () => {
  const api = fresh();
  await fails(api.signInWithGoogle('not-a-google-token'), 'INVALID_GOOGLE_TOKEN');
  const g = await api.signInWithGoogle(mockGoogleToken('Gina@Example.com'));
  assert.deepEqual(g.identity, { type: 'email', value: 'gina@example.com' });
  assert.equal(g.google_linked, true);

  // A phone account links a Google account: Google then opens the phone account.
  const phone = { type: 'phone' as const, value: '+251911223344' };
  const p = await api.verifyOtp(phone, MOCK_OTP);
  api.setToken(p.token);
  const ids = await api.linkGoogle(mockGoogleToken('phone.owner@example.com'));
  assert.equal(ids.google_linked, true);
  assert.equal(ids.google_available, true);
  assert.deepEqual((await api.signInWithGoogle(mockGoogleToken('phone.owner@example.com'))).identity, phone);
  // Someone else's Google account is not moved; a second one is refused.
  await fails(api.linkGoogle(mockGoogleToken('gina@example.com')), 'IDENTITY_IN_USE');
  await fails(api.linkGoogle(mockGoogleToken('another@example.com')), 'ALREADY_HAS_IDENTITY');
});

test('mock: signing out of other devices counts them and keeps this one', async () => {
  const api = fresh();
  const me = email('devices');
  await api.verifyOtp(me, MOCK_OTP); // another phone
  await api.verifyOtp(me, MOCK_OTP); // another browser
  const here = await api.verifyOtp(me, MOCK_OTP);
  api.setToken(here.token);
  assert.deepEqual(await api.logoutOtherDevices(), { revoked: 2 });
  assert.deepEqual(await api.logoutOtherDevices(), { revoked: 0 });
  await api.getIdentities(); // still signed in here
  api.setToken(null);
  await fails(api.logoutOtherDevices(), 'UNAUTHENTICATED');
});

// ---- group bookings and long stays

async function signedInGuest(name: string) {
  const api = fresh();
  const s = await api.verifyOtp(email(name), MOCK_OTP);
  api.setToken(s.token);
  await api.saveProfile({ full_name: 'Hanna Tesfaye', id_type: 'national_id', id_number: '4829 1730 5561', nationality: 'Ethiopian' });
  return api;
}

const adama = { property_id: 'p-adama-1', room_type_id: 'p-adama-1-r1' };

test('mock: a group books twelve rooms; more rooms than the hotel has, or than the limit, are refused', async () => {
  const api = await signedInGuest('group');
  const q = await api.createQuote({ ...adama, check_in: '2027-03-01', check_out: '2027-03-03', guests: 24, rooms: 12 });
  assert.equal(q.rooms, 12);
  assert.equal(q.rooms_available, 24);
  assert.ok(q.total_santim >= 12 * 2 * 160000);
  const b = await api.createHold({ quote_id: q.id, guest_name: 'Hanna Tesfaye', idempotency_key: 'group-12-rooms' });
  assert.equal(b.rooms, 12);
  // Twelve are left now.
  await fails(api.createQuote({ ...adama, check_in: '2027-03-01', check_out: '2027-03-03', guests: 26, rooms: 13 }), 'SOLD_OUT');
  await fails(api.createQuote({ ...adama, check_in: '2027-03-01', check_out: '2027-03-03', guests: 101, rooms: 101 }), 'INVALID_STATE');
  await fails(api.createQuote({ ...adama, check_in: '2027-03-01', check_out: '2027-03-03', guests: 11, rooms: 12 }), 'INVALID_STATE');
  await fails(api.createQuote({ ...adama, check_in: '2027-03-01', check_out: '2027-03-03', guests: 25, rooms: 12 }), 'INVALID_STATE'); // two per room
  await fails(api.createQuote({ ...adama, check_in: '2027-03-01', check_out: '2027-03-03', guests: 501, rooms: 100 }), 'INVALID_STATE');
});

test('mock: a stay of months is priced; more than 365 nights is refused', async () => {
  const api = await signedInGuest('longstay');
  const sixty = await api.createQuote({ ...adama, check_in: '2027-03-01', check_out: '2027-04-30', guests: 1, rooms: 1 });
  assert.equal(sixty.nights, 60);
  assert.equal(sixty.night_prices.length, 60);
  assert.equal((await api.createQuote({ ...adama, check_in: '2027-03-01', check_out: '2028-02-29', guests: 1, rooms: 1 })).nights, 365);
  await fails(api.createQuote({ ...adama, check_in: '2027-03-01', check_out: '2028-03-01', guests: 1, rooms: 1 }), 'INVALID_STATE');
});

test('mock: two unpaid holds at most, and releasing one frees its rooms at once', async () => {
  const api = await signedInGuest('holds');
  const stay = { ...adama, check_in: '2027-05-01', check_out: '2027-05-02' };
  const take = async (rooms: number, key: string) => {
    const q = await api.createQuote({ ...stay, guests: rooms, rooms });
    return api.createHold({ quote_id: q.id, guest_name: 'Hanna Tesfaye', idempotency_key: key });
  };
  const first = await take(20, 'holds-first-0001');
  const second = await take(1, 'holds-second-0001');
  await fails(take(1, 'holds-third-0001'), 'HOLD_LIMIT');

  const gone = await api.releaseHold(first.id);
  assert.equal(gone.status, 'EXPIRED');
  assert.equal(gone.released, true);
  assert.equal((await api.releaseHold(first.id)).status, 'EXPIRED'); // asking again is harmless
  assert.equal((await take(20, 'holds-third-0002')).rooms, 20); // the rooms are back, and so is the guest's room for a hold

  const { session } = await api.startPayment({ booking_id: second.id, method: 'chapa' });
  await api.demo!.completePayment(session!.id, 'success');
  await fails(api.releaseHold(second.id), 'INVALID_STATE'); // a paid booking is cancelled, not released
});

test('the hotel app mock: a code, then a password by reset, and Google only for known staff - it never makes an account', async () => {
  const hotel = () => createMockPartnerApi({ latencyMs: 0 });
  const owner = email('owner');

  // Google: the demo's hotel account opens, a stranger's Google account is refused (NOT_STAFF), as on the real server.
  const api = hotel();
  assert.equal((await api.signInWithGoogle(mockGoogleToken(MOCK_HOTEL_GOOGLE_EMAIL))).identity.value, MOCK_HOTEL_GOOGLE_EMAIL);
  await fails(api.signInWithGoogle(mockGoogleToken('stranger@example.com')), 'NOT_STAFF');
  await fails(api.signInWithGoogle('not-a-google-token'), 'INVALID_GOOGLE_TOKEN');

  // A first password is not made by signing up: an address nobody knows is refused, and a reset needs an existing account.
  await fails(api.registerWithPassword(email('nobody'), MOCK_OTP, 'long enough pw'), 'NOT_STAFF');
  await fails(api.resetPassword(email('nobody'), MOCK_OTP, 'long enough pw'), 'NO_ACCOUNT');

  // Staff who already signed in once set a password with Forgot password, then sign in with it.
  await api.requestOtp(owner);
  await api.verifyOtp(owner, MOCK_OTP);
  await fails(api.loginWithPassword(owner, 'long enough pw'), 'INVALID_CREDENTIALS'); // no password yet
  await api.resetPassword(owner, MOCK_OTP, 'long enough pw');
  assert.equal((await api.loginWithPassword(owner, 'long enough pw')).identity.value, owner.value);
  await fails(api.loginWithPassword(owner, 'wrong password!'), 'INVALID_CREDENTIALS');
});

test('the hotel app mock tells the app how long to wait for another code, so its countdown can follow', async () => {
  const api = createMockPartnerApi({ latencyMs: 0 });
  const id = email('slow');
  await api.requestOtp(id);
  await assert.rejects(api.requestOtp(id), (e: unknown) => e instanceof ApiError && e.code === 'TOO_MANY_REQUESTS' && (e.details as { retry_after_seconds: number }).retry_after_seconds >= 29);
});

test('the hotel app mock opens one booking by its id, and says NOT_FOUND for one it does not have', async () => {
  const api = createMockPartnerApi({ latencyMs: 0 });
  const id = email('desk');
  api.setToken((await api.verifyOtp(id, MOCK_OTP)).token);
  const first = (await api.listBookings()).items[0];
  const one = await api.getBooking(first.id);
  assert.equal(one.id, first.id);
  assert.equal(one.reference, first.reference);
  await fails(api.getBooking('00000000-0000-0000-0000-000000000000'), 'NOT_FOUND');
});

test('the hotel app mock gives a statement as a CSV for one hotel and one month, like the server, and refuses a month that has not started', async () => {
  const api = createMockPartnerApi({ latencyMs: 0 });
  api.setToken((await api.verifyOtp(email('books'), MOCK_OTP)).token);
  const csv = await api.getStatementCsv('2026-10', 'demo');
  const rows = csv.split('\r\n');
  assert.equal(rows[0], 'BOOKADDIS statement,Demo hotel,2026-10');
  assert.ok(rows.includes('Opening balance (ETB),0.00'));
  assert.ok(rows.some((r) => r.startsWith('"Closing balance (ETB): positive is owed to you, negative is owed to BOOKADDIS",')), 'the label has a comma, so it is quoted');
  assert.ok(csv.endsWith('\r\n'), 'every row, the last one too, ends with a line break');
  await fails(api.getStatementCsv('2999-01', 'demo'), 'INVALID_REQUEST');
  await fails(api.getStatementCsv('last month', 'demo'), 'INVALID_REQUEST');
});

test('the hotel app mock opens a support request for one of the hotels, and does not know a hotel that is not theirs', async () => {
  const api = createMockPartnerApi({ latencyMs: 0 });
  api.setToken((await api.verifyOtp(email('help'), MOCK_OTP)).token);
  const [mine] = await api.getAlertPreferences();
  const { id } = await api.createSupportTicket({ kind: 'question', subject: 'About the rooms', message: 'How do I close a room?', property_id: mine.property_id });
  assert.equal((await api.getSupportTicket(id)).subject, 'About the rooms');
  await fails(api.createSupportTicket({ kind: 'question', subject: 'Not mine', message: 'Hello', property_id: 'someone-elses-hotel' }), 'NOT_FOUND');
});

test('the hotel app mock signs out the other phones and browsers, and keeps this one', async () => {
  const api = createMockPartnerApi({ latencyMs: 0 });
  const me = email('manager');
  await api.verifyOtp(me, MOCK_OTP); // another phone
  await api.verifyOtp(me, MOCK_OTP); // another browser
  api.setToken((await api.verifyOtp(me, MOCK_OTP)).token); // this one
  assert.deepEqual(await api.logoutOtherDevices(), { revoked: 2 });
  assert.deepEqual(await api.logoutOtherDevices(), { revoked: 0 });
  assert.ok((await api.listBookings()).items.length > 0, 'this session still works');
});

test('the hotel app mock signs what the hotel writes to support as the hotel, as the server does', async () => {
  const api = createMockPartnerApi({ latencyMs: 0 });
  api.setToken((await api.verifyOtp(email('signed'), MOCK_OTP)).token);
  const { id } = await api.createSupportTicket({ kind: 'question', subject: 'About payouts', message: 'When are we paid?' });
  await api.replySupportTicket(id, 'Thank you.');
  const messages = (await api.getSupportTicket(id)).messages ?? [];
  assert.equal(messages.length, 2);
  for (const m of messages) {
    assert.equal(m.role, 'hotel');
    assert.ok(m.author.startsWith('hotel:'));
    assert.equal(m.from_staff, false);
  }
});

test('mock: search filters by neighbourhood and by distance from the city centre, with a count for each', async () => {
  const api = fresh();
  const base = { q: 'Addis', check_in: '2027-01-15', check_out: '2027-01-16', guests: 1 };
  const names = (r: { items: { name: string }[] }) => r.items.map((i) => i.name);

  const all = await api.search(base);
  assert.equal(all.facets.areas.Bole, 1);
  assert.equal(all.facets.areas.Piassa, 1);
  assert.equal(all.facets.center['5'], 3);

  const two = await api.search({ ...base, areas: ['Bole', 'Piassa'] });
  assert.deepEqual(names(two).sort(), ['Bole Garden Guesthouse', 'Piassa Heritage Inn']);

  const near = await api.search({ ...base, max_center_km: 1 });
  assert.deepEqual(names(near), ['Meskel Square Palace Hotel']);
  assert.equal(all.facets.center['1'], near.items.length);
});

test('mock: a guest writes to the hotel only once it has confirmed, and the hotel app can answer', async () => {
  const api = fresh();
  const me = email('chat');
  await api.requestOtp(me);
  api.setToken((await api.verifyOtp(me, MOCK_OTP)).token);
  await api.saveProfile({ full_name: 'Hanna Tesfaye', nationality: 'ET', id_type: 'national_id', id_number: 'AB1234567' });
  const q = await api.createQuote({ ...adama, check_in: '2027-03-01', check_out: '2027-03-02', guests: 1, rooms: 1 });
  const b = await api.createHold({ quote_id: q.id, guest_name: 'Hanna Tesfaye', idempotency_key: 'chat-hold-0001' });
  await fails(api.sendChatMessage(b.id, 'Hello'), 'CHAT_CLOSED');
  assert.deepEqual((await api.getChat(b.id)).messages, []);

  const hotel = createMockPartnerApi({ latencyMs: 0 });
  hotel.setToken((await hotel.verifyOtp(email('owner'), MOCK_OTP)).token);
  const confirmed = (await hotel.listBookings()).items.find((x) => x.status === 'CONFIRMED')!;
  await hotel.sendChatMessage(confirmed.id, 'We are expecting you');
  const chat = await hotel.getChat(confirmed.id);
  assert.equal(chat.can_send, true);
  assert.deepEqual(chat.messages.map((m) => [m.from_hotel, m.body]), [[true, 'We are expecting you']]);
  const waiting = (await hotel.listBookings()).items.find((x) => x.status === 'PAID_AWAITING_HOTEL')!;
  await fails(hotel.sendChatMessage(waiting.id, 'Hello'), 'CHAT_CLOSED');
});

test('mock: review photos wait for a check, three at most, the same one once', async (t) => {
  const api = await signedInGuest('photos');
  const q = await api.createQuote({ ...adama, check_in: '2027-03-01', check_out: '2027-03-02', guests: 1, rooms: 1 });
  const b = await api.createHold({ quote_id: q.id, guest_name: 'Hanna Tesfaye', idempotency_key: 'photo-hold-0001' });
  await fails(api.addReviewPhoto(b.id, 'one'), 'REVIEW_NOT_READY');

  const { session } = await api.startPayment({ booking_id: b.id, method: 'telebirr' });
  await api.demo!.completePayment(session!.id, 'success');
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() + 10 * 60_000 }); // the hotel has answered by now
  await api.submitReview(b.id, { rating: 5, text: 'Lovely' });

  await api.addReviewPhoto(b.id, 'one');
  assert.equal((await api.addReviewPhoto(b.id, 'one')).review!.photos.length, 1);
  await api.addReviewPhoto(b.id, 'two');
  const full = await api.addReviewPhoto(b.id, 'three');
  assert.deepEqual(full.review!.photos.map((p) => [p.status, p.url]), [['pending', null], ['pending', null], ['pending', null]]);
  await fails(api.addReviewPhoto(b.id, 'four'), 'PHOTO_LIMIT');
});

test('mock: price-drop notices are on until the guest switches them off', async () => {
  const api = await signedInGuest('price-switch');
  assert.equal(await api.getPriceAlerts(), true);
  assert.equal(await api.setPriceAlerts(false), false);
  assert.equal(await api.getPriceAlerts(), false);
});
