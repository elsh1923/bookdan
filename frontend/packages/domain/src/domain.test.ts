// Run with: npm test -w @bookdan/domain  (Node built-in runner, no extra deps)
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addDays, nightsBetween, holdRemainingMs } from './dates.ts';
import { isoToEthiopian } from './ethiopianCalendar.ts';
import { convertEtb, etb, formatMoney } from './money.ts';
import { b64urlDecode, b64urlEncode, decodeVoucherPayload, encodeVoucherToken, newIdempotencyKey } from './voucher.ts';
import { ChatSchema, DateChangeQuoteSchema, MyIdentitiesSchema, QuoteSchema, SearchResponseSchema, VoucherSchema } from './schemas.ts';
import { quoteLines } from './pricing.ts';
import { OTP_COOLDOWN_MS, passwordProblem, resendSentAt, resendWaitSeconds, retryAfterSeconds, safeNext } from './auth.ts';
import { DISPLAY_CURRENCIES, DISPLAY_CURRENCY_CODES, formatDisplayAmount, isDisplayCurrency } from './currencies.ts';
import { normalizeEmail } from './identity.ts';
import { isOlderVersion, parseVersion } from './version.ts';
import { mergeSaved } from './saved.ts';
import { CHART_PAGE_DAYS, EARNINGS_ITEMS_CAP, EARNINGS_PAYOUTS_CAP, STATEMENT_MONTHS, csvCell, earningsHasMore, statementFileName, statementMonths, statementToCsv, MAX_BLOCK_NIGHTS, MAX_CHART_DAYS, PartnerBookingSchema, CHECKIN_STATES, DECLINE_REASONS, INBOX_FILTERS, canMarkNoShow, canPageChart, chartChunks, chartPageFrom, minFreeRooms, nightsFromText, isAwaitingAnswer, noShowFromLabel, noShowOpensAtMs, matchesInboxFilter, matchesInboxSearch, needsAttention, sortInbox, statusBadge } from './partner.ts';
import { alertReadiness, isReviewAlert, parseBookingAlert, parseBookingMessage, parseBookingUpdate, parsePriceDrop, parseSupportAnswer } from './alerts.ts';
import { BookingGuestSchema, dialLink, GuestProfileInputSchema, GuestProfileSchema, idLast4, isProfileComplete, maskId, normalizeIdNumber } from './guestIdentity.ts';
import { bookingTabIndicator, hasChat, heldTimeLeftMs, isPaymentInFlight, isStillChanging, pendingChangeLeftMs, shouldResumeOnLaunch } from './booking.ts';
import { formatCountdown, nightRuns, normalizeEthiopianPhone, priceStay, quoteNightPrices, roomCharge } from './pricing.ts';
import { enqueueCheckin, judgeVoucher, settleQueue, verifyVoucherToken } from './offlineCheckin.ts';
import { amenitiesFromParam, rankForHome } from './homeRank.ts';
import { isSensitiveKey, scrubBreadcrumb, scrubCrashEvent, scrubText } from './crashScrub.ts';
import { SEARCH_LIMITS, calendarMonths, canPickDay, clampRooms, mapPinItems, maxBookableRooms, parseMapMessage, pickStay, searchEditParams, searchInitial } from './searchView.ts';
import { nightPriceTotals } from './pricing.ts';
import { ROOM_AMENITY_KEYS, cheapestFitting, roomAmenityKey, roomFits, roomTooSmall, stickyAction } from './propertyView.ts';
import { PLACE_ALIASES, aliasKey, amharicName, matchesTerms, searchTerms } from './placeAliases.ts';
import en from '../../i18n/src/en.ts';
import am from '../../i18n/src/am.ts';

test('Ethiopian new year 2019 starts on 2026-09-11', () => {
  assert.deepEqual(isoToEthiopian('2026-09-11'), { year: 2019, month: 1, day: 1 });
});

test('2026-10-09 is Meskerem 29, 2019', () => {
  assert.deepEqual(isoToEthiopian('2026-10-09'), { year: 2019, month: 1, day: 29 });
});

test('13th month and leap year: 2023-09-11 is Pagume 6, 2015 and 2023-09-12 is new year 2016', () => {
  assert.deepEqual(isoToEthiopian('2023-09-11'), { year: 2015, month: 13, day: 6 });
  assert.deepEqual(isoToEthiopian('2023-09-12'), { year: 2016, month: 1, day: 1 });
});

test('Pagume has 5 days in a normal year', () => {
  assert.deepEqual(isoToEthiopian('2026-09-10'), { year: 2018, month: 13, day: 5 });
});

test('Ethiopian Christmas (Genna) is Tahsas 29 on 2026-01-07', () => {
  assert.deepEqual(isoToEthiopian('2026-01-07'), { year: 2018, month: 4, day: 29 });
});

test('money formats from integer santim', () => {
  assert.equal(formatMoney(etb(1500)), '1,500 ETB');
  assert.equal(formatMoney({ amount_santim: 123456789, currency: 'ETB' }), '1,234,567.89 ETB');
  assert.equal(formatMoney({ amount_santim: 5000, currency: 'USD' }), '$50');
  assert.equal(formatMoney({ amount_santim: 5, currency: 'ETB' }), '0.05 ETB');
});

test('date arithmetic crosses month and year boundaries', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2028-02-28', 1), '2028-02-29');
  assert.equal(nightsBetween('2026-10-09', '2026-10-12'), 3);
});

test('hold countdown ignores the phone clock', () => {
  const left = holdRemainingMs('2026-10-09T10:15:00Z', '2026-10-09T10:00:00Z', 60_000);
  assert.equal(left, 14 * 60_000);
  assert.equal(holdRemainingMs('2026-10-09T10:15:00Z', '2026-10-09T10:00:00Z', 20 * 60_000), 0);
});

test('priceStay adds 15% VAT in whole santim', () => {
  assert.deepEqual(priceStay(250_000, 2), { subtotal_santim: 500_000, vat_santim: 75_000, total_santim: 575_000 });
  assert.equal(priceStay(33_333, 1).vat_santim, 5_000); // 4999.95 rounds to 5000
});

test('formatCountdown pads and never goes negative', () => {
  assert.equal(formatCountdown(14 * 60_000 + 5_000), '14:05');
  assert.equal(formatCountdown(-10), '00:00');
});

test('normalizeEthiopianPhone accepts common local forms', () => {
  for (const v of ['0911223344', '911223344', '+251911223344', '251 91 122 3344']) {
    assert.equal(normalizeEthiopianPhone(v), '+251911223344');
  }
  assert.equal(normalizeEthiopianPhone('0111223344'), null);
  assert.equal(normalizeEthiopianPhone('12345'), null);
});

test('base64url round-trips every length and rejects bad input', () => {
  for (let n = 0; n < 40; n++) {
    const bytes = Uint8Array.from({ length: n }, (_, i) => (i * 37 + 11) & 255);
    assert.deepEqual(b64urlDecode(b64urlEncode(bytes)), bytes);
  }
  assert.equal(b64urlEncode(Uint8Array.from([251, 255, 254])), '-__-'); // url-safe, no padding
  assert.equal(b64urlDecode('a+b'), null); // standard-base64 characters are not allowed
  assert.equal(b64urlDecode('abcde'), null); // impossible length
});

