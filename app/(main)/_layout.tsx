import { router, Tabs, usePathname } from 'expo-router';
import { useEffect } from 'react';
import { AppState, useWindowDimensions, View } from 'react-native';

import { IconSymbol } from '@/src/components/ui/icon-symbol';
import TourOverlay, { useTourCoversScreen } from '@/src/components/tour/tour-overlay';
import { tourTabButton } from '@/src/components/tour/tour-tab-button';
import WhatsNewSheet from '@/src/components/whats-new-sheet';
import { TOUR_TARGETS } from '@/src/constants/tour';
import { useTour } from '@/src/context/tour-context';
import { useTheme } from '@/src/hooks/use-theme';
import { useWhatsNew } from '@/src/hooks/use-whats-new';
import { logger } from '@/src/utils/logger';

/**
 * Shown on the Home tab only: a push that deep-links to Chat or a connection
 * opens that screen, and the sheet waits for the next visit to Home.
 */
function WhatsNewOnHome() {
  const pathname = usePathname();
  const { visible, release, items, close, openItem } = useWhatsNew(pathname === '/');
  return (
    <WhatsNewSheet
      visible={visible}
      release={release}
      items={items}
      onClose={close}
      onItemPress={(item) => {
        openItem(item);
        if (item.cta) router.push(item.cta.route);
      }}
    />
  );
}

/** Delay before the ATT prompt, so it doesn't land on the very first frame. */
const ATT_PROMPT_DELAY_MS = 1500;

/**
 * Asks for App Tracking Transparency once the user is in the app proper: never
 * over the welcome / sign-up flow, and never while the first-run tour is being
 * offered or running, which it would interrupt. iOS shows the prompt at most
 * once per install, so this does nothing on later launches.
 */
function useTrackingPrompt() {
  const { status: tourStatus } = useTour();
  useEffect(() => {
    if (tourStatus !== 'idle') return;
    const timer = setTimeout(() => {
      // iOS drops a request made while the app isn't active.
      if (AppState.currentState !== 'active') return;
      import('@/src/services/tracking.service')
        .then(({ requestTrackingConsent }) => requestTrackingConsent())
        .catch(logger.catchAsync('att_request'));
    }, ATT_PROMPT_DELAY_MS);
    return () => clearTimeout(timer);
  }, [tourStatus]);
}

// The tour spotlights these two tabs' whole buttons.
const ConnectionsTabButton = tourTabButton(TOUR_TARGETS.tabConnections);
const TransitsTabButton = tourTabButton(TOUR_TARGETS.tabTransits);

export default function TabLayout() {
  const { theme: { colors: C } } = useTheme();
  const { width } = useWindowDimensions();
  // Scale icon size from base 28 on 375px width, clamped between 22–36
  const iconSize = Math.round(Math.min(Math.max((width / 375) * 28, 22), 36));
  // While the tour covers the screen, the app under it is out of reach for
  // TalkBack too (iOS gets that from the overlay's accessibilityViewIsModal).
  const tourCovers = useTourCoversScreen();
  useTrackingPrompt();

  return (
    <>
      <View
        style={{ flex: 1 }}
        importantForAccessibility={tourCovers ? 'no-hide-descendants' : 'auto'}
        accessibilityElementsHidden={tourCovers}
      >
      <Tabs
        screenOptions={{
          tabBarActiveTintColor: C.activeTab,
          tabBarInactiveTintColor: C.inactiveTabs,
          headerShown: false,
          sceneStyle: { backgroundColor: 'transparent' },
          tabBarStyle: {
              backgroundColor: C.headerBg,
              borderTopColor: 'transparent',
            },
        }}>
        <Tabs.Screen
          name="index"
          options={{
            title: 'Home',
            tabBarIcon: ({ color }) => <IconSymbol name={require('@/src/assets/tabs/home.png')} size={iconSize} color={color} />,
          }}
        />
        <Tabs.Screen
          name="connections"
          options={{
            title: 'Connections',
            tabBarButton: ConnectionsTabButton,
            tabBarIcon: ({ color }) => <IconSymbol name={require('@/src/assets/tabs/connections.png')} size={iconSize} color={color} />,
          }}
        />
        <Tabs.Screen
          name="transits"
          options={{
            title: 'Transits',
            tabBarButton: TransitsTabButton,
            tabBarIcon: ({ color }) => <IconSymbol name={require('@/src/assets/tabs/transits.png')} size={iconSize} color={color} />,
          }}
        />
        <Tabs.Screen
          name="chat"
          options={{
            title: 'Chat',
            tabBarIcon: ({ color }) => <IconSymbol name={require('@/src/assets/tabs/chat.png')} size={iconSize} color={color} />,
          }}
        />
      </Tabs>
      </View>
      <WhatsNewOnHome />
      <TourOverlay />
    </>
  );
}
