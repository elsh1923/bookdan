// The HTTP client against a made-up fetch: the paths it asks for, a text answer (the statement CSV), and how a lost connection or a refusal is told.
// Run with: npm test (from frontend/).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHttpApi, createHttpPartnerApi } from './http.ts';
import { ApiError } from './types.ts';

type Call = { url: string; method: string };

function client(answer: (url: string) => Response | Promise<Response>, calls: Call[] = []) {
  const api = createHttpPartnerApi({
    baseUrl: 'https://api.example.test/',
    app: 'partner',
    deviceId: 'device-12345678',
    platform: 'web',
    fetchImpl: (async (url: string, init?: RequestInit) => {
      calls.push({ url, method: init?.method ?? 'GET' });
      return answer(url);
    }) as typeof fetch,
  });
  api.setToken('t');
  return api;
}

const text = (body: string, status = 200) => new Response(body, { status, headers: { 'Content-Type': 'text/csv' } });
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

test('a statement CSV is asked for with the month, the hotel and the csv format, and arrives as text', async () => {
  const calls: Call[] = [];
  const api = client(() => text('BOOKADDIS statement,Bole,2026-10\r\n'), calls);
  assert.equal(await api.getStatementCsv('2026-10', 'a0000000-0000-0000-0000-000000000002'), 'BOOKADDIS statement,Bole,2026-10\r\n');
  assert.equal(calls.length, 1);
  const url = new URL(calls[0].url);
  assert.equal(url.origin + url.pathname, 'https://api.example.test/v1/partner/statements');
  assert.deepEqual(Object.fromEntries(url.searchParams), { month: '2026-10', property_id: 'a0000000-0000-0000-0000-000000000002', format: 'csv' });
  assert.equal(calls[0].method, 'GET');
});

test('a CSV that cannot be fetched says why: no connection, or the server\'s own refusal', async () => {
  const offline = client(() => {
    throw new TypeError('Failed to fetch');
  });
  await assert.rejects(offline.getStatementCsv('2026-10', 'p'), (e: unknown) => e instanceof ApiError && e.code === 'NETWORK');

  const refused = client(() => json({ error: { code: 'FORBIDDEN', message: 'Only a hotel owner can see statements' } }, 403));
  await assert.rejects(refused.getStatementCsv('2026-10', 'p'), (e: unknown) => e instanceof ApiError && e.code === 'FORBIDDEN');

  const broken = client(() => text('<html>bad gateway</html>', 502));
  await assert.rejects(broken.getStatementCsv('2026-10', 'p'), (e: unknown) => e instanceof ApiError && e.code === 'SERVER');
});

test('signing out the other devices posts to the hotel route and returns how many ended', async () => {
  const calls: Call[] = [];
  const api = client(() => json({ revoked: 3 }), calls);
  assert.deepEqual(await api.logoutOtherDevices(), { revoked: 3 });
  assert.equal(calls[0].method, 'POST');
  assert.equal(new URL(calls[0].url).pathname, '/v1/partner/sessions/revoke-others');
});

test('search sends one area= for each neighbourhood, so a comma inside one stays whole, and the distance from the centre', async () => {
  const calls: Call[] = [];
  const api = createHttpApi({
    baseUrl: 'https://api.example.test/', app: 'guest', deviceId: 'device-12345678', platform: 'web',
    fetchImpl: (async (url: string) => {
      calls.push({ url, method: 'GET' });
      return json({ items: [], next_cursor: null, server_time: '2026-12-26T00:00:00Z' });
    }) as unknown as typeof fetch,
  });
  const r = await api.search({ check_in: '2027-01-15', check_out: '2027-01-16', guests: 1, areas: ['Bole', 'Kebele 11, near the lake'], max_center_km: 3 });
  const q = new URL(calls[0]!.url).searchParams;
  assert.deepEqual(q.getAll('area'), ['Bole', 'Kebele 11, near the lake']);
  assert.equal(q.get('max_center_km'), '3');
  // A server from before these filters sends no counts for them: the app then offers nothing to tick.
  assert.deepEqual(r.facets.areas, {});
  assert.deepEqual(r.facets.center, {});
});

