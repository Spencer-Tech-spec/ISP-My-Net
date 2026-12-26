from fastapi import APIRouter, HTTPException, Depends
from pydantic import BaseModel
from typing import Optional, List
from urllib.parse import quote
import socket
import secrets
import string
import os
from datetime import datetime, timedelta, timezone
from app.database import supabase
from app.utils.tenant import TenantContext, require_manager
import hmac, hashlib, re
from fastapi.responses import PlainTextResponse
from app.utils.router_heartbeat import (
    get_recent_heartbeat,
    in_cold_boot_grace,
    is_private_or_local_host,
    record_heartbeat,
    safe_update_router_status,
)

router = APIRouter(
    prefix="/mikrotik",
    tags=["mikrotik"],
)

class MikroTikConnection(BaseModel):
    host: str
    username: str
    password: str
    port: int = 8728

class RescueVoucherRequest(BaseModel):
    phone_number: str
    router_id: Optional[int] = None
    package_id: Optional[int] = None
    package_name: Optional[str] = None
    duration_minutes: Optional[int] = None
    price: Optional[int] = None
    speed_limit: Optional[str] = "5M/5M"
    mpesa_receipt: Optional[str] = None
    notes: Optional[str] = None
    allocated_by: Optional[str] = "admin"

class PackageCreateRequest(BaseModel):
    name: str
    price: int
    duration_label: str
    duration_minutes: int
    speed_limit: str = "5M/5M"
    data_limit_mb: int = 0
    device_limit: int = 1
    router_id: Optional[int] = None

def generate_voucher_code(prefix: str = "MNET") -> str:
    chars = string.ascii_uppercase + string.digits
    chars = chars.replace('O', '').replace('0', '').replace('I', '').replace('1', '') # Avoid confusing chars
    rand_part = ''.join(secrets.choice(chars) for _ in range(6))
    return f"{prefix}-{rand_part[:3]}-{rand_part[3:]}"

@router.post("/test-connection")
async def test_connection(conn: MikroTikConnection):
    """
    Tests raw socket connectivity to the MikroTik host and port.
    """
    if not conn.host:
        raise HTTPException(status_code=400, detail="Host / IP is required")
    
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        s.settimeout(3.0)
        result = s.connect_ex((conn.host, conn.port))
        s.close()
        
        if result == 0:
            return {
                "status": "success",
                "connected": True,
                "message": f"Successfully reached MikroTik Router at {conn.host}:{conn.port}"
            }
        else:
            return {
                "status": "warning",
                "connected": False,
                "message": f"Could not connect to {conn.host}:{conn.port} (Port closed or host unreachable). Please check network/firewall settings."
            }
    except Exception as e:
        return {
            "status": "error",
            "connected": False,
            "message": f"Connection check failed: {str(e)}"
        }

@router.get("/status")
async def get_status():
    return {"module": "MikroTik Hotspot & Billing API", "status": "active"}

@router.get("/packages")
async def get_hotspot_packages(router_id: Optional[int] = None):
    """
    Fetch packages for a specific router or global packages.
    """
    if not supabase:
        # Return default mock packages if supabase is not initialized
        return [
            {"id": 1, "name": "1 Hour Pass", "price": 20, "duration_label": "1 Hour", "duration_minutes": 60, "speed_limit": "5M/5M", "device_limit": 1, "is_active": True},
            {"id": 2, "name": "3 Hours Blast", "price": 40, "duration_label": "3 Hours", "duration_minutes": 180, "speed_limit": "5M/5M", "device_limit": 1, "is_active": True},
            {"id": 3, "name": "12 Hours Unlimited", "price": 70, "duration_label": "12 Hours", "duration_minutes": 720, "speed_limit": "6M/6M", "device_limit": 1, "is_active": True},
            {"id": 4, "name": "24 Hours Daily", "price": 100, "duration_label": "24 Hours", "duration_minutes": 1440, "speed_limit": "8M/8M", "device_limit": 1, "is_active": True},
            {"id": 5, "name": "7 Days Weekly", "price": 400, "duration_label": "7 Days", "duration_minutes": 10080, "speed_limit": "10M/10M", "device_limit": 2, "is_active": True},
            {"id": 6, "name": "30 Days Monthly", "price": 1200, "duration_label": "30 Days", "duration_minutes": 43200, "speed_limit": "15M/15M", "device_limit": 3, "is_active": True},
        ]
    
    try:
        query = supabase.table("hotspot_packages").select("*").eq("is_active", True)
        if router_id:
            query = query.or_(f"router_id.eq.{router_id},router_id.is.null")
        res = query.order("price", desc=False).execute()
        return res.data or []
    except Exception as e:
        print(f"Error fetching packages: {e}")
        return []

