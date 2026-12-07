import * as Crypto from 'expo-crypto';
import { Platform } from 'react-native';

export async function hashImage(uri: string): Promise<string> {
  try {
    if (Platform.OS === 'web') {
      const response = await fetch(uri);
      const buffer = await response.arrayBuffer();
      const digest = await crypto.subtle.digest('SHA-256', buffer);
      return hex(new Uint8Array(digest));
    }
    const { File } = await import('expo-file-system');
    const bytes = await new File(uri).bytes();
    const digest = await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, bytes);
    return hex(new Uint8Array(digest));
  } catch {
    return `uri:${uri}`;
  }
}

function hex(bytes: Uint8Array): string {
  return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}
