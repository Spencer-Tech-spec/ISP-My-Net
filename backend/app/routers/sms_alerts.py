"""
SMS Alerts & Prepaid SMS Wallet Router
Lets ISP owners:
  1. Top up prepaid SMS credits via M-Pesa (PayHero STK Push)
  2. Configure alert phone numbers, toggle MikroTik offline/recovery alerts, and set cooldown
  3. Receive automatic SMS alerts when any of their MikroTik routers go offline (or recover)
  4. View SMS alert logs & M-Pesa top-up history
"""
from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel
from typing import Optional, List
from datetime import datetime, timezone
import os
import base64
import socket
import uuid
import requests

from app.database import supabase
from app.utils.sms import send_sms, format_sms_phone
from app.utils.router_heartbeat import (
    get_recent_heartbeat,
    in_cold_boot_grace,
    is_private_or_local_host,
    safe_update_router_status,
)
from app.routers.payhero import (
    get_platform_payhero_credentials,
    send_payhero_stk,
    format_kenyan_phone,
    PAYHERO_API_BASE_URL,
)

router = APIRouter(prefix="/sms-alerts", tags=["SMS Alerts & Wallet"])

DEFAULT_SMS_COST_KES = float(os.getenv("DEFAULT_SMS_COST_KES", "1.0"))


# ─── Models ────────────────────────────────────────────────────────────────────

class SmsAlertConfigRequest(BaseModel):
    isp_id: str
    sms_alert_enabled: bool
    sms_alert_phones: str
    sms_cooldown_minutes: int = 15


class SmsTopupRequest(BaseModel):
    isp_id: str
    phone_number: str
    amount_kes: float


class SmsTestRequest(BaseModel):
    isp_id: str
    phone_number: Optional[str] = None


# ─── Helpers ───────────────────────────────────────────────────────────────────

def _resolve_tenant(isp_id: str) -> Optional[dict]:
    """Finds an ISP tenant by id, owner_id, or 'auto' (platform default for Super Admin)."""
    if not supabase or not isp_id:
        return None
    if isp_id == "auto":
        res_any = supabase.table("isp_tenants").select("*").order("created_at", desc=False).limit(1).execute()
        return res_any.data[0] if res_any.data else None
    res = supabase.table("isp_tenants").select("*").eq("id", isp_id).limit(1).execute()
    if res.data:
        return res.data[0]
    res_owner = supabase.table("isp_tenants").select("*").eq("owner_id", isp_id).limit(1).execute()
    return res_owner.data[0] if res_owner.data else None


def _parse_phones(raw: str, fallback_phone: Optional[str] = None) -> List[str]:
    source = raw.strip() if raw and raw.strip() else (fallback_phone or "")
    phones = [p.strip() for p in source.split(",") if p.strip()]
    # Deduplicate preserving order
    seen = set()
    unique = []
    for p in phones:
        norm = format_sms_phone(p)
        if norm and norm not in seen:
            seen.add(norm)
            unique.append(norm)
    return unique


def _credit_wallet_if_pending(topup_row: dict, receipt: str) -> bool:
    """Atomically marks a PENDING topup as COMPLETED and credits isp_tenants.sms_balance_kes."""
    if not supabase or not topup_row:
        return False
    # Conditional update prevents double-crediting under concurrent poll + webhook
    upd = (
        supabase.table("sms_topups")
        .update({
            "status": "COMPLETED",
            "mpesa_receipt_number": receipt,
            "updated_at": datetime.now(timezone.utc).isoformat(),
        })
        .eq("id", topup_row["id"])
        .eq("status", "PENDING")
        .execute()
    )
    if not upd.data:
        return False

    tenant = _resolve_tenant(topup_row["isp_id"])
    if not tenant:
        return False

    current_bal = float(tenant.get("sms_balance_kes") or 0.0)
    added = float(topup_row.get("amount_kes") or 0.0)
    new_bal = round(current_bal + added, 2)

    supabase.table("isp_tenants").update({"sms_balance_kes": new_bal}).eq("id", tenant["id"]).execute()
    return True


def _get_payhero_auth_header() -> Optional[str]:
    basic_auth = os.getenv("PLATFORM_PAYHERO_BASIC_AUTH")
    if basic_auth:
        return basic_auth if basic_auth.startswith("Basic ") else f"Basic {basic_auth}"
    api_key = os.getenv("PLATFORM_PAYHERO_API_KEY")
    api_secret = os.getenv("PLATFORM_PAYHERO_API_SECRET", "")
    if api_key:
        b64_auth = base64.b64encode(f"{api_key}:{api_secret}".encode()).decode("utf-8")
        return f"Basic {b64_auth}"
    return None