@router.post("/packages")
async def create_hotspot_package(pkg: PackageCreateRequest, ctx: TenantContext = Depends(require_manager)):
    if not supabase:
        raise HTTPException(status_code=500, detail="Database client not configured")
    try:
        res = supabase.table("hotspot_packages").insert({
            "name": pkg.name,
            "price": pkg.price,
            "duration_label": pkg.duration_label,
            "duration_minutes": pkg.duration_minutes,
            "speed_limit": pkg.speed_limit,
            "data_limit_mb": pkg.data_limit_mb,
            "device_limit": pkg.device_limit,
            "router_id": pkg.router_id,
            "is_active": True
        }).execute()
        return {"status": "success", "package": res.data[0] if res.data else pkg}
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))

@router.get("/vouchers")
async def get_vouchers(phone: Optional[str] = None, router_id: Optional[int] = None, status: Optional[str] = None, ctx: TenantContext = Depends(require_manager)):
    if not supabase:
        return []
    try:
        query = supabase.table("hotspot_vouchers").select("*").eq("isp_id", ctx.isp_id)
        if phone:
            clean_phone = phone.replace("+", "").strip()
            query = query.ilike("phone_number", f"%{clean_phone}%")
        if router_id:
            query = query.eq("router_id", router_id)
        if status:
            query = query.eq("status", status)
        res = query.order("created_at", desc=True).limit(100).execute()
        return res.data or []
    except Exception as e:
        print(f"Error fetching vouchers: {e}")
        return []

@router.post("/vouchers/rescue")
async def rescue_allocate_voucher(req: RescueVoucherRequest, ctx: TenantContext = Depends(require_manager)):
    """
    Allocates a lost, delayed, or manual voucher to a user who paid without receiving connection.
    """
    clean_phone = req.phone_number.replace("+", "").replace(" ", "").strip()
    if clean_phone.startswith("0"):
        clean_phone = "254" + clean_phone[1:]
    elif not clean_phone.startswith("254") and len(clean_phone) == 9:
        clean_phone = "254" + clean_phone

    if req.router_id and supabase:
        owned = supabase.table("mikrotik_routers").select("isp_id").eq("id", req.router_id).limit(1).execute().data
        if not owned or str(owned[0].get("isp_id")) != str(ctx.isp_id):
            raise HTTPException(status_code=403, detail="That router is not yours.")

    code = generate_voucher_code()
    
    # Resolve package details
    pkg_name = req.package_name or "Custom Package"
    duration_mins = req.duration_minutes or 1440 # default 24h
    price = req.price or 0
    speed = req.speed_limit or "5M/5M"
    router_name = "Global / Core Router"

    if supabase and req.package_id:
        try:
            pkg_res = supabase.table("hotspot_packages").select("*").eq("id", req.package_id).single().execute()
            if pkg_res.data:
                pkg_name = pkg_res.data.get("name", pkg_name)
                duration_mins = pkg_res.data.get("duration_minutes", duration_mins)
                price = pkg_res.data.get("price", price)
                speed = pkg_res.data.get("speed_limit", speed)
        except Exception as e:
            print(f"Package lookup error: {e}")

    if supabase and req.router_id:
        try:
            r_res = supabase.table("mikrotik_routers").select("name").eq("id", req.router_id).single().execute()
            if r_res.data:
                router_name = r_res.data.get("name", router_name)
        except Exception as e:
            print(f"Router lookup error: {e}")

    now = datetime.utcnow()
    expires_at = now + timedelta(minutes=duration_mins)

    voucher_record = {
        "code": code,
        "router_id": req.router_id,
        "router_name": router_name,
        "package_id": req.package_id,
        "package_name": pkg_name,
        "price": price,
        "phone_number": clean_phone,
        "mpesa_receipt": req.mpesa_receipt or "ADMIN-RESCUE",
        "status": "active",
        "duration_minutes": duration_mins,
        "speed_limit": speed,
        "allocated_by": req.allocated_by or "admin",
        "notes": req.notes or "Rescued lost / delayed payment allocation",
        "isp_id": ctx.isp_id,
        "expires_at": expires_at.isoformat()
    }

    if supabase:
        try:
            res = supabase.table("hotspot_vouchers").insert(voucher_record).execute()
            saved_voucher = res.data[0] if res.data else voucher_record
        except Exception as e:
            print(f"Error saving rescued voucher: {e}")
            saved_voucher = voucher_record
    else:
        saved_voucher = voucher_record

    # Generate ready-to-send SMS message template
    sms_message = (
        f"Hello! Your MyNet Hotspot WiFi access has been activated.\n"
        f"Package: {pkg_name}\n"
        f"Voucher Code: {code}\n"
        f"Duration: {duration_mins // 60}h {duration_mins % 60}m\n"
        f"Connect to WiFi and enter your voucher code to start browsing!"
    )

    # Generate RouterOS CLI command to paste into MikroTik if needed
    mikrotik_command = "Not needed: the router picks this voucher up automatically within about 10 seconds."

    return {
        "status": "success",
        "message": f"Successfully allocated package to {clean_phone}",
        "voucher": saved_voucher,
        "code": code,
        "sms_template": sms_message,
        "mikrotik_command": mikrotik_command
    }

