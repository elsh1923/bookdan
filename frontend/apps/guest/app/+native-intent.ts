// Links the system hands to the app, before the router turns them into a screen.

/**
 * Google's return from Continue with Google (com.googleusercontent.apps.…:/oauth2redirect) is read by the sign-in page that is waiting for it
 * (src/google.ts); it is not a screen. Returning nothing keeps the router where it is. If the app had been closed meanwhile, nothing is waiting
 * any more, so it opens at the start.
 */
export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }): string | null {
  if (!/(^|:\/*|^\/)oauth2redirect([/?#]|$)/.test(path)) return path;
  return initial ? '/' : null;
}
