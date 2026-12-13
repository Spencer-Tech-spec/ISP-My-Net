"""
PayHero Router & Gateway Integration — My Net ISP Platform
Provides PayHero STK Push, Webhook Callbacks, and Configuration for:
1. Platform SaaS Invoices (ISPs paying 3% revenue platform commission)
2. Customer Internet Billing (Subscribers paying their ISP)
"""
from fastapi import APIRouter, HTTPException, Request, BackgroundTasks, Depends, status
from pydantic import BaseModel
from typing import Optional
import requests
import base64
import os
from datetime import datetime, timedelta
from app.database import supabase
from app.utils.tenant import get_tenant_context, get_optional_tenant_context, TenantContext, require_owner
from app.client_actions import activate_client

router = APIRouter(prefix="/payhero", tags=["PayHero Gateway"])

PAYHERO_API_BASE_URL = os.getenv("PAYHERO_API_URL", "https://backend.payhero.co.ke/api/v2")


# ─── Pydantic Models ──────────────────────────────────────────────────────────

class PayHeroSaaSPaymentRequest(BaseModel):
    invoice_id: Optional[str] = None
    amount: float
    phone_number: str

class PayHeroCustomerPaymentRequest(BaseModel):
    phone_number: str
    amount: float
    account_reference: str = "MyNetISP"
    customer_name: Optional[str] = None
    package_id: Optional[str] = None
    router_id: Optional[int] = None
    isp_id: Optional[str] = None

class VerifyMpesaCodeRequest(BaseModel):
    mpesa_code: str

class PayHeroSettingsRequest(BaseModel):
    payhero_api_key: Optional[str] = None
    payhero_api_secret: Optional[str] = None
    payhero_channel_id: Optional[str] = None
    payhero_provider: Optional[str] = "m-pesa"
    preferred_gateway: Optional[str] = "both"  # 'mpesa', 'payhero', 'both'

class RegisterChannelRequest(BaseModel):
    isp_id: Optional[str] = None
    channel_type: str = "paybill"  # 'paybill', 'till', 'bank'
    short_code: str
    account_number: Optional[str] = ""
    description: str



# ─── Helper Functions ─────────────────────────────────────────────────────────

def format_kenyan_phone(phone: str) -> str:
    """Formats phone number into standard 07... or 254... format accepted by PayHero."""
    cleaned = phone.replace("+", "").replace(" ", "").strip()
    if cleaned.startswith("254") and len(cleaned) == 12:
        return "0" + cleaned[3:]  # PayHero often expects 07.../01... or 254...
    if cleaned.startswith("0") and len(cleaned) == 10:
        return cleaned
    if len(cleaned) == 9 and (cleaned.startswith("7") or cleaned.startswith("1")):
        return "0" + cleaned
    return cleaned


def get_platform_payhero_credentials():
    """Retrieves Platform PayHero credentials from environment variables."""
    api_key = os.getenv("PLATFORM_PAYHERO_API_KEY")
    api_secret = os.getenv("PLATFORM_PAYHERO_API_SECRET")
    channel_id = os.getenv("PLATFORM_PAYHERO_CHANNEL_ID")
    callback_url = os.getenv("PLATFORM_PAYHERO_CALLBACK_URL", "https://isp-my-net.onrender.com/payhero/saas/callback")

    return {
        "api_key": api_key,
        "api_secret": api_secret,
        "channel_id": channel_id,
        "callback_url": callback_url
    }


def _get_platform_auth_header() -> Optional[str]:
    """Builds Basic Auth header for the platform PayHero account."""
    basic_auth = os.getenv("PLATFORM_PAYHERO_BASIC_AUTH")
    if basic_auth:
        return basic_auth if basic_auth.startswith("Basic ") else f"Basic {basic_auth}"
    api_key = os.getenv("PLATFORM_PAYHERO_API_KEY")
    api_secret = os.getenv("PLATFORM_PAYHERO_API_SECRET", "")
    if api_key:
        b64_auth = base64.b64encode(f"{api_key}:{api_secret}".encode()).decode("utf-8")
        return f"Basic {b64_auth}"
    return None


