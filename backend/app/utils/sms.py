"""
SMS Delivery Utility
Primary provider: Texin BulkSms (https://sms.texin.co.ke/api/)
Configured via environment variables:
  - SMS_PROVIDER: 'texin' (default) | 'africastalking' | 'talksasa' | 'twilio'
  - TEXIN_API_KEY, TEXIN_BASE_URL (optional), TEXIN_SENDER_ID (optional, default 'Texin')
  - AFRICASTALKING_USERNAME, AFRICASTALKING_API_KEY, AFRICASTALKING_SENDER_ID (optional)
  - TALKSASA_API_KEY, TALKSASA_SENDER_ID
  - TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_SMS_NUMBER
"""
import os
import requests
from typing import Dict, Any

DEFAULT_TEXIN_BASE_URL = "https://sms.texin.co.ke/api"


def format_sms_phone(phone: str) -> str:
    """Formats Kenyan phone numbers to E.164 (+2547... / +2541...)."""
    cleaned = phone.replace("+", "").replace(" ", "").replace("-", "").strip()
    if not cleaned:
        return ""
    if cleaned.startswith("254") and len(cleaned) == 12:
        return f"+{cleaned}"
    if cleaned.startswith("0") and len(cleaned) == 10:
        return f"+254{cleaned[1:]}"
    if len(cleaned) == 9 and (cleaned.startswith("7") or cleaned.startswith("1")):
        return f"+254{cleaned}"
    return f"+{cleaned}" if not phone.startswith("+") else phone.strip()


def _to_plain_gsm(text: str) -> str:
    """Normalizes common smart punctuation to plain ASCII/GSM-7 characters."""
    replacements = {
        "\u2018": "'",
        "\u2019": "'",
        "\u201c": '"',
        "\u201d": '"',
        "\u2013": "-",
        "\u2014": "-",
        "\u2026": "...",
    }
    for src, dst in replacements.items():
        text = text.replace(src, dst)
    return text.encode("ascii", "ignore").decode("ascii").strip()


def send_sms(phone: str, message: str) -> Dict[str, Any]:
    """
    Sends an SMS via the configured provider (defaults to Texin BulkSms).
    Returns: {"success": bool, "provider": str, "detail": str}
    """
    formatted = format_sms_phone(phone)
    if not formatted:
        return {"success": False, "provider": "none", "detail": "Invalid phone number"}

    provider = os.getenv("SMS_PROVIDER", "texin").lower().strip()

    if provider == "texin":
        return _send_via_texin(formatted, message)
    if provider == "africastalking":
        return _send_via_africastalking(formatted, message)
    if provider == "talksasa":
        return _send_via_talksasa(formatted, message)
    if provider == "twilio":
        return _send_via_twilio(formatted, message)

    return {"success": False, "provider": provider, "detail": f"Unsupported SMS_PROVIDER: {provider}"}


def _send_via_texin(to_phone: str, message: str) -> Dict[str, Any]:
    api_key = os.getenv("TEXIN_API_KEY", "").strip()
    base_url = os.getenv("TEXIN_BASE_URL", DEFAULT_TEXIN_BASE_URL).strip().rstrip("/")
    sender_id = os.getenv("TEXIN_SENDER_ID", "Texin").strip() or "Texin"

    if not api_key:
        return {
            "success": False,
            "provider": "texin",
            "detail": "TEXIN_API_KEY not configured on server.",
        }

    clean_message = _to_plain_gsm(message)
    if not clean_message:
        return {
            "success": False,
            "provider": "texin",
            "detail": "Message cannot be empty.",
        }

    url = f"{base_url}/send_sms"
    payload = {
        "api_key": api_key,
        "recipient": to_phone.replace("+", ""),
        "message": clean_message,
        "sender_id": sender_id,
    }
    headers = {
        "Content-Type": "application/json",
        "Accept": "application/json",
    }

    try:
        resp = requests.post(url, json=payload, headers=headers, timeout=15)
        data = resp.json() if resp.headers.get("content-type", "").startswith("application/json") else {"raw": resp.text}
        if resp.ok and data.get("success") is True:
            msg_id = data.get("message_id", "")
            units = data.get("units_used", 1)
            bal = data.get("new_balance")
            bal_part = f", bal={bal}" if bal is not None else ""
            return {
                "success": True,
                "provider": "texin",
                "detail": f"{data.get('message', 'Sent')} (id={msg_id}, units={units}{bal_part})",
            }

        err_msg = data.get("error") or data.get("message") or data.get("raw") or f"HTTP {resp.status_code}"
        return {
            "success": False,
            "provider": "texin",
            "detail": str(err_msg),
        }
    except Exception as e:
        return {"success": False, "provider": "texin", "detail": str(e)}


