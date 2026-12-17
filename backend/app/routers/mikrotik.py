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
async def create_hotspot_package(pkg: PackageCreateRequest):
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
async def get_vouchers(phone: Optional[str] = None, router_id: Optional[int] = None, status: Optional[str] = None):
    if not supabase:
        return []
    try:
        query = supabase.table("hotspot_vouchers").select("*")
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
async def rescue_allocate_voucher(req: RescueVoucherRequest):
    """
    Allocates a lost, delayed, or manual voucher to a user who paid without receiving connection.
    """
    clean_phone = req.phone_number.replace("+", "").replace(" ", "").strip()
    if clean_phone.startswith("0"):
        clean_phone = "254" + clean_phone[1:]
    elif not clean_phone.startswith("254") and len(clean_phone) == 9:
        clean_phone = "254" + clean_phone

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
    mikrotik_command = f'/ip hotspot user add name="{code}" password="{code}" limit-uptime={duration_mins}m rate-limit="{speed}" comment="Rescued for {clean_phone}"'

    return {
        "status": "success",
        "message": f"Successfully allocated package to {clean_phone}",
        "voucher": saved_voucher,
        "code": code,
        "sms_template": sms_message,
        "mikrotik_command": mikrotik_command
    }

@router.get("/generate-script/{router_id}")
async def generate_router_script(router_id: int):
    """
    Generates a MikroTik RouterOS CLI script to configure walled garden, captive portal redirect, and radius/hotspot billing link.
    """
    router_data = None
    if supabase:
        try:
            r_res = supabase.table("mikrotik_routers").select("*").eq("id", router_id).single().execute()
            router_data = r_res.data
        except Exception as e:
            print(f"Error fetching router: {e}")

    raw_router_name = router_data.get("name", f"Router-{router_id}") if router_data else f"Router-{router_id}"
    router_name = str(raw_router_name).replace('"', '').strip() or f"Router-{router_id}"
    encoded_router_name = quote(router_name, safe="")
    login_html_url = f"https://www.ispmynet.site/api/mikrotik/login-html?router={router_id}&name={encoded_router_name}"

    raw_env_url = (os.getenv("PUBLIC_PORTAL_URL") or os.getenv("FRONTEND_URL") or "").strip().rstrip("/")
    if not raw_env_url or "vercel.app" in raw_env_url or "your-app" in raw_env_url or "localhost" in raw_env_url:
        frontend_url = "https://www.ispmynet.site"
    elif "ispmynet.site" in raw_env_url:
        frontend_url = "https://www.ispmynet.site"
    else:
        frontend_url = raw_env_url

    raw_portal_url = router_data.get("portal_link") if router_data else None
    if not raw_portal_url or "localhost" in raw_portal_url or "vercel.app" in raw_portal_url or "your-app" in raw_portal_url:
        portal_url = f"{frontend_url}/hotspot?router={router_id}"
    else:
        portal_url = raw_portal_url.replace("https://ispmynet.site", "https://www.ispmynet.site")

    redirect_target = f"{portal_url}&hs-name={encoded_router_name}&link-login=\\$(link-login-esc)&mac=\\$(mac-esc)"

    router_isp_id = str(router_data.get("isp_id") or "").strip() if router_data else ""
    hb_url = (
        f"https://isp-my-net.onrender.com/api/mikrotik/heartbeat/{router_id}/{router_isp_id}"
        if router_isp_id
        else f"https://isp-my-net.onrender.com/api/mikrotik/heartbeat/{router_id}"
    )

    hb_event = (
        f':do {{ /tool fetch url=\\"{hb_url}\\" output=none check-certificate=no }} on-error={{}}; '
        f':do {{ :local hs [/ip hotspot find disabled=no]; :if ([:len \\$hs] > 0) do={{ '
        f':local pn [/ip hotspot get [:pick \\$hs 0] profile]; '
        f':local hd [/ip hotspot profile get [find name=\\$pn] html-directory]; '
        f':local f [/file find name=\\"\\$hd/login.html\\"]; :local fix false; '
        f':if ([:len \\$f] = 0) do={{ :set fix true }} else={{ :if ([/file get [:pick \\$f 0] size] > 1500) do={{ :set fix true }} }}; '
        f':if (\\$fix) do={{ /tool fetch url=\\"{login_html_url}\\" dst-path=\\"\\$hd/login.html\\" check-certificate=no }} }} }} on-error={{}}'
    )

    script = f"""# ============================================================
# MY NET BILLING - MIKROTIK HOTSPOT CONFIGURATION SCRIPT
# Router: {router_name} (ID: {router_id})
# Portal: {portal_url}
# ============================================================

# 0. Configure DNS, Walled Garden, User Profile & Auto-Login before bridge changes
:do {{ /ip dns set allow-remote-requests=yes servers=8.8.8.8,1.1.1.1 }} on-error={{}}
/ip hotspot walled-garden
:do {{ remove [find comment~"^(Allow |MyNet )"] }} on-error={{}}
:do {{ add dst-host="www.ispmynet.site" action=allow comment="MyNet Portal WWW" }} on-error={{}}
:do {{ add dst-host="ispmynet.site" action=allow comment="MyNet Portal Apex" }} on-error={{}}
:do {{ add dst-host="*.ispmynet.site" action=allow comment="MyNet Subdomains" }} on-error={{}}
:do {{ add dst-host="*.vercel-dns-017.com" action=allow comment="MyNet Vercel CNAME" }} on-error={{}}
:do {{ add dst-host="*.vercel.app" action=allow comment="MyNet Vercel Portal" }} on-error={{}}
:do {{ add dst-host="*.onrender.com" action=allow comment="MyNet Render Backend" }} on-error={{}}
:do {{ add dst-host="*.supabase.co" action=allow comment="MyNet Supabase Cloud" }} on-error={{}}
:do {{ add dst-host="*.payhero.co.ke" action=allow comment="MyNet PayHero Gateway" }} on-error={{}}
:do {{ add dst-host="*.safaricom.co.ke" action=allow comment="MyNet Safaricom M-Pesa" }} on-error={{}}
:do {{ add dst-host="*mynet*" action=allow comment="MyNet Billing Portal" }} on-error={{}}

/ip hotspot walled-garden ip
:do {{ remove [find comment~"^MyNet "] }} on-error={{}}
:do {{ add dst-host="www.ispmynet.site" action=accept comment="MyNet Portal WWW IP" }} on-error={{}}
:do {{ add dst-host="ispmynet.site" action=accept comment="MyNet Portal Apex IP" }} on-error={{}}
:do {{ add dst-address="64.29.17.0/24" action=accept comment="MyNet Portal Edge1" }} on-error={{}}
:do {{ add dst-address="216.198.79.0/24" action=accept comment="MyNet Portal Edge2" }} on-error={{}}
:do {{ add dst-address="76.76.21.0/24" action=accept comment="MyNet Portal Edge3" }} on-error={{}}
:do {{ add dst-host="isp-my-net.onrender.com" action=accept comment="MyNet Render IP" }} on-error={{}}
:do {{ add dst-host="asuxwdfunyfsymjhmexx.supabase.co" action=accept comment="MyNet Supabase IP" }} on-error={{}}

:do {{ /ip hotspot user profile add name="default-billing" shared-users=unlimited keepalive-timeout=5m }} on-error={{}}
:do {{ /ip hotspot user profile set [find name="default-billing"] shared-users=unlimited }} on-error={{}}
:do {{ /ip hotspot user add name="mynet" password="mynet123" profile="default-billing" }} on-error={{}}

# 1. Detect Flash storage & Bootstrap Bridge/IP/DHCP/NAT/Hotspot if none exists yet
:local hasFlash (([:len [/file find name="flash"]] > 0) || ([:len [/file find name~"^flash/"]] > 0))
:local hsDir "mynet-hotspot"
:if ($hasFlash) do={{ :set hsDir "flash/mynet-hotspot" }}

:if ([:len [/ip hotspot find]] = 0) do={{
    :local wanIf "ether1"
    :do {{
        :local dc [/ip dhcp-client find disabled=no]
        :if ([:len $dc] > 0) do={{ :set wanIf [/ip dhcp-client get [:pick $dc 0] interface] }}
    }} on-error={{}}
    :if ([:len [/interface bridge find name="bridge-hotspot"]] = 0) do={{
        /interface bridge add name="bridge-hotspot" comment="MyNet Hotspot Bridge"
    }}
    :if ([:len [/ip address find interface="bridge-hotspot"]] = 0) do={{
        /ip address add address=10.5.50.1/24 interface="bridge-hotspot" comment="MyNet Hotspot Gateway"
    }}
    :if ([:len [/ip pool find name="hs-pool-1"]] = 0) do={{
        /ip pool add name="hs-pool-1" ranges=10.5.50.2-10.5.50.254
    }}
    :if ([:len [/ip dhcp-server network find address="10.5.50.0/24"]] = 0) do={{
        /ip dhcp-server network add address=10.5.50.0/24 gateway=10.5.50.1 dns-server=10.5.50.1
    }}
    :if ([:len [/ip dhcp-server find interface="bridge-hotspot"]] = 0) do={{
        /ip dhcp-server add name="hs-dhcp" interface="bridge-hotspot" address-pool="hs-pool-1" lease-time=1h disabled=no
    }}
    :if ([:len [/ip firewall nat find src-address="10.5.50.0/24"]] = 0) do={{
        /ip firewall nat add chain=srcnat src-address=10.5.50.0/24 action=masquerade comment="MyNet Hotspot NAT"
    }}
    :if ([:len [/ip hotspot profile find name="hsprof1"]] = 0) do={{
        /ip hotspot profile add name="hsprof1" hotspot-address=10.5.50.1 dns-name="" html-directory=$hsDir html-directory-override="" login-by=http-chap,http-pap,cookie use-radius=no
    }} else={{
        /ip hotspot profile set [find name="hsprof1"] hotspot-address=10.5.50.1 dns-name="" html-directory=$hsDir html-directory-override="" login-by=http-chap,http-pap,cookie use-radius=no
    }}
    /ip hotspot add name="hotspot1" interface="bridge-hotspot" address-pool="hs-pool-1" profile="hsprof1" disabled=no
    :foreach p in=[/interface find] do={{
        :local pn [/interface get $p name]
        :local pt [/interface get $p type]
        :if ((($pt = "wlan") || ($pt = "ether") || ($pt = "wifi")) && ($pn != $wanIf)) do={{
            :if (([:len [/interface bridge port find interface=$pn]] = 0) && ([:len [/ip address find interface=$pn]] = 0)) do={{
                :do {{ /interface bridge port add bridge="bridge-hotspot" interface=$pn }} on-error={{}}
            }}
        }}
    }}
}}

# 2. Keep wlan1 attached if Hotspot runs on a Bridge & update SSID safely
:do {{
    :local hsIds [/ip hotspot find disabled=no]
    :if ([:len $hsIds] > 0) do={{
        :local hsIface [/ip hotspot get [:pick $hsIds 0] interface]
        :local isBr ([:len [/interface bridge find name=$hsIface]] > 0)
        :local hasWlan ([:len [/interface wireless find default-name=wlan1]] > 0)
        :local inBr ([:len [/interface bridge port find interface="wlan1"]] > 0)
        :if ($isBr && $hasWlan && ($inBr = false)) do={{
            /interface bridge port add bridge=$hsIface interface=wlan1
        }}
    }}
}} on-error={{}}
:do {{
    :if ([:len [/interface wireless find default-name=wlan1]] > 0) do={{
        /interface wireless set [find default-name=wlan1] mode=ap-bridge ssid="{router_name}" disabled=no
    }}
}} on-error={{}}

# 3. Clear overrides, wait for Hotspot HTML unpack, then replace & verify login.html
:do {{ /ip dhcp-server network set [find address="10.5.50.0/24"] dns-server=10.5.50.1 }} on-error={{}}
:do {{ /ip hotspot profile set [find] dns-name="" html-directory-override="" login-by=http-chap,http-pap,cookie use-radius=no }} on-error={{}}
{{
:local pUrl "{redirect_target}"
:local loginHtml "<!DOCTYPE html><html><head><meta charset=\\"utf-8\\"><meta name=\\"viewport\\" content=\\"width=device-width,initial-scale=1\\"><meta http-equiv=\\"refresh\\" content=\\"0; url=$pUrl\\"><title>{router_name} WiFi Portal</title></head><body style=\\"font-family:sans-serif;text-align:center;padding:40px;background:#0f172a;color:#fff\\"><h3>Opening {router_name} WiFi Portal...</h3><p><a href=\\"$pUrl\\" style=\\"display:inline-block;padding:12px 24px;background:#2563eb;color:#fff;border-radius:10px;text-decoration:none;font-weight:bold\\">Tap here to Buy WiFi Package</a></p><script>window.location.replace(\\"$pUrl\\");</script></body></html>"
:local updated 0

:foreach hsId in=[/ip hotspot find] do={{
    :local profName [/ip hotspot get $hsId profile]
    :local pIds [/ip hotspot profile find name=$profName]
    :if ([:len $pIds] > 0) do={{
        :local targetDir [/ip hotspot profile get [:pick $pIds 0] html-directory]
        :if ([:len $targetDir] = 0) do={{
            :set targetDir $hsDir
            :do {{ /ip hotspot profile set [:pick $pIds 0] html-directory=$targetDir }} on-error={{}}
        }}
        :local tries 0
        :while (([:len [/file find name="$targetDir/login.html"]] = 0) && ([:len [/file find name="flash/$targetDir/login.html"]] = 0) && ($tries < 8)) do={{
            :delay 1s
            :set tries ($tries + 1)
        }}
        :if ([:len [/file find name="$targetDir/login.html"]] > 0) do={{
            :do {{ /file set [find name="$targetDir/login.html"] contents=$loginHtml }} on-error={{}}
        }} else={{
            :if ([:len [/file find name="flash/$targetDir/login.html"]] > 0) do={{
                :do {{ /file set [find name="flash/$targetDir/login.html"] contents=$loginHtml }} on-error={{}}
            }} else={{
                :do {{ /file add name="$targetDir" type=directory }} on-error={{}}
                :do {{ /file add name="$targetDir/login.html" contents=$loginHtml }} on-error={{}}
            }}
        }}
        :if ([:len [/file find name="$targetDir/login.html"]] > 0) do={{
            :local fsz [/file get [find name="$targetDir/login.html"] size]
            :if ($fsz < 1500) do={{ :set updated ($updated + 1) }}
            :put ("Verified " . "$targetDir/login.html" . " (" . $fsz . " bytes)")
        }}
        :if ([:len [/file find name="flash/$targetDir/login.html"]] > 0) do={{
            :local fsz2 [/file get [find name="flash/$targetDir/login.html"] size]
            :if ($fsz2 < 1500) do={{ :set updated ($updated + 1) }}
            :put ("Verified " . "flash/$targetDir/login.html" . " (" . $fsz2 . " bytes)")
        }}
    }}
}}

:foreach f in=[/file find name~"login\\\\.html\\$"] do={{
    :local fn [/file get $f name]
    :if (($fn = "login.html") || ($fn ~ "/login\\\\.html\\$")) do={{
        :do {{ /file set $f contents=$loginHtml; :set updated ($updated + 1) }} on-error={{}}
    }}
}}
:put "Verified MyNet login.html writes: $updated"
}}

# 4. Enable 45s Outbound Cloud Heartbeat + Auto-Heal login.html if RouterOS ever resets it
:do {{ /system scheduler remove [find name="mynet-heartbeat"] }} on-error={{}}
:do {{ /system scheduler add name="mynet-heartbeat" interval=45s start-time=startup on-event="{hb_event}" }} on-error={{}}
:do {{ /tool fetch url="{hb_url}" output=none check-certificate=no }} on-error={{}}

:put "Active Hotspots: $[:len [/ip hotspot find disabled=no]]"
:put "MyNet Hotspot configuration applied for {router_name}! Hotspot Portal Link: {portal_url}"
"""

    return {
        "status": "success",
        "router_id": router_id,
        "router_name": router_name,
        "portal_url": portal_url,
        "one_line_command": f':do {{ /tool fetch url="https://www.ispmynet.site/api/mikrotik/provision?router={router_id}" dst-path="mynet-setup.rsc" mode=https check-certificate=no; :delay 1s; /import mynet-setup.rsc }} on-error={{ :put "Download failed - verify router internet/DNS or paste the Full Script below" }}',
        "script": script
    }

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


