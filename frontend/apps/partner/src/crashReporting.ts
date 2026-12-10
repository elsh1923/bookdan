import * as Sentry from '@sentry/react-native';
import Constants from 'expo-constants';
import * as Updates from 'expo-updates';
import type { ComponentType } from 'react';
import { scrubBreadcrumb, scrubCrashEvent } from '@bookdan/domain';

/**
 * Crash reporting (Sentry). It is on only when the bundle was built with EXPO_PUBLIC_SENTRY_DSN, so mock-mode runs, local development
 * and tests send nothing. Every event and breadcrumb is scrubbed on the phone first (see scrubCrashEvent in @bookdan/domain): no
 * sign-in headers or tokens, codes, phone numbers, emails or ID numbers ever leave the app. No screenshots, no view hierarchy, no
 * performance tracing and no session replay.
 */
const DSN = process.env.EXPO_PUBLIC_SENTRY_DSN?.trim() ?? '';
export const crashReportingOn = DSN !== '';

if (crashReportingOn) {
  Sentry.init({
    dsn: DSN,
    release: `et.bookdan.partner@${Constants.expoConfig?.version ?? 'unknown'}`,
    environment: Updates.channel ?? (__DEV__ ? 'development' : 'unknown'),
    sendDefaultPii: false,
    attachScreenshot: false,
    attachViewHierarchy: false,
    enableCaptureFailedRequests: false,
    tracesSampleRate: 0,
    maxBreadcrumbs: 50,
    beforeSend: (event) => scrubCrashEvent(event),
    beforeBreadcrumb: (crumb) => scrubBreadcrumb(crumb),
  });
}

/** Reports an error that a screen's error boundary caught (those never reach the global crash handler). */
export function reportRenderError(error: unknown) {
  if (crashReportingOn) Sentry.captureException(error);
}

/** Wraps the root layout with Sentry when crash reporting is enabled; passes through untouched otherwise. */
export function wrapRootLayout<P extends Record<string, unknown>>(Root: ComponentType<P>): ComponentType<P> {
  return crashReportingOn ? Sentry.wrap(Root) : Root;
}
