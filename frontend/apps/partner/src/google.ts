import { sha256 } from '@noble/hashes/sha2.js';
import { requireOptionalNativeModule } from 'expo';
import * as Linking from 'expo-linking';
import { Platform } from 'react-native';
import { MOCK_HOTEL_GOOGLE_EMAIL, mockGoogleToken } from '@bookdan/api-client';
import { isMockApi } from './api';

// Continue with Google for hotel staff, as in the guest app: Google's own page opens in the in-app browser (expo-web-browser) and hands
// back an ID token, which the server checks with Google. The server admits only people already added to a hotel (NOT_STAFF otherwise);
// nothing Google says is trusted on the phone.
//
// expo-web-browser is a native module and this app's installed builds may not contain it, so it is looked up here and loaded only when
// it is there (on the web it needs no native part). A build without it simply does not show the button: an over-the-air update never
// crashes an older build. The button also stays hidden until a Google client id is set when the app is bundled:
//   EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID, EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID, EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID
// (the server must list the same ids in GOOGLE_CLIENT_IDS). On Android and iOS Google returns to the client's reversed id
// (com.googleusercontent.apps.…:/oauth2redirect), which a new store build must register; the app's own scheme is hotelpartner.

export const DEMO_GOOGLE_EMAIL = MOCK_HOTEL_GOOGLE_EMAIL;

const clientId =
  Platform.OS === 'web' ? process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID
  : Platform.OS === 'android' ? process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID
  : Platform.OS === 'ios' ? process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID
  : undefined;

type RandomSource = { getRandomValues?: (a: Uint8Array) => Uint8Array };
const secureRandom = (globalThis as { crypto?: RandomSource }).crypto?.getRandomValues ? (globalThis as { crypto: Required<RandomSource> }).crypto : null;

/** Whether this build has what the in-app browser needs: always on the web, on a phone only if the build contains the module. */
const browserAvailable = Platform.OS === 'web' || !!requireOptionalNativeModule('ExpoWebBrowser');

/** Whether Continue with Google may be offered: always in the demo; otherwise only with a client id, a secure random source and the browser module. */
export const googleSignInAvailable = isMockApi || (!!clientId && /\.apps\.googleusercontent\.com$/.test(clientId) && !!secureRandom && browserAvailable);

export type GoogleOutcome = { idToken: string } | { cancelled: true };

const b64url = (bytes: Uint8Array) => {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

function randomString(bytes = 32): string {
  const a = new Uint8Array(bytes);
  secureRandom!.getRandomValues!(a);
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
  const WebBrowser = await import('expo-web-browser'); // only reached when the browser module is there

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
