import { Platform } from 'react-native';

/**
 * Stable UI-test ids. `testID` alone is enough on iOS (it becomes the
 * accessibility identifier, and keeping the visible text readable by
 * VoiceOver and by Maestro). Android Maestro only sees the id when it is
 * also the accessibility label, so that override stays Android-only.
 */
export function testLabel(id: string | undefined): string | undefined {
  return Platform.OS === 'android' ? id : undefined;
}
