const mockSettings = {
  setAutoLogAppEventsEnabled: jest.fn(),
  setAdvertiserIDCollectionEnabled: jest.fn(),
  setAdvertiserTrackingEnabled: jest.fn(() => Promise.resolve(true)),
  initializeSDK: jest.fn(),
};
jest.mock('react-native-fbsdk-next', () => ({ Settings: mockSettings }));

const mockAtt = {
  isAvailable: jest.fn(() => true),
  getTrackingPermissionsAsync: jest.fn(),
  requestTrackingPermissionsAsync: jest.fn(),
};
jest.mock('expo-tracking-transparency', () => mockAtt);

let mockIsProduction = true;
jest.mock('@/src/constants/env', () => ({
  get isProduction() {
    return mockIsProduction;
  },
}));

import { Platform } from 'react-native';

import {
  __resetTrackingForTests,
  initFacebookSdk,
  requestTrackingConsent,
} from '@/src/services/tracking.service';

function setOS(os: 'ios' | 'android') {
  Object.defineProperty(Platform, 'OS', { get: () => os, configurable: true });
}

beforeEach(() => {
  jest.clearAllMocks();
  __resetTrackingForTests();
  mockIsProduction = true;
  setOS('ios');
});

describe('initFacebookSdk', () => {
  it('starts the SDK once with ad-id collection off until consent is known', async () => {
    mockAtt.getTrackingPermissionsAsync.mockResolvedValue({ granted: false, status: 'undetermined' });
    await initFacebookSdk();
    await initFacebookSdk();
    expect(mockSettings.initializeSDK).toHaveBeenCalledTimes(1);
    expect(mockSettings.setAutoLogAppEventsEnabled).toHaveBeenCalledWith(true);
    expect(mockSettings.setAdvertiserIDCollectionEnabled).toHaveBeenCalledWith(false);
    expect(mockSettings.setAdvertiserIDCollectionEnabled).not.toHaveBeenCalledWith(true);
    expect(mockAtt.requestTrackingPermissionsAsync).not.toHaveBeenCalled();
  });

  it('re-applies an earlier ATT grant on iOS', async () => {
    mockAtt.getTrackingPermissionsAsync.mockResolvedValue({ granted: true, status: 'granted' });
    await initFacebookSdk();
    expect(mockSettings.setAdvertiserIDCollectionEnabled).toHaveBeenLastCalledWith(true);
    expect(mockSettings.setAdvertiserTrackingEnabled).toHaveBeenCalledWith(true);
  });

  it('enables ad-id collection on Android without a prompt', async () => {
    setOS('android');
    await initFacebookSdk();
    expect(mockAtt.getTrackingPermissionsAsync).not.toHaveBeenCalled();
    expect(mockSettings.setAdvertiserIDCollectionEnabled).toHaveBeenLastCalledWith(true);
    expect(mockSettings.setAdvertiserTrackingEnabled).not.toHaveBeenCalled();
  });

  it('sends nothing outside production', async () => {
    mockIsProduction = false;
    setOS('android');
    await initFacebookSdk();
    expect(mockSettings.setAutoLogAppEventsEnabled).toHaveBeenCalledWith(false);
    expect(mockSettings.setAdvertiserIDCollectionEnabled).not.toHaveBeenCalledWith(true);
  });
});

describe('requestTrackingConsent', () => {
  it('prompts when undetermined and enables tracking on Allow', async () => {
    mockAtt.getTrackingPermissionsAsync.mockResolvedValue({ status: 'undetermined', granted: false });
    mockAtt.requestTrackingPermissionsAsync.mockResolvedValue({ status: 'granted', granted: true });
    await requestTrackingConsent();
    expect(mockAtt.requestTrackingPermissionsAsync).toHaveBeenCalledTimes(1);
    expect(mockSettings.setAdvertiserIDCollectionEnabled).toHaveBeenCalledWith(true);
    expect(mockSettings.setAdvertiserTrackingEnabled).toHaveBeenCalledWith(true);
  });

  it('leaves tracking off when the user declines', async () => {
    mockAtt.getTrackingPermissionsAsync.mockResolvedValue({ status: 'undetermined', granted: false });
    mockAtt.requestTrackingPermissionsAsync.mockResolvedValue({ status: 'denied', granted: false });
    await requestTrackingConsent();
    expect(mockSettings.setAdvertiserIDCollectionEnabled).not.toHaveBeenCalled();
    expect(mockSettings.setAdvertiserTrackingEnabled).not.toHaveBeenCalled();
  });

  it('does not prompt once the user has answered', async () => {
    mockAtt.getTrackingPermissionsAsync.mockResolvedValue({ status: 'denied', granted: false });
    await requestTrackingConsent();
    expect(mockAtt.requestTrackingPermissionsAsync).not.toHaveBeenCalled();
  });

  it('does nothing on Android', async () => {
    setOS('android');
    await requestTrackingConsent();
    expect(mockAtt.getTrackingPermissionsAsync).not.toHaveBeenCalled();
  });
});
