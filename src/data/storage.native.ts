import 'expo-sqlite/localStorage/install';

const KEY = 'gionho.household.v1';

export function readRaw(): string | null {
  return globalThis.localStorage.getItem(KEY);
}

export function writeRaw(value: string): void {
  globalThis.localStorage.setItem(KEY, value);
}
