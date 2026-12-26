import { createClient } from "@supabase/supabase-js";
import { createHmac, timingSafeEqual } from "crypto";
import { SUPER_ADMIN_EMAILS } from "@/utils/tenant";

// Server-only helpers. Secrets come from environment variables and nowhere else.
function need(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`${name} is not set`);
  return v;
}

export const adminClient = () =>
  createClient(need("NEXT_PUBLIC_SUPABASE_URL"), need("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });

const derive = (kind: string, routerId: string | number) =>
  createHmac("sha256", need("ROUTER_SECRET")).update(`${kind}:${routerId}`).digest("hex").slice(0, 32);

/** Secret the router uses to download its paid-customer logins. Must match the backend's derivation. */
export const routerSyncToken = (id: string | number) => derive("sync", id);
/** Secret that lets a router download its setup script. */
export const routerSetupKey = (id: string | number) => derive("setup", id);

export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Verifies the Supabase session token sent as `Authorization: Bearer <token>`. */
export async function getSignedInUser(req: Request) {
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const anon = createClient(need("NEXT_PUBLIC_SUPABASE_URL"), need("NEXT_PUBLIC_SUPABASE_ANON_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await anon.auth.getUser(token);
  return error ? null : data.user;
}

export const isSuperAdmin = (user: { email?: string | null }) => SUPER_ADMIN_EMAILS.includes(user.email || "");

/** True when the user owns this ISP workspace (or is a platform super admin). */
export async function canManageIsp(user: { id: string; email?: string | null }, ispId: string | null | undefined) {
  if (isSuperAdmin(user)) return true;
  if (!ispId) return false;
  if (ispId === user.id) return true;
  const { data } = await adminClient().from("isp_tenants").select("owner_id, owner_email").eq("id", ispId).maybeSingle();
  if (!data) return false;
  return data.owner_id === user.id || (!!user.email && (data.owner_email || "").toLowerCase() === user.email.toLowerCase());
}