def send_payhero_stk(
    amount: float,
    phone: str,
    channel_id: str,
    api_key: str,
    api_secret: str,
    reference: str,
    callback_url: str,
    provider: str = "m-pesa"
) -> dict:
    """Dispatches STK push request to PayHero v2 API."""
    platform_key = os.getenv("PLATFORM_PAYHERO_API_KEY")
    basic_auth = os.getenv("PLATFORM_PAYHERO_BASIC_AUTH")
    if basic_auth and (not api_key or api_key == platform_key):
        auth_header = basic_auth if basic_auth.startswith("Basic ") else f"Basic {basic_auth}"
    else:
        auth_str = f"{api_key}:{api_secret}"
        b64_auth = base64.b64encode(auth_str.encode()).decode("utf-8")
        auth_header = f"Basic {b64_auth}"

    headers = {
        "Authorization": auth_header,
        "Content-Type": "application/json"
    }

    formatted_phone = format_kenyan_phone(phone)
    payload = {
        "amount": int(round(amount)),
        "phone_number": formatted_phone,
        "channel_id": int(channel_id) if channel_id and channel_id.isdigit() else channel_id,
        "provider": provider,
        "external_reference": reference,
        "callback_url": callback_url
    }

    url = f"{PAYHERO_API_BASE_URL}/payments"

    try:
        resp = requests.post(url, json=payload, headers=headers, timeout=15)
        resp_data = resp.json() if resp.headers.get("content-type", "").startswith("application/json") else {"text": resp.text}
        
        if not resp.ok:
            raise HTTPException(
                status_code=400,
                detail=f"PayHero Error ({resp.status_code}): {resp_data.get('message', resp_data)}"
            )
        return resp_data
    except requests.exceptions.RequestException as e:
        raise HTTPException(status_code=500, detail=f"Failed to communicate with PayHero API: {str(e)}")


# ─── Endpoints: SaaS Platform 3% Invoices via PayHero ──────────────────────────

@router.post("/saas/pay")
async def pay_saas_invoice_with_payhero(
    req: PayHeroSaaSPaymentRequest,
    ctx: TenantContext = Depends(require_owner)
):
    """
    ISP owner pays their 3% platform revenue fee invoice using PayHero.
    Funds go to the platform owner's PayHero account.
    """
    creds = get_platform_payhero_credentials()
    has_platform_auth = bool(creds["api_key"] or os.getenv("PLATFORM_PAYHERO_BASIC_AUTH"))
    isp_id_str = str(ctx.isp_id or "")
    isp_short = isp_id_str[:8] if isp_id_str else "PLATFORM"

    if not has_platform_auth or not creds["channel_id"]:
        # Fallback simulated response in dev/test if platform keys not configured yet
        ref_id = f"PH-SAAS-{isp_short}-{int(datetime.utcnow().timestamp())}"
        if supabase and isp_id_str:
            try:
                if req.invoice_id:
                    supabase.table("isp_invoices").update({
                        "payment_method": "payhero",
                        "checkout_request_id": ref_id,
                        "notes": f"PayHero STK sent to {req.phone_number}"
                    }).eq("id", req.invoice_id).execute()

                supabase.table("saas_payments").insert({
                    "isp_id": isp_id_str,
                    "plan_id": ctx.plan_id or "revenue_share_3",
                    "amount": req.amount,
                    "phone_number": req.phone_number,
                    "checkout_request_id": ref_id,
                    "status": "pending",
                    "notes": "PayHero payment pending"
                }).execute()
            except Exception as db_err:
                print(f"[PayHero SaaS] DB warning: {db_err}")

        return {
            "status": "success",
            "message": f"PayHero payment prompt for KES {req.amount:,.2f} sent to {req.phone_number}. (Platform Mock/Sandbox active)",
            "reference": ref_id,
            "amount": req.amount
        }

    reference = f"SAAS-{req.invoice_id or isp_short}-{int(datetime.utcnow().timestamp())}"
    result = send_payhero_stk(
        amount=req.amount,
        phone=req.phone_number,
        channel_id=str(creds["channel_id"]),
        api_key=creds["api_key"] or "",
        api_secret=creds["api_secret"] or "",
        reference=reference,
        callback_url=creds["callback_url"]
    )

    ref_id = result.get("reference") or reference

    # Record in database
    if supabase:
        try:
            if req.invoice_id:
                supabase.table("isp_invoices").update({
                    "payment_method": "payhero",
                    "checkout_request_id": ref_id,
                    "notes": f"PayHero prompt sent to {req.phone_number}"
                }).eq("id", req.invoice_id).execute()

            supabase.table("saas_payments").insert({
                "isp_id": ctx.isp_id,
                "plan_id": ctx.plan_id or "revenue_share_3",
                "amount": req.amount,
                "phone_number": req.phone_number,
                "checkout_request_id": ref_id,
                "status": "pending"
            }).execute()
        except Exception as db_err:
            print(f"[PayHero] Database record warning (payment still dispatched): {db_err}")

    return {
        "status": "success",
        "message": f"PayHero prompt sent to {req.phone_number}. Enter M-Pesa PIN on your phone to complete payment.",
        "reference": ref_id,
        "amount": req.amount
    }


