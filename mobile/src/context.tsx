import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import NetInfo from '@react-native-community/netinfo';
import { ApiClient, ApiError, normalizeBaseUrl } from './api';
import { ActionQueue, QueuedAction } from './queue';
import { cacheGet, cacheSet, langGet, langSet, queueStore, secureToken, serverUrlStore } from './storage';
import { Lang } from './labels';
import { Membership, Session, User } from './types';

export type ScreenName =
  | 'home' | 'parcels' | 'parcel' | 'scan' | 'cash' | 'queue'
  | 'confirm' | 'settings' | 'product';

export interface Nav {
  go: (screen: ScreenName, params?: any) => void;
  back: () => void;
  reset: (screen: ScreenName) => void;
}

interface AppCtx {
  ready: boolean;
  session: Session | null;
  lang: Lang;
  setLang: (l: Lang) => void;
  online: boolean;
  serverUrl: string;
  setServerUrl: (u: string) => Promise<void>;
  api: ApiClient;
  queue: ActionQueue;
  queued: QueuedAction[];
  syncNow: () => Promise<void>;
  /** Enqueue an offline-safe action and try to sync immediately. */
  perform: (input: {
    key: string; kind: string; label: string; method?: string;
    path: string; body: any;
  }) => Promise<{ duplicate: boolean; queuedOffline: boolean }>;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  isSeller: boolean;
  isCompanyStaff: boolean;   // owner/dispatcher
  isSellerLivreur: boolean;
  isCompanyCourier: boolean;
}

const Ctx = createContext<AppCtx | null>(null);
export function useApp(): AppCtx {
  const v = useContext(Ctx);
  if (!v) throw new Error('useApp outside provider');
  return v;
}

const ENV_URL = (process.env.EXPO_PUBLIC_API_URL || '').trim();

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [lang, setLangState] = useState<Lang>('fr');
  const [online, setOnline] = useState(true);
  const [serverUrl, setServerUrlState] = useState('');
  const [queued, setQueued] = useState<QueuedAction[]>([]);
  const tokenRef = useRef<string | null>(null);
  const urlRef = useRef('');
  const queueRef = useRef<ActionQueue | null>(null);
  if (!queueRef.current) queueRef.current = new ActionQueue(queueStore);
  const queue = queueRef.current;

  const api = useMemo(() => new ApiClient({
    getBaseUrl: () => urlRef.current,
    getToken: () => tokenRef.current,
    onUnauthorized: () => {
      // Session expired / account deactivated: drop token, back to login.
      // Queued actions are KEPT (they belong to the cash trail) and will
      // sync after the next login of the same account.
      tokenRef.current = null;
      secureToken.clear();
      setSession(null);
    },
  }), []);

  const syncNow = useCallback(async () => {
    if (!tokenRef.current) return;
    await queue.sync((a) => api.request(a.path, {
      method: a.method, body: a.body, idempotencyKey: a.key,
    }));
  }, [api, queue]);

  const perform = useCallback<AppCtx['perform']>(async (input) => {
    const { duplicate } = await queue.enqueue({
      key: input.key, kind: input.kind, label: input.label,
      method: input.method || 'POST', path: input.path, body: input.body,
    });
    if (duplicate) return { duplicate: true, queuedOffline: false };
    await syncNow();
    const still = queue.list().some((a) => a.key === input.key && a.status === 'pending');
    const conflict = queue.list().find((a) => a.key === input.key && a.status === 'conflict');
    if (conflict) throw new ApiError(409, conflict.error || 'Conflit avec le serveur.', conflict.serverState);
    return { duplicate: false, queuedOffline: still };
  }, [queue, syncNow]);

  useEffect(() => {
    (async () => {
      const [savedUrl, savedToken, savedLang] = await Promise.all([
        serverUrlStore.get(), secureToken.get(), langGet(),
      ]);
      const url = normalizeBaseUrl(savedUrl || ENV_URL || 'http://10.0.2.2:4000');
      urlRef.current = url;
      setServerUrlState(url);
      setLangState(savedLang);
      await queue.init();
      if (savedToken) {
        tokenRef.current = savedToken;
        try {
          const me = await api.get('/auth/me');
          setSession({ user: me.user as User, memberships: me.memberships as Membership[] });
          cacheSet('session', { user: me.user, memberships: me.memberships });
        } catch (err: any) {
          if (err instanceof ApiError && err.isNetwork) {
            // Offline start: restore last session so parcels stay visible.
            const cached = await cacheGet<Session>('session');
            if (cached) setSession(cached.value);
          }
          // 401 already cleared the token via onUnauthorized.
        }
      }
      setReady(true);
    })();
    const unsubQueue = queue.subscribe(setQueued);
    const unsubNet = NetInfo.addEventListener((state) => {
      const isOn = !!(state.isConnected && state.isInternetReachable !== false);
      setOnline(isOn);
      if (isOn) syncNow(); // auto-sync on reconnect
    });
    return () => { unsubQueue(); unsubNet(); };
  }, [api, queue, syncNow]);

  const login = useCallback(async (email: string, password: string) => {
    const data = await api.post('/auth/login', { email: email.trim().toLowerCase(), password });
    tokenRef.current = data.token;
    await secureToken.set(data.token);
    const s: Session = { user: data.user, memberships: data.memberships || [] };
    setSession(s);
    cacheSet('session', s);
    syncNow();
  }, [api, syncNow]);

  const logout = useCallback(async () => {
    tokenRef.current = null;
    await secureToken.clear();
    setSession(null);
  }, []);

  const setServerUrl = useCallback(async (u: string) => {
    const url = normalizeBaseUrl(u);
    urlRef.current = url;
    setServerUrlState(url);
    await serverUrlStore.set(url);
  }, []);

  const setLang = useCallback((l: Lang) => { setLangState(l); langSet(l); }, []);

  const memberships = session?.memberships || [];
  const value: AppCtx = {
    ready, session, lang, setLang, online, serverUrl, setServerUrl,
    api, queue, queued, syncNow, perform, login, logout,
    isSeller: session?.user.role === 'vendeur',
    isCompanyStaff: memberships.some(
      (m) => m.type === 'company' && (m.role === 'owner' || m.role === 'dispatcher')),
    isSellerLivreur: session?.user.role === 'livreur' && !!session?.user.sellerId,
    isCompanyCourier: memberships.some((m) => m.type === 'company' && m.role === 'livreur'),
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
