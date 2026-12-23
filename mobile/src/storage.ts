/**
 * On-device persistence:
 *  - token + server URL: expo-secure-store (keychain/keystore)
 *  - lists cache + action queue + preferences: AsyncStorage
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { QueuedAction, QueueStore } from './queue';
import { Lang } from './labels';

const TOKEN_KEY = 'wassel_token';
const SERVER_KEY = 'wassel_server_url';
const QUEUE_KEY = 'wassel_action_queue_v1';
const LANG_KEY = 'wassel_lang';

export const secureToken = {
  get: () => SecureStore.getItemAsync(TOKEN_KEY).catch(() => null),
  set: (v: string) => SecureStore.setItemAsync(TOKEN_KEY, v),
  clear: () => SecureStore.deleteItemAsync(TOKEN_KEY).catch(() => {}),
};

export const serverUrlStore = {
  get: () => SecureStore.getItemAsync(SERVER_KEY).catch(() => null),
  set: (v: string) => SecureStore.setItemAsync(SERVER_KEY, v),
};

export const queueStore: QueueStore = {
  async load() {
    const raw = await AsyncStorage.getItem(QUEUE_KEY);
    if (!raw) return [];
    try {
      const list = JSON.parse(raw);
      return Array.isArray(list) ? (list as QueuedAction[]) : [];
    } catch { return []; }
  },
  async save(actions) {
    await AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(actions));
  },
};

/** Last-known lists so the livreur still sees his parcels offline. */
export async function cacheSet(key: string, value: any) {
  await AsyncStorage.setItem(`wassel_cache_${key}`, JSON.stringify({ at: Date.now(), value }))
    .catch(() => {});
}

export async function cacheGet<T = any>(key: string): Promise<{ at: number; value: T } | null> {
  try {
    const raw = await AsyncStorage.getItem(`wassel_cache_${key}`);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}

export async function langGet(): Promise<Lang> {
  const v = await AsyncStorage.getItem(LANG_KEY).catch(() => null);
  return v === 'ar' ? 'ar' : 'fr';
}
export async function langSet(lang: Lang) {
  await AsyncStorage.setItem(LANG_KEY, lang).catch(() => {});
}