@router.post("/saas/callback")
async def payhero_saas_callback(request: Request, background_tasks: BackgroundTasks):
    """
    Webhook called by PayHero when an ISP owner completes their 3% platform commission payment.
    Marks invoice paid, lifts system freeze, and restores full system responsiveness.
    """
    try:
        data = await request.json()
    except Exception:
        data = {}

    print(f"[PayHero SaaS Callback] Payload: {data}")

    # Standardize PayHero response payload
    resp_obj = data.get("response", data)
    status_str = str(resp_obj.get("status", "")).upper()
    reference = resp_obj.get("external_reference") or resp_obj.get("reference")
    receipt = resp_obj.get("mpesa_receipt") or resp_obj.get("MpesaReceiptNumber") or resp_obj.get("receipt")
    amount = float(resp_obj.get("amount", 0))

    if not supabase or not reference:
        return {"status": "ok", "message": "Received"}

    if status_str in ("SUCCESS", "COMPLETED", "TRUE"):
        # 1. Update saas_payments table
        payment_resp = supabase.table("saas_payments").select("*").eq("checkout_request_id", reference).execute()
        isp_id = None
        if payment_resp.data:
            payment = payment_resp.data[0]
            isp_id = payment.get("isp_id")
            supabase.table("saas_payments").update({
                "status": "completed",
                "mpesa_receipt": receipt,
                "updated_at": datetime.utcnow().isoformat()
            }).eq("id", payment["id"]).execute()

        # 2. Update isp_invoices table if matched by checkout_request_id
        inv_resp = supabase.table("isp_invoices").select("*").eq("checkout_request_id", reference).execute()
        if inv_resp.data:
            inv = inv_resp.data[0]
            isp_id = inv.get("isp_id")
            supabase.table("isp_invoices").update({
                "status": "paid",
                "payment_reference": receipt or reference,
                "paid_at": datetime.utcnow().isoformat(),
                "amount_paid": amount or inv.get("amount_due", 0),
                "notes": "Paid successfully via PayHero"
            }).eq("id", inv["id"]).execute()

        # 3. LIFT SYSTEM FREEZE FOR ISP TENANT
        if isp_id:
            supabase.table("isp_tenants").update({
                "is_frozen": False,
                "subscription_status": "active",
                "overdue_amount": 0,
                "overdue_since": None,
                "subscription_renewed_at": datetime.utcnow().isoformat()
            }).eq("id", isp_id).execute()
            print(f"✅ PayHero: System freeze lifted for ISP {isp_id}. Account restored to Active.")

    elif status_str in ("FAILED", "CANCELLED"):
        supabase.table("saas_payments").update({
            "status": "failed",
            "notes": "PayHero payment failed or cancelled by user"
        }).eq("checkout_request_id", reference).execute()

    return {"status": "success", "message": "PayHero callback processed"}


# ─── Endpoints: Customer Internet Payments via PayHero ─────────────────────────

def _parse_tx_metadata(account_reference: str):
    """Extracts router_id and package_id from account_reference like 'HOTSPOT-8|PKG:2'."""
    router_id = None
    package_id = None
    if not account_reference:
        return router_id, package_id
    parts = str(account_reference).split("|")
    for part in parts:
        if part.startswith("HOTSPOT-"):
            val = part.replace("HOTSPOT-", "").strip()
            if val.isdigit():
                router_id = int(val)
        elif part.startswith("PKG:"):
            val = part.replace("PKG:", "").strip()
            if val.isdigit():
                package_id = int(val)
    return router_id, package_id


