import type { SupabaseClient } from "@supabase/supabase-js";

export async function authHeaders(supabase: SupabaseClient): Promise<Record<string, string>> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export async function fetchSetupInfo(supabase: SupabaseClient, routerId: number | string) {
  const res = await fetch(`/api/mikrotik/setup-info?router=${routerId}`, { headers: await authHeaders(supabase) });
  if (!res.ok) throw new Error("Could not load router setup details.");
  return (await res.json()) as { setupKey: string; syncToken: string };
}
