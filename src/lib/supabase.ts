import { createClient, type AuthChangeEvent, type Session, type SupabaseClient, type User } from '@supabase/supabase-js';

const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};

const supabaseUrl = String(env.VITE_SUPABASE_URL || '').trim();
const supabasePublishableKey = String(
  env.VITE_SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_ANON_KEY || ''
).trim();

export const isSupabaseConfigured = Boolean(supabaseUrl && supabasePublishableKey);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabasePublishableKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;

export async function getSupabaseAccessToken(): Promise<string | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.auth.getSession();
  if (error) return null;
  return data.session?.access_token ?? null;
}

export async function getSupabaseUser(): Promise<User | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.auth.getUser();
  if (error) return null;
  return data.user ?? null;
}

export function subscribeSupabaseAuth(
  callback: (event: AuthChangeEvent, session: Session | null) => void
): () => void {
  if (!supabase) return () => {};
  const { data } = supabase.auth.onAuthStateChange(callback);
  return () => data.subscription.unsubscribe();
}

export async function signInWithSupabaseEmail(email: string, password: string) {
  if (!supabase) {
    throw new Error('Supabase client is not configured (set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY).');
  }
  const { data, error } = await supabase.auth.signInWithPassword({
    email: email.trim(),
    password,
  });
  if (error) throw error;
  return data;
}

export async function signUpWithSupabaseEmail(email: string, password: string, displayName?: string) {
  if (!supabase) {
    throw new Error('Supabase client is not configured (set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY).');
  }
  const { data, error } = await supabase.auth.signUp({
    email: email.trim(),
    password,
    options: {
      data: {
        display_name: (displayName || '').trim().slice(0, 120),
      },
    },
  });
  if (error) throw error;
  return data;
}

export async function signOutSupabase(): Promise<void> {
  if (!supabase) return;
  await supabase.auth.signOut();
}

export interface SupabaseFarmInput {
  name: string;
  village: string;
  taluk: string;
  district?: string;
  state?: string;
  latitude?: number | null;
  longitude?: number | null;
}

export async function fetchMySupabaseFarms() {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('agri_farms')
    .select('id, owner_id, name, village, taluk, district, state, latitude, longitude, created_at')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export async function createMySupabaseFarm(input: SupabaseFarmInput) {
  if (!supabase) {
    throw new Error('Supabase client is not configured.');
  }
  const user = await getSupabaseUser();
  if (!user) {
    throw new Error('Sign in with Supabase first to save directly via RLS.');
  }
  const { data, error } = await supabase
    .from('agri_farms')
    .insert({
      owner_id: user.id,
      name: input.name.trim(),
      village: input.village.trim(),
      taluk: input.taluk.trim(),
      district: (input.district || 'Belagavi').trim(),
      state: (input.state || 'Karnataka').trim(),
      latitude: input.latitude ?? null,
      longitude: input.longitude ?? null,
    })
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function deleteMySupabaseFarm(farmId: number) {
  if (!supabase) {
    throw new Error('Supabase client is not configured.');
  }
  const { error } = await supabase.from('agri_farms').delete().eq('id', farmId);
  if (error) throw error;
}

export async function fetchMySupabasePlots(farmId?: number) {
  if (!supabase) return [];
  let query = supabase
    .from('agri_plots')
    .select('id, owner_id, farm_id, name, crop, variety, growth_stage, planting_date, irrigation_method, area_acres, created_at')
    .order('created_at', { ascending: false });
  if (typeof farmId === 'number' && Number.isFinite(farmId)) {
    query = query.eq('farm_id', farmId);
  }
  const { data, error } = await query;
  if (error) throw error;
  return data ?? [];
}

export interface SupabaseLogInput {
  plot_id?: number | null;
  crop: string;
  visual_condition?: string;
  confidence?: number;
  soil_moisture_pct?: number | null;
  temp_c?: number | null;
  humidity_pct?: number | null;
  notes?: string;
}

export async function fetchMySupabaseLogs(limit = 20) {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('agri_logs')
    .select('id, owner_id, plot_id, crop, visual_condition, confidence, soil_moisture_pct, temp_c, humidity_pct, notes, farmer_feedback, created_at')
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return data ?? [];
}

export async function createMySupabaseLog(input: SupabaseLogInput) {
  if (!supabase) {
    throw new Error('Supabase client is not configured.');
  }
  const user = await getSupabaseUser();
  if (!user) {
    throw new Error('Sign in with Supabase first to save logs directly via RLS.');
  }
  const { data, error } = await supabase
    .from('agri_logs')
    .insert({
      owner_id: user.id,
      plot_id: input.plot_id ?? null,
      crop: input.crop.trim(),
      visual_condition: (input.visual_condition || 'uncertain').trim(),
      confidence: typeof input.confidence === 'number' ? input.confidence : 0,
      soil_moisture_pct: input.soil_moisture_pct ?? null,
      temp_c: input.temp_c ?? null,
      humidity_pct: input.humidity_pct ?? null,
      notes: (input.notes || '').trim().slice(0, 1000),
    })
    .select()
    .single();
  if (error) throw error;
  return data;
}