@router.get("/generate-script/{router_id}")
async def generate_script_retired(router_id: int):
    raise HTTPException(status_code=410, detail="Retired. Copy the setup command from the Network page of your dashboard.")


@router.delete("/routers/{router_id}")
async def delete_router(router_id: int):
    """
    Deletes a MikroTik router and cleanly unlinks any dependent hotspot packages or vouchers.
    """
    if not supabase:
        raise HTTPException(status_code=500, detail="Database client unavailable")
    
    try:
        # Nullify foreign references if any
        try:
            supabase.table("hotspot_packages").update({"router_id": None}).eq("router_id", router_id).execute()
        except Exception:
            pass

        try:
            supabase.table("hotspot_vouchers").update({"router_id": None}).eq("router_id", router_id).execute()
        except Exception:
            pass

        res = supabase.table("mikrotik_routers").delete().eq("id", router_id).execute()
        return {
            "status": "success",
            "message": f"Router {router_id} deleted successfully",
            "data": res.data
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to delete router: {str(e)}")

@router.get("/heartbeat/{router_id}")
@router.get("/heartbeat/{router_id}/{isp_token}")
async def router_heartbeat(router_id: int, isp_token: Optional[str] = None, isp_id: Optional[str] = None):
    """Receives periodic outbound /tool fetch heartbeats from MikroTik routers (for private LAN / CGNAT setups)."""
    if not supabase:
        raise HTTPException(status_code=500, detail="Database client unavailable")

    res = supabase.table("mikrotik_routers").select("*").eq("id", router_id).limit(1).execute()
    router_row = (res.data or [None])[0]
    if not router_row:
        raise HTTPException(status_code=404, detail="Router not found")

    expected_isp = str(router_row.get("isp_id") or "").strip()
    supplied_isp = str(isp_token or isp_id or "").strip()
    if expected_isp and supplied_isp != expected_isp:
        raise HTTPException(status_code=403, detail="Invalid router tenant token")

    prev_status = str(router_row.get("last_known_status") or router_row.get("status") or "online").lower()
    hb_dt = record_heartbeat(router_id)
    safe_update_router_status(supabase, router_id, True)

    if prev_status == "offline" and expected_isp:
        try:
            from app.routers.sms_alerts import _dispatch_router_sms

            t_res = supabase.table("isp_tenants").select("*").eq("id", expected_isp).limit(1).execute()
            tenant = (t_res.data or [None])[0]
            if tenant and tenant.get("sms_alert_enabled"):
                r_name = router_row.get("name") or f"Router #{router_id}"
                company = tenant.get("company_name") or "My Net ISP"
                time_str = hb_dt.strftime("%H:%M UTC")
                msg = f"[{company} RECOVERY] MikroTik '{r_name}' ({router_row.get('host')}) is back ONLINE at {time_str}."
                _dispatch_router_sms(tenant, router_row, msg)
        except Exception as sms_err:
            print(f"[Heartbeat Recovery SMS Error] {sms_err}")

    return {"status": "ok", "router_id": router_id, "last_seen": hb_dt.isoformat()}


@router.get("/routers/live-status")
async def check_all_routers_status():
    """
    Checks the real-time reachability of all registered routers (TCP socket + recent outbound heartbeat).
    """
    if not supabase:
        return {"status": "error", "routers": []}

    try:
        res = supabase.table("mikrotik_routers").select("*").execute()
        routers_list = res.data or []
        statuses = []

        for r in routers_list:
            host = r.get("host")
            port = int(r.get("port") or 8728)
            is_online = False
            latency_ms = None
            online_via = None
            hb_dt = get_recent_heartbeat(r["id"])

            if host:
                try:
                    import time
                    start_t = time.time()
                    s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
                    s.settimeout(2.0)
                    conn_res = s.connect_ex((host, port))
                    s.close()
                    if conn_res == 0:
                        latency_ms = round((time.time() - start_t) * 1000, 1)
                        is_online = True
                        online_via = "tcp"
                except Exception:
                    is_online = False

            if not is_online and hb_dt:
                is_online = True
                online_via = "heartbeat"
            elif (
                not is_online
                and in_cold_boot_grace()
                and is_private_or_local_host(host)
                and (str(r.get("last_known_status") or "").lower() == "online" or r.get("is_online") is True)
            ):
                is_online = True
                online_via = "heartbeat_grace"

            now_iso = datetime.now(timezone.utc).isoformat()
            new_status = "online" if is_online else "offline"

            if online_via != "heartbeat_grace":
                safe_update_router_status(supabase, r["id"], is_online)

            effective_last_seen = (
                now_iso if online_via == "tcp" else (hb_dt.isoformat() if hb_dt else r.get("last_seen"))
            )

            statuses.append({
                "id": r["id"],
                "name": r.get("name"),
                "host": host,
                "port": port,
                "status": new_status,
                "online_via": online_via,
                "is_private_ip": is_private_or_local_host(host),
                "latency_ms": latency_ms if online_via == "tcp" else None,
                "last_seen": effective_last_seen,
            })

        return {"status": "success", "routers": statuses}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@router.get("/subscribers/live")
async def get_live_subscribers(router_id: Optional[int] = None):
    """
    Returns subscribers who have paid for packages, split into:
    - Online: Paid and currently active (expires_at > now)
    - Offline: Expired or exhausted
    """
    if not supabase:
        return {"online": [], "offline": [], "total_online": 0, "total_offline": 0}

    try:
        now = datetime.utcnow()
        query = supabase.table("hotspot_vouchers").select("*")
        if router_id:
            query = query.eq("router_id", router_id)
        res = query.order("created_at", desc=True).limit(200).execute()
        vouchers = res.data or []

        online = []
        offline = []

        for v in vouchers:
            expires_at_str = v.get("expires_at")
            is_active_time = False
            remaining_mins = 0
            
            if expires_at_str:
                try:
                    exp = datetime.fromisoformat(expires_at_str.replace("Z", "+00:00")).replace(tzinfo=None)
                    if exp > now:
                        is_active_time = True
                        remaining_mins = int((exp - now).total_seconds() / 60)
                except Exception:
                    pass

            v_entry = {
                **v,
                "is_online": is_active_time,
                "remaining_minutes": remaining_mins,
                "remaining_formatted": f"{remaining_mins // 60}h {remaining_mins % 60}m" if remaining_mins > 60 else f"{remaining_mins}m",
            }

            if is_active_time and v.get("status") in ["active", "rescued"]:
                online.append(v_entry)
            else:
                offline.append(v_entry)

        return {
            "status": "success",
            "total_online": len(online),
            "total_offline": len(offline),
            "online": online,
            "offline": offline
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))