def _get_sms_cost(tenant: dict) -> float:
    val = tenant.get("sms_cost_per_msg")
    if val is None or float(val) <= 0:
        return DEFAULT_SMS_COST_KES
    return float(val)


def _dispatch_router_sms(tenant: dict, router_row: dict, message: str) -> int:
    """Sends alert SMS to all configured phones for a tenant if balance suffices. Always logs failed/low-balance attempts."""
    balance = float(tenant.get("sms_balance_kes") or 0.0)
    cost = _get_sms_cost(tenant)
    phones = _parse_phones(tenant.get("sms_alert_phones") or "", tenant.get("phone"))

    if not phones:
        supabase.table("sms_logs").insert({
            "isp_id": tenant["id"],
            "router_id": router_row.get("id"),
            "phone": "No Phone Configured",
            "message": message,
            "cost_kes": 0.0,
            "status": "failed",
            "provider_response": "No alert phone number configured in SMS Alerts settings.",
        }).execute()
        return 0

    sent_count = 0
    for phone in phones:
        if balance < cost:
            supabase.table("sms_logs").insert({
                "isp_id": tenant["id"],
                "router_id": router_row.get("id"),
                "phone": phone,
                "message": message,
                "cost_kes": 0.0,
                "status": "skipped_low_balance",
                "provider_response": f"Failed: Insufficient SMS funds (KES {balance:.2f} < KES {cost:.2f}). Top up via M-Pesa.",
            }).execute()
            continue

        result = send_sms(phone, message)
        if result["success"]:
            balance = round(balance - cost, 2)
            sent_count += 1
            supabase.table("isp_tenants").update({"sms_balance_kes": balance}).eq("id", tenant["id"]).execute()
            supabase.table("sms_logs").insert({
                "isp_id": tenant["id"],
                "router_id": router_row.get("id"),
                "phone": phone,
                "message": message,
                "cost_kes": cost,
                "status": "sent",
                "provider_response": result["detail"],
            }).execute()
        else:
            supabase.table("sms_logs").insert({
                "isp_id": tenant["id"],
                "router_id": router_row.get("id"),
                "phone": phone,
                "message": message,
                "cost_kes": 0.0,
                "status": "failed",
                "provider_response": result["detail"],
            }).execute()

    return sent_count


