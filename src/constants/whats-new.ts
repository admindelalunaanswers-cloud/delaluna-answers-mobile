import type { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import type { Href } from 'expo-router';

/**
 * The "What's new" sheet shown on the first Home visit after an update.
 *
 * ── Each release ──────────────────────────────────────────────────────────
 * `id` is the app version from app.config.js (`expoConfig.version`), so the
 * sheet re-shows whenever `version` is bumped. Something to announce: replace
 * `items`, bump `version` in app.config.js, and set `releasedAt` to the day the
 * release reaches users ('YYYY-MM-DD', no time).
 *
 * Bumping `version` with nothing new here re-shows the previous release's copy
 * to everyone — update `items` in the same change. Fixing a typo: edit the copy
 * and leave `version` alone.
 *
 * An OTA-only release announces only if it also bumps `version`; an update's
 * manifest carries the config it was published with.
 *
 * `releasedAt` keeps the sheet from new accounts: someone who signed up on or
 * after it never knew the app without these changes. See whats-new-policy.ts.
 */

export type WhatsNewAudience = 'all' | 'free' | 'premium';

export interface WhatsNewItem {
  /** Stable, snake_case — sent to analytics as `item_id`. */
  id: string;
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  body: string;
  /** Who sees it. Premium means `hasFullAccess` (paying, or admin). */
  audience: WhatsNewAudience;
  /** Optional link to the feature. Closes the sheet, then navigates. */
  cta?: { label: string; route: Href };
}

export interface WhatsNewRelease {
  id: string;
  /** Epoch ms. Accounts created on or after this don't get the sheet. */
  releasedAt: number;
  /** The small pill above the title. */
  versionLabel: string;
  title: string;
  subtitle: string;
  items: readonly WhatsNewItem[];
}

// Release 4.0.1 — an OTA update for 4.0.0 binaries (runtimeVersion stays 4.0.0).
// The free daily allowance here is FREE_DAILY_CHAT_LIMIT (functions/src/index.ts);
// the Terms summary is of v.2026.12.10.
//
// Also shipping, without an item: Terms & Privacy opening the live page, and
// the support email address. Fixes, not features.
const APP_VERSION = Constants?.expoConfig?.version ?? '0.0.0';

/** Versions are major.minor.hotfix. "3.0.1" → "Version 3.0": the pill names the release, not the hotfix. */
export function versionLabelFor(version: string): string {
  const [major = '0', minor = '0'] = version.split('.');
  return `Version ${major}.${minor}`;
}

/**
 * '2026-11-11' → the start of that day on the device's clock, in epoch ms.
 * Date-only on purpose: a release lands on a day, not at a time. A malformed
 * date throws at startup rather than silently hiding the sheet from everyone.
 */
export function releaseDate(ymd: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!match) throw new Error(`whats-new: releasedAt must be YYYY-MM-DD, got "${ymd}"`);
  const [, y, m, d] = match;
  return new Date(Number(y), Number(m) - 1, Number(d)).getTime();
}

export const WHATS_NEW: WhatsNewRelease = {
  id: APP_VERSION,
  // The day 4.0.1 reaches users. Accounts created on or after it skip the sheet.
  releasedAt: releaseDate('2026-12-12'),
  versionLabel: versionLabelFor(APP_VERSION),
  title: "What's new in Delaluna",
  subtitle: "Here's what changed since you last visited.",
  items: [
    {
      id: 'free_daily_question',
      icon: 'chatbubble-ellipses-outline',
      audience: 'free',
      title: 'One free question a day',
      body: 'The free plan now includes 1 chat question a day instead of 2. It resets at midnight. Questions you’ve bought are still yours, and Premium still includes 5 a day.',
      cta: { label: 'Open chat', route: '/(main)/chat' },
    },
    {
      id: 'terms_2026_12_10',
      icon: 'document-text-outline',
      audience: 'all',
      title: 'Updated Terms of Use',
      body: 'We changed the sections on canceling a subscription, what you can post about Delaluna, and arbitration. Deleting the app or your account doesn’t cancel a subscription. Cancel it in your app store account. Read the full Terms any time in Profile.',
    },
  ],
};