test('each side reads and writes the chat of a booking on its own route, and a closed chat says so', async () => {
  const chat = { server_time: '2026-12-26T00:00:00Z', can_send: true, messages: [{ from_hotel: true, body: 'Welcome', created_at: '2026-12-26T00:00:00Z' }] };
  const sent: { url: string; body: string }[] = [];
  const answer = (async (url: string, init?: RequestInit) => {
    sent.push({ url, body: String(init?.body ?? '') });
    return json(init?.method === 'POST' ? { server_time: chat.server_time } : chat);
  }) as unknown as typeof fetch;
  const options = { baseUrl: 'https://api.example.test', deviceId: 'device-12345678', platform: 'web' as const, fetchImpl: answer };
  const guest = createHttpApi({ ...options, app: 'guest' });
  const hotel = createHttpPartnerApi({ ...options, app: 'partner' });
  guest.setToken('t');
  hotel.setToken('t');

  assert.equal((await guest.getChat('b1')).messages[0]!.body, 'Welcome');
  await guest.sendChatMessage('b1', 'Hello');
  assert.equal((await hotel.getChat('b1')).can_send, true);
  await hotel.sendChatMessage('b1', 'Hi');
  assert.deepEqual(sent.map((s) => [new URL(s.url).pathname, s.body]), [
    ['/v1/bookings/b1/messages', ''],
    ['/v1/bookings/b1/messages', '{"message":"Hello"}'],
    ['/v1/partner/bookings/b1/messages', ''],
    ['/v1/partner/bookings/b1/messages', '{"message":"Hi"}'],
  ]);

  const closed = client(() => json({ error: { code: 'CHAT_CLOSED', message: 'Closed' } }, 409));
  await assert.rejects(closed.sendChatMessage('b1', 'x'), (e: unknown) => e instanceof ApiError && e.code === 'CHAT_CLOSED');
});

test('a review photo is sent as base64 to the booking’s review', async () => {
  const sent: { url: string; body: string }[] = [];
  const answer = (async (url: string, init?: RequestInit) => {
    sent.push({ url, body: String(init?.body ?? '') });
    return json({ error: { code: 'PHOTO_LIMIT', message: 'Three at most' } }, 409);
  }) as unknown as typeof fetch;
  const api = createHttpApi({ baseUrl: 'https://api.example.test', app: 'guest', deviceId: 'device-12345678', platform: 'web', fetchImpl: answer });
  await assert.rejects(api.addReviewPhoto('b1', 'aGVsbG8='), (e: unknown) => e instanceof ApiError && e.code === 'PHOTO_LIMIT');
  assert.deepEqual(sent.map((s) => [new URL(s.url).pathname, s.body]), [['/v1/bookings/b1/review/photos', '{"image":"aGVsbG8="}']]);
});

test('the price-drop switch is read and changed on the guest’s own route', async () => {
  const sent: { method: string; url: string; body: string }[] = [];
  const answer = (async (url: string, init?: RequestInit) => {
    sent.push({ method: String(init?.method), url, body: String(init?.body ?? '') });
    return json({ server_time: '2026-12-26T00:00:00Z', enabled: init?.method !== 'PUT' });
  }) as unknown as typeof fetch;
  const api = createHttpApi({ baseUrl: 'https://api.example.test', app: 'guest', deviceId: 'device-12345678', platform: 'web', fetchImpl: answer });
  api.setToken('t');
  assert.equal(await api.getPriceAlerts(), true);
  assert.equal(await api.setPriceAlerts(false), false);
  assert.deepEqual(sent.map((s) => [s.method, new URL(s.url).pathname, s.body]), [['GET', '/v1/me/price-alerts', ''], ['PUT', '/v1/me/price-alerts', '{"enabled":false}']]);
});