test('voucher token carries the payload and survives a round trip', () => {
  const payload = { v: 1 as const, kid: 'k1', pid: 'p-addis-1', code: 'BD-AB12CD', in: '2026-10-12', out: '2026-10-13', exp: 1789000000 };
  const token = encodeVoucherToken(payload, new Uint8Array(64).fill(7));
  assert.match(token, /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
  assert.deepEqual(decodeVoucherPayload(token), payload);
});

test('malformed or altered voucher tokens do not decode to a payload', () => {
  const payload = { v: 1 as const, kid: 'k1', pid: 'p1', code: 'BD-1', in: '2026-10-12', out: '2026-10-13', exp: 1789000000 };
  const token = encodeVoucherToken(payload, new Uint8Array(64));
  for (const bad of ['', 'abc', 'a.b.c', '.sig', 'payload.', 'not base64!.sig']) assert.equal(decodeVoucherPayload(bad), null, bad);
  // One changed character inside the payload either fails to parse or changes the content,
  // which is why the partner app must check the signature before trusting it.
  const i = 10;
  const flipped = token.slice(0, i) + (token[i] === 'A' ? 'B' : 'A') + token.slice(i + 1);
  assert.notDeepEqual(decodeVoucherPayload(flipped), payload);
});

test('idempotency keys are unique and well formed', () => {
  const keys = new Set(Array.from({ length: 200 }, () => newIdempotencyKey()));
  assert.equal(keys.size, 200);
  for (const k of keys) assert.match(k, /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
});

test('VoucherSchema accepts a real voucher and rejects a bad PIN', () => {
  const base = {
    booking_id: 'b1', reference: 'BD-AB12CD', token: 'a.b', pin: '4821', expires_at: '2026-10-18T20:59:59.000Z',
    property_id: 'p1', property_name: 'Hotel', property_phone: '+251 11 000 0000', address: 'Bole, Addis Ababa',
    lat: 9.01, lng: 38.76, check_in: '2026-10-16', check_out: '2026-10-17', nights: 1, guests: 1, guest_name: 'Hanna',
    balance_due_santim: 0, currency: 'ETB', server_time: '2026-10-15T08:00:00.000Z',
  };
  assert.equal(VoucherSchema.safeParse(base).success, true);
  for (const pin of ['abcd', '123', '12345', '12 4', '']) assert.equal(VoucherSchema.safeParse({ ...base, pin }).success, false, pin);
  assert.equal(VoucherSchema.safeParse({ ...base, balance_due_santim: 12.5 }).success, false); // money is whole santim
});

test('normalizeEmail trims, lower-cases and accepts ordinary addresses', () => {
  assert.equal(normalizeEmail('  Hanna.T@Example.COM '), 'hanna.t@example.com');
  assert.equal(normalizeEmail('visitor+trip@mail.example.co.uk'), 'visitor+trip@mail.example.co.uk');
  assert.equal(normalizeEmail('a@b-c.io'), 'a@b-c.io');
});

test('normalizeEmail rejects things that cannot be an address', () => {
  const bad = ['', 'plain', 'a@b', '@example.com', 'a@@example.com', 'a b@example.com', 'a@example', 'a@.com', 'a@example..com',
    'a@-example.com', 'a@example-.com', 'a@example.c', 'a@example.123', 'a@exa mple.com', `${'x'.repeat(65)}@example.com`, `a@${'d'.repeat(250)}.com`];
  for (const b of bad) assert.equal(normalizeEmail(b), null, JSON.stringify(b));
});

test('a payment that was started but not finished is resumed on the next launch', () => {
  assert.equal(isPaymentInFlight({ status: 'HELD', payment: 'pending' }), true);
  assert.equal(shouldResumeOnLaunch({ status: 'HELD', payment: 'pending' }), true); // app killed mid-payment (M3)
  assert.equal(shouldResumeOnLaunch({ status: 'PAID_AWAITING_HOTEL', payment: 'none' }), true);
});

test('settled or untouched bookings are not resumed', () => {
  for (const status of ['CONFIRMED', 'CHECKED_IN', 'COMPLETED', 'EXPIRED', 'DECLINED_REFUNDED', 'CANCELLED_REFUNDED'] as const) {
    assert.equal(shouldResumeOnLaunch({ status, payment: 'none' }), false, status);
  }
  assert.equal(shouldResumeOnLaunch({ status: 'HELD', payment: 'none' }), false); // never started paying
  assert.equal(shouldResumeOnLaunch({ status: 'HELD', payment: 'failed' }), false); // guest sees the retry on the booking screen
});

test('polling stops once a booking can no longer change by itself', () => {
  assert.equal(isStillChanging({ status: 'HELD', payment: 'none' }), true);
  assert.equal(isStillChanging({ status: 'PAID_AWAITING_HOTEL', payment: 'none' }), true);
  assert.equal(isStillChanging({ status: 'CONFIRMED', payment: 'none' }), false);
  assert.equal(isStillChanging({ status: 'EXPIRED', payment: 'none' }), false);
});

const pb = (over: Record<string, unknown>) => ({
  id: 'b', reference: 'BD-1', status: 'CONFIRMED', guest_name: 'G', room_name: 'R', check_in: '2026-10-20', check_out: '2026-10-21',
  nights: 1, guests: 1, total_santim: 368000, currency: 'ETB', paid_at: null, hotel_deadline_at: null, decline_reason: null,
  server_time: '2026-10-15T08:00:00.000Z',
  guest: { full_name: 'G', contact: '+251911234567', nationality: 'Ethiopian', id_type: 'national_id', id_last4: '9012', id_purged: false },
  ...over,
});

test('inbox puts bookings awaiting an answer first, nearest deadline on top', () => {
  const items = [
    pb({ id: 'later', status: 'CONFIRMED', check_in: '2026-10-25' }),
    pb({ id: 'late-deadline', status: 'PAID_AWAITING_HOTEL', hotel_deadline_at: '2026-10-15T08:14:00.000Z' }),
    pb({ id: 'soon', status: 'CONFIRMED', check_in: '2026-10-16' }),
    pb({ id: 'urgent', status: 'PAID_AWAITING_HOTEL', hotel_deadline_at: '2026-10-15T08:04:00.000Z' }),
  ];
  assert.deepEqual(sortInbox(items).map((x) => x.id), ['urgent', 'late-deadline', 'soon', 'later']);
  assert.equal(items[0].id, 'later'); // the input is not mutated
});

test('only PAID_AWAITING_HOTEL needs an answer', () => {
  assert.equal(isAwaitingAnswer({ status: 'PAID_AWAITING_HOTEL' }), true);
  for (const status of ['CONFIRMED', 'DECLINED_REFUNDED', 'HELD', 'EXPIRED'] as const) assert.equal(isAwaitingAnswer({ status }), false, status);
});

test('PartnerBookingSchema carries the guest profile but never a full ID number, card data, PIN or token', () => {
  const ok = PartnerBookingSchema.safeParse(pb({}));
  assert.equal(ok.success, true);
  if (ok.success) {
    const all = JSON.stringify(Object.keys(ok.data)) + JSON.stringify(Object.keys(ok.data.guest));
    assert.equal(/card|pin|token|id_number/i.test(all), false, all);
    assert.equal(ok.data.guest.id_last4, '9012');
  }
  assert.equal(PartnerBookingSchema.safeParse(pb({ total_santim: 12.5 })).success, false);
  assert.equal(PartnerBookingSchema.safeParse(pb({ status: 'NOPE' })).success, false);
  assert.equal(PartnerBookingSchema.safeParse(pb({ guest: undefined })).success, false); // a booking always shows who the guest is
  assert.deepEqual([...DECLINE_REASONS], ['fully_booked', 'room_unavailable', 'maintenance', 'other']);
});

const phoneOk = { supported: true, permission: 'granted' as const, channel: { importance: 5, hasSound: true }, pushToken: 'fcm-token' };

test('alert checklist: a fully set up phone is ready, but battery is never marked done', () => {
  const r = alertReadiness(phoneOk);
  assert.equal(r.ready, true);
  assert.deepEqual(r.items.map((i) => i.status), ['ok', 'ok', 'ok', 'unknown']);
});

test('alert checklist: each missing piece is reported and blocks readiness', () => {
  assert.equal(alertReadiness({ ...phoneOk, permission: 'denied' }).items[0].status, 'action');
  assert.equal(alertReadiness({ ...phoneOk, permission: 'undetermined' }).ready, false);
  assert.equal(alertReadiness({ ...phoneOk, channel: { importance: 3, hasSound: true } }).items[1].status, 'action'); // not loud enough
  assert.equal(alertReadiness({ ...phoneOk, channel: { importance: 5, hasSound: false } }).items[1].status, 'action'); // silent channel
  assert.equal(alertReadiness({ ...phoneOk, pushToken: null }).items[2].status, 'action');
});

test('alert checklist: an iPhone has no channels, and a browser is never ready', () => {
  assert.equal(alertReadiness({ ...phoneOk, channel: null }).ready, true);
  const web = alertReadiness({ ...phoneOk, supported: false });
  assert.equal(web.ready, false);
  assert.deepEqual(web.items.map((i) => i.status), ['action', 'action', 'action', 'unknown']);
});

test('only a well-formed new-booking push is accepted', () => {
  assert.deepEqual(parseBookingAlert({ type: 'new_booking', booking_id: 'pb_1' }), { type: 'new_booking', booking_id: 'pb_1' });
  for (const bad of [null, undefined, {}, { type: 'new_booking' }, { type: 'new_booking', booking_id: '' }, { type: 'other', booking_id: 'x' }, { type: 'new_booking', booking_id: 5 }, 'text']) {
    assert.equal(parseBookingAlert(bad), null, JSON.stringify(bad));
  }
});

test('a cancellation alert opens the booking like a new request does', () => {
  assert.deepEqual(parseBookingAlert({ type: 'booking_cancelled', booking_id: 'b9' }), { type: 'booking_cancelled', booking_id: 'b9' });
  assert.equal(parseBookingAlert({ type: 'booking_cancelled' }), null);
});

test('every booking message the server sends opens its booking when tapped', () => {
  for (const status of ['confirmed', 'declined', 'no_response', 'hotel_cancelled', 'needs_relocation', 'arrival_reminder', 'review_request']) {
    assert.deepEqual(parseBookingUpdate({ type: 'booking_update', booking_id: 'b1', status }), { type: 'booking_update', booking_id: 'b1', status }, status);
  }
});

test('only a well-formed booking-update push is accepted', () => {
  assert.deepEqual(parseBookingUpdate({ type: 'booking_update', booking_id: 'b1', status: 'confirmed' }), { type: 'booking_update', booking_id: 'b1', status: 'confirmed' });
  for (const bad of [null, {}, { type: 'booking_update', booking_id: 'b1' }, { type: 'booking_update', booking_id: 'b1', status: 'paid' }, { type: 'new_booking', booking_id: 'b1', status: 'confirmed' }, { type: 'booking_update', booking_id: '', status: 'declined' }]) {
    assert.equal(parseBookingUpdate(bad), null, JSON.stringify(bad));
  }
});

test('ID numbers are cleaned up and anything that cannot be an ID is refused', () => {
  assert.equal(normalizeIdNumber(' ab 1234-56 '), 'AB1234-56');
  assert.equal(normalizeIdNumber('1234 5678 9012'), '123456789012');
  assert.equal(normalizeIdNumber('EP/0012345'), 'EP/0012345');
  for (const bad of ['', '123', 'ab', 'has_underscore1', 'bad!char1', 'x'.repeat(26), '١٢٣٤٥٦']) assert.equal(normalizeIdNumber(bad), null, JSON.stringify(bad));
});

test('only the last four characters of an ID are ever shown', () => {
  assert.equal(idLast4('123456789012'), '9012');
  assert.equal(idLast4('AB12'), 'AB12');
  assert.equal(maskId('9012'), '•••• 9012');
  assert.equal(maskId(idLast4('EP/0012345')).includes('0012'), false);
});

test('a guest profile needs a name, a valid ID type and a nationality', () => {
  const ok = { full_name: 'Hanna Tesfaye', id_type: 'national_id', id_number: '123456789012', nationality: 'Ethiopian' };
  assert.equal(GuestProfileInputSchema.safeParse(ok).success, true);
  assert.equal(GuestProfileInputSchema.safeParse({ ...ok, full_name: 'H' }).success, false);
  assert.equal(GuestProfileInputSchema.safeParse({ ...ok, id_type: 'library_card' }).success, false);
  assert.equal(GuestProfileInputSchema.safeParse({ ...ok, nationality: '' }).success, false);
});

test('what the guest app and the hotel receive can never contain a full ID number', () => {
  for (const shape of [GuestProfileSchema.shape, BookingGuestSchema.shape]) {
    assert.deepEqual(Object.keys(shape).filter((k) => k.includes('id_number')), []);
    assert.equal(Object.keys(shape).includes('id_last4'), true);
  }
});

test('booking needs a complete profile', () => {
  const p = { full_name: 'Hanna Tesfaye', id_last4: '9012', nationality: 'Ethiopian' };
  assert.equal(isProfileComplete(p), true);
  assert.equal(isProfileComplete(null), false);
  assert.equal(isProfileComplete(undefined), false);
  assert.equal(isProfileComplete({ ...p, id_last4: '' }), false);
  assert.equal(isProfileComplete({ ...p, nationality: ' ' }), false);
  assert.equal(isProfileComplete({ ...p, full_name: 'H' }), false);
});

test('an ETB price converts to a display currency in cents, rounded half up', () => {
  assert.equal(convertEtb(368000, 150), 2453); // 3,680 ETB at 150 birr per dollar is $24.53
  assert.equal(convertEtb(100, 150), 1); // 0.67 of a cent rounds up to 1
  assert.equal(convertEtb(0, 150), 0);
  assert.equal(formatMoney({ amount_santim: convertEtb(368000, 150), currency: 'USD' }), '$24.53');
  assert.equal(formatMoney({ amount_santim: convertEtb(500000, 165.5), currency: 'EUR' }), '€30.21');
});

// ---- offline check-in: a token signed by the real Go server (ed25519, the same code the guest's voucher comes from)
const GO_PUB = 'yEdgeEsSleTNoyLY0jOiGbgyMEZIcQ75kvj4Qz46-P8';
const GO_TOKEN =
  'eyJ2IjoxLCJraWQiOiJDMnp1SHpFSCIsInBpZCI6ImEwMDAwMDAwLTAwMDAtMDAwMC0wMDAwLTAwMDAwMDAwMDAwMSIsImNvZGUiOiJCRC1BQkMyMzQiLCJpbiI6IjIwMjYtMTEtMTAiLCJvdXQiOiIyMDI2LTExLTEyIiwiZXhwIjoxNzk1MDAwMDAwfQ.ujfsqmEfNu8F_2G_VYQ-7yUb2Tko2aiwSeyVqyGk4no0IreXV-fLCnQz15qzsBB90_9QRB1r9eX0zB4KLy_NCQ';
const HOTEL = 'a0000000-0000-0000-0000-000000000001';
const DURING = Date.UTC(2026, 10, 11, 9, 0, 0); // 11 Nov 2026

test('the partner app verifies a voucher signed by the server, with no internet', () => {
  const p = verifyVoucherToken(GO_TOKEN, GO_PUB);
  assert.equal(p?.code, 'BD-ABC234');
  assert.equal(p?.pid, HOTEL);
  const [forgedBody] = GO_TOKEN.split('.');
  const changed = (forgedBody.startsWith('eyJ2') ? 'eyJ3' : 'eyJ2') + forgedBody.slice(4);
  assert.equal(verifyVoucherToken(`${changed}.${GO_TOKEN.split('.')[1]}`, GO_PUB), null); // the text is not what was signed
  const [payload, sig] = GO_TOKEN.split('.');
  const flipped = sig.slice(0, -2) + (sig.endsWith('AA') ? 'BB' : 'AA');
  assert.equal(verifyVoucherToken(`${payload}.${flipped}`, GO_PUB), null); // a changed signature
  assert.equal(verifyVoucherToken(GO_TOKEN, 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'), null); // someone else's key
  for (const junk of ['', 'garbage', 'a.b', `${payload}.`, '.', `${payload}.${sig}.extra`]) assert.equal(verifyVoucherToken(junk, GO_PUB), null);
});

test('a scanned voucher is accepted offline only for this hotel, inside the stay and before it expires', () => {
  const ok = judgeVoucher(GO_TOKEN, GO_PUB, [HOTEL], DURING, '2026-11-11');
  assert.equal(ok.ok, true);
  assert.deepEqual(judgeVoucher(GO_TOKEN, GO_PUB, ['another-hotel'], DURING, '2026-11-11'), { ok: false, reason: 'wrong_hotel' });
  assert.deepEqual(judgeVoucher(GO_TOKEN, GO_PUB, [HOTEL], DURING, '2026-11-09'), { ok: false, reason: 'too_early' });
  assert.equal(judgeVoucher(GO_TOKEN, GO_PUB, [HOTEL], DURING, '2026-11-10').ok, true); // the check-in day
  assert.equal(judgeVoucher(GO_TOKEN, GO_PUB, [HOTEL], DURING, '2026-11-12').ok, true); // the check-out day (a late arrival)
  assert.deepEqual(judgeVoucher(GO_TOKEN, GO_PUB, [HOTEL], DURING, '2026-11-13'), { ok: false, reason: 'ended' });
  assert.deepEqual(judgeVoucher(GO_TOKEN, GO_PUB, [HOTEL], 1795000001 * 1000, '2026-11-11'), { ok: false, reason: 'expired' });
  assert.deepEqual(judgeVoucher('nonsense', GO_PUB, [HOTEL], DURING, '2026-11-11'), { ok: false, reason: 'invalid' });
});

test('the offline queue never holds a booking twice and keeps what the server did not answer', () => {
  const a = { token: 't1', reference: 'BD-AAAAAA', at: '2026-11-11T09:00:00Z' };
  const b = { token: 't2', reference: 'BD-BBBBBB', at: '2026-11-11T09:05:00Z' };
  const c = { token: 't3', reference: 'BD-CCCCCC', at: '2026-11-11T09:10:00Z' };
  let q = enqueueCheckin([], a);
  q = enqueueCheckin(q, a); // scanned twice
  q = enqueueCheckin(enqueueCheckin(q, b), c);
  assert.deepEqual(q.map((x) => x.reference), ['BD-AAAAAA', 'BD-BBBBBB', 'BD-CCCCCC']);
  // Sent a, b and c; the server settled a, refused b (cancelled) and did not answer c.
  const out = settleQueue(q, q, ['checked_in', 'cancelled']);
  assert.deepEqual(out.queue.map((x) => x.reference), ['BD-CCCCCC']);
  assert.deepEqual(out.problems, [{ reference: 'BD-BBBBBB', result: 'cancelled', at: '2026-11-11T09:05:00Z' }]);
  // Something queued after the send is not lost.
  const later = enqueueCheckin(q, { token: 't4', reference: 'BD-DDDDDD', at: '2026-11-11T09:20:00Z' });
  assert.deepEqual(settleQueue(later, q, ['already', 'already', 'already']).queue.map((x) => x.reference), ['BD-DDDDDD']);
});

test('only a well-formed support-answer push opens a conversation', () => {
  assert.deepEqual(parseSupportAnswer({ type: 'support_answer', ticket_id: 't1' }), { type: 'support_answer', ticket_id: 't1' });
  for (const bad of [null, {}, { type: 'support_answer' }, { type: 'support_answer', ticket_id: '' }, { type: 'booking_update', ticket_id: 't1' }, { type: 'support_answer', ticket_id: 7 }]) {
    assert.equal(parseSupportAnswer(bad), null, JSON.stringify(bad));
  }
});

test('a change of dates that waits for its payment keeps the booking screen polling, and the quote is understood', () => {
  const base = { status: 'CONFIRMED' as const };
  assert.equal(isStillChanging({ ...base }), false);
  assert.equal(isStillChanging({ ...base, pending_date_change: { check_in: '2026-12-01' } }), true);
  const quote = DateChangeQuoteSchema.parse({
    kind: 'pay', check_in: '2026-12-01', check_out: '2026-12-04', nights: 3, currency: 'ETB',
    old_total_santim: 736000, new_total_santim: 1104000, difference_santim: 368000, pay_now_santim: 368000, refund_now_santim: 0,
  });
  assert.equal(quote.pay_now_santim, 368000);
  assert.equal(quote.difference_at_hotel, false);
  assert.equal(DateChangeQuoteSchema.safeParse({ ...quote, kind: 'free' }).success, false);
});

test('display currencies: a list of thirty, the popular nine first, and amounts written the way people expect', () => {
  assert.equal(DISPLAY_CURRENCY_CODES.length, 30);
  assert.equal(new Set(DISPLAY_CURRENCY_CODES).size, 30);
  assert.deepEqual(DISPLAY_CURRENCIES.filter((c) => c.popular).map((c) => c.code), ['AED', 'SAR', 'QAR', 'KWD', 'OMR', 'BHD', 'USD', 'GBP', 'EUR']);
  for (const c of DISPLAY_CURRENCIES) assert.ok(c.name.length > 3 && c.symbol.length > 0, c.code);
  assert.equal(isDisplayCurrency('USD'), true);
  assert.equal(isDisplayCurrency('ETB'), false);
  assert.equal(isDisplayCurrency('XYZ'), false);
  assert.equal(formatDisplayAmount(1250, 'USD'), '$12.50');
  assert.equal(formatDisplayAmount(8000, 'EUR'), '€80');
  assert.equal(formatDisplayAmount(123456, 'GBP'), '£1,234.56');
  assert.equal(formatDisplayAmount(124000, 'JPY'), 'JPY 1,240'); // written without a fraction
  assert.equal(formatDisplayAmount(5, 'AED'), 'AED 0.05');
  assert.equal(formatDisplayAmount(-1250, 'USD'), '-$12.50');
});

test('an app older than the minimum version must update, anything unclear never locks anyone out', () => {
  assert.deepEqual(parseVersion('1.4.2'), [1, 4, 2]);
  assert.deepEqual(parseVersion('v1.4'), [1, 4, 0]);
  assert.deepEqual(parseVersion('2.0.0-beta.1'), [2, 0, 0]);
  assert.equal(parseVersion(''), null);
  assert.equal(parseVersion('1.2.3.4'), null);
  assert.equal(parseVersion('banana'), null);
  assert.equal(isOlderVersion('0.2.0', '1.0.0'), true);
  assert.equal(isOlderVersion('1.1.9', '1.2.0'), true);
  assert.equal(isOlderVersion('1.2.0', '1.2.0'), false);
  assert.equal(isOlderVersion('1.10.0', '1.9.0'), false); // numbers, not text
  assert.equal(isOlderVersion('0.2.0', ''), false); // no minimum
  assert.equal(isOlderVersion('', '1.0.0'), false); // a build that does not know its version
  assert.equal(isOlderVersion('x', '1.0.0'), false);
  assert.equal(isOlderVersion('1.0.0', 'x'), false);
});

test('every booking alert the server sends opens its booking, and a review alert opens the reviews', () => {
  for (const type of ['new_booking', 'booking_cancelled', 'booking_dates_changed', 'booking_dispute']) {
    assert.deepEqual(parseBookingAlert({ type, booking_id: 'b-1' }), { type, booking_id: 'b-1' });
  }
  assert.equal(parseBookingAlert({ type: 'new_review', booking_id: 'b-1' }), null);
  assert.equal(parseBookingAlert({ type: 'new_booking' }), null);
  assert.equal(isReviewAlert({ type: 'new_review', booking_id: 'b-1' }), true);
  assert.equal(isReviewAlert({ type: 'new_booking' }), false);
  assert.equal(isReviewAlert(null), false);
});

test('a saved-hotels sync that changes nothing keeps the same lists, so it is not sent again', () => {
  const local = { saved: ['a', 'b'], savedRemoved: [] as string[] };
  const same = mergeSaved(local, ['a', 'b'], { add: ['a', 'b'], remove: [] });
  assert.equal(same.saved, local.saved);
  assert.equal(same.savedRemoved, local.savedRemoved);
  assert.equal(same.unsent, false);
  // The server's list wins once (another phone saved 'c'), and the next answer changes nothing.
  const first = mergeSaved(local, ['c', 'a', 'b'], { add: ['a', 'b'], remove: [] });
  assert.deepEqual(first.saved, ['c', 'a', 'b']);
  assert.equal(mergeSaved(first, ['c', 'a', 'b'], { add: first.saved, remove: [] }).saved, first.saved);
});

test('a hotel saved or removed while a sync was on its way is kept and still to be sent', () => {
  const added = mergeSaved({ saved: ['new', 'a'], savedRemoved: [] }, ['a'], { add: ['a'], remove: [] });
  assert.deepEqual(added.saved, ['new', 'a']);
  assert.equal(added.unsent, true);
  const removed = mergeSaved({ saved: [], savedRemoved: ['a'] }, ['a'], { add: ['a'], remove: [] });
  assert.deepEqual(removed.saved, []);
  assert.deepEqual(removed.savedRemoved, ['a']);
  assert.equal(removed.unsent, true);
  // Once the server has been told, the removal is forgotten.
  const told = mergeSaved(removed, [], { add: [], remove: ['a'] });
  assert.deepEqual(told.savedRemoved, []);
  assert.equal(told.unsent, false);
});

test('the hotel app understands every check-in state the server sends', () => {
  for (const state of ['ready', 'checked_in', 'too_early', 'ended', 'cancelled', 'waiting', 'disputed', 'not_ready']) {
    assert.ok((CHECKIN_STATES as readonly string[]).includes(state), state);
  }
});

test('nights that cost different amounts add up exactly to the room charge, and group into runs', () => {
  const nights = [
    { night: '2027-02-03', price_santim: 200_000 },
    { night: '2027-02-04', price_santim: 200_000 },
    { night: '2027-02-05', price_santim: 260_000 },
    { night: '2027-02-06', price_santim: 350_000 },
    { night: '2027-02-07', price_santim: 410_000 },
  ];
  const q = { nightly_santim: 200_000, nights: 5, rooms: 2, night_prices: nights };
  assert.deepEqual(quoteNightPrices(q), [200_000, 200_000, 260_000, 350_000, 410_000]);
  assert.equal(roomCharge(q), 2_840_000);
  const runs = nightRuns(nights);
  assert.deepEqual(runs.map((r) => [r.from, r.to, r.nights, r.price_santim]), [
    ['2027-02-03', '2027-02-04', 2, 200_000],
    ['2027-02-05', '2027-02-05', 1, 260_000],
    ['2027-02-06', '2027-02-06', 1, 350_000],
    ['2027-02-07', '2027-02-07', 1, 410_000],
  ]);
  // The run lines times the rooms are the room charge, to the santim.
  assert.equal(runs.reduce((s, r) => s + r.price_santim * r.nights * q.rooms, 0), roomCharge(q));
  // An older answer without night prices: every night costs nightly_santim.
  assert.equal(roomCharge({ nightly_santim: 250_000, nights: 3, rooms: 1 }), 750_000);
  assert.equal(roomCharge({ nightly_santim: 250_000, nights: 3, rooms: 1, night_prices: [] }), 750_000);
});

test('a quote with per-night prices parses, and an older one gets empty defaults', () => {
  const base = {
    id: 'q1', property_id: 'p', property_name: 'P', room_type_id: 'r', room_name: 'R', check_in: '2027-02-03', check_out: '2027-02-05', nights: 2, guests: 2,
    nightly_santim: 200_000, subtotal_santim: 460_000, vat_santim: 69_000, total_santim: 529_000, currency: 'ETB', pay_at_hotel: false, server_time: '2027-01-01T00:00:00Z',
  };
  const old = QuoteSchema.parse(base);
  assert.deepEqual(old.night_prices, []);
  assert.equal(old.rates_vary, false);
  const now = QuoteSchema.parse({ ...base, rates_vary: true, night_prices: [{ night: '2027-02-03', price_santim: 200_000, source: 'base' }, { night: '2027-02-04', price_santim: 260_000, source: 'weekend' }] });
  assert.equal(roomCharge(now), now.subtotal_santim);
  assert.equal(now.night_prices[1].source, 'weekend');
});

test('Home ranks open, verified, well-rated, quick-replying hotels first and shuffles only true peers', () => {
  const h = (id: string, o: Partial<{ available: boolean; badge: 'verified' | 'none'; rating: number | null; review_count: number; reply_minutes: number | null }> = {}) =>
    ({ id, available: true, badge: 'verified' as const, rating: 4.5, review_count: 10, reply_minutes: 10, ...o });
  const items = [
    h('soldout', { available: false, rating: 5 }),
    h('unverified', { badge: 'none', rating: 5 }),
    h('norating', { rating: null }),
    h('lower', { rating: 4.2 }),
    h('fewer', { rating: 4.52, review_count: 3 }),
    h('noreply', { reply_minutes: null }),
    h('slow', { reply_minutes: 60 }),
    h('peerA'), h('peerB'), h('peerC'),
  ];
  for (const seed of [0.1, 0.5, 0.9]) {
    const order = rankForHome(items, seed).map((x) => x.id);
    assert.deepEqual(order.slice(0, 3).sort(), ['peerA', 'peerB', 'peerC']);
    assert.deepEqual(order.slice(3), ['slow', 'noreply', 'fewer', 'lower', 'norating', 'unverified', 'soldout']);
  }
  // The same seed gives the same order; the peers are not always in one fixed order across seeds.
  assert.deepEqual(rankForHome(items, 0.3), rankForHome([...items].reverse(), 0.3));
  const peerOrders = new Set(Array.from({ length: 20 }, (_, i) => rankForHome(items, i / 20).slice(0, 3).map((x) => x.id).join()));
  assert.ok(peerOrders.size > 1);
});

test('amenity links keep only known amenities, once each', () => {
  assert.deepEqual(amenitiesFromParam('pay_at_hotel'), ['pay_at_hotel']);
  assert.deepEqual(amenitiesFromParam('wifi, pay_at_hotel,bogus,wifi'), ['wifi', 'pay_at_hotel']);
  assert.deepEqual(amenitiesFromParam(['pool', 'nope']), ['pool']);
  assert.deepEqual(amenitiesFromParam(undefined), []);
});

test('crash reports never carry tokens, codes, phones, emails or ID numbers', () => {
  const event = {
    event_id: 'abc123',
    debug_meta: { images: [{ debug_id: '123e4567-e89b-12d3-a456-426614174000' }] },
    message: 'Sign-in failed for abebe@example.com on +251 911 234 567 with code 123456',
    user: { id: 'u-1', email: 'abebe@example.com', phone: '0911234567', ip_address: '10.0.0.1', username: 'Abebe' },
    request: {
      url: 'https://bookdan.onrender.com/v1/auth/verify?phone=0911234567&code=123456&lang=am',
      headers: { Authorization: 'Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.sig', 'Content-Type': 'application/json', Cookie: 'sid=1' },
      data: { phone: '0911234567', code: '123456' },
      cookies: { sid: '1' },
    },
    breadcrumbs: [{ category: 'console', message: 'refresh_token=r-secret otp: 4321' }],
    extra: { refreshToken: 'r-secret', guest: { national_id: '1234567890123456', id_last4: '3456', idType: 'fayda', nights: 3 } },
    exception: { values: [{ type: 'Error', value: 'POST /v1/me/identity {"id_number":"FAN 1234 5678 9012 3456"} failed' }] },
  };
  const out = scrubCrashEvent(event);
  const text = JSON.stringify(out);
  for (const leak of ['abebe@example.com', '911 234 567', '0911234567', '123456', '4321', 'eyJ', 'r-secret', '1234567890123456', '"3456"', 'sid=1', '10.0.0.1', 'Abebe"']) {
    assert.ok(!text.includes(leak), `leaked ${leak}: ${text}`);
  }
  assert.deepEqual(out.user, { id: 'u-1' });
  assert.equal(out.request?.data, undefined);
  assert.equal(out.request?.cookies, undefined);
  assert.equal(out.request?.headers['Content-Type'], 'application/json');
  assert.match(out.request?.url ?? '', /lang=am$/);
  assert.equal(out.extra.guest.nights, 3);
  assert.equal(out.extra.guest.idType, 'fayda');
  assert.equal(out.debug_meta.images[0].debug_id, '123e4567-e89b-12d3-a456-426614174000');
  assert.equal(out.event_id, 'abc123');
  // The spaced-out ID number in the exception text is gone too.
  assert.ok(!/\d{4} \d{4} \d{4} \d{4}/.test(out.exception.values[0].value), out.exception.values[0].value);
});

test('crash breadcrumbs drop bodies and scrub URLs and messages', () => {
  const crumb = scrubBreadcrumb({ category: 'fetch', message: 'Signed in as tigist@example.et', data: { url: '/v1/auth/otp?email=tigist@example.et', method: 'POST', status_code: 200, request_body: '{"code":"999999"}' } });
  assert.equal(crumb.message, 'Signed in as [Filtered]');
  assert.equal(crumb.data?.request_body, undefined);
  assert.equal(crumb.data?.status_code, 200);
  assert.ok(!String(crumb.data?.url).includes('tigist'));
  assert.ok(isSensitiveKey('X-Refresh-Token') && isSensitiveKey('guestPhone') && isSensitiveKey('id_number') && !isSensitiveKey('nights'));
  assert.equal(scrubText('Total 2200 ETB for 3 nights'), 'Total 2200 ETB for 3 nights');
});

test('booking tab indicator highlights active stays and live hold countdowns', () => {
  const row = (status: Parameters<typeof bookingTabIndicator>[0][number]['status'], hold_expires_at: string | null = null) => ({
    status,
    hold_expires_at,
    server_time: '2026-10-09T10:00:00Z',
  });
  assert.equal(bookingTabIndicator([]), 'none');
  assert.equal(bookingTabIndicator([row('COMPLETED'), row('CANCELLED_REFUNDED'), row('EXPIRED')]), 'none');
  assert.equal(bookingTabIndicator([row('CONFIRMED')]), 'active');
  assert.equal(bookingTabIndicator([row('PAID_AWAITING_HOTEL')]), 'active');
  assert.equal(bookingTabIndicator([row('CHECKED_IN')]), 'active');
  assert.equal(bookingTabIndicator([row('NEEDS_RELOCATION')]), 'active');
  // Expired hold falls back to active rather than pulsing hold
  assert.equal(bookingTabIndicator([row('HELD', '2026-10-09T10:15:00Z')], 20 * 60_000), 'active');
  // Live hold countdown wins over other active bookings
  assert.equal(bookingTabIndicator([row('CONFIRMED'), row('HELD', '2026-10-09T10:15:00Z')], 60_000), 'held');
});

// ---- Search results: map pins and the map page's messages

test('only hotels with a position, a free room and a real price get a map pin', () => {
  const it = (id: string, o: Partial<{ lat: number; lng: number; available: boolean; from_price_santim: number }>) =>
    ({ id, lat: 9.01, lng: 38.76, available: true, from_price_santim: 150000, ...o });
  const pins = mapPinItems([
    it('ok', {}),
    it('sold-out', { available: false }),
    it('no-price', { from_price_santim: 0 }),
    it('no-lat', { lat: 0 }),
    it('no-lng', { lng: 0 }),
  ]);
  assert.deepEqual(pins.map((p) => p.id), ['ok']);
});

test('the map page messages: a tapped pin, ready, and an error that says whether the phone is offline', () => {
  assert.deepEqual(parseMapMessage(JSON.stringify({ id: 'p-1' })), { kind: 'pick', id: 'p-1' });
  assert.deepEqual(parseMapMessage(JSON.stringify({ type: 'ready' })), { kind: 'ready' });
  assert.deepEqual(parseMapMessage(JSON.stringify({ type: 'error', online: false })), { kind: 'error', offline: true });
  assert.deepEqual(parseMapMessage(JSON.stringify({ type: 'error', online: true })), { kind: 'error', offline: false });
  assert.deepEqual(parseMapMessage(JSON.stringify({ type: 'error' })), { kind: 'error', offline: false });
  // Anything else (another frame's message, a malformed string, an empty id) is ignored.
  for (const raw of ['not json', '42', 'null', JSON.stringify({ id: '' }), JSON.stringify({ id: 7 }), JSON.stringify({ type: 'zoom' }), undefined]) {
    assert.equal(parseMapMessage(raw), null, String(raw));
  }
});

// ---- Editing a search: from Results back to the Search screen

test('editing a search keeps every part of it, and derives adults from older links that only carry guests', () => {
  assert.deepEqual(searchEditParams({ q: 'Bole', in: '2026-12-21', out: '2026-12-23', guests: '5', adults: '3', children: '2', rooms: '2' }),
    { q: 'Bole', in: '2026-12-21', out: '2026-12-23', guests: '5', adults: '3', children: '2', rooms: '2' });
  // Older link: guests = adults + children.
  assert.deepEqual(searchEditParams({ q: 'Bole', guests: '4', children: '1' }), { q: 'Bole', in: '', out: '', guests: '4', adults: '3', children: '1', rooms: '1' });
  // Nothing at all: two adults, one room.
  assert.deepEqual(searchEditParams({}), { q: '', in: '', out: '', guests: '2', adults: '2', children: '0', rooms: '1' });
  // At least one adult per room, whatever the link says.
  assert.equal(searchEditParams({ guests: '2', children: '2', rooms: '3' }).adults, '3');
  // Junk numbers fall back.
  assert.deepEqual(searchEditParams({ adults: 'x', children: '-1', rooms: '0' }), { q: '', in: '', out: '', guests: '2', adults: '2', children: '0', rooms: '1' });
});

test('the Search screen starts from route params, but a bad or old link cannot set impossible values', () => {
  const today = '2026-12-11';
  assert.deepEqual(searchInitial({}, today), { q: '', checkIn: today, checkOut: '2026-12-12', adults: 2, children: 0, rooms: 1 });
  assert.deepEqual(searchInitial({ q: 'Bole', in: '2026-12-21', out: '2026-12-23', adults: '3', children: '1', rooms: '2' }, today),
    { q: 'Bole', checkIn: '2026-12-21', checkOut: '2026-12-23', adults: 3, children: 1, rooms: 2 });
  // A past check-in becomes today; its check-out, now before or at the check-in, becomes one night later.
  assert.deepEqual(searchInitial({ in: '2026-12-01', out: '2026-12-03' }, today), { q: '', checkIn: today, checkOut: '2026-12-12', adults: 2, children: 0, rooms: 1 });
  // A check-out before the check-in, a stay over 365 nights, or a date that does not exist: one night.
  assert.equal(searchInitial({ in: '2026-12-21', out: '2026-12-20' }, today).checkOut, '2026-12-22');
  assert.equal(searchInitial({ in: '2026-12-21', out: '2027-12-22' }, today).checkOut, '2026-12-22'); // 366 nights
  assert.equal(searchInitial({ in: '2026-12-21', out: '2026-12-21' }, today).checkOut, '2026-12-22');
  assert.equal(searchInitial({ in: '2026-02-30', out: '2026-03-02' }, today).checkIn, today);
  // Several months are fine, up to exactly 365 nights.
  assert.equal(searchInitial({ in: '2026-12-21', out: '2027-03-21' }, today).checkOut, '2027-03-21'); // 90 nights
  assert.equal(searchInitial({ in: '2026-12-21', out: '2027-12-21' }, today).checkOut, '2027-12-21'); // 365 nights
  // A group: 25 rooms and 50 guests are kept as they are.
  assert.deepEqual(searchInitial({ rooms: '25', guests: '50' }, today), { q: '', checkIn: today, checkOut: '2026-12-12', adults: 50, children: 0, rooms: 25 });
  assert.deepEqual(SEARCH_LIMITS, { maxNights: 365, maxAdvanceDays: 365, maxRooms: 100, maxAdults: 200, maxChildren: 100, maxGuests: 500 });
  // Counts the counters could never reach are capped, rooms first (then at least one adult per room): 600 guests with 450 children
  // is 150 adults; the children are capped at 100.
  assert.deepEqual(searchInitial({ rooms: '150', guests: '600', children: '450' }, today),
    { q: '', checkIn: today, checkOut: '2026-12-12', adults: 150, children: SEARCH_LIMITS.maxChildren, rooms: SEARCH_LIMITS.maxRooms });
  // A link with 150 rooms and 2 guests: 100 rooms, so 100 adults (one per room).
  assert.deepEqual(searchInitial({ rooms: '150', guests: '2' }, today),
    { q: '', checkIn: today, checkOut: '2026-12-12', adults: SEARCH_LIMITS.maxRooms, children: 0, rooms: SEARCH_LIMITS.maxRooms });
  assert.equal(searchInitial({ adults: '999' }, today).adults, SEARCH_LIMITS.maxAdults);
});

// ---- Property page: which rooms fit, the sticky footer, room features

const roomOf = (id: string, capacity: number, rooms_left: number, price_santim: number, options = 1) =>
  ({ id, capacity, rooms_left, price_santim, options: Array.from({ length: options }, (_, i) => ({ id: id + i })) as any[] });

test('a room fits when enough rooms are free and they sleep the whole party', () => {
  const twin = roomOf('twin', 2, 3, 200000);
  assert.equal(roomFits(twin, 1, 2), true);
  assert.equal(roomFits(twin, 1, 3), false); // too small
  assert.equal(roomFits(twin, 2, 3), true); // two rooms sleep four
  assert.equal(roomFits(twin, 4, 4), false); // only three free
  assert.equal(roomTooSmall(twin, 1, 3), true);
  assert.equal(roomTooSmall(twin, 2, 3), false);
  assert.equal(roomTooSmall(roomOf('sold', 2, 0, 1), 1, 2), false, 'sold out is not "too small"');
});

test('the sticky footer shows the cheapest room that fits, not the cheapest room', () => {
  const rooms = [roomOf('single', 1, 4, 100000), roomOf('twin', 2, 3, 200000), roomOf('family', 4, 1, 350000), roomOf('suite', 2, 1, 180000)];
  assert.equal(cheapestFitting(rooms, 1, 1)?.id, 'single');
  assert.equal(cheapestFitting(rooms, 1, 2)?.id, 'suite');
  assert.equal(cheapestFitting(rooms, 1, 3)?.id, 'family');
  assert.equal(cheapestFitting(rooms, 1, 5), null);
  assert.equal(cheapestFitting(rooms, 2, 4)?.id, 'twin'); // two twins; only one suite and one family room are free
  assert.equal(cheapestFitting([], 1, 1), null);
});

test('the sticky button goes to checkout only when there is nothing to choose', () => {
  // One room type, one way to book it: straight to checkout.
  assert.deepEqual(stickyAction([roomOf('twin', 2, 3, 1)], 1, 2), { kind: 'checkout', roomId: 'twin' });
  // One room type but breakfast or non-refundable options: scroll to its card.
  assert.deepEqual(stickyAction([roomOf('twin', 2, 3, 1, 3)], 1, 2), { kind: 'scroll', roomId: 'twin' });
  // Several types, only one fits the party: scroll to that one.
  assert.deepEqual(stickyAction([roomOf('single', 1, 4, 1), roomOf('family', 4, 1, 1)], 1, 3), { kind: 'scroll', roomId: 'family' });
  // Several fit: scroll to the rooms section.
  assert.deepEqual(stickyAction([roomOf('single', 1, 4, 1), roomOf('twin', 2, 3, 1)], 1, 1), { kind: 'scroll', roomId: null });
  // None fits: disabled.
  assert.deepEqual(stickyAction([roomOf('single', 1, 4, 1)], 1, 2), { kind: 'none' });
  assert.deepEqual(stickyAction([], 1, 2), { kind: 'none' });
});

test('room features hotels type are recognised however they are written, and unknown ones are left as typed', () => {
  assert.equal(roomAmenityKey('Free Wi-Fi'), 'wifi');
  assert.equal(roomAmenityKey('  flat-screen   TV '), 'tv');
  assert.equal(roomAmenityKey('A/C'), 'ac');
  assert.equal(roomAmenityKey('En-suite bathroom'), 'private_bathroom');
  assert.equal(roomAmenityKey('Tea & coffee'), 'kettle');
  assert.equal(roomAmenityKey('Jacuzzi'), null);
  assert.equal(roomAmenityKey(''), null);
});

test('every room feature key has an English and an Amharic label', () => {
  const enLabels = en.room_amenity as Record<string, string>;
  const amLabels = am.room_amenity as Record<string, string>;
  for (const k of ROOM_AMENITY_KEYS) {
    assert.ok(enLabels[k], 'en room_amenity.' + k);
    assert.ok(amLabels[k], 'am room_amenity.' + k);
  }
});

// ---- Search in Amharic or English (the demo mirrors the server's alias table)

test('a city or area typed in Amharic or another spelling also searches its other spellings', () => {
  const cases: [string, string][] = [
    ['አዲስ አበባ', 'addis ababa'], ['ቦሌ', 'bole'], ['ፒያሳ', 'piassa'], ['ካዛንቺስ', 'kazanchis'], ['ሀዋሳ', 'hawassa'],
    ['ባህር ዳር', 'bahir dar'], ['አዳማ', 'adama'], ['ጎንደር', 'gondar'], ['ቢሾፍቱ', 'bishoftu'], ['መቀሌ', 'mekelle'],
    ['awassa', 'hawassa'], ['piazza', 'piassa'], ['mekele', 'mekelle'], ['bole', 'ቦሌ'], ['addis', 'አዲስ አበባ'],
  ];
  for (const [typed, alsoSearches] of cases) {
    const terms = searchTerms(typed.toLowerCase());
    assert.equal(terms[0], typed.toLowerCase(), 'the words come first');
    assert.ok(terms.includes(alsoSearches), typed + ' → ' + alsoSearches);
    assert.equal(new Set(terms).size, terms.length, 'no repeats');
  }
  // A single letter or nothing adds no aliases; a word no place contains adds none.
  assert.deepEqual(searchTerms('b'), ['b']);
  assert.deepEqual(searchTerms(''), ['']);
  assert.deepEqual(searchTerms('meskel'), ['meskel']);
  // A partial Amharic word finds the place, as the guest types.
  assert.ok(searchTerms('አዲስ').includes('addis ababa'));
  assert.equal(matchesTerms('Addis Ababa', searchTerms('አዲስ')), true);
  assert.equal(matchesTerms('Gondar', searchTerms('መቀሌ')), false);
});

test('each place is one suggestion whatever spelling it is listed under, and English names get their Amharic spelling', () => {
  assert.equal(aliasKey('ፒያሳ'), aliasKey('Piassa'));
  assert.equal(aliasKey('Piazza'), aliasKey(' piassa '));
  assert.notEqual(aliasKey('Bole'), aliasKey('Piassa'));
  assert.equal(aliasKey('Meskel Square'), 'meskel square'); // not in the table: itself
  assert.equal(amharicName('Bahir Dar'), 'ባህር ዳር');
  assert.equal(amharicName('Awassa'), 'ሀዋሳ');
  assert.equal(amharicName('Meskel Square'), '');
});

test('the alias table: every place has an Amharic spelling and no spelling belongs to two places', () => {
  const seen = new Map<string, string>();
  for (const group of PLACE_ALIASES) {
    assert.ok(amharicName(group[0]), group[0] + ' has an Amharic spelling');
    for (const a of group) {
      const k = a.toLowerCase();
      assert.ok(!seen.has(k), a + ' is in ' + seen.get(k) + ' and ' + group[0]);
      seen.set(k, group[0]);
    }
  }
});

test('passwords: 8 to 72 characters in UTF-8 (Amharic letters count three), not only spaces — as the server checks', () => {
  assert.equal(passwordProblem('a good one'), null);
  assert.equal(passwordProblem('short12'), 'too_short');
  assert.equal(passwordProblem('        '), 'blank');
  assert.equal(passwordProblem(''), 'blank');
  assert.equal(passwordProblem('a'.repeat(72)), null);
  assert.equal(passwordProblem('a'.repeat(73)), 'too_long');
  assert.equal(passwordProblem('ሀ'.repeat(24)), null); // 72 bytes
  assert.equal(passwordProblem('ሀ'.repeat(25)), 'too_long'); // 75 bytes
  assert.equal(passwordProblem('ሰላም'.repeat(3)), null); // 9 letters, 27 bytes
  assert.equal(passwordProblem('ሰላምሰላም'), 'too_short'); // 6 letters, though 18 bytes
});

test('a countdown started from the wait the server names ends exactly when the server allows another code', () => {
  const now = 1_000_000;
  // The server says 12 more seconds: the code counts as sent 18 s ago, so the screen counts down from 12 and reaches 0 together with it.
  const sentAt = resendSentAt(12, now);
  assert.equal(sentAt, now - 18_000);
  assert.equal(resendWaitSeconds(sentAt, now), 12);
  assert.equal(resendWaitSeconds(sentAt, now + 5_000), 7);
  assert.equal(resendWaitSeconds(sentAt, now + 12_000), 0);
  // A full wait is the normal 30-second countdown.
  assert.equal(resendWaitSeconds(resendSentAt(30, now), now), 30);
});

test('the resend countdown: 30 seconds after a code, whole seconds, never negative', () => {
  assert.equal(OTP_COOLDOWN_MS, 30_000);
  assert.equal(resendWaitSeconds(null, 1_000), 0);
  assert.equal(resendWaitSeconds(0, 0), 30);
  assert.equal(resendWaitSeconds(0, 1), 30); // 29.999 s shows as 30
  assert.equal(resendWaitSeconds(0, 2_500), 28);
  assert.equal(resendWaitSeconds(0, 30_000), 0);
  assert.equal(resendWaitSeconds(0, 90_000), 0);
  assert.equal(resendWaitSeconds(0, 10_000, 45_000), 35);
  // The server's own figure, when it sends one.
  assert.equal(retryAfterSeconds({ retry_after_seconds: 28 }), 28);
  assert.equal(retryAfterSeconds({ retry_after_seconds: 2.2 }), 3);
  for (const bad of [undefined, null, 'x', {}, { retry_after_seconds: 0 }, { retry_after_seconds: '5' }, { retry_after_seconds: Infinity }]) {
    assert.equal(retryAfterSeconds(bad), null);
  }
});

test('after sign-in only a path inside the app is followed', () => {
  assert.equal(safeNext('/booking/123'), '/booking/123');
  assert.equal(safeNext('/checkout?room=1&guests=2'), '/checkout?room=1&guests=2');
  for (const bad of ['//evil.example', '/\\evil.example', 'https://evil.example', 'booking/1', '', ' /booking/1', '/a b', undefined, null, 42, ['/x']]) {
    assert.equal(safeNext(bad), null, String(bad));
  }
});

test('a quote carries the service charge; identities carry the other sign-in methods (older servers: defaults)', () => {
  const base = {
    id: 'q1', property_id: 'p', property_name: 'P', room_type_id: 'r', room_name: 'R', check_in: '2027-02-03', check_out: '2027-02-05', nights: 2, guests: 2,
    nightly_santim: 200_000, subtotal_santim: 460_000, vat_santim: 69_000, total_santim: 529_000, currency: 'ETB', pay_at_hotel: false, server_time: '2027-01-01T00:00:00Z',
  };
  assert.equal(QuoteSchema.parse(base).service_santim, 0);
  const q = QuoteSchema.parse({ ...base, service_santim: 60_000 });
  assert.equal(q.service_santim, 60_000);
  assert.equal(q.subtotal_santim - q.service_santim, 400_000); // the rooms
  const old = MyIdentitiesSchema.parse({ email: 'a@b.co', phone: null, phone_available: true });
  assert.deepEqual([old.has_password, old.google_linked, old.google_available], [false, false, false]);
  const now = MyIdentitiesSchema.parse({ email: 'a@b.co', phone: null, phone_available: true, has_password: true, google_linked: true, google_available: true });
  assert.deepEqual([now.has_password, now.google_linked, now.google_available], [true, true, true]);
});

// Checkout price lines: the server's subtotal holds the rooms (after any discount) and the service charge.
test('quoteLines: no discount, no service charge', () => {
  const l = quoteLines({ nightly_santim: 100_000, nights: 2, rooms: 1, subtotal_santim: 200_000, vat_santim: 30_000, total_santim: 230_000 });
  assert.deepEqual(l, { rooms_santim: 200_000, discount_santim: 0, service_santim: 0, vat_santim: 30_000, total_santim: 230_000 });
});

test('quoteLines: the service charge is its own line and not part of the rooms', () => {
  // 2 nights at 1,000 ETB, 10% service (20,000 santim), VAT on rooms + service.
  const l = quoteLines({ nightly_santim: 100_000, nights: 2, rooms: 1, subtotal_santim: 220_000, service_santim: 20_000, vat_santim: 33_000, total_santim: 253_000 });
  assert.equal(l.rooms_santim, 200_000);
  assert.equal(l.discount_santim, 0);
  assert.equal(l.service_santim, 20_000);
  assert.equal(l.rooms_santim - l.discount_santim + l.service_santim + l.vat_santim, l.total_santim);
});

test('quoteLines: a coupon or member discount with a service charge still adds up', () => {
  // List 200,000; 10% off the rooms = 180,000; service 18,000; VAT 15% of 198,000 = 29,700.
  const l = quoteLines({
    nightly_santim: 100_000, nights: 2, rooms: 1, subtotal_santim: 198_000, service_santim: 18_000, vat_santim: 29_700, total_santim: 227_700, discount_santim: 25_300,
  });
  assert.equal(l.rooms_santim, 200_000);
  assert.equal(l.discount_santim, 20_000);
  assert.equal(l.rooms_santim - l.discount_santim + l.service_santim + l.vat_santim, l.total_santim);
});

test('quoteLines: nights that cost different amounts, several rooms', () => {
  const l = quoteLines({
    nightly_santim: 100_000, nights: 2, rooms: 2,
    night_prices: [{ night: '2027-01-01', price_santim: 100_000 }, { night: '2027-01-02', price_santim: 150_000 }],
    subtotal_santim: 500_000, vat_santim: 75_000, total_santim: 575_000,
  });
  assert.equal(l.rooms_santim, 500_000);
  assert.equal(l.discount_santim, 0);
});

test('quoteLines: never invents a discount the server did not give', () => {
  // An older server: no per-night prices, the nights together cost less than nightly × nights, and no discount applied.
  const l = quoteLines({ nightly_santim: 100_000, nights: 2, rooms: 1, subtotal_santim: 180_000, vat_santim: 27_000, total_santim: 207_000, discount_santim: 0 });
  assert.equal(l.discount_santim, 0);
  assert.equal(l.rooms_santim, 180_000);
});

// Countdowns use the server's clock, so a phone whose clock is wrong still shows the right time left.
test('heldTimeLeftMs: counts from server_time, not the phone clock', () => {
  const b = { status: 'HELD' as const, hold_expires_at: '2027-01-01T10:15:00Z', server_time: '2027-01-01T10:00:00Z' };
  assert.equal(heldTimeLeftMs(b, 0), 15 * 60_000);
  assert.equal(heldTimeLeftMs(b, 60_000), 14 * 60_000);
  assert.equal(heldTimeLeftMs(b, 20 * 60_000), 0); // never negative
});

test('heldTimeLeftMs: null when the booking is not waiting for payment', () => {
  assert.equal(heldTimeLeftMs({ status: 'CONFIRMED', hold_expires_at: '2027-01-01T10:15:00Z', server_time: '2027-01-01T10:00:00Z' }, 0), null);
  assert.equal(heldTimeLeftMs({ status: 'HELD', hold_expires_at: null, server_time: '2027-01-01T10:00:00Z' }, 0), null);
});

test('pendingChangeLeftMs: the date-change hold counts from the server clock too', () => {
  const server_time = '2027-01-01T10:00:00Z';
  assert.equal(pendingChangeLeftMs({ server_time, pending_date_change: { expires_at: '2027-01-01T10:10:00Z' } }, 30_000), 9.5 * 60_000);
  assert.equal(pendingChangeLeftMs({ server_time, pending_date_change: null }, 0), null);
});

// ---- group bookings and long stays: the checkout's room count, the calendar, and long price lists

test('checkout takes more than 9 rooms, up to what is free and at most 100', () => {
  assert.equal(clampRooms('12'), 12);
  assert.equal(clampRooms('250'), 100);
  for (const bad of [undefined, '', '0', '-3', 'many']) assert.equal(clampRooms(bad), 1);
  assert.equal(clampRooms('2.9'), 2);
  assert.equal(maxBookableRooms(24), 24);
  assert.equal(maxBookableRooms(3), 3);
  assert.equal(maxBookableRooms(400), 100);
});

test('the calendar picks stays of months, up to 365 nights, starting at most 365 days ahead', () => {
  const today = '2026-12-14';
  assert.deepEqual(pickStay(null, null, '2027-01-10', today), { start: '2027-01-10', end: null, tooLong: false });
  assert.deepEqual(pickStay('2027-01-10', null, '2027-04-10', today), { start: '2027-01-10', end: '2027-04-10', tooLong: false }); // 90 nights
  assert.deepEqual(pickStay('2027-01-10', null, '2028-01-10', today), { start: '2027-01-10', end: '2028-01-10', tooLong: false }); // 365 nights
  assert.deepEqual(pickStay('2027-01-10', null, '2028-01-11', today), { start: '2027-01-10', end: '2028-01-10', tooLong: true });
  assert.deepEqual(pickStay('2027-01-10', '2027-01-12', '2027-02-01', today), { start: '2027-02-01', end: null, tooLong: false }); // starts again
  assert.deepEqual(pickStay('2027-01-10', null, '2027-01-05', today), { start: '2027-01-05', end: null, tooLong: false });
  assert.equal(pickStay(null, null, '2026-12-13', today), null); // passed
  // The last day a stay can start is 365 days ahead; a check-out may be later than that.
  assert.equal(pickStay(null, null, '2027-12-14', today)?.start, '2027-12-14');
  assert.equal(pickStay(null, null, '2027-12-15', today), null);
  assert.equal(pickStay('2027-12-14', null, '2028-12-13', today)?.end, '2028-12-13');
  assert.equal(pickStay('2027-12-10', '2027-12-12', '2027-12-20', today), null); // cannot start there
  assert.equal(canPickDay('2027-12-20', '2027-12-10', null, today), true);
  assert.equal(canPickDay('2027-12-20', null, null, today), false);
});

test('the calendar shows enough months for the choice', () => {
  const today = '2026-12-14';
  assert.equal(calendarMonths(null, null, today).length, 13); // December 2026 to December 2027
  assert.deepEqual(calendarMonths(null, null, today)[1], { year: 2027, month: 1 });
  assert.deepEqual(calendarMonths('2027-12-14', null, today).at(-1), { year: 2028, month: 12 }); // a year-long stay from the last day
  assert.equal(calendarMonths('2027-12-14', null, today).length, 25);
  assert.deepEqual(calendarMonths('2027-12-01', '2028-02-15', today).at(-1), { year: 2028, month: 2 });
  assert.equal(calendarMonths('2027-01-10', '2027-01-12', today).length, 13);
});

test('a long stay lists its prices once each, with how many nights', () => {
  const nights = [100, 100, 150, 100, 150, 90].map((price_santim, i) => ({ night: '2027-01-0' + (i + 1), price_santim, source: 'base' as const }));
  assert.deepEqual(nightPriceTotals(nights), [{ price_santim: 90, nights: 1 }, { price_santim: 100, nights: 3 }, { price_santim: 150, nights: 2 }]);
  assert.deepEqual(nightPriceTotals([]), []);
});

test('inbox filters sort bookings into arriving, in-house, needs attention and past', () => {
  const b = (status: string, check_in = '2026-12-20') => ({ status: status as never, check_in });
  const today = '2026-12-20';
  assert.ok(matchesInboxFilter(b('CONFIRMED'), 'arriving', today));
  assert.ok(!matchesInboxFilter(b('CONFIRMED', '2026-12-21'), 'arriving', today));
  assert.ok(!matchesInboxFilter(b('CHECKED_IN'), 'arriving', today));
  assert.ok(matchesInboxFilter(b('CHECKED_IN', '2026-12-18'), 'inhouse', today));
  for (const s of ['DISPUTED', 'NEEDS_RELOCATION']) assert.ok(matchesInboxFilter(b(s), 'attention', today) && !matchesInboxFilter(b(s), 'past', today));
  for (const s of ['COMPLETED', 'CANCELLED_REFUNDED', 'DECLINED_REFUNDED', 'NO_SHOW', 'EXPIRED']) assert.ok(matchesInboxFilter(b(s), 'past', today) && !matchesInboxFilter(b(s), 'attention', today));
  assert.ok(matchesInboxFilter(b('EXPIRED'), 'all', today) && matchesInboxFilter(b('CONFIRMED'), 'all', today));
  assert.deepEqual([...INBOX_FILTERS], ['all', 'arriving', 'inhouse', 'attention', 'past']);
});

test('inbox search finds guests by name, the traveller, and the booking reference', () => {
  const b = { guest_name: 'Tigist Alemu', reference: 'BD-7K3M9Q', guest: { full_name: 'Abebe Kebede' } } as never;
  assert.ok(matchesInboxSearch(b, ''));
  assert.ok(matchesInboxSearch(b, '  tigist '));
  assert.ok(matchesInboxSearch(b, 'abebe'), 'the guest who booked for someone else');
  assert.ok(matchesInboxSearch(b, 'alemu tigist'), 'every word, any order');
  assert.ok(matchesInboxSearch(b, 'BD-7K3'));
  assert.ok(matchesInboxSearch(b, 'bd7k3m'), 'no dash');
  assert.ok(matchesInboxSearch(b, '7k3m9q'), 'without the prefix');
  assert.ok(!matchesInboxSearch(b, 'tigist zzz'));
  assert.ok(!matchesInboxSearch(b, 'BD-0000'));
  assert.ok(matchesInboxSearch({ guest_name: 'ዳዊት ታደሰ', reference: 'BD-1', guest: { full_name: 'ዳዊት ታደሰ' } } as never, 'ታደሰ'));
});

test('status badges: disputes and relocations stand out, and no-show and refunds are not all the same grey cross', () => {
  assert.deepEqual(statusBadge('NEEDS_RELOCATION'), { tone: 'danger', icon: '‼' });
  assert.equal(statusBadge('DISPUTED').tone, 'warning');
  assert.equal(statusBadge('NO_SHOW').tone, 'warning');
  assert.equal(statusBadge('CONFIRMED').tone, 'success');
  const icons = new Set(['DISPUTED', 'NEEDS_RELOCATION', 'NO_SHOW', 'DECLINED_REFUNDED'].map((s) => statusBadge(s as never).icon));
  assert.equal(icons.size, 4);
  assert.ok(needsAttention('DISPUTED') && needsAttention('NEEDS_RELOCATION') && !needsAttention('NO_SHOW'));
});

test('dialLink makes a tel: link from a phone number and refuses an email or text', () => {
  assert.equal(dialLink('0911 22 33 44'), 'tel:0911223344');
  assert.equal(dialLink('+251 911-223-344'), 'tel:+251911223344');
  assert.equal(dialLink(' (011) 123 4567 '), 'tel:0111234567');
  assert.equal(dialLink('abebe@example.com'), null);
  assert.equal(dialLink('call me'), null);
  assert.equal(dialLink('12345'), null);
  assert.equal(dialLink('1234567890123456789'), null);
  assert.equal(dialLink(''), null);
});

// Addis Ababa is UTC+3 all year, so 18:00 there is 15:00 UTC.
const addisAt = (date: string, hhmm: string) => Date.parse(`${date}T${hhmm}:00Z`) - 3 * 3_600_000;

test('a no-show opens four hours after check-in time, never before 18:00, and at the latest when the check-in day ends', () => {
  assert.equal(noShowOpensAtMs('2027-03-10'), addisAt('2027-03-10', '18:00')); // the usual 14:00 check-in
  assert.equal(noShowOpensAtMs('2027-03-10', '12:00'), addisAt('2027-03-10', '18:00')); // 12:00 + 4 h is 16:00: the 18:00 floor applies
  assert.equal(noShowOpensAtMs('2027-03-10', '14:00'), addisAt('2027-03-10', '18:00')); // exactly the floor
  assert.equal(noShowOpensAtMs('2027-03-10', '15:30'), addisAt('2027-03-10', '19:30'));
  assert.equal(noShowOpensAtMs('2027-03-10', '22:00'), addisAt('2027-03-11', '00:00')); // 02:00 next day is capped to the day's end
  assert.equal(noShowOpensAtMs('2027-03-10', 'nonsense'), addisAt('2027-03-10', '18:00')); // unreadable: the usual 14:00
});

test('canMarkNoShow: not on the check-in morning, from the cutoff on the day, and on any later day', () => {
  const b = { status: 'CONFIRMED' as const, check_in: '2027-03-10', no_show_from: null };
  assert.equal(canMarkNoShow(b, addisAt('2027-03-09', '23:59')), false); // the day has not come
  assert.equal(canMarkNoShow(b, addisAt('2027-03-10', '09:00')), false); // the morning: the guest may still arrive
  assert.equal(canMarkNoShow(b, addisAt('2027-03-10', '17:59')), false);
  assert.equal(canMarkNoShow(b, addisAt('2027-03-10', '18:00')), true);
  assert.equal(canMarkNoShow(b, addisAt('2027-03-10', '23:30')), true);
  assert.equal(canMarkNoShow(b, addisAt('2027-03-11', '07:00')), true); // a later day: always
  // Only a confirmed booking can be marked.
  for (const status of ['PAID_AWAITING_HOTEL', 'CHECKED_IN', 'COMPLETED', 'NO_SHOW', 'DISPUTED', 'NEEDS_RELOCATION'] as const) {
    assert.equal(canMarkNoShow({ ...b, status }, addisAt('2027-03-12', '12:00')), false, status);
  }
  // The server's own moment wins: a hotel with a late check-in time opens later.
  const late = { ...b, no_show_from: new Date(addisAt('2027-03-10', '20:00')).toISOString() };
  assert.equal(canMarkNoShow(late, addisAt('2027-03-10', '19:59')), false);
  assert.equal(canMarkNoShow(late, addisAt('2027-03-10', '20:00')), true);
  assert.equal(noShowFromLabel(late), '20:00');
  assert.equal(noShowFromLabel(b), '18:00');
});

test('a walk-in or block can last up to 365 nights, like the server, and a typed number is read safely', () => {
  assert.equal(MAX_BLOCK_NIGHTS, 365);
  assert.equal(nightsFromText('1'), 1);
  assert.equal(nightsFromText('30'), 30);
  assert.equal(nightsFromText('365'), 365);
  assert.equal(nightsFromText('366'), 365, 'a bigger number is cut to the longest');
  assert.equal(nightsFromText('99999'), 365);
  assert.equal(nightsFromText(''), null);
  assert.equal(nightsFromText('0'), null);
  assert.equal(nightsFromText('000'), null);
  assert.equal(nightsFromText('abc'), null);
  assert.equal(nightsFromText('7 nights'), 7, 'only the digits count');
  assert.equal(nightsFromText('-5'), 5, 'a minus sign is not a number of nights');
});

test('the rooms chart pages a fortnight at a time, never before today and never past a year ahead', () => {
  const today = '2027-03-10';
  assert.equal(chartPageFrom(today, today, CHART_PAGE_DAYS, 1), '2027-03-24');
  assert.equal(chartPageFrom(today, '2027-03-24', CHART_PAGE_DAYS, 1), '2027-04-07');
  assert.equal(chartPageFrom(today, '2027-04-07', CHART_PAGE_DAYS, -1), '2027-03-24');
  assert.equal(chartPageFrom(today, '2027-03-15', CHART_PAGE_DAYS, -1), today, 'going back stops at today');
  assert.equal(canPageChart(today, today, CHART_PAGE_DAYS, -1), false);
  assert.equal(canPageChart(today, '2027-03-24', CHART_PAGE_DAYS, -1), true);
  assert.equal(canPageChart(today, today, CHART_PAGE_DAYS, 1), true);
  // The last page whose first night is still inside the year ahead can be reached, and nothing after it.
  let from = today;
  let pages = 0;
  while (canPageChart(today, from, CHART_PAGE_DAYS, 1)) { from = chartPageFrom(today, from, CHART_PAGE_DAYS, 1); pages++; }
  assert.equal(pages, 26);
  assert.ok(from < addDays(today, 365) && addDays(from, CHART_PAGE_DAYS) >= addDays(today, 365));
});

test('a long range of nights is asked for in pieces of at most a month, with no night missing or twice', () => {
  assert.deepEqual(chartChunks('2027-03-10', 1), [{ from: '2027-03-10', days: 1 }]);
  assert.deepEqual(chartChunks('2027-03-10', 31), [{ from: '2027-03-10', days: 31 }]);
  assert.deepEqual(chartChunks('2027-03-10', 32), [{ from: '2027-03-10', days: 31 }, { from: '2027-04-10', days: 1 }]);
  for (const nights of [1, 30, 31, 32, 62, 100, 364, 365]) {
    const chunks = chartChunks('2027-03-10', nights);
    assert.ok(chunks.every((c) => c.days >= 1 && c.days <= MAX_CHART_DAYS), `no piece over ${MAX_CHART_DAYS} days for ${nights} nights`);
    assert.equal(chunks.reduce((a, c) => a + c.days, 0), nights);
    let expected = '2027-03-10';
    for (const c of chunks) { assert.equal(c.from, expected, 'each piece starts where the last ended'); expected = addDays(c.from, c.days); }
  }
  assert.deepEqual(chartChunks('2027-03-10', 0), []);
});

test('the fewest free rooms across a range is what can be taken for every night', () => {
  assert.equal(minFreeRooms([{ free: 4 }, { free: 2 }, { free: 5 }]), 2);
  assert.equal(minFreeRooms([{ free: 0 }, { free: 3 }]), 0);
  assert.equal(minFreeRooms([{ free: 3 }]), 3);
  assert.equal(minFreeRooms([]), null);
});

test('statements can be chosen two years back, newest first, across a year end', () => {
  assert.equal(STATEMENT_MONTHS, 24);
  const months = statementMonths('2026-12-18');
  assert.equal(months.length, 24);
  assert.equal(months[0], '2026-12');
  assert.equal(months[1], '2026-11');
  assert.equal(months[11], '2026-01');
  assert.equal(months[12], '2025-12', 'the list continues past January into last year');
  assert.equal(months[23], '2025-01');
  assert.equal(new Set(months).size, 24, 'no month twice');
  assert.deepEqual(statementMonths('2027-01-05', 3), ['2027-01', '2026-12', '2026-11']);
  assert.deepEqual(statementMonths('2026-03-31', 4), ['2026-03', '2026-02', '2026-01', '2025-12']);
});

test('the earnings list says when a hotel has more than it shows, from the server or from the caps', () => {
  const some = (n: number) => Array.from({ length: n }, () => ({}) as never);
  assert.deepEqual(earningsHasMore({ items: some(3), payouts: some(2) }), { items: false, payouts: false });
  assert.deepEqual(earningsHasMore({ items: some(EARNINGS_ITEMS_CAP), payouts: some(EARNINGS_PAYOUTS_CAP) }), { items: true, payouts: true }, 'a full list may have more behind it');
  assert.deepEqual(earningsHasMore({ items: some(EARNINGS_ITEMS_CAP - 1), payouts: some(EARNINGS_PAYOUTS_CAP - 1) }), { items: false, payouts: false });
  // When the server says, it is believed over the length.
  assert.deepEqual(earningsHasMore({ items: some(EARNINGS_ITEMS_CAP), payouts: some(EARNINGS_PAYOUTS_CAP), items_has_more: false, payouts_has_more: false }), { items: false, payouts: false });
  assert.deepEqual(earningsHasMore({ items: some(1), payouts: some(1), items_has_more: true, payouts_has_more: true }), { items: true, payouts: true });
});

test('an exported statement has a safe file name', () => {
  assert.equal(statementFileName('2026-10', 'Meskel Square Palace Hotel'), 'bookaddis-statement-2026-10-meskel-square-palace-hotel.csv');
  assert.equal(statementFileName('2026-10', 'ሆቴል ሜስቀል'), 'bookaddis-statement-2026-10.csv', 'a name with no Latin letters is left out');
  assert.equal(statementFileName('2026-10', '  ../Bole "Garden"/Inn  '), 'bookaddis-statement-2026-10-bole-garden-inn.csv', 'nothing that could climb out of a folder');
  assert.ok(statementFileName('2026-10', 'A'.repeat(200)).length <= 60, 'a very long name is cut short');
});

test('a CSV cell that starts like a formula stays text, and commas, quotes and line breaks are quoted', () => {
  assert.equal(csvCell('=HYPERLINK("http://evil")'), '"\'=HYPERLINK(""http://evil"")"');
  assert.equal(csvCell('+1+1'), "'+1+1");
  assert.equal(csvCell('-2+3'), "'-2+3");
  assert.equal(csvCell('@SUM(A1)'), "'@SUM(A1)");
  assert.equal(csvCell('-12.50'), '-12.50', 'a plain negative number is left alone');
  assert.equal(csvCell('12.00'), '12.00');
  assert.equal(csvCell('Abebe, Kebede'), '"Abebe, Kebede"');
  assert.equal(csvCell('He said "hi"'), '"He said ""hi"""');
  assert.equal(csvCell('two\nlines'), '"two\nlines"');
  assert.equal(csvCell(''), '');
  assert.equal(csvCell('አበበ ከበደ'), 'አበበ ከበደ');
});

test('a statement becomes the same spreadsheet the server gives: header, one row per stay, totals, and the closing balance', () => {
  const csv = statementToCsv({
    property_id: 'p1', hotel: 'Bole Garden', month: '2026-10', from: '2026-10-01', to: '2026-10-31', currency: 'ETB',
    opening_santim: 12_550, closing_santim: -3_005,
    online_gross_santim: 100_000, online_commission_santim: 10_000, online_vat_santim: 1_500, online_hotel_share_santim: 88_500,
    pay_at_hotel_collected_santim: 50_000, pay_at_hotel_commission_santim: 5_000, pay_at_hotel_vat_santim: 750, paid_santim: 80_000, received_santim: 2_000,
    lines: [
      { date: '2026-10-04', reference: 'BD-AAAAAA', guest_name: '=cmd|calc', nights: 2, method: 'online', status: 'COMPLETED', gross_santim: 100_000, discount_santim: 0, commission_santim: 10_000, vat_santim: 1_500, net_santim: 88_500 },
      { date: '2026-10-09', reference: 'BD-BBBBBB', guest_name: 'አበበ, ከበደ', nights: 1, method: 'pay_at_hotel', status: 'NO_SHOW', gross_santim: 50_000, discount_santim: 0, commission_santim: 5_000, vat_santim: 750, net_santim: -5_750 },
    ],
    payouts: [{ date: '2026-10-15', amount_santim: 80_000, reference: 'TXN-1' }],
    receipts: [{ date: '2026-10-20', amount_santim: 2_000, reference: 'RCPT-1' }],
  });
  const rows = csv.split('\r\n');
  assert.equal(rows[0], 'BOOKADDIS statement,Bole Garden,2026-10');
  assert.equal(rows[1], 'Opening balance (ETB),125.50');
  assert.equal(rows[2], '');
  assert.equal(rows[3].split(',')[0], 'Check-out');
  assert.equal(rows[4], "2026-10-04,BD-AAAAAA,'=cmd|calc,2,paid online to BOOKADDIS,Completed,1000.00,0.00,100.00,15.00,885.00");
  assert.equal(rows[5], '2026-10-09,BD-BBBBBB,"አበበ, ከበደ",1,paid at the hotel,No-show,500.00,0.00,50.00,7.50,-57.50');
  assert.ok(rows.includes('Online bookings: your share,885.00'));
  assert.ok(rows.includes('Pay at hotel: commission you owe BOOKADDIS,50.00'));
  assert.ok(rows.includes('Paid to you 2026-10-15,800.00,TXN-1'));
  assert.ok(rows.includes('Received from you 2026-10-20,20.00,RCPT-1'));
  assert.equal(rows[rows.length - 2], '"Closing balance (ETB): positive is owed to you, negative is owed to BOOKADDIS",-30.05', 'the label has a comma, so it is quoted');
  assert.equal(rows[rows.length - 1], '', 'the file ends with a line break');
  assert.ok(!csv.startsWith('\uFEFF'), 'the byte-order mark is added when the file is written, not here');
});

// A server newer than the installed app may name a kind of stay or a facility the app has never heard of. That must not break search.
test('search results with an unknown property type or facility are still read', () => {
  const item = {
    id: 'p1', name: 'Sunny Flat', area: 'Bole', city: 'Addis Ababa', type: 'apartment', badge: 'none', from_price_santim: 100_000,
    currency: 'ETB', available: true, amenities: ['wifi', 'sauna'], rating: null, review_count: 0, photo_url: null, lat: 9, lng: 38.7,
  };
  const r = SearchResponseSchema.parse({ items: [item], next_cursor: null, server_time: '2026-12-26T00:00:00Z' });
  assert.equal(r.items[0]!.type, 'other');
  assert.deepEqual(r.items[0]!.amenities, ['wifi']);
  assert.equal(typeof en.type.other, 'string');
  assert.equal(typeof am.type.other, 'string');
});

// ---- the chat between a guest and a hotel

test('a chat from the server is read, and a message push opens it', () => {
  const chat = ChatSchema.parse({ server_time: '2026-12-26T00:00:00Z', can_send: true, messages: [{ from_hotel: false, body: 'ሰላም', created_at: '2026-12-26T00:00:00Z' }] });
  assert.equal(chat.messages[0]!.body, 'ሰላም');
  assert.equal(chat.can_send, true);

  assert.deepEqual(parseBookingMessage({ type: 'booking_message', booking_id: 'b1', channel: 'booking_updates' }), { type: 'booking_message', booking_id: 'b1' });
  for (const bad of [null, {}, { type: 'booking_message' }, { type: 'booking_message', booking_id: '' }, { type: 'booking_update', booking_id: 'b1' }]) {
    assert.equal(parseBookingMessage(bad), null, JSON.stringify(bad));
  }
});

test('the chat button shows once a hotel has accepted, and whenever something is unread', () => {
  for (const status of ['CONFIRMED', 'CHECKED_IN', 'COMPLETED', 'NEEDS_RELOCATION', 'DISPUTED']) assert.equal(hasChat({ status, unread_messages: 0 }), true, status);
  for (const status of ['HELD', 'PAID_AWAITING_HOTEL', 'DECLINED_REFUNDED', 'EXPIRED', 'CANCELLED_REFUNDED']) assert.equal(hasChat({ status, unread_messages: 0 }), false, status);
  assert.equal(hasChat({ status: 'CANCELLED_REFUNDED', unread_messages: 2 }), true);
});

test('a price-drop notice names the hotel to open', () => {
  assert.deepEqual(parsePriceDrop({ type: 'price_drop', property_id: 'p1', channel: 'price_alerts' }), { type: 'price_drop', property_id: 'p1' });
  for (const bad of [null, {}, { type: 'price_drop' }, { type: 'price_drop', property_id: '' }, { type: 'booking_update', property_id: 'p1' }]) {
    assert.equal(parsePriceDrop(bad), null, JSON.stringify(bad));
  }
});
