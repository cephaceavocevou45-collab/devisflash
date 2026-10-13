import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
export async function getSupabaseServer() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  const cookieStore = await cookies();
  return createServerClient(url, key, { cookies: { get(name: string) { return cookieStore.get(name)?.value; }, set(name: string, value: string, options: Record<string, unknown>) { try { cookieStore.set({ name, value, ...(options as object) }); } catch {} }, remove(name: string, options: Record<string, unknown>) { try { cookieStore.set({ name, value: '', ...(options as object), maxAge: 0 }); } catch {} } } });
}
