// The HTTP client against a made-up fetch: the paths it asks for, a text answer (the statement CSV), and how a lost connection or a refusal is told.
// Run with: npm test (from frontend/).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHttpPartnerApi } from './http.ts';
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
  const api = client(() => text('BookDan statement,Bole,2026-10\r\n'), calls);
  assert.equal(await api.getStatementCsv('2026-10', 'a0000000-0000-0000-0000-000000000002'), 'BookDan statement,Bole,2026-10\r\n');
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
