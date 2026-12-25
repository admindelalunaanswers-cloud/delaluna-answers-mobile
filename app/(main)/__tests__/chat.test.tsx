import React from 'react';
import { AccessibilityInfo, Alert } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

import ChatScreen from '@/app/(main)/chat';
import { REPLY_ANNOUNCEMENTS } from '@/src/hooks/use-reply-announcements';
import {
  deleteChatSession,
  sendChatMessage,
  subscribeToChatHistory,
  subscribeToChatSessions,
  type ChatMessageDoc,
  type SavedChatSession,
} from '@/src/services/chat.service';

// ── Data layer ────────────────────────────────────────────────────────────────

jest.mock('@/firebaseConfig', () => ({ app: {}, auth: {}, db: {}, functions: {} }));

// Keep the pure helpers real (day ids, draw derivation, error classes) and stub
// only what talks to Firestore. The subscribe stubs capture their callbacks so a
// test can deliver snapshots.
jest.mock('@/src/services/chat.service', () => ({
  ...jest.requireActual('@/src/services/chat.service'),
  subscribeToChatHistory: jest.fn(() => jest.fn()),
  subscribeToChatSessions: jest.fn(() => jest.fn()),
  subscribeToChatUsage: jest.fn(() => jest.fn()),
  sendChatMessage: jest.fn(() => Promise.resolve()),
  retryChatMessage: jest.fn(() => Promise.resolve()),
  deleteChatSession: jest.fn(() => Promise.resolve()),
  resumeChatSession: jest.fn(() => Promise.resolve()),
  saveChatAndClear: jest.fn(() => Promise.resolve()),
}));
jest.mock('@/src/services/connection-context.service', () => ({
  buildConnectionContextSummary: jest.fn(() => Promise.resolve(null)),
}));
jest.mock('@/src/services/natal-chart-breakdown.service', () => ({
  buildNatalChartSummary: jest.fn(() => ''),
}));
jest.mock('@/src/services/tarotCache.service', () => ({
  getRevealedChatDraws: jest.fn(() => Promise.resolve([])),
  markChatDrawRevealed: jest.fn(() => Promise.resolve()),
}));
jest.mock('@/src/services/revenuecat.service', () => ({ purchasedChatCredits: () => 0 }));
jest.mock('@/src/services/analytics.service', () => ({
  Events: { chatMessageSent: jest.fn(), chatRetry: jest.fn(), tarotDrawn: jest.fn() },
  trackInteraction: jest.fn(),
}));
jest.mock('@/src/services/crashlytics.service', () => ({ recordError: jest.fn() }));

// ── Contexts and hooks ────────────────────────────────────────────────────────

// Every value is created once, as the real providers do. A fresh `authUser` per
// render re-runs the screen's [authUser] effects on every render — the
// revealed-draws load then sets state, renders, and loops forever.
jest.mock('@/src/context/user-context', () => {
  const value = {
    authUser: { uid: 'uid-1' },
    userDoc: { timezoneOffsetMinutes: 0 },
    moderation: null,
  };
  return { useUser: () => value };
});
jest.mock('@/src/context/horoscope-context', () => {
  const value = { chartDetails: null };
  return { useHoroscope: () => value };
});
jest.mock('@/src/context/admin-context', () => {
  const value = { dailyChatLimit: 3, premiumDailyChatLimit: 10 };
  return { useAdmin: () => value };
});
jest.mock('@/src/context/revenuecat-context', () => {
  const value = {
    isAdmin: false,
    hasFullAccess: false,
    customerInfo: null,
    isDevMode: false,
    loading: false,
    presentChatPackPaywall: jest.fn(),
    refresh: jest.fn(),
  };
  return { useRevenueCat: () => value };
});
jest.mock('@/src/context/theme-context', () => {
  const { createContext } = jest.requireActual('react');
  return {
    ThemeContext: createContext({
      theme: { isDark: true, colors: { headerBg: '#000', headerText: '#fff' } },
    }),
  };
});
jest.mock('@/src/hooks/use-screen-perf-log', () => {
  const value = { markReady: jest.fn(), logOp: jest.fn(), logError: jest.fn() };
  return { useScreenPerfLog: () => value };
});
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual('react');
  return {
    useFocusEffect: (cb: () => void) => useEffect(() => cb(), [cb]),
    useIsFocused: () => mockFocused.current,
  };
});

// Whether the Chat tab is focused; a test can flip it.
const mockFocused = { current: true };

// ── Components ────────────────────────────────────────────────────────────────

