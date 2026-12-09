import 'expo-sqlite/localStorage/install';

const KEY = 'gionho.household.v1';

export function readRaw(): string | null {
  return globalThis.localStorage.getItem(KEY);
}

export function writeRaw(value: string): void {
  globalThis.localStorage.setItem(KEY, value);
}

export function readKey(key: string): string | null {
  return globalThis.localStorage.getItem(key);
}

export function writeKey(key: string, value: string): void {
  globalThis.localStorage.setItem(key, value);
}
