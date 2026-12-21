import { sha256 } from '@noble/hashes/sha2.js';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';
import { mockGoogleToken } from '@bookdan/api-client';
import { isMockApi } from './api';

// Continue with Google, with no Google SDK: Google's own sign-in page opens in the in-app browser (expo-web-browser) and hands back an ID
// token, which the server checks with Google. Nothing Google says is trusted on the phone. The one native part it needs is expo-crypto.
//
//   - Web: the ID-token flow, back to this site's /google-auth page (a "Web application" client id).
//   - Android and iOS: the code flow with PKCE, back to the client's reversed id (com.googleusercontent.apps.…:/oauth2redirect). That scheme
//     must be registered in the app (a new store build), so these client ids are set only for builds that have it.
//   - The demo (mock server) signs in a demo Google account without leaving the app.
//
// Client ids come from EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID, EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID and EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID (read when the
// app is bundled). The server must list the same ids in GOOGLE_CLIENT_IDS.

export const DEMO_GOOGLE_EMAIL = 'demo.google@example.com';

const clientId =
  Platform.OS === 'web' ? process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID
  : Platform.OS === 'android' ? process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID
  : Platform.OS === 'ios' ? process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID
  : undefined;

type RandomSource = { getRandomValues?: (a: Uint8Array) => Uint8Array };

// A browser has crypto.getRandomValues; a phone does not, so expo-crypto supplies it. It is loaded only when the installed app contains it: an
// app built before it was added can receive this code in an update, and must hide the button rather than crash on start.
function findSecureRandom(): ((a: Uint8Array) => void) | null {
  const web = (globalThis as { crypto?: RandomSource }).crypto;
  if (web?.getRandomValues) return (a) => void web.getRandomValues!(a);
  if (!requireOptionalNativeModule('ExpoCrypto')) return null;
  const Crypto = require('expo-crypto') as typeof import('expo-crypto');
  return (a) => void Crypto.getRandomValues(a);
}

const secureRandom = findSecureRandom();

/** Whether this build can offer Continue with Google: always in the demo; otherwise only with a client id and a secure random source. */
export const googleSignInAvailable = isMockApi || (!!clientId && /\.apps\.googleusercontent\.com$/.test(clientId) && !!secureRandom);

export type GoogleOutcome = { idToken: string } | { cancelled: true };

const b64url = (bytes: Uint8Array) => {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

function randomString(bytes = 32): string {
  const a = new Uint8Array(bytes);
  secureRandom!(a);
  return b64url(a);
}

/** The fields of a redirect URL's fragment or query (Google answers in the fragment for ID tokens, in the query for codes). */
function params(url: string): URLSearchParams {
  const hash = url.indexOf('#');
  const query = url.indexOf('?');
  return new URLSearchParams(hash >= 0 ? url.slice(hash + 1) : query >= 0 ? url.slice(query + 1).split('#')[0] : '');
}

/** The nonce inside an ID token (read only to match the request; the server checks the signature). */
function tokenNonce(idToken: string): string | null {
  try {
    const part = idToken.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(part + '='.repeat((4 - (part.length % 4)) % 4));
    const json = JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)))) as { nonce?: unknown };
    return typeof json.nonce === 'string' ? json.nonce : null;
  } catch {
    return null;
  }
}

/** Asks Google who the person is. Resolves with an ID token for the server, or { cancelled } when the person closed Google's page. */
export async function getGoogleIdToken(): Promise<GoogleOutcome> {
  if (isMockApi) return { idToken: mockGoogleToken(DEMO_GOOGLE_EMAIL) };
  if (!googleSignInAvailable || !clientId) throw new Error('Google sign-in is not configured');

  const state = randomString(16);
  const nonce = randomString(16);
  if (Platform.OS === 'web') {
    const redirectUri = Linking.createURL('google-auth');
    const url = 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({
      client_id: clientId, redirect_uri: redirectUri, response_type: 'id_token', scope: 'openid email profile', nonce, state, prompt: 'select_account',
    });
    const res = await WebBrowser.openAuthSessionAsync(url, redirectUri);
    if (res.type !== 'success') return { cancelled: true };
    const p = params(res.url);
    const idToken = p.get('id_token');
    if (p.get('state') !== state || !idToken || tokenNonce(idToken) !== nonce) throw new Error('Google answered for another request');
    return { idToken };
  }

  // Android and iOS: code + PKCE (an installed app has no secret), exchanged for the tokens right here.
  const reversed = clientId.split('.').reverse().join('.');
  const redirectUri = `${reversed}:/oauth2redirect`;
  const verifier = randomString(48);
  const challenge = b64url(sha256(new TextEncoder().encode(verifier)));
  const url = 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({
    client_id: clientId, redirect_uri: redirectUri, response_type: 'code', scope: 'openid email profile', nonce, state,
    code_challenge: challenge, code_challenge_method: 'S256', prompt: 'select_account',
  });
  const res = await WebBrowser.openAuthSessionAsync(url, redirectUri);
  if (res.type !== 'success') return { cancelled: true };
  const p = params(res.url);
  const code = p.get('code');
  if (p.get('state') !== state || !code) throw new Error('Google answered for another request');
  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: clientId, code, code_verifier: verifier, grant_type: 'authorization_code', redirect_uri: redirectUri }).toString(),
  });
  const body = (await tokenRes.json().catch(() => ({}))) as { id_token?: unknown };
  if (!tokenRes.ok || typeof body.id_token !== 'string') throw new Error('Google did not give an ID token');
  if (tokenNonce(body.id_token) !== nonce) throw new Error('Google answered for another request');
  return { idToken: body.id_token };
}
