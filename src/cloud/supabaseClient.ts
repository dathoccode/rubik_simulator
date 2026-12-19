import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const RUNTIME_CFG_KEY = 'cubezero.supabase.cfg.v1';

export interface SupabaseRuntimeConfig {
  url: string;
  anonKey: string;
}

let cachedClient: SupabaseClient | null = null;
let cachedSignature = '';

export function getSupabaseConfig(): SupabaseRuntimeConfig | null {
  // 1. Prefer build/dev .env variables
  const envUrl = (import.meta.env.VITE_SUPABASE_URL ?? '').trim();
  const envKey = (import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim();
  if (envUrl && envKey && !envUrl.includes('YOUR_PROJECT_ID')) {
    return { url: envUrl, anonKey: envKey };
  }

  // 2. Fallback to runtime config saved via the in-app Cloud Setup form
  try {
    const raw = localStorage.getItem(RUNTIME_CFG_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SupabaseRuntimeConfig>;
    if (parsed.url && parsed.anonKey) {
      return { url: parsed.url.trim(), anonKey: parsed.anonKey.trim() };
    }
  } catch {
    // ignore
  }
  return null;
}

export function saveRuntimeSupabaseConfig(url: string, anonKey: string): void {
  const cleanUrl = url.trim();
  const cleanKey = anonKey.trim();
  if (!cleanUrl || !cleanKey) {
    localStorage.removeItem(RUNTIME_CFG_KEY);
  } else {
    localStorage.setItem(RUNTIME_CFG_KEY, JSON.stringify({ url: cleanUrl, anonKey: cleanKey }));
  }
  cachedClient = null;
  cachedSignature = '';
}

export function isSupabaseConfigured(): boolean {
  return getSupabaseConfig() !== null;
}

export function getSupabaseClient(): SupabaseClient | null {
  const cfg = getSupabaseConfig();
  if (!cfg) return null;

  const sig = `${cfg.url}|${cfg.anonKey}`;
  if (cachedClient && cachedSignature === sig) {
    return cachedClient;
  }

  cachedClient = createClient(cfg.url, cfg.anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
    },
    realtime: {
      params: {
        eventsPerSecond: 20,
      },
    },
  });
  cachedSignature = sig;
  return cachedClient;
}
