import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export const MEDIA_BUCKET = 'product-media';
export const PRIVATE_MEDIA_BUCKET = 'stock-media';

function readSafeUrl(raw: unknown): string {
  const val = typeof raw === 'string' ? raw.trim() : '';
  if (!val) return '';
  try {
    const parsed = new URL(val);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString().replace(/\/$/, '');
    }
  } catch {
    return '';
  }
  return '';
}

const env = (import.meta as ImportMeta & { env?: Record<string, unknown> }).env ?? {};
const supabaseUrl = readSafeUrl(env.VITE_SUPABASE_URL);
const supabaseAnonKey =
  typeof env.VITE_SUPABASE_ANON_KEY === 'string'
    ? env.VITE_SUPABASE_ANON_KEY.trim()
    : '';

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
      },
    })
  : null;

export const supabaseOrigin: string | null = (() => {
  if (!supabaseUrl) return null;
  try {
    return new URL(supabaseUrl).origin;
  } catch {
    return null;
  }
})();

export function isSameSupabaseOrigin(rawUrl?: string | null): boolean {
  if (!supabaseOrigin || !rawUrl) return false;
  try {
    return new URL(rawUrl).origin === supabaseOrigin;
  } catch {
    return false;
  }
}

export function getPublicMediaUrl(storagePath?: string | null): string | null {
  if (!supabase || !storagePath) return null;
  const { data } = supabase.storage.from(MEDIA_BUCKET).getPublicUrl(storagePath);
  return data?.publicUrl || null;
}
