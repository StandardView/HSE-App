import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { readJson, writeJson } from '../utils/safeStorage';

export interface SupabaseConnectionConfig {
  url: string;
  anonKey: string;
}

const STORAGE_KEY = 'hotel_araz_supabase_cfg';

export function getEnvSupabaseConfig(): SupabaseConnectionConfig | null {
  const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
  const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
  if (url && anonKey && url.startsWith('https://')) {
    return { url: url.trim(), anonKey: anonKey.trim() };
  }
  return null;
}

export function getSavedSupabaseConfig(): SupabaseConnectionConfig | null {
  const envCfg = getEnvSupabaseConfig();
  if (envCfg) return envCfg;
  const parsed = readJson<Partial<SupabaseConnectionConfig> | null>(STORAGE_KEY, null);
  if (!parsed) return null;
  if (typeof parsed.url === 'string' && typeof parsed.anonKey === 'string' && parsed.url.startsWith('https://')) {
    return { url: parsed.url.trim(), anonKey: parsed.anonKey.trim() };
  }
  return null;
}

export function saveSupabaseConfig(cfg: SupabaseConnectionConfig): void {
  if (!cfg.url.startsWith('https://')) {
    throw new Error('آدرس Supabase باید با https:// شروع شود.');
  }
  if (cfg.anonKey.includes('service_role')) {
    throw new Error('هرگز کلید service_role را در مرورگر وارد نکنید! فقط کلید عمومی anon مجاز است.');
  }
  if (!writeJson(STORAGE_KEY, { url: cfg.url.trim(), anonKey: cfg.anonKey.trim() })) {
    throw new Error('ذخیره‌سازی محلی ناموفق بود');
  }
}

export function clearSavedSupabaseConfig(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch (error) {
    console.warn('Unable to clear saved Supabase configuration:', error);
  }
}

let cachedClient: SupabaseClient | null = null;
let cachedKey = '';

export function getSupabaseClient(): SupabaseClient | null {
  const cfg = getSavedSupabaseConfig();
  if (!cfg) return null;
  const key = `${cfg.url}|${cfg.anonKey}`;
  if (!cachedClient || cachedKey !== key) {
    cachedClient = createClient(cfg.url, cfg.anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
      },
    });
    cachedKey = key;
  }
  return cachedClient;
}
