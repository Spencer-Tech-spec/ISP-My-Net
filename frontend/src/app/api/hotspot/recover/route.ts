import { NextResponse } from "next/server";
import { adminClient } from "@/lib/server";

// "Find my voucher" by phone. Server-side so the vouchers table is never readable by the public.
const hits = new Map<string, number[]>();

export async function POST(request: Request) {
  const ip = (request.headers.get("x-forwarded-for") || "unknown").split(",")[0].trim();
  const now = Date.now();
  const recent = (hits.get(ip) || []).filter((t) => now - t < 60_000);
  if (recent.length >= 5) return NextResponse.json({ error: "Too many attempts. Try again in a minute." }, { status: 429 });
  hits.set(ip, [...recent, now]);

  let phone = String((await request.json().catch(() => ({}))).phone || "").replace(/[\s+]/g, "");
  if (phone.startsWith("0")) phone = "254" + phone.slice(1);
  if (!/^254\d{9}$/.test(phone)) return NextResponse.json({ vouchers: [] });

  const { data } = await adminClient()
    .from("hotspot_vouchers")
    .select("code, package_name, status, created_at, expires_at")
    .eq("phone_number", phone)
    .eq("status", "active")
    .gte("expires_at", new Date().toISOString())
    .order("created_at", { ascending: false })
    .limit(5);
  return NextResponse.json({ vouchers: data || [] });
}
