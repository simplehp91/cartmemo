import * as Crypto from 'expo-crypto';
import { Platform } from 'react-native';

/**
 * SHA-256 of the image bytes. Returns '' when the bytes cannot be read: a path is not a safe stand-in,
 * because the picker copies the same photo to a new cache file every time, so it would never dedupe.
 */
export async function hashImage(uri: string): Promise<string> {
  try {
    if (Platform.OS === 'web') {
      const digest = await crypto.subtle.digest('SHA-256', await (await fetch(uri)).arrayBuffer());
      return hex(new Uint8Array(digest));
    }
    const { File } = await import('expo-file-system');
    const bytes = await new File(uri).bytes();
    return hex(new Uint8Array(await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, bytes)));
  } catch {
    try {
      // Second route: read through fetch (works for file:// and content:// on native).
      const digest = await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, await (await fetch(uri)).arrayBuffer());
      return hex(new Uint8Array(digest));
    } catch (error) {
      console.warn('image hash failed', error);
      return '';
    }
  }
}

function hex(bytes: Uint8Array): string {
  return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}
