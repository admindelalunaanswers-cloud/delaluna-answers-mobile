/**
 * tracking.service.ts
 *
 * Meta (Facebook) SDK start-up and Apple's App Tracking Transparency prompt.
 * The SDK is here for install and ad attribution; nothing else in the app
 * talks to it.
 *
 * - The SDK's auto-init is off in the native config (app.config.js), so
 *   nothing reaches Meta until `initFacebookSdk()` runs, and it sends app
 *   events in production builds only, matching GA4 (analytics.service.ts).
 * - The advertiser id (IDFA / Android Advertising ID) goes to Meta only once
 *   it may: on iOS after the user taps Allow in the ATT prompt; on Android,
 *   where there is no prompt, the OS's own ad-id settings govern it.
 * - Both native modules are required lazily, as in app-check.service.ts: an
 *   OTA bundle on a dev client built before they were added, or Jest, must
 *   degrade to "no tracking", never crash at start-up.
 *
 * Never log the advertising id or anything user-identifying from here.
 */

import { Platform } from 'react-native';

import { isProduction } from '@/src/constants/env';
import { logger } from '@/src/utils/logger';

type FbSettings = typeof import('react-native-fbsdk-next').Settings;
type Att = typeof import('expo-tracking-transparency');

function loadFbSettings(): FbSettings | null {
  try {
    return require('react-native-fbsdk-next').Settings as FbSettings;
  } catch {
    return null;
  }
}

function loadAtt(): Att | null {
  try {
    return require('expo-tracking-transparency') as Att;
  } catch {
    return null;
  }
}

let initialized = false;

/** Turns on advertiser-id collection, given that the user (or OS) allows it. */
function allowAdvertiserId(fb: FbSettings): void {
  fb.setAdvertiserIDCollectionEnabled(true);
  if (Platform.OS === 'ios') {
    fb.setAdvertiserTrackingEnabled(true).catch(logger.catchAsync('fb_ate'));
  }
}

/**
 * Starts the Meta SDK. Call once at launch; later calls do nothing. On iOS it
 * re-applies an ATT answer given on an earlier launch, but never prompts —
 * that is `requestTrackingConsent()`'s job, at a moment the user can see it.
 */
export async function initFacebookSdk(): Promise<void> {
  if (initialized) return;
  initialized = true;

  const fb = loadFbSettings();
  if (!fb) return;

  try {
    fb.setAutoLogAppEventsEnabled(isProduction);
    fb.setAdvertiserIDCollectionEnabled(false);
    fb.initializeSDK();

    if (!isProduction) return;

    if (Platform.OS === 'ios') {
      const att = loadAtt();
      if (!att) return;
      const { granted } = await att.getTrackingPermissionsAsync();
      if (granted) allowAdvertiserId(fb);
    } else {
      allowAdvertiserId(fb);
    }
  } catch (err) {
    logger.error('[tracking] Facebook SDK init failed', err, 'fb_init');
  }
}

/**
 * Shows Apple's ATT prompt if the user hasn't answered it yet, and applies the
 * answer. iOS only; the OS shows the prompt at most once per install, so this
 * is safe to call on every launch. Must run while the app is active — iOS
 * silently drops a request made from the background.
 */
export async function requestTrackingConsent(): Promise<void> {
  if (Platform.OS !== 'ios') return;
  const att = loadAtt();
  if (!att || !att.isAvailable()) return;

  try {
    const current = await att.getTrackingPermissionsAsync();
    if (current.status !== 'undetermined') return;

    const { granted } = await att.requestTrackingPermissionsAsync();
    if (!granted || !isProduction) return;

    const fb = loadFbSettings();
    if (fb) allowAdvertiserId(fb);
  } catch (err) {
    logger.error('[tracking] ATT request failed', err, 'att_request');
  }
}

/** Test-only: forget that the SDK was started. */
export function __resetTrackingForTests(): void {
  initialized = false;
}