def _create_hotspot_voucher_for_tx(tx_row: dict, receipt: str) -> Optional[dict]:
    """Creates or returns an active hotspot_vouchers record for a completed PayHero transaction."""
    if not supabase or not tx_row:
        return None
    code = (receipt or tx_row.get("checkout_request_id") or "").strip().upper()
    if not code:
        return None

    try:
        existing = supabase.table("hotspot_vouchers").select("*").or_(
            f"mpesa_receipt.eq.{code},code.eq.{code}"
        ).limit(1).execute()
        if existing.data:
            return existing.data[0]
    except Exception:
        pass

    router_id, package_id = _parse_tx_metadata(tx_row.get("account_reference") or tx_row.get("result_desc", ""))
    amount = int(round(float(tx_row.get("amount") or 0)))
    effective_isp_id = tx_row.get("isp_id")
    if not effective_isp_id and router_id:
        try:
            rr = supabase.table("mikrotik_routers").select("isp_id").eq("id", router_id).limit(1).execute()
            if rr.data:
                effective_isp_id = rr.data[0].get("isp_id")
        except Exception:
            pass

    pkg = None
    try:
        if package_id:
            p_res = supabase.table("hotspot_packages").select("*").eq("id", package_id).limit(1).execute()
            if p_res.data:
                pkg = p_res.data[0]
        if not pkg and amount > 0:
            q = supabase.table("hotspot_packages").select("*").eq("price", amount)
            if effective_isp_id:
                q = q.eq("isp_id", effective_isp_id)
            p_res = q.limit(1).execute()
            if p_res.data:
                pkg = p_res.data[0]
    except Exception:
        pass

    if not effective_isp_id and pkg:
        effective_isp_id = pkg.get("isp_id")

    duration_minutes = int(pkg.get("duration_minutes") or 60) if pkg else 60
    package_name = pkg.get("name") if pkg else f"Hotspot KES {amount}"
    speed_limit = pkg.get("speed_limit") if pkg else "5M/5M"
    now = datetime.utcnow()
    expires_at = (now + timedelta(minutes=duration_minutes)).isoformat()

    voucher_payload = {
        "code": code,
        "router_id": router_id,
        "package_id": pkg.get("id") if pkg else package_id,
        "package_name": package_name,
        "price": amount,
        "phone_number": tx_row.get("phone_number") or "",
        "mpesa_receipt": code,
        "status": "active",
        "duration_minutes": duration_minutes,
        "speed_limit": speed_limit,
        "allocated_by": "payhero",
        "used_at": now.isoformat(),
        "expires_at": expires_at,
        **({"isp_id": effective_isp_id} if effective_isp_id else {}),
    }
    try:
        ins = supabase.table("hotspot_vouchers").insert(voucher_payload).execute()
        return ins.data[0] if ins.data else voucher_payload
    except Exception as e:
        print(f"[PayHero] Could not create hotspot_voucher: {e}")
        return voucher_payload


def _find_tx_by_reference(ref_a: Optional[str], ref_b: Optional[str] = None) -> Optional[dict]:
    """Finds a transaction in mpesa_transactions matching either checkout_request_id or merchant_request_id."""
    if not supabase:
        return None
    for candidate in [ref_a, ref_b]:
        if not candidate:
            continue
        try:
            res = supabase.table("mpesa_transactions").select("*").or_(
                f"checkout_request_id.eq.{candidate},merchant_request_id.eq.{candidate}"
            ).order("created_at", desc=True).limit(1).execute()
            if res.data:
                return res.data[0]
        except Exception:
            pass
    return None


@router.post("/customer/stk")
async def payhero_customer_stk(
    req: PayHeroCustomerPaymentRequest,
    ctx: Optional[TenantContext] = Depends(get_optional_tenant_context)
):
    """
    ISP subscriber pays for their internet package via PayHero.
    Uses the ISP's own configured PayHero channel credentials or platform fallback.
    """
    tenant = ctx.tenant if ctx else {}
    resolved_isp_id = ctx.isp_id if (ctx and getattr(ctx, "isp_id", None)) else req.isp_id

    # If unauthenticated hotspot customer, resolve ISP from router_id
    if not tenant and not resolved_isp_id and req.router_id and supabase:
        try:
            r_res = supabase.table("mikrotik_routers").select("isp_id").eq("id", req.router_id).limit(1).execute()
            if r_res.data and r_res.data[0].get("isp_id"):
                resolved_isp_id = r_res.data[0]["isp_id"]
        except Exception:
            pass

    if not tenant and resolved_isp_id and supabase:
        try:
            t_res = supabase.table("isp_tenants").select("*").eq("id", resolved_isp_id).limit(1).execute()
            if t_res.data:
                tenant = t_res.data[0]
        except Exception:
            pass

    api_key = tenant.get("payhero_api_key") or os.getenv("PLATFORM_PAYHERO_API_KEY")
    api_secret = tenant.get("payhero_api_secret") or os.getenv("PLATFORM_PAYHERO_API_SECRET", "")
    channel_id = tenant.get("payhero_channel_id") or os.getenv("PLATFORM_PAYHERO_CHANNEL_ID")
    callback_url = os.getenv("PAYHERO_CUSTOMER_CALLBACK_URL", "https://isp-my-net.onrender.com/payhero/customer/callback")

    if not api_key or not channel_id:
        raise HTTPException(
            status_code=400,
            detail="PayHero is not configured for this ISP. Please configure PayHero in Settings or use standard M-Pesa."
        )

    isp_ref = str(resolved_isp_id)[:6] if resolved_isp_id else "HOTSPOT"
    ref = f"CUST-{isp_ref}-{int(datetime.utcnow().timestamp())}"
    result = send_payhero_stk(
        amount=req.amount,
        phone=req.phone_number,
        channel_id=str(channel_id),
        api_key=api_key,
        api_secret=api_secret,
        reference=ref,
        callback_url=callback_url,
        provider=tenant.get("payhero_provider", "m-pesa") if tenant else "m-pesa"
    )

    payhero_ref = result.get("reference") or ref
    acct_ref = f"{req.account_reference}|PKG:{req.package_id}" if req.package_id else req.account_reference

    # Save to customer transactions (using only columns present in mpesa_transactions)
    if supabase:
        try:
            supabase.table("mpesa_transactions").insert({
                "phone_number": req.phone_number,
                "amount": int(round(req.amount)),
                "checkout_request_id": payhero_ref,
                "merchant_request_id": ref,
                "status": "PENDING",
                "result_desc": f"PayHero STK|{acct_ref}",
                "isp_id": resolved_isp_id
            }).execute()
        except Exception as e:
            print(f"Note: Could not log transaction: {e}")

    return {
        "status": "success",
        "message": f"PayHero payment prompt of KES {req.amount:,.2f} sent to {req.phone_number}",
        "reference": payhero_ref,
        "external_reference": ref
    }


