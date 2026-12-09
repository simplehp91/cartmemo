import { Platform } from 'react-native';

/**
 * Stable UI-test ids. `testID` alone is enough on iOS (it becomes the
 * accessibility identifier, and keeping the visible text readable by
 * VoiceOver and by Maestro). Android Maestro only sees the id when it is
 * also the accessibility label, so that override stays Android-only.
 */
export function testLabel(id: string | undefined): string | undefined {
  // Only in test builds (demo seed). Real builds keep the localized accessibility labels for TalkBack.
  return Platform.OS === 'android' && process.env.EXPO_PUBLIC_DEMO_SEED === '1' ? id : undefined;
}
