from datetime import datetime, timezone
import ipaddress
from typing import Any, Dict, Optional

HEARTBEAT_TTL_SECONDS = 180
COLD_BOOT_GRACE_SECONDS = 90
BACKEND_STARTED_AT = datetime.now(timezone.utc)
HEARTBEAT_LAST_SEEN: Dict[int, datetime] = {}


def record_heartbeat(router_id: int) -> datetime:
    now = datetime.now(timezone.utc)
    HEARTBEAT_LAST_SEEN[int(router_id)] = now
    return now


def get_recent_heartbeat(router_id: int, max_age_seconds: int = HEARTBEAT_TTL_SECONDS) -> Optional[datetime]:
    ts = HEARTBEAT_LAST_SEEN.get(int(router_id))
    if not ts:
        return None
    if (datetime.now(timezone.utc) - ts).total_seconds() <= max_age_seconds:
        return ts
    return None


def in_cold_boot_grace() -> bool:
    return (datetime.now(timezone.utc) - BACKEND_STARTED_AT).total_seconds() < COLD_BOOT_GRACE_SECONDS


def is_private_or_local_host(host: Optional[str]) -> bool:
    if not host:
        return False
    clean = str(host).strip().lower()
    if clean in ("localhost", "127.0.0.1", "::1"):
        return True
    try:
        ip = ipaddress.ip_address(clean)
        return ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved
    except ValueError:
        return clean.startswith(("10.", "192.168."))


def safe_update_router_status(
    supabase: Any,
    router_id: int,
    is_online: bool,
    last_alert_sent_at: Optional[str] = None,
) -> None:
    if not supabase:
        return
    new_status = "online" if is_online else "offline"
    payload: Dict[str, Any] = {
        "status": new_status,
        "is_online": is_online,
        "last_known_status": new_status,
    }
    if last_alert_sent_at:
        payload["last_alert_sent_at"] = last_alert_sent_at
    try:
        supabase.table("mikrotik_routers").update(payload).eq("id", router_id).execute()
    except Exception:
        # Fallback to minimal guaranteed column if older schema lacks extended columns
        try:
            supabase.table("mikrotik_routers").update({"status": new_status}).eq("id", router_id).execute()
        except Exception:
            pass