def run_router_health_check_and_alert() -> dict:
    """
    Checks TCP reachability for all MikroTik routers.
    If a router goes offline (or stays offline past cooldown), sends paid SMS alerts to its ISP owner.
    Also sends a recovery SMS when a previously offline router comes back online.
    """
    if not supabase:
        return {"checked": 0, "alerts_sent": 0}

    try:
        routers_res = supabase.table("mikrotik_routers").select("*").execute()
        routers = routers_res.data or []
    except Exception as e:
        return {"checked": 0, "alerts_sent": 0, "error": str(e)}

    # Pre-fetch tenants map
    tenants_res = supabase.table("isp_tenants").select("*").execute()
    tenants_by_id = {t["id"]: t for t in (tenants_res.data or [])}

    now = datetime.now(timezone.utc)
    now_iso = now.isoformat()
    alerts_sent = 0
    summary = []

    for r in routers:
        host = r.get("host")
        port = int(r.get("port") or 8728)
        is_online = False

        if host:
            try:
                s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
                s.settimeout(2.5)
                is_online = (s.connect_ex((host, port)) == 0)
                s.close()
            except Exception:
                is_online = False

        hb_dt = get_recent_heartbeat(r["id"])
        if not is_online and hb_dt:
            is_online = True
        elif (
            not is_online
            and in_cold_boot_grace()
            and is_private_or_local_host(host)
            and (str(r.get("last_known_status") or "").lower() == "online" or r.get("is_online") is True)
        ):
            # Allow one cold-boot window for a private-IP router to send its 45s heartbeat
            continue

        new_status = "online" if is_online else "offline"
        prev_status = (r.get("last_known_status") or r.get("status") or "online").lower()
        new_last_alert_at = None

        isp_id = r.get("isp_id")
        tenant = tenants_by_id.get(isp_id) if isp_id else None

        if tenant:
            cooldown_mins = int(tenant.get("sms_cooldown_minutes") or 15)
            last_alert_raw = r.get("last_alert_sent_at")
            cooldown_elapsed = True

            if last_alert_raw:
                try:
                    last_dt = datetime.fromisoformat(str(last_alert_raw).replace("Z", "+00:00"))
                    if last_dt.tzinfo is None:
                        last_dt = last_dt.replace(tzinfo=timezone.utc)
                    cooldown_elapsed = ((now - last_dt).total_seconds() / 60.0) >= cooldown_mins
                except Exception:
                    cooldown_elapsed = True

            router_name = r.get("name") or f"Router #{r.get('id')}"
            company = tenant.get("company_name") or "My Net ISP"
            time_str = now.strftime("%H:%M UTC")

            # Case 1: Router just went offline OR is still offline and cooldown elapsed
            if not is_online and (prev_status != "offline" or cooldown_elapsed):
                msg = (
                    f"[{company} ALERT] MikroTik '{router_name}' ({host}) is OFFLINE! "
                    f"Detected at {time_str}. Please check power/fiber link."
                )
                if tenant.get("sms_alert_enabled"):
                    sent = _dispatch_router_sms(tenant, r, msg)
                    alerts_sent += sent
                else:
                    supabase.table("sms_logs").insert({
                        "isp_id": tenant["id"],
                        "router_id": r.get("id"),
                        "phone": (tenant.get("sms_alert_phones") or tenant.get("phone") or "Alerts Disabled"),
                        "message": msg,
                        "cost_kes": 0.0,
                        "status": "failed",
                        "provider_response": "Router went OFFLINE, but SMS Alerts are disabled or wallet is empty.",
                    }).execute()
                new_last_alert_at = now_iso

            # Case 2: Router came back online after being offline
            elif is_online and prev_status == "offline" and tenant.get("sms_alert_enabled"):
                msg = (
                    f"[{company} RECOVERY] MikroTik '{router_name}' ({host}) is back ONLINE at {time_str}."
                )
                sent = _dispatch_router_sms(tenant, r, msg)
                alerts_sent += sent

        safe_update_router_status(supabase, r["id"], is_online, last_alert_sent_at=new_last_alert_at)

        summary.append({"id": r.get("id"), "name": r.get("name"), "status": new_status})

    return {"checked": len(routers), "alerts_sent": alerts_sent, "routers": summary}


# ─── Endpoints ─────────────────────────────────────────────────────────────────

