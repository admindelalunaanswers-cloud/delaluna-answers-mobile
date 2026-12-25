import { act, fireEvent } from '@testing-library/react-native';

// Taken at import, before a test can install fake timers over it.
const realSetImmediate = globalThis.setImmediate;

/**
 * Presses `element` and flushes React, without waiting for the press handler's
 * own promise to settle.
 *
 * RNTL 14's `fireEvent` resolves only once the handler's promise does. A test
 * that holds the handler's work pending on purpose, to look at the in-flight
 * state (a busy button, a double press), would never get past
 * `await fireEvent.press(...)`. This is the v13 behaviour those tests were
 * written against: fire, flush, look.
 *
 * The press's own `act` must finish before the flush starts: two overlapping
 * `act` scopes leave React's act queue stuck, and every later `render` in the
 * file then comes back empty. That `act` settles in microtasks, so one real
 * macrotask is enough to get past it — a real one, so tests on fake timers
 * work too.
 */
export async function pressWithoutAwaitingHandler(
  element: Parameters<typeof fireEvent.press>[0],
): Promise<void> {
  fireEvent.press(element).catch(() => {});
  await new Promise<void>((resolve) => realSetImmediate(resolve));
  await act(async () => {});
}
