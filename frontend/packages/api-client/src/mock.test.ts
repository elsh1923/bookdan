// The mock server's sign-in rules follow the real server's: codes, passwords, Google, the wait between codes, other devices.
// Run with: npm test (from frontend/).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createMockApi } from './mock.ts';
import { MOCK_OTP, mockGoogleToken } from './mockAuth.ts';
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
