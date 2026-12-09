import 'expo-sqlite/localStorage/install';

const KEY = 'gionho.household.v1';

function bucket(): Storage | null {
  try {
    if (typeof globalThis.localStorage === 'undefined') return null;
    return globalThis.localStorage;
  } catch {
    return null;
  }
}

export function readRaw(): string | null {
  return bucket()?.getItem(KEY) ?? null;
}

export function writeRaw(value: string): void {
  bucket()?.setItem(KEY, value);
}

export function readKey(key: string): string | null {
  return bucket()?.getItem(key) ?? null;
}

export function writeKey(key: string, value: string): void {
  bucket()?.setItem(key, value);
}