@router.get("/config")
async def get_sms_alert_config(isp_id: str):
    """Returns SMS wallet balance, alert settings, recent SMS logs, and M-Pesa top-ups."""
    if not supabase:
        raise HTTPException(status_code=500, detail="Database not configured")

    tenant = _resolve_tenant(isp_id)
    if not tenant:
        raise HTTPException(status_code=404, detail="ISP tenant not found")

    real_isp_id = tenant["id"]

    logs_data = []
    try:
        logs_res = (
            supabase.table("sms_logs")
            .select("*")
            .eq("isp_id", real_isp_id)
            .order("created_at", desc=True)
            .limit(25)
            .execute()
        )
        logs_data = logs_res.data or []
    except Exception:
        logs_data = []

    topups_data = []
    try:
        topups_res = (
            supabase.table("sms_topups")
            .select("*")
            .eq("isp_id", real_isp_id)
            .order("created_at", desc=True)
            .limit(15)
            .execute()
        )
        topups_data = topups_res.data or []
    except Exception:
        topups_data = []

    offline_data = []
    try:
        offline_q = (
            supabase.table("mikrotik_routers")
            .select("id, name, host, port, status, last_seen, updated_at, isp_id")
            .eq("status", "offline")
        )
        if isp_id != "auto":
            offline_q = offline_q.or_(f"isp_id.eq.{real_isp_id},isp_id.is.null")
        offline_res = offline_q.execute()
        offline_data = offline_res.data or []
    except Exception:
        offline_data = []

    balance = float(tenant.get("sms_balance_kes") or 0.0)
    cost = _get_sms_cost(tenant)

    return {
        "isp_id": real_isp_id,
        "company_name": tenant.get("company_name"),
        "sms_balance_kes": balance,
        "sms_cost_per_msg": cost,
        "estimated_sms_remaining": int(balance // cost) if cost > 0 else 0,
        "sms_alert_enabled": bool(tenant.get("sms_alert_enabled")),
        "sms_alert_phones": tenant.get("sms_alert_phones") or tenant.get("phone") or "",
        "sms_cooldown_minutes": int(tenant.get("sms_cooldown_minutes") or 15),
        "logs": logs_data,
        "topups": topups_data,
        "offline_routers": offline_data,
    }


@router.post("/config")
async def save_sms_alert_config(req: SmsAlertConfigRequest):
    """Updates MikroTik offline SMS alert preferences for an ISP."""
    if not supabase:
        raise HTTPException(status_code=500, detail="Database not configured")

    tenant = _resolve_tenant(req.isp_id)
    if not tenant:
        raise HTTPException(status_code=404, detail="ISP tenant not found")

    supabase.table("isp_tenants").update({
        "sms_alert_enabled": req.sms_alert_enabled,
        "sms_alert_phones": req.sms_alert_phones.strip(),
        "sms_cooldown_minutes": max(5, min(req.sms_cooldown_minutes, 1440)),
    }).eq("id", tenant["id"]).execute()

    return {"status": "success", "message": "SMS alert settings saved."}


@router.post("/topup")
async def initiate_sms_wallet_topup(req: SmsTopupRequest):
    """Sends a PayHero M-Pesa STK Push to top up an ISP's prepaid SMS wallet."""
    if not supabase:
        raise HTTPException(status_code=500, detail="Database not configured")

    if req.amount_kes < 10:
        raise HTTPException(status_code=400, detail="Minimum SMS top-up amount is KES 10.")

    tenant = _resolve_tenant(req.isp_id)
    if not tenant:
        raise HTTPException(status_code=404, detail="ISP tenant not found")

    creds = get_platform_payhero_credentials()
    if not creds["api_key"] or not creds["channel_id"]:
        raise HTTPException(
            status_code=500,
            detail="Platform PayHero credentials are not configured.",
        )

    tx_ref = f"SMSTOPUP-{str(uuid.uuid4())[:8].upper()}"
    callback_url = os.getenv(
        "SMS_TOPUP_CALLBACK_URL",
        "https://isp-my-net.onrender.com/sms-alerts/topup/callback",
    )

    stk_resp = send_payhero_stk(
        amount=req.amount_kes,
        phone=req.phone_number,
        channel_id=creds["channel_id"],
        api_key=creds["api_key"],
        api_secret=creds["api_secret"],
        reference=tx_ref,
        callback_url=callback_url,
        provider="m-pesa",
    )

    checkout_id = stk_resp.get("reference") or stk_resp.get("CheckoutRequestID") or tx_ref

    supabase.table("sms_topups").insert({
        "isp_id": tenant["id"],
        "phone_number": format_kenyan_phone(req.phone_number),
        "amount_kes": float(req.amount_kes),
        "checkout_request_id": checkout_id,
        "status": "PENDING",
    }).execute()

    return {
        "status": "success",
        "message": "M-Pesa STK Push sent! Enter your PIN to top up SMS credits.",
        "reference": checkout_id,
        "external_reference": tx_ref,
    }


@router.get("/topup/status")
async def check_sms_topup_status(reference: str):
    """Polls PayHero for top-up confirmation and credits sms_balance_kes when completed."""
    if not supabase:
        raise HTTPException(status_code=500, detail="Database not configured")

    res = supabase.table("sms_topups").select("*").eq("checkout_request_id", reference).limit(1).execute()
    topup = res.data[0] if res.data else None

    if topup and topup.get("status") == "PENDING":
        auth_header = _get_payhero_auth_header()
        if auth_header:
            try:
                resp = requests.get(
                    f"{PAYHERO_API_BASE_URL}/transaction-status",
                    params={"reference": reference},
                    headers={"Authorization": auth_header},
                    timeout=6,
                )
                if resp.ok:
                    pdata = resp.json()
                    p_status = str(pdata.get("status") or pdata.get("transaction_status") or "").upper()
                    receipt = pdata.get("provider_reference") or pdata.get("mpesa_receipt") or reference
                    if p_status in ("SUCCESS", "COMPLETED", "TRUE"):
                        _credit_wallet_if_pending(topup, str(receipt).strip().upper())
                        topup["status"] = "COMPLETED"
                    elif p_status in ("FAILED", "CANCELLED"):
                        supabase.table("sms_topups").update({"status": "FAILED"}).eq("id", topup["id"]).execute()
                        topup["status"] = "FAILED"
            except Exception:
                pass

    if not topup:
        return {"status": "PENDING", "confirmed": False}

    tenant = _resolve_tenant(topup["isp_id"])
    return {
        "status": topup["status"],
        "confirmed": topup["status"] == "COMPLETED",
        "amount_kes": topup.get("amount_kes"),
        "mpesa_receipt": topup.get("mpesa_receipt_number"),
        "new_balance_kes": float(tenant.get("sms_balance_kes") or 0.0) if tenant else None,
    }


@router.post("/topup/callback")
async def sms_topup_payhero_callback(request: Request):
    """PayHero webhook callback for SMS wallet top-ups."""
    try:
        payload = await request.json()
    except Exception:
        return {"ResultCode": 0, "ResultDesc": "Accepted"}

    resp_data = payload.get("response") if isinstance(payload.get("response"), dict) else payload
    ref = resp_data.get("ExternalReference") or resp_data.get("external_reference") or payload.get("reference")
    checkout_id = resp_data.get("CheckoutRequestID") or payload.get("checkout_request_id") or ref
    status_str = str(resp_data.get("Status") or resp_data.get("status") or "").upper()
    result_code = resp_data.get("ResultCode")
    receipt = resp_data.get("MpesaReceiptNumber") or resp_data.get("mpesa_receipt") or str(checkout_id)

    topup = None
    for candidate in (checkout_id, ref):
        if candidate:
            found = supabase.table("sms_topups").select("*").eq("checkout_request_id", candidate).limit(1).execute()
            if found.data:
                topup = found.data[0]
                break

    if topup:
        if status_str in ("SUCCESS", "COMPLETED") or result_code == 0:
            _credit_wallet_if_pending(topup, str(receipt).strip().upper())
        elif status_str in ("FAILED", "CANCELLED") or (result_code is not None and result_code != 0):
            supabase.table("sms_topups").update({"status": "FAILED"}).eq("id", topup["id"]).eq("status", "PENDING").execute()

    return {"ResultCode": 0, "ResultDesc": "Processed"}


@router.post("/test")
async def send_test_sms_alert(req: SmsTestRequest):
    """Sends a test MikroTik offline alert SMS to verify phone & provider setup."""
    if not supabase:
        raise HTTPException(status_code=500, detail="Database not configured")

    tenant = _resolve_tenant(req.isp_id)
    if not tenant:
        raise HTTPException(status_code=404, detail="ISP tenant not found")

    target_phone = req.phone_number or (tenant.get("sms_alert_phones") or "").split(",")[0].strip() or tenant.get("phone")
    if not target_phone:
        raise HTTPException(status_code=400, detail="Please enter a phone number first.")

    balance = float(tenant.get("sms_balance_kes") or 0.0)
    cost = _get_sms_cost(tenant)
    if balance < cost:
        raise HTTPException(
            status_code=402,
            detail=f"Insufficient SMS balance (KES {balance:.2f}). Please top up at least KES {cost:.2f} via M-Pesa.",
        )

    company = tenant.get("company_name") or "My Net ISP"
    msg = f"[{company} TEST] MikroTik offline SMS alerts are active! You will receive alerts like this if a router goes down."
    result = send_sms(target_phone, msg)

    if not result["success"]:
        supabase.table("sms_logs").insert({
            "isp_id": tenant["id"],
            "phone": format_sms_phone(target_phone),
            "message": msg,
            "cost_kes": 0.0,
            "status": "failed",
            "provider_response": result["detail"],
        }).execute()
        raise HTTPException(status_code=502, detail=f"SMS Gateway Error: {result['detail']}")

    new_bal = round(balance - cost, 2)
    supabase.table("isp_tenants").update({"sms_balance_kes": new_bal}).eq("id", tenant["id"]).execute()
    supabase.table("sms_logs").insert({
        "isp_id": tenant["id"],
        "phone": format_sms_phone(target_phone),
        "message": msg,
        "cost_kes": cost,
        "status": "sent",
        "provider_response": result["detail"],
    }).execute()

    return {
        "status": "success",
        "message": f"Test SMS sent to {format_sms_phone(target_phone)}!",
        "new_balance_kes": new_bal,
    }


@router.get("/cron-check")
@router.post("/check-routers")
async def trigger_router_check():
    """Checks all MikroTik routers and dispatches SMS alerts for offline transitions."""
    result = run_router_health_check_and_alert()
    return {"status": "success", **result}