# ---------------------------------------------------------------------------
# Per-customer router logins
# ---------------------------------------------------------------------------
_SAFE_CODE = re.compile(r"^[A-Za-z0-9_-]{4,32}$")
_SAFE_RATE = re.compile(r"^\d{1,4}[kKmM]?/\d{1,4}[kKmM]?$")


def _router_sync_token(router_id: int) -> str:
    """Must match routerSyncToken() in the frontend (HMAC of the shared ROUTER_SECRET)."""
    secret = os.getenv("ROUTER_SECRET", "")
    if not secret:
        raise HTTPException(status_code=500, detail="ROUTER_SECRET is not configured")
    return hmac.new(secret.encode(), f"sync:{router_id}".encode(), hashlib.sha256).hexdigest()[:32]


def _ros_duration(minutes: int) -> str:
    d, rem = divmod(max(int(minutes), 1), 1440)
    h, m = divmod(rem, 60)
    return (f"{d}d" if d else "") + (f"{h}h" if h else "") + (f"{m}m" if m else "") or "1m"


@router.get("/sync/{router_id}/{token}", response_class=PlainTextResponse)
async def router_sync(router_id: int, token: str):
    """
    Called by the router every few seconds. Returns a RouterOS script that creates one unique
    hotspot login per paid voucher (with that package's time, speed and device limits) and
    removes logins whose pass has expired.
    """
    if not hmac.compare_digest(token, _router_sync_token(router_id)):
        raise HTTPException(status_code=403, detail="Invalid sync key")
    if not supabase:
        raise HTTPException(status_code=503, detail="Database unavailable")

    now = datetime.now(timezone.utc).isoformat()
    live = (supabase.table("hotspot_vouchers").select("*").eq("router_id", router_id)
            .eq("status", "active").gte("expires_at", now).limit(1000).execute().data or [])
    expired = (supabase.table("hotspot_vouchers").select("id, code").eq("router_id", router_id)
               .lt("expires_at", now).not_.is_("synced_at", "null").is_("removed_at", "null").limit(500).execute().data or [])

    pkg_ids = list({v["package_id"] for v in live if v.get("package_id")})
    pkgs = {}
    if pkg_ids:
        for p in supabase.table("hotspot_packages").select("id, device_limit, data_limit_mb").in_("id", pkg_ids).execute().data or []:
            pkgs[p["id"]] = p

    lines = ["# MyNet voucher sync"]
    profiles = set()
    for v in live:
        code = str(v.get("code") or "")
        if not _SAFE_CODE.match(code):
            continue
        pkg = pkgs.get(v.get("package_id"), {})
        speed = str(v.get("speed_limit") or "5M/5M")
        speed = speed if _SAFE_RATE.match(speed) else "5M/5M"
        devices = max(1, min(int(pkg.get("device_limit") or 1), 10))
        profile = f"mn-{speed.replace('/', '-')}-d{devices}"
        if profile not in profiles:
            profiles.add(profile)
            lines.append(f':do {{ /ip hotspot user profile add name="{profile}" rate-limit="{speed}" shared-users={devices} keepalive-timeout=5m }} on-error={{}}')
        data_mb = int(pkg.get("data_limit_mb") or 0)
        data = f" limit-bytes-total={data_mb * 1048576}" if data_mb > 0 else ""
        lines.append(f':do {{ /ip hotspot user add name="{code}" password="{code}" profile="{profile}" limit-uptime={_ros_duration(v.get("duration_minutes") or 60)}{data} comment="mynet voucher" }} on-error={{}}')
    for v in expired:
        code = str(v.get("code") or "")
        if _SAFE_CODE.match(code):
            lines.append(f':do {{ /ip hotspot active remove [find user="{code}"] }} on-error={{}}')
            lines.append(f':do {{ /ip hotspot user remove [find name="{code}"] }} on-error={{}}')

    new_ids = [v["id"] for v in live if not v.get("synced_at")]
    if new_ids:
        supabase.table("hotspot_vouchers").update({"synced_at": now}).in_("id", new_ids).execute()
    if expired:
        supabase.table("hotspot_vouchers").update({"removed_at": now}).in_("id", [v["id"] for v in expired]).execute()
    return "\n".join(lines) + "\n"


@router.get("/voucher-ready")
async def voucher_ready(code: str):
    """The customer page polls this and only sends the customer to the router login once the router has the login."""
    if not _SAFE_CODE.match(code) or not supabase:
        return {"ready": False}
    rows = supabase.table("hotspot_vouchers").select("synced_at").eq("code", code).limit(1).execute().data or []
    return {"ready": bool(rows and rows[0].get("synced_at"))}
