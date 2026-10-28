import AsyncStorage from '@react-native-async-storage/async-storage';
import { BrowserState, restore, serialize, STORAGE_KEY } from './browser';
let pending: Promise<void> = Promise.resolve();
export async function loadState() { return restore(await AsyncStorage.getItem(STORAGE_KEY)); }
export function saveState(state: BrowserState): Promise<void> {
  const json = serialize(state);
  pending = pending.catch(() => {}).then(() => AsyncStorage.setItem(STORAGE_KEY, json));
  return pending;
}