@router.get("/customer/status")
async def payhero_customer_status(reference: str):
    """
    Polls payment confirmation status for a PayHero customer STK transaction.
    Checks local DB first, then queries PayHero transaction-status if still PENDING.
    """
    tx = _find_tx_by_reference(reference)

    # If not found or still pending, query PayHero directly in case webhook was delayed
    if not tx or tx.get("status") == "PENDING":
        api_key = os.getenv("PLATFORM_PAYHERO_API_KEY")
        api_secret = os.getenv("PLATFORM_PAYHERO_API_SECRET", "")
        basic_auth = os.getenv("PLATFORM_PAYHERO_BASIC_AUTH")
        if basic_auth:
            auth_header = basic_auth if basic_auth.startswith("Basic ") else f"Basic {basic_auth}"
        elif api_key:
            b64_auth = base64.b64encode(f"{api_key}:{api_secret}".encode()).decode("utf-8")
            auth_header = f"Basic {b64_auth}"
        else:
            auth_header = None

        if auth_header:
            try:
                resp = requests.get(
                    f"{PAYHERO_API_BASE_URL}/transaction-status",
                    params={"reference": reference},
                    headers={"Authorization": auth_header},
                    timeout=5
                )
                if resp.ok:
                    pdata = resp.json()
                    p_status = str(pdata.get("status") or pdata.get("transaction_status") or "").upper()
                    receipt = pdata.get("provider_reference") or pdata.get("mpesa_receipt") or pdata.get("MpesaReceiptNumber")
                    if p_status in ("SUCCESS", "COMPLETED", "TRUE"):
                        final_receipt = (receipt or reference).strip().upper()
                        if tx:
                            supabase.table("mpesa_transactions").update({
                                "status": "COMPLETED",
                                "result_desc": "PayHero payment verified",
                                "mpesa_receipt_number": final_receipt,
                                "updated_at": datetime.utcnow().isoformat()
                            }).eq("id", tx["id"]).execute()
                            tx["status"] = "COMPLETED"
                            tx["mpesa_receipt_number"] = final_receipt
                        else:
                            tx = {
                                "phone_number": pdata.get("phone_number") or "",
                                "amount": pdata.get("amount") or 0,
                                "checkout_request_id": reference,
                                "mpesa_receipt_number": final_receipt,
                                "status": "COMPLETED",
                            }
                    elif p_status in ("FAILED", "CANCELLED"):
                        if tx:
                            supabase.table("mpesa_transactions").update({
                                "status": "FAILED",
                                "result_desc": "PayHero payment failed or cancelled",
                                "updated_at": datetime.utcnow().isoformat()
                            }).eq("id", tx["id"]).execute()
                            tx["status"] = "FAILED"
                        else:
                            tx = {"status": "FAILED", "result_desc": "PayHero payment failed or cancelled"}
            except Exception:
                pass

    if not tx:
        return {"status": "PENDING", "confirmed": False}

    if tx.get("status") == "COMPLETED":
        receipt = tx.get("mpesa_receipt_number") or reference
        voucher = _create_hotspot_voucher_for_tx(tx, receipt)
        return {
            "status": "COMPLETED",
            "confirmed": True,
            "mpesa_receipt": receipt,
            "amount": tx.get("amount"),
            "phone_number": tx.get("phone_number"),
            "voucher": voucher
        }

    return {
        "status": tx.get("status", "PENDING"),
        "confirmed": False,
        "message": tx.get("result_desc")
    }


