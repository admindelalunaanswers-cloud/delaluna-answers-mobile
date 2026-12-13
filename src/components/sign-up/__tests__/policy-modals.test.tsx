import React from 'react';
import { Alert, ImageBackground, Linking, Modal, ScrollView } from 'react-native';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import PolicyModal from '@/src/components/sign-up/policy-modals';
import { privacyPolicy, termsAndConditions } from '@/src/assets/legal/legal-texts';

const THEME_IMAGE = { uri: 'theme-background' };

// HeaderNav and the modal both read the theme; the real context imports
// firebaseConfig, which throws under Jest.
jest.mock('@/src/context/theme-context', () => {
  const { createContext } = jest.requireActual('react');
  return {
    ThemeContext: createContext({
      theme: {
        isDark: true,
        backgroundImage: { uri: 'theme-background' },
        colors: { headerBg: '#000', headerText: '#fff' },
      },
    }),
  };
});
jest.mock('@/src/components/themed-text', () => {
  const { Text } = jest.requireActual('react-native');
  return { ThemedText: Text };
});
jest.mock('@/src/components/themed-view', () => {
  const { View } = jest.requireActual('react-native');
  return { ThemedView: View };
});
jest.mock('expo-status-bar', () => ({ StatusBar: () => null }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

const POLICY = `# Privacy Policy

We respect your privacy. See the [Terms of Service](#terms-of-service).

## Data we collect

Birth details.`;

const renderModal = (onClose = jest.fn(), onLinkPress = jest.fn()) =>
  render(
    <PolicyModal
      visible
      onClose={onClose}
      title="Privacy Policy"
      textContent={POLICY}
      onLinkPress={onLinkPress}
    />,
  );

describe('PolicyModal', () => {
  // Without onRequestClose the Android back button did nothing here.
  it('closes on the Android back button', () => {
    const onClose = jest.fn();
    renderModal(onClose);

    screen.UNSAFE_getByType(Modal).props.onRequestClose();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  // A Modal is its own window, so the app's background never reached it and
  // the policy showed on plain white.
  it('draws the theme background behind the policy', () => {
    renderModal();

    expect(screen.UNSAFE_getByType(ImageBackground).props.source).toEqual(THEME_IMAGE);
  });

  it('names Close by what it closes', () => {
    const onClose = jest.fn();
    renderModal(onClose);

    fireEvent.press(screen.getByRole('button', { name: 'Close Privacy Policy' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  // Rendered as plain views and text, so the rotor couldn't jump sections or find links.
  it('exposes markdown headings and links to assistive tech', () => {
    const onLinkPress = jest.fn();
    renderModal(jest.fn(), onLinkPress);

    expect(screen.getAllByRole('header', { name: 'Privacy Policy' }).length).toBeGreaterThan(0);
    expect(screen.getByRole('header', { name: 'Data we collect' })).toBeTruthy();

    fireEvent.press(screen.getByRole('link', { name: 'Terms of Service' }));
    expect(onLinkPress).toHaveBeenCalledWith('#terms-of-service');
  });

  describe('with the shipped documents', () => {
    const show = (textContent: string, title: string, onLinkPress = jest.fn()) => (
      <PolicyModal
        visible
        onClose={jest.fn()}
        title={title}
        textContent={textContent}
        onLinkPress={onLinkPress}
      />
    );

    afterEach(() => jest.restoreAllMocks());

    it('links each document to the other', () => {
      const onLinkPress = jest.fn();
      const view = render(show(privacyPolicy, 'Privacy Policy', onLinkPress));
      fireEvent.press(screen.getAllByRole('link', { name: 'Terms of Service' })[0]);
      expect(onLinkPress).toHaveBeenLastCalledWith('#terms-of-service');

      view.rerender(show(termsAndConditions, 'Terms & Conditions', onLinkPress));
      fireEvent.press(screen.getAllByRole('link', { name: 'Privacy Policy' })[0]);
      expect(onLinkPress).toHaveBeenLastCalledWith('#privacy-policy');
    });

    it('starts the other document at the top', () => {
      const view = render(show(privacyPolicy, 'Privacy Policy'));
      const before = screen.UNSAFE_getByType(ScrollView).instance;
      view.rerender(show(termsAndConditions, 'Terms & Conditions'));
      expect(screen.UNSAFE_getByType(ScrollView).instance).not.toBe(before);
    });

    it('opens the contact email in the mail app, every time it appears', () => {
      const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
      render(show(privacyPolicy, 'Privacy Policy'));

      const emails = screen.getAllByRole('link', { name: 'admin@delalunaanswers.com' });
      expect(emails).toHaveLength(privacyPolicy.split('mailto:').length - 1);
      emails.forEach((email) => fireEvent.press(email));
      expect(openURL).toHaveBeenCalledTimes(emails.length);
      expect(openURL).toHaveBeenCalledWith('mailto:admin@delalunaanswers.com');
    });

    it('shows the address when there is no mail app', async () => {
      jest.spyOn(Linking, 'openURL').mockRejectedValue(new Error('no handler'));
      const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
      render(show(privacyPolicy, 'Privacy Policy'));

      fireEvent.press(screen.getAllByRole('link', { name: 'admin@delalunaanswers.com' })[0]);
      await waitFor(() =>
        expect(alert).toHaveBeenCalledWith('Email unavailable', 'Reach us at admin@delalunaanswers.com'),
      );
    });
  });
});
