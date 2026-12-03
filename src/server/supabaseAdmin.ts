import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';

let cachedAdminClient: SupabaseClient | null = null;
let cachedAdminKeySig = '';

export function isSupabaseAdminConfigured(): boolean {
  const url = String(process.env.SUPABASE_URL || '').trim();
  const key = String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  return Boolean(url && key && !key.startsWith('YOUR_'));
}

export function getSupabaseAdminClient(): SupabaseClient | null {
  const url = String(process.env.SUPABASE_URL || '').trim();
  const serviceRoleKey = String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!url || !serviceRoleKey || serviceRoleKey.startsWith('YOUR_')) {
    return null;
  }
  const sig = `${url}|${serviceRoleKey.length}`;
  if (!cachedAdminClient || cachedAdminKeySig !== sig) {
    cachedAdminClient = createClient(url, serviceRoleKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });
    cachedAdminKeySig = sig;
  }
  return cachedAdminClient;
}

export async function verifySupabaseBearerToken(token: string): Promise<User | null> {
  const cleanToken = String(token || '').trim();
  if (!cleanToken) return null;
  const admin = getSupabaseAdminClient();
  if (!admin) return null;
  try {
    const { data, error } = await admin.auth.getUser(cleanToken);
    if (error || !data.user) return null;
    return data.user;
  } catch {
    return null;
  }
}