@router.post("/customer/verify-mpesa")
async def verify_mpesa_receipt_code(req: VerifyMpesaCodeRequest):
    """
    Allows a customer who paid via M-Pesa but didn't get connected automatically
    to enter their M-Pesa transaction code (e.g. UA8...) to confirm payment and connect.
    """
    code = req.mpesa_code.strip().upper()
    if not code or len(code) < 5:
        raise HTTPException(status_code=400, detail="Please enter a valid M-Pesa confirmation code.")
    if not supabase:
        raise HTTPException(status_code=500, detail="Database unavailable.")

    # 1. Check hotspot_vouchers by mpesa_receipt or code
    v_res = supabase.table("hotspot_vouchers").select("*").or_(
        f"mpesa_receipt.ilike.{code},code.ilike.{code}"
    ).order("created_at", desc=True).limit(1).execute()

    voucher = v_res.data[0] if v_res.data else None

    # 2. If not in hotspot_vouchers yet, check completed mpesa_transactions
    if not voucher:
        tx_res = supabase.table("mpesa_transactions").select("*").ilike(
            "mpesa_receipt_number", code
        ).eq("status", "COMPLETED").order("created_at", desc=True).limit(1).execute()
        if tx_res.data:
            voucher = _create_hotspot_voucher_for_tx(tx_res.data[0], code)

    # 3. If still not found, check recent PENDING transactions against PayHero directly
    # (in case PayHero webhook was missed while Render was waking up)
    if not voucher:
        api_key = os.getenv("PLATFORM_PAYHERO_API_KEY")
        api_secret = os.getenv("PLATFORM_PAYHERO_API_SECRET", "")
        basic_auth = os.getenv("PLATFORM_PAYHERO_BASIC_AUTH")
        if basic_auth:
            auth_header = basic_auth if basic_auth.startswith("Basic ") else f"Basic {basic_auth}"
        elif api_key:
            b64_auth = base64.b64encode(f"{api_key}:{api_secret}".encode()).decode("utf-8")
            auth_header = f"Basic {b64_auth}"
        else:
            auth_header = None

        if auth_header:
            pending_res = supabase.table("mpesa_transactions").select("*").eq(
                "status", "PENDING"
            ).order("created_at", desc=True).limit(10).execute()
            for ptx in (pending_res.data or []):
                ref = ptx.get("checkout_request_id")
                if not ref:
                    continue
                try:
                    resp = requests.get(
                        f"{PAYHERO_API_BASE_URL}/transaction-status",
                        params={"reference": ref},
                        headers={"Authorization": auth_header},
                        timeout=5
                    )
                    if resp.ok:
                        pdata = resp.json()
                        p_status = str(pdata.get("status") or pdata.get("transaction_status") or "").upper()
                        receipt = str(
                            pdata.get("provider_reference")
                            or pdata.get("mpesa_receipt")
                            or pdata.get("MpesaReceiptNumber")
                            or ""
                        ).strip().upper()
                        if p_status in ("SUCCESS", "COMPLETED", "TRUE") and receipt:
                            supabase.table("mpesa_transactions").update({
                                "status": "COMPLETED",
                                "result_desc": "PayHero payment verified",
                                "mpesa_receipt_number": receipt,
                                "updated_at": datetime.utcnow().isoformat()
                            }).eq("id", ptx["id"]).execute()
                            ptx["status"] = "COMPLETED"
                            ptx["mpesa_receipt_number"] = receipt
                            created_v = _create_hotspot_voucher_for_tx(ptx, receipt)
                            if receipt == code:
                                voucher = created_v
                                break
                except Exception:
                    pass

    if not voucher:
        raise HTTPException(
            status_code=404,
            detail="M-Pesa code not found or payment is not yet completed. Please check your M-Pesa SMS and try again."
        )

    if voucher.get("status") == "expired":
        raise HTTPException(status_code=400, detail="This M-Pesa pass has already expired.")

    expires_at = voucher.get("expires_at")
    if expires_at:
        try:
            exp = datetime.fromisoformat(str(expires_at).replace("Z", "+00:00")).replace(tzinfo=None)
            if exp <= datetime.utcnow():
                supabase.table("hotspot_vouchers").update({"status": "expired"}).eq("id", voucher["id"]).execute()
                raise HTTPException(status_code=400, detail="This M-Pesa pass has expired.")
        except HTTPException:
            raise
        except Exception:
            pass

    return {
        "status": "verified",
        "confirmed": True,
        "mpesa_receipt": voucher.get("mpesa_receipt") or voucher.get("code"),
        "package_name": voucher.get("package_name"),
        "duration_minutes": voucher.get("duration_minutes") or 60,
        "speed_limit": voucher.get("speed_limit") or "5M/5M",
        "expires_at": expires_at
    }


