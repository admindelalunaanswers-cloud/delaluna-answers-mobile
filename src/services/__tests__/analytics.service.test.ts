import { logEvent as fbLogEvent } from '@react-native-firebase/analytics';

import {
  Events,
  logEvent,
  logScreenView,
  relativeDay,
  routeKeyForSegments,
  screenLabelForPath,
  setAnalyticsSuppressed,
  toAnalyticsValue,
  trackInteraction,
} from '@/src/services/analytics.service';

const logged = () => (fbLogEvent as jest.Mock).mock.calls.map(([, name, params]) => ({ name, params }));

describe('analytics.service', () => {
  beforeEach(() => jest.clearAllMocks());

  describe('screen labels', () => {
    // usePathname() drops the groups and carries the concrete id, so keying on
    // it matched almost nothing and split each connection into its own screen.
    it('labels a dynamic route once, whatever the id', () => {
      const key = routeKeyForSegments(['connection', '[id]']);
      expect(key).toBe('/connection/[id]');
      expect(screenLabelForPath(key)).toBe('Connection Report');
    });

    it('keeps group segments, so the tab routes match their labels', () => {
      expect(screenLabelForPath(routeKeyForSegments(['(main)']))).toBe('Home');
      expect(screenLabelForPath(routeKeyForSegments(['(main)', 'transits']))).toBe('Transits');
      expect(screenLabelForPath(routeKeyForSegments(['(home)', 'birth-chart-view']))).toBe('Birth Chart');
    });

    it('prettifies a route it has no label for', () => {
      expect(screenLabelForPath('/(settings)/something-new')).toBe('Something New');
    });
  });

  describe('toAnalyticsValue', () => {
    it('snake_cases what the UI shows', () => {
      expect(toAnalyticsValue('Natal Wheel')).toBe('natal_wheel');
      expect(toAnalyticsValue('  Aspects ')).toBe('aspects');
      expect(toAnalyticsValue(7)).toBe('7');
    });

    it('stays within GA4’s 100-character value cap', () => {
      expect(toAnalyticsValue('x'.repeat(150))).toHaveLength(100);
    });
  });

  describe('sign-up funnel events', () => {
    it('log the step reached and why a submit failed', async () => {
      await Events.signUpStep({ step: 'birth_time', step_number: 5 });
      await Events.signUpFailed({ reason: 'email_in_use' });

      expect(logged()).toEqual([
        { name: 'sign_up_step', params: { step: 'birth_time', step_number: 5 } },
        { name: 'sign_up_failed', params: { reason: 'email_in_use' } },
      ]);
    });
  });

  describe('relativeDay', () => {
    it.each([
      ['2026-10-20', 'yesterday'],
      ['2026-10-21', 'today'],
      ['2026-10-22', 'tomorrow'],
      ['2026-10-25', 'other'],
    ])('%s is %s', (dateId, expected) => {
      expect(relativeDay(dateId, '2026-10-21')).toBe(expected);
    });

    it('crosses a month boundary', () => {
      expect(relativeDay('2026-11-01', '2026-10-31')).toBe('tomorrow');
    });
  });

  // The first-run tour switches reporting off while it drives the app between
  // tabs; none of that is the user's own activity.
  describe('suppression during the tour', () => {
    afterEach(() => setAnalyticsSuppressed(false));

    it('reports nothing while suppressed, and resumes after', async () => {
      setAnalyticsSuppressed(true);
      await logScreenView('Connections', '/(main)/connections');
      await logEvent('connections_list_viewed', { count: 2 });
      await trackInteraction({ screen: 'home', feature: 'date_switcher', action: 'select', item: 'today' });
      expect(logged()).toEqual([]);

      setAnalyticsSuppressed(false);
      await logEvent('transits_viewed');
      expect(logged()).toEqual([{ name: 'transits_viewed', params: undefined }]);
    });
  });

  // The chat-pack sheet and the subscription paywall used to both log
  // `source: "manual"` and nothing else, so they could not be told apart.
  describe('paywall events', () => {
    it('say which paywall was shown, alongside how it was opened', async () => {
      await Events.paywallViewed({ paywall: 'chat_pack', source: 'manual' });
      await Events.paywallDismissed({ paywall: 'subscription', source: 'gated' });

      expect(logged()).toEqual([
        { name: 'paywall_viewed', params: { paywall: 'chat_pack', source: 'manual' } },
        { name: 'paywall_dismissed', params: { paywall: 'subscription', source: 'gated' } },
      ]);
    });
  });

  describe('trackInteraction', () => {
    it('logs one ui_interaction event with normalised values', async () => {
      await trackInteraction({ screen: 'birth_chart', feature: 'Breakdown Tab', action: 'select', item: 'Aspects' });

      expect(logged()).toEqual([
        {
          name: 'ui_interaction',
          params: { screen: 'birth_chart', feature: 'breakdown_tab', action: 'select', item: 'aspects' },
        },
      ]);
    });

    // An empty `item` dimension is noise in every breakdown — leave it unset.
    it('omits item when there is none', async () => {
      await trackInteraction({ screen: 'home', feature: 'view_chart', action: 'tap' });
      await trackInteraction({ screen: 'home', feature: 'view_chart', action: 'tap', item: '' });

      for (const { params } of logged()) expect(params).not.toHaveProperty('item');
    });

    it('never throws when the SDK rejects', async () => {
      (fbLogEvent as jest.Mock).mockRejectedValueOnce(new Error('boom'));
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

      await expect(
        trackInteraction({ screen: 'transits', feature: 'house_card', action: 'expand' }),
      ).resolves.toBeUndefined();
      warn.mockRestore();
    });
  });
});
