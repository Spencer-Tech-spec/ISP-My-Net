import { NextResponse } from "next/server";
import { adminClient, canManageIsp, getSignedInUser, routerSetupKey, routerSyncToken } from "@/lib/server";

// Gives a router's owner the secrets needed for its setup command and script.
export async function GET(request: Request) {
  const user = await getSignedInUser(request);
  if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  const routerId = new URL(request.url).searchParams.get("router") || "";
  if (!/^\d+$/.test(routerId)) return NextResponse.json({ error: "Bad router id." }, { status: 400 });

  const { data: router } = await adminClient().from("mikrotik_routers").select("id, isp_id").eq("id", Number(routerId)).maybeSingle();
  if (!router) return NextResponse.json({ error: "Router not found." }, { status: 404 });
  if (!(await canManageIsp(user, router.isp_id))) return NextResponse.json({ error: "Not allowed." }, { status: 403 });
  return NextResponse.json({ setupKey: routerSetupKey(routerId), syncToken: routerSyncToken(routerId) });
}