def _send_via_africastalking(to_phone: str, message: str) -> Dict[str, Any]:
    username = os.getenv("AFRICASTALKING_USERNAME", "").strip()
    api_key = os.getenv("AFRICASTALKING_API_KEY", "").strip()
    sender_id = os.getenv("AFRICASTALKING_SENDER_ID", "").strip()

    if not username or not api_key:
        return {
            "success": False,
            "provider": "africastalking",
            "detail": "AFRICASTALKING_USERNAME or AFRICASTALKING_API_KEY not configured on server.",
        }

    is_sandbox = username.lower() == "sandbox"
    base_url = (
        "https://api.sandbox.africastalking.com/version1/messaging"
        if is_sandbox
        else "https://api.africastalking.com/version1/messaging"
    )

    payload = {
        "username": username,
        "to": to_phone,
        "message": message,
    }
    if sender_id:
        payload["from"] = sender_id

    headers = {
        "apiKey": api_key,
        "Accept": "application/json",
        "Content-Type": "application/x-www-form-urlencoded",
    }

    try:
        resp = requests.post(base_url, data=payload, headers=headers, timeout=15)
        data = resp.json() if resp.headers.get("content-type", "").startswith("application/json") else {"raw": resp.text}
        if not resp.ok:
            return {"success": False, "provider": "africastalking", "detail": f"HTTP {resp.status_code}: {data}"}

        recipients = data.get("SMSMessageData", {}).get("Recipients", [])
        if recipients:
            first = recipients[0]
            status_code = first.get("statusCode")
            if status_code in (100, 101, 102) or str(first.get("status", "")).lower() == "success":
                return {
                    "success": True,
                    "provider": "africastalking",
                    "detail": f"Sent ({first.get('cost', 'OK')}, id={first.get('messageId', '')})",
                }
            return {
                "success": False,
                "provider": "africastalking",
                "detail": f"Rejected: {first.get('status')} (code {status_code})",
            }
        return {"success": False, "provider": "africastalking", "detail": f"Unexpected response: {data}"}
    except Exception as e:
        return {"success": False, "provider": "africastalking", "detail": str(e)}


def _send_via_talksasa(to_phone: str, message: str) -> Dict[str, Any]:
    api_key = os.getenv("TALKSASA_API_KEY", "").strip()
    sender_id = os.getenv("TALKSASA_SENDER_ID", "MYNETISP").strip()

    if not api_key:
        return {
            "success": False,
            "provider": "talksasa",
            "detail": "TALKSASA_API_KEY not configured on server.",
        }

    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
        "Accept": "application/json",
    }
    payload = {
        "recipient": to_phone.replace("+", ""),
        "sender_id": sender_id,
        "type": "plain",
        "message": message,
    }
    try:
        resp = requests.post("https://bulksms.talksasa.com/api/v3/sms/send", json=payload, headers=headers, timeout=15)
        data = resp.json() if resp.headers.get("content-type", "").startswith("application/json") else {"raw": resp.text}
        if resp.ok and data.get("status") in ("success", True, "200"):
            return {"success": True, "provider": "talksasa", "detail": str(data.get("message", "Sent"))}
        return {"success": False, "provider": "talksasa", "detail": f"HTTP {resp.status_code}: {data}"}
    except Exception as e:
        return {"success": False, "provider": "talksasa", "detail": str(e)}


def _send_via_twilio(to_phone: str, message: str) -> Dict[str, Any]:
    account_sid = os.getenv("TWILIO_ACCOUNT_SID", "").strip()
    auth_token = os.getenv("TWILIO_AUTH_TOKEN", "").strip()
    from_number = os.getenv("TWILIO_SMS_NUMBER", "").strip()

    if not account_sid or not auth_token or not from_number:
        return {
            "success": False,
            "provider": "twilio",
            "detail": "TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, or TWILIO_SMS_NUMBER not configured.",
        }

    url = f"https://api.twilio.com/2010-04-01/Accounts/{account_sid}/Messages.json"
    try:
        resp = requests.post(
            url,
            auth=(account_sid, auth_token),
            data={"From": from_number, "To": to_phone, "Body": message},
            timeout=15,
        )
        if resp.ok:
            return {"success": True, "provider": "twilio", "detail": f"SID {resp.json().get('sid', '')}"}
        return {"success": False, "provider": "twilio", "detail": f"HTTP {resp.status_code}: {resp.text}"}
    except Exception as e:
        return {"success": False, "provider": "twilio", "detail": str(e)}