@router.post("/customer/callback")
async def payhero_customer_callback(request: Request, background_tasks: BackgroundTasks):
    """
    PayHero webhook for subscriber internet package payments.
    Marks transaction completed, creates active hotspot voucher, and triggers client activation.
    """
    try:
        data = await request.json()
    except Exception:
        data = {}

    print(f"[PayHero Customer Callback] Received: {data}")
    resp_obj = data.get("response", data)
    status_str = str(resp_obj.get("status", "")).upper()
    ext_ref = resp_obj.get("external_reference")
    ph_ref = resp_obj.get("reference")
    reference = ext_ref or ph_ref
    receipt = resp_obj.get("mpesa_receipt") or resp_obj.get("MpesaReceiptNumber") or resp_obj.get("provider_reference")
    phone = resp_obj.get("phone") or resp_obj.get("phone_number")

    if not supabase or not reference:
        return {"status": "ok"}

    tx = _find_tx_by_reference(ph_ref, ext_ref)

    if status_str in ("SUCCESS", "COMPLETED", "TRUE"):
        final_receipt = (receipt or reference).strip().upper()
        update_data = {
            "status": "COMPLETED",
            "result_desc": "PayHero payment successful",
            "mpesa_receipt_number": final_receipt,
            "updated_at": datetime.utcnow().isoformat()
        }
        if tx:
            supabase.table("mpesa_transactions").update(update_data).eq("id", tx["id"]).execute()
            tx.update(update_data)
            _create_hotspot_voucher_for_tx(tx, final_receipt)
        else:
            supabase.table("mpesa_transactions").update(update_data).eq("checkout_request_id", reference).execute()

        target_phone = phone or (tx.get("phone_number") if tx else None)
        if target_phone:
            print(f"✅ PayHero Customer payment verified for {target_phone}. Activating client service...")
            background_tasks.add_task(activate_client, target_phone)
    else:
        if tx:
            supabase.table("mpesa_transactions").update({
                "status": "FAILED",
                "result_desc": "PayHero payment failed or declined"
            }).eq("id", tx["id"]).execute()
        else:
            supabase.table("mpesa_transactions").update({
                "status": "FAILED",
                "result_desc": "PayHero payment failed or declined"
            }).eq("checkout_request_id", reference).execute()

    return {"status": "success"}


# ─── Endpoints: PayHero Tenant Settings ───────────────────────────────────────

@router.get("/settings")
async def get_payhero_settings(ctx: TenantContext = Depends(require_owner)):
    """Fetches the PayHero settings for the authenticated ISP."""
    tenant = ctx.tenant
    return {
        "payhero_api_key": tenant.get("payhero_api_key") or "",
        "payhero_channel_id": tenant.get("payhero_channel_id") or "",
        "payhero_provider": tenant.get("payhero_provider") or "m-pesa",
        "preferred_gateway": tenant.get("preferred_gateway") or "both",
        "has_api_secret": bool(tenant.get("payhero_api_secret"))
    }


@router.post("/settings")
async def update_payhero_settings(
    settings: PayHeroSettingsRequest,
    ctx: TenantContext = Depends(require_owner)
):
    """Updates the PayHero gateway credentials for the authenticated ISP."""
    update_data = {}
    if settings.payhero_api_key is not None:
        update_data["payhero_api_key"] = settings.payhero_api_key
    if settings.payhero_api_secret is not None and settings.payhero_api_secret != "":
        update_data["payhero_api_secret"] = settings.payhero_api_secret
    if settings.payhero_channel_id is not None:
        update_data["payhero_channel_id"] = settings.payhero_channel_id
    if settings.payhero_provider is not None:
        update_data["payhero_provider"] = settings.payhero_provider
    if settings.preferred_gateway is not None:
        update_data["preferred_gateway"] = settings.preferred_gateway

    if not update_data:
        raise HTTPException(status_code=400, detail="No settings provided to update.")

    supabase.table("isp_tenants").update(update_data).eq("id", ctx.isp_id).execute()

    return {"status": "success", "message": "PayHero settings saved successfully."}


