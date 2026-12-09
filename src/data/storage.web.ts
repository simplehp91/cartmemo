const KEY = 'gionho.household.v1';

export function readRaw(): string | null {
  if (typeof window === 'undefined') return null;
  return window.localStorage.getItem(KEY);
}

export function writeRaw(value: string): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(KEY, value);
}

export function readKey(key: string): string | null {
  if (typeof window === 'undefined') return null;
  return window.localStorage.getItem(key);
}

export function writeKey(key: string, value: string): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(key, value);
}
