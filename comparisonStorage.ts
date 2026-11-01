import AsyncStorage from '@react-native-async-storage/async-storage';
import { COMPARISON_STORAGE_KEY, restoreComparisons, serializeComparisons } from './comparison';
import type { ProductOffer } from './prices';

let pending: Promise<void> = Promise.resolve();
const PRICE_DIAGNOSTICS_KEY = 'shamel.price-diagnostics.v1';
export async function loadComparisons(): Promise<ProductOffer[]> { return restoreComparisons(await AsyncStorage.getItem(COMPARISON_STORAGE_KEY)); }
export function saveComparisons(items: ProductOffer[]): Promise<void> {
  const json = serializeComparisons(items);
  pending = pending.catch(() => {}).then(() => AsyncStorage.setItem(COMPARISON_STORAGE_KEY, json));
  return pending;
}

export async function recordPriceFailure(host: string, code: 'invalid-message' | 'no-webview'): Promise<void> {
  const safeHost = /^(?:[a-z0-9-]+\.)+[a-z]{2,}$/i.test(host) ? host.toLowerCase() : 'unknown';
  try {
    const raw = await AsyncStorage.getItem(PRICE_DIAGNOSTICS_KEY);
    const previous = raw ? JSON.parse(raw) : [];
    const entries = Array.isArray(previous) ? previous.filter(item => item && typeof item.host === 'string' && typeof item.code === 'string').slice(-19) : [];
    entries.push({ host: safeHost, code, at: new Date().toISOString() });
    await AsyncStorage.setItem(PRICE_DIAGNOSTICS_KEY, JSON.stringify(entries));
  } catch { /* Diagnostics must never block browsing or expose page content. */ }
}