// HeaderNav stays real — the history and new-chat buttons are its labels.
jest.mock('@/src/components/chat/tarot-draw.component', () => () => null);
jest.mock('@/src/components/connection-picker-sheet', () => () => null);
jest.mock('@/src/components/shared/consumable-placeholder.component', () => () => null);
jest.mock('@/src/components/shared/paygate-overlay.component', () => {
  const { View } = require('react-native');
  return function MockPaygateOverlay({ children }: { children: React.ReactNode }) {
    return <View>{children}</View>;
  };
});
// Both rely on the automatic JSX runtime; ts-jest compiles with the classic one.
jest.mock('@/src/components/themed-text', () => {
  const { Text } = require('react-native');
  return { ThemedText: Text };
});
jest.mock('@/src/components/themed-view', () => {
  const { View } = require('react-native');
  return { ThemedView: View };
});
jest.mock('expo-status-bar', () => ({ StatusBar: () => null }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
// jest.setup.js mocks NativeEventEmitter, so Keyboard.addListener returns
// undefined and KeyboardAvoidingView throws removing it on unmount.
jest.mock('react-native/Libraries/Components/Keyboard/KeyboardAvoidingView', () => {
  const { View } = jest.requireActual('react-native');
  return { __esModule: true, default: View };
});

// ── Helpers ───────────────────────────────────────────────────────────────────

const message = (id: string, state: Partial<ChatMessageDoc> = {}): ChatMessageDoc => ({
  id,
  prompt: 'p',
  userMessage: 'Will it rain on my parade?',
  response: null,
  isPending: false,
  isError: false,
  createdAt: new Date(),
  mode: 'astrology',
  ...state,
});

/** Delivers a chat-history snapshot to the screen's listener. */
const deliverThread = async (msgs: ChatMessageDoc[]) => {
  const onSnapshot = (subscribeToChatHistory as jest.Mock).mock.calls.at(-1)[1];
  await act(async () => {
    onSnapshot(msgs);
  });
};

const deliverSessions = async (sessions: SavedChatSession[]) => {
  const onSnapshot = (subscribeToChatSessions as jest.Mock).mock.calls.at(-1)[1];
  await act(async () => {
    onSnapshot(sessions);
  });
};

const renderChat = async () => {
  await render(<ChatScreen />);
  await act(async () => {}); // settle the mount-time storage reads
};

describe('ChatScreen', () => {
  let announce: jest.SpyInstance;
  let alertSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    announce = jest
      .spyOn(AccessibilityInfo, 'announceForAccessibility')
      .mockImplementation(() => {});
    alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  });

  afterEach(() => {
    announce.mockRestore();
    alertSpy.mockRestore();
  });

  // Icon-only, so the screen's main action used to be read as nothing.
  it('names the Send button and reports when it is disabled', async () => {
    await renderChat();

    const send = screen.getByRole('button', { name: 'Send' });
    expect(send).toBeDisabled();

    await fireEvent.changeText(screen.getByLabelText('Message Delaluna'), 'Is today lucky?');
    expect(screen.getByRole('button', { name: 'Send' })).toBeEnabled();
  });

  // The circle is 40pt; the hit slop is what makes it a 44pt-plus target.
  it('gives Send a touch target larger than the circle', async () => {
    await renderChat();

    expect(screen.getByRole('button', { name: 'Send' }).props.hitSlop).toEqual({
      top: 4, bottom: 4, left: 4, right: 4,
    });
  });

  it('sends the typed question', async () => {
    await renderChat();
    await fireEvent.changeText(screen.getByLabelText('Message Delaluna'), 'Is today lucky?');

    await fireEvent.press(screen.getByRole('button', { name: 'Send' }));
    await act(async () => {});

    expect(sendChatMessage).toHaveBeenCalledWith(
      expect.objectContaining({ uid: 'uid-1', userMessage: 'Is today lucky?' }),
    );
  });

  // The question used to appear only once the callable returned and the
  // snapshot after it landed — a second or more of a tap doing nothing.
  describe('shows the question before the send finishes', () => {
    const q = 'What energies are influencing me right now?'; // one of the first five shown
    let finish: (err?: Error) => void;

    beforeEach(() => {
      (sendChatMessage as jest.Mock).mockImplementationOnce(
        () =>
          new Promise<void>((resolve, reject) => {
            finish = (err) => (err ? reject(err) : resolve());
          }),
      );
    });

    it('on a suggestion tap, with Delaluna typing', async () => {
      await renderChat();
      await deliverThread([]);

      await fireEvent.press(screen.getByText(q));
      await act(async () => {});

      expect(screen.getByLabelText(`You: ${q}`)).toBeTruthy();
      expect(screen.getByLabelText('Delaluna is typing')).toBeTruthy();
      await act(async () => finish());
    });

    it('hands over to the real document without doubling it', async () => {
      await renderChat();
      await deliverThread([]);
      await fireEvent.press(screen.getByText(q));
      await act(async () => {});

      await deliverThread([message('m1', { userMessage: q, isPending: true })]);
      await act(async () => finish());

      expect(screen.getAllByLabelText(`You: ${q}`)).toHaveLength(1);
    });

    it('takes it back off screen when the send fails', async () => {
      await renderChat();
      await deliverThread([]);
      await fireEvent.press(screen.getByText(q));
      await act(async () => {});

      await act(async () => finish(new Error('unavailable')));

      expect(screen.queryByLabelText(`You: ${q}`)).toBeNull();
      // The question goes back in the composer rather than being lost.
      expect(screen.getByLabelText('Message Delaluna')).toHaveProp('value', q);
    });

    // A document from something else — a retry's replacement — is a new id too.
    it('is not replaced by a different new document', async () => {
      await renderChat();
      await deliverThread([]);
      await fireEvent.press(screen.getByText(q));
      await act(async () => {});

      await deliverThread([message('m9', { userMessage: 'Something else?' })]);

      expect(screen.getByLabelText(`You: ${q}`)).toBeTruthy();
      await act(async () => finish());
    });

    // The cards come with the real document; typing first and then vanishing
    // behind the shuffle is what the draw hold exists to avoid.
    it('holds the reply row for a tarot question', async () => {
      await renderChat();
      await deliverThread([]);
      await fireEvent.press(screen.getByRole('tab', { name: 'Tarot' }));
      await fireEvent.press(screen.getByText(q));
      await act(async () => {});

      expect(screen.getByLabelText(`You: ${q}`)).toBeTruthy();
      expect(screen.queryByLabelText('Delaluna is typing')).toBeNull();
      await act(async () => finish());
    });

    // A dead listener would otherwise leave the typing bubble up for good, and
    // past the stuck threshold offer a Retry with no document behind it.
    it('drops the placeholder if its document never arrives', async () => {
      jest.useFakeTimers();
      try {
        await renderChat();
        await deliverThread([]);
        await fireEvent.press(screen.getByText(q));
        await act(async () => {});
        await act(async () => finish());
        expect(screen.getByLabelText(`You: ${q}`)).toBeTruthy();
        expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();

        await act(async () => {
          jest.advanceTimersByTime(15_000);
        });

        expect(screen.queryByLabelText(`You: ${q}`)).toBeNull();
      } finally {
        jest.useRealTimers();
      }
    });
  });

  // Bubble side and colour are the only signal of who is speaking.
  it('says who is speaking in each bubble, without the markup', async () => {
    await renderChat();
    await deliverThread([message('m1', { response: 'The stars say **yes**.' })]);

    expect(screen.getByLabelText('You: Will it rain on my parade?')).toBeTruthy();
    expect(screen.getByLabelText('Delaluna: The stars say yes.')).toBeTruthy();
  });

  it('says Delaluna is typing while an answer is on its way', async () => {
    await renderChat();
    await deliverThread([message('m1', { isPending: true })]);

    expect(screen.getByLabelText('Delaluna is typing')).toBeTruthy();
  });

  it('announces the answer when it lands', async () => {
    await renderChat();
    await deliverThread([message('m1', { isPending: true })]);
    await deliverThread([message('m1', { response: 'Yes.' })]);

    expect(announce).toHaveBeenCalledWith(REPLY_ANNOUNCEMENTS.replied);
  });

  it('gives Retry a button role', async () => {
    await renderChat();
    await deliverThread([message('m1', { isError: true })]);

    expect(screen.getByRole('button', { name: 'Retry' })).toBeTruthy();
  });

  it('labels the header buttons', async () => {
    await renderChat();

    expect(screen.getByRole('button', { name: 'Chat history' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'New chat' })).toBeTruthy();
  });

  // Icon glyphs joined the derived label on iOS as an empty part (", Tarot"),
  // and the mocked icon renders nothing, so check the label is set outright.
  it('names the icon-and-text controls outright', async () => {
    await renderChat();

    expect(screen.getByRole('tab', { name: 'Astrology' })).toHaveProp('accessibilityLabel', 'Astrology');
    expect(screen.getByRole('tab', { name: 'Tarot' })).toHaveProp('accessibilityLabel', 'Tarot');
    expect(screen.getByRole('button', { name: 'Add a Connection' })).toHaveProp(
      'accessibilityLabel',
      'Add a Connection',
    );
  });

  describe('export', () => {
    // Nothing answered yet means nothing to export — a button that opened an
    // empty sheet would be a dead end.
    it('offers Export only once a question has been answered', async () => {
      await renderChat();
      await deliverThread([message('m1', { isPending: true })]);
      expect(screen.queryByRole('button', { name: 'Export chat' })).toBeNull();

      await deliverThread([message('m1', { response: 'Yes.' })]);
      expect(screen.getByRole('button', { name: 'Export chat' })).toBeTruthy();
    });

    it('shows the tip once, and retires it when Export is used', async () => {
      await renderChat();
      await deliverThread([message('m1', { response: 'Yes.' })]);

      expect(screen.getByText('Export this chat as text, PDF or an image')).toBeTruthy();

      await fireEvent.press(screen.getByRole('button', { name: 'Export chat' }));
      await act(async () => {});

      expect(screen.queryByText('Export this chat as text, PDF or an image')).toBeNull();
      expect(AsyncStorage.setItem).toHaveBeenCalledWith('chat_export_tip_seen_v1', '1');
      expect(screen.getByRole('header', { name: 'Export chat' })).toBeTruthy();
    });

    // Chat stays mounted as a tab; the first answer can land while the user is
    // elsewhere, and the tip announced itself over that screen.
    it('holds the tip back while Chat is not the focused tab', async () => {
      mockFocused.current = false;
      try {
        await renderChat();
        await deliverThread([message('m1', { response: 'Yes.' })]);

        expect(screen.queryByText('Export this chat as text, PDF or an image')).toBeNull();
        expect(announce).not.toHaveBeenCalledWith('Tip: Export this chat as text, PDF or an image');
      } finally {
        mockFocused.current = true;
      }
    });

    it('stays quiet for someone who has already seen the tip', async () => {
      (AsyncStorage.getItem as jest.Mock).mockResolvedValueOnce('1');
      await renderChat();
      await deliverThread([message('m1', { response: 'Yes.' })]);

      expect(screen.queryByText('Export this chat as text, PDF or an image')).toBeNull();
    });
  });

  describe('chat history', () => {
    const SESSION: SavedChatSession = {
      id: 's1',
      title: 'Career questions',
      savedAt: new Date('2026-10-20T12:00:00Z'),
      messages: [{ userMessage: 'Should I move?', response: 'Yes.', createdAt: new Date() }],
    } as SavedChatSession;

    const openHistory = async () => {
      await renderChat();
      await deliverSessions([SESSION]);
      await fireEvent.press(screen.getByRole('button', { name: 'Chat history' }));
    };

    it('labels the close button and the heading', async () => {
      await openHistory();

      expect(screen.getByRole('header', { name: 'Chat History' })).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Close chat history' })).toBeTruthy();
    });

    /**
     * The trash icon was nested inside the row's own touchable, which VoiceOver
     * collapses into one element — so it could not be reached. It also deleted
     * on a single tap, with no way back.
     */
    it('makes delete reachable on its own, and confirms first', async () => {
      await openHistory();

      await fireEvent.press(screen.getByRole('button', { name: 'Delete Career questions' }));
      expect(deleteChatSession).not.toHaveBeenCalled();
      expect(alertSpy).toHaveBeenCalledWith(
        'Delete saved chat?',
        '"Career questions" will be removed.',
        expect.any(Array),
      );

      const buttons = alertSpy.mock.calls[0][2] as { text: string; onPress?: () => void }[];
      await act(async () => {
        buttons.find((b) => b.text === 'Delete')!.onPress!();
      });
      expect(deleteChatSession).toHaveBeenCalledWith('uid-1', 's1');
    });

    // A stored message holds a question and its reply — two messages, not one.
    it('says how long chats stay in history', async () => {
      await openHistory();

      expect(
        screen.getByText('Chats stay in your history for 60 days. Export one to keep it.'),
      ).toBeTruthy();
    });

    it('counts the question and the reply separately', async () => {
      await openHistory();

      expect(screen.getByText(/2 messages/)).toBeTruthy();
    });

    it('exports a saved chat without opening it', async () => {
      await openHistory();

      await fireEvent.press(screen.getByRole('button', { name: 'Export Career questions' }));
      await act(async () => {});

      expect(screen.getByRole('header', { name: 'Export chat' })).toBeTruthy();
      // The sheet's summary card, not the row behind it.
      expect(screen.getByText(/^Astrology · .+ · 2 messages$/)).toBeTruthy();
    });

    it('exports from inside an opened saved chat', async () => {
      await openHistory();
      await fireEvent.press(screen.getByRole('button', { name: /^Career questions/ }));

      await fireEvent.press(screen.getByRole('button', { name: 'Export chat' }));
      await act(async () => {});

      expect(screen.getByRole('header', { name: 'Export chat' })).toBeTruthy();
      expect(screen.getByText(/^Astrology · .+ · 2 messages$/)).toBeTruthy();
    });

    it('labels both speakers in a saved conversation', async () => {
      await openHistory();
      await fireEvent.press(screen.getByRole('button', { name: /^Career questions/ }));

      expect(screen.getByLabelText('You: Should I move?')).toBeTruthy();
      expect(screen.getByLabelText('Delaluna: Yes.')).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Back to chat history' })).toBeTruthy();
    });
  });
});
