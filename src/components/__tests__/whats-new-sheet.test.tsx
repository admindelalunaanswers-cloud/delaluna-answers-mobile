import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';

import WhatsNewSheet from '@/src/components/whats-new-sheet';
import type { WhatsNewItem, WhatsNewRelease } from '@/src/constants/whats-new';

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

let mockReduceMotion = false;
jest.mock('@/src/context/accessibility-context', () => ({
  useReducedMotion: () => mockReduceMotion,
  useFontScale: () => 1,
}));

const ITEMS: WhatsNewItem[] = [
  {
    id: 'switch_readers',
    icon: 'swap-horizontal-outline',
    audience: 'all',
    title: 'Switch readers mid-chat',
    body: 'Ask the tarot reader a follow-up.',
    cta: { label: 'Open chat', route: '/(main)/chat' },
  },
  {
    id: 'accessibility_settings',
    icon: 'text-outline',
    audience: 'all',
    title: 'Text size and motion settings',
    body: 'From Profile → Accessibility.',
  },
];

const RELEASE: WhatsNewRelease = {
  id: '3.0.0',
  releasedAt: 0,
  versionLabel: 'Version 3.0',
  title: "What's new in Delaluna",
  subtitle: 'Since you last visited.',
  items: ITEMS,
};

// Test Renderer renders host elements only; RN's Modal keeps its props on a host `Modal`.
const hostModal = () => screen.container.queryAll((n) => n.type === 'Modal')[0];

const renderSheet = async () => {
  const onClose = jest.fn();
  const onItemPress = jest.fn();
  await render(
    <WhatsNewSheet visible release={RELEASE} items={ITEMS} onClose={onClose} onItemPress={onItemPress} />,
  );
  return { onClose, onItemPress };
};

describe('WhatsNewSheet', () => {
  beforeEach(() => {
    mockReduceMotion = false;
  });

  it('marks the title as a heading', async () => {
    await renderSheet();
    expect(screen.getByRole('header', { name: "What's new in Delaluna" })).toBeTruthy();
  });

  it('reads each item as one element, title then body', async () => {
    await renderSheet();
    expect(
      screen.getByLabelText('Switch readers mid-chat. Ask the tarot reader a follow-up.'),
    ).toBeTruthy();
  });

  it('names each link after its item, and only items with one get a link', async () => {
    const { onItemPress } = await renderSheet();
    const links = screen.getAllByRole('link');
    expect(links).toHaveLength(1);

    await fireEvent.press(screen.getByRole('link', { name: 'Open chat: Switch readers mid-chat' }));
    expect(onItemPress).toHaveBeenCalledWith(ITEMS[0]);
  });

  it('closes from Got it, and from the Android back button', async () => {
    const { onClose } = await renderSheet();

    await fireEvent.press(screen.getByRole('button', { name: 'Got it' }));
    expect(onClose).toHaveBeenLastCalledWith('button');

    hostModal().props.onRequestClose();
    expect(onClose).toHaveBeenLastCalledWith('back');
  });

  it('keeps the backdrop out of the screen-reader order', async () => {
    await renderSheet();
    const unnamed = screen.container.queryAll(
      (n) =>
        typeof n.type === 'string' &&
        n.props.accessible === true &&
        !n.props.accessibilityRole &&
        !n.props.accessibilityLabel,
    );
    expect(unnamed).toHaveLength(0);
  });

  it('is announced as a modal on iOS', async () => {
    await renderSheet();
    const modalViews = screen.container.queryAll(
      (n) => typeof n.type === 'string' && n.props.accessibilityViewIsModal === true,
    );
    expect(modalViews.length).toBeGreaterThan(0);
  });

  it('fades instead of sliding under Reduce Motion', async () => {
    await renderSheet();
    expect(hostModal().props.animationType).toBe('slide');

    mockReduceMotion = true;
    await renderSheet();
    expect(hostModal().props.animationType).toBe('fade');
  });
});
