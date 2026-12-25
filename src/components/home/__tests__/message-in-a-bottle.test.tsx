import React from 'react';
import { logEvent } from '@react-native-firebase/analytics';
import { fireEvent, render, screen } from '@testing-library/react-native';

import MessageInABottleComponent from '@/src/components/home/message-in-a-bottle.component';

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('@/src/constants/strings', () => ({ MESSAGE_IN_A_BOTTLE_RESPONSES: ['The universe heard you.'] }));

const mockHarm = jest.fn((_text: string): string | null => null);
jest.mock('@/src/utils/harm-filter', () => ({
  checkForHarm: (text: string) => mockHarm(text),
  HARM_ALERTS: { selfHarm: { title: 'Title', message: 'Message' } },
}));

const events = () => (logEvent as jest.Mock).mock.calls.map(([, name, params]) => ({ name, params }));

describe('MessageInABottleComponent', () => {
  beforeEach(() => {
    (logEvent as jest.Mock).mockClear();
    mockHarm.mockReturnValue(null);
  });

  // A count of sends and nothing else: the message never leaves the device.
  it('logs a send with no params', async () => {
    await render(<MessageInABottleComponent placeholder="Message to the universe" />);
    await fireEvent.changeText(screen.getByLabelText('Message to the universe'), 'Something private');
    await fireEvent.press(screen.getByRole('button', { name: 'Send message' }));

    expect(events()).toEqual([{ name: 'message_bottle_sent', params: undefined }]);
  });

  // Which harm category fired is sensitive, so a blocked attempt logs nothing.
  it('logs nothing when the harm filter blocks the message', async () => {
    mockHarm.mockReturnValue('selfHarm');
    await render(<MessageInABottleComponent placeholder="Message to the universe" />);
    await fireEvent.changeText(screen.getByLabelText('Message to the universe'), 'blocked text');
    await fireEvent.press(screen.getByRole('button', { name: 'Send message' }));

    expect(events()).toEqual([]);
  });

  // Icon-only, so it had no name.
  it('names Send and reports it disabled until there is a message', async () => {
    await render(<MessageInABottleComponent placeholder="Message to the universe" />);

    expect(screen.getByRole('button', { name: 'Send message' })).toBeDisabled();
    await fireEvent.changeText(screen.getByLabelText('Message to the universe'), 'Hello');
    expect(screen.getByRole('button', { name: 'Send message' })).toBeEnabled();
  });

  // The circle is ~32pt; the hit slop is what makes it a 44pt target.
  it('gives Send a touch target larger than the circle', async () => {
    await render(<MessageInABottleComponent placeholder="Message to the universe" />);

    expect(screen.getByRole('button', { name: 'Send message' }).props.hitSlop).toEqual({
      top: 6, bottom: 6, left: 6, right: 6,
    });
  });

  // "Tap anywhere to close" meant nothing without sight of the screen.
  it('reads the reply as one button that closes it', async () => {
    await render(<MessageInABottleComponent placeholder="Message to the universe" />);
    await fireEvent.changeText(screen.getByLabelText('Message to the universe'), 'Hello');
    await fireEvent.press(screen.getByRole('button', { name: 'Send message' }));

    const reply = screen.getByRole('button', { name: 'The universe heard you.' });
    expect(reply.props.accessibilityHint).toBe('Closes the message');
  });
});