@router.post("/register-channel")
async def register_payhero_channel(
    req: RegisterChannelRequest,
    ctx: Optional[TenantContext] = Depends(get_optional_tenant_context)
):
    """
    Allows an ISP owner to submit their M-Pesa Paybill / Till / Bank details
    to receive customer funds directly.
    Automatically checks/registers a PayHero Payment Channel via PayHero v2 API
    and saves the resulting channel_id to isp_tenants.
    """
    target_isp_id = req.isp_id or (ctx.isp_id if ctx and ctx.isp_id else None)
    if not target_isp_id and ctx and getattr(ctx, "user_id", None) and supabase:
        t_res = supabase.table("isp_tenants").select("id").eq("owner_id", ctx.user_id).limit(1).execute()
        if t_res.data:
            target_isp_id = t_res.data[0]["id"]

    if not target_isp_id:
        raise HTTPException(status_code=400, detail="Could not resolve ISP tenant.")

    channel_type = (req.channel_type or "paybill").lower().strip()
    if channel_type not in ("paybill", "till", "bank"):
        raise HTTPException(status_code=400, detail="channel_type must be 'paybill', 'till', or 'bank'.")

    short_code_clean = req.short_code.strip()
    if not short_code_clean.isdigit():
        raise HTTPException(status_code=400, detail="Paybill / Till / Bank Shortcode must be numeric.")

    acct_num_clean = (req.account_number or "").strip()
    desc_clean = req.description.strip()
    if not desc_clean:
        raise HTTPException(status_code=400, detail="Business / Account Name is required.")

    # Save settlement details on isp_tenants (gracefully handle if optional columns not yet migrated)
    if supabase:
        try:
            supabase.table("isp_tenants").update({
                "settlement_type": channel_type,
                "settlement_shortcode": short_code_clean,
                "settlement_account": acct_num_clean,
                "settlement_name": desc_clean,
            }).eq("id", target_isp_id).execute()
        except Exception as e:
            print(f"Note: optional settlement columns not updated: {e}")

    auth_header = _get_platform_auth_header()
    if not auth_header:
        return {
            "status": "saved_pending_channel",
            "message": "Your payout details were saved. Platform PayHero API credentials are not configured yet; admin will activate your channel.",
            "channel_id": None,
        }

    headers = {"Authorization": auth_header, "Content-Type": "application/json"}
    channels_url = f"{PAYHERO_API_BASE_URL}/payment_channels"

    # 1. Fetch existing channels to check for duplicates & auto-detect account_id
    account_id = os.getenv("PLATFORM_PAYHERO_ACCOUNT_ID")
    existing_channel_id = None
    try:
        list_resp = requests.get(channels_url, headers=headers, timeout=15)
        if list_resp.ok:
            list_data = list_resp.json()
            channels = list_data if isinstance(list_data, list) else (list_data.get("payment_channels") or list_data.get("data") or [])
            for ch in channels:
                if not account_id and ch.get("account_id"):
                    account_id = str(ch["account_id"])
                ch_short = str(ch.get("short_code", "")).strip()
                ch_acct = str(ch.get("account_number", "")).strip()
                if ch_short == short_code_clean and (channel_type == "till" or ch_acct == acct_num_clean):
                    existing_channel_id = str(ch.get("id") or ch.get("channel_id"))
                    break
    except Exception as e:
        print(f"Warning checking existing PayHero channels: {e}")

    if existing_channel_id:
        if supabase:
            supabase.table("isp_tenants").update({
                "payhero_channel_id": existing_channel_id,
                "preferred_gateway": "payhero",
            }).eq("id", target_isp_id).execute()
        return {
            "status": "activated",
            "message": f"Matched existing PayHero Channel #{existing_channel_id}! Funds will settle directly to {short_code_clean}.",
            "channel_id": existing_channel_id,
        }

    # 2. Register new Payment Channel on PayHero
    payload = {
        "channel_type": channel_type,
        "short_code": int(short_code_clean),
        "account_number": acct_num_clean or short_code_clean,
        "description": desc_clean,
    }
    if account_id and str(account_id).isdigit():
        payload["account_id"] = int(account_id)

    try:
        create_resp = requests.post(channels_url, json=payload, headers=headers, timeout=20)
        create_data = create_resp.json() if create_resp.headers.get("content-type", "").startswith("application/json") else {"text": create_resp.text}
        if create_resp.ok:
            new_id = str(
                create_data.get("id")
                or create_data.get("channel_id")
                or (create_data.get("payment_channel") or {}).get("id")
                or ""
            )
            if new_id and supabase:
                supabase.table("isp_tenants").update({
                    "payhero_channel_id": new_id,
                    "preferred_gateway": "payhero",
                }).eq("id", target_isp_id).execute()
            return {
                "status": "activated",
                "message": f"Direct Payout Channel #{new_id} created and activated! Customer payments now settle directly to your account.",
                "channel_id": new_id,
            }
        else:
            err_msg = create_data.get("message") or create_data.get("error") or str(create_data)
            return {
                "status": "saved_pending_channel",
                "message": f"Payout details saved, but PayHero auto-registration returned: {err_msg}. Support/Admin can activate your Channel ID.",
                "channel_id": None,
            }
    except Exception as e:
        return {
            "status": "saved_pending_channel",
            "message": f"Payout details saved, but could not reach PayHero right now ({e}).",
            "channel_id": None,
        }
