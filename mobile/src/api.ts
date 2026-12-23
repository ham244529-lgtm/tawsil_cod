/**
 * API client for the existing Wassel COD backend (Phase 1+2, unchanged).
 * Pure/injectable so it is unit-testable without React Native:
 * fetch, token and base URL are provided by the app shell.
 */

export class ApiError extends Error {
  status: number; // 0 = network unreachable (offline / wrong URL / timeout)
  data: any;
  constructor(status: number, message: string, data?: any) {
    super(message);
    this.status = status;
    this.data = data;
  }
  get isNetwork() { return this.status === 0; }
  get isConflict() { return this.status === 409; }
}

/** "http://192.168.1.20:4000/" or ".../api" -> "http://192.168.1.20:4000" */
export function normalizeBaseUrl(raw: string): string {
  let u = String(raw || '').trim().replace(/\/+$/, '');
  if (u.endsWith('/api/v1')) u = u.slice(0, -7);
  else if (u.endsWith('/api')) u = u.slice(0, -4);
  return u.replace(/\/+$/, '');
}

export interface ApiClientOptions {
  getBaseUrl: () => string;
  getToken: () => string | null;
  fetchFn?: typeof fetch;
  timeoutMs?: number;
  onUnauthorized?: () => void;
}

export interface RequestOptions {
  method?: string;
  body?: any;
  idempotencyKey?: string;
}

export class ApiClient {
  private opts: ApiClientOptions;
  constructor(opts: ApiClientOptions) { this.opts = opts; }

  async request<T = any>(path: string, { method = 'GET', body, idempotencyKey }: RequestOptions = {}): Promise<T> {
    const base = normalizeBaseUrl(this.opts.getBaseUrl());
    if (!base) throw new ApiError(0, 'Adresse du serveur non configurée (Réglages).');
    const fetchFn = this.opts.fetchFn || fetch;
    const token = this.opts.getToken();
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller
      ? setTimeout(() => controller.abort(), this.opts.timeoutMs ?? 20000)
      : null;
    let res: Response;
    try {
      res = await fetchFn(`${base}/api${path}`, {
        method,
        signal: controller ? controller.signal : undefined,
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          // Backend honours this on shipment status/accept, company
          // handovers/settlements and dispatch (Phase 2). Harmless elsewhere:
          // order transitions are atomic server-side (duplicate -> 409).
          ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch (err: any) {
      throw new ApiError(0, err && err.name === 'AbortError'
        ? 'Le serveur ne répond pas (délai dépassé).'
        : 'Connexion impossible. Vérifie le réseau et l\'adresse du serveur.');
    } finally {
      if (timer) clearTimeout(timer);
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (res.status === 401 && this.opts.onUnauthorized) this.opts.onUnauthorized();
      throw new ApiError(res.status, (data && data.error) || `Erreur ${res.status}`, data);
    }
    return data as T;
  }

  get<T = any>(path: string) { return this.request<T>(path); }
  post<T = any>(path: string, body?: any, idempotencyKey?: string) {
    return this.request<T>(path, { method: 'POST', body: body ?? {}, idempotencyKey });
  }
}
