export function getCanonicalPortalUrl(routerId?: number | string, currentOrigin?: string): string {
    const fallbackBase = "https://www.ispmynet.site";
    let base = fallbackBase;

    if (currentOrigin) {
        const clean = currentOrigin.replace(/\/+$/, "");
        if (/localhost|127\.0\.0\.1/i.test(clean)) {
            base = clean;
        } else if (/ispmynet\.site/i.test(clean)) {
            base = "https://www.ispmynet.site";
        }
    }

    return routerId !== undefined && routerId !== ""
        ? `${base}/hotspot?router=${routerId}`
        : `${base}/hotspot`;
}

export function buildMikrotikHotspotScript(
    routerId: number | string,
    routerName: string,
    portalUrl?: string
): string {
    const cleanName = String(routerName || `Router-${routerId}`).replace(/"/g, "").trim() || `Router-${routerId}`;
    const safePortalUrl =
        portalUrl && !/vercel\.app|your-app|localhost/i.test(portalUrl)
            ? portalUrl
            : getCanonicalPortalUrl(routerId);
    const encodedName = encodeURIComponent(cleanName);
    const redirectTarget = `${safePortalUrl}&hs-name=${encodedName}&link-login=\\$(link-login-esc)&mac=\\$(mac-esc)`;

    return `# ============================================================
# MY NET BILLING - MIKROTIK HOTSPOT CONFIGURATION SCRIPT
# Router: ${cleanName} (ID: ${routerId})
# Portal: ${safePortalUrl}
# ============================================================

# 1. Keep wlan1 attached if Hotspot runs on a Bridge & update SSID safely
:do {
    :local hsIds [/ip hotspot find disabled=no]
    :if ([:len \$hsIds] > 0) do={
        :local hsIface [/ip hotspot get [:pick \$hsIds 0] interface]
        :local isBr ([:len [/interface bridge find name=\$hsIface]] > 0)
        :local hasWlan ([:len [/interface wireless find default-name=wlan1]] > 0)
        :local inBr ([:len [/interface bridge port find interface="wlan1"]] > 0)
        :if (\$isBr && \$hasWlan && !\$inBr) do={ /interface bridge port add bridge=\$hsIface interface=wlan1 }
    }
} on-error={}
:do {
    :if ([:len [/interface wireless find default-name=wlan1]] > 0) do={
        /interface wireless set [find default-name=wlan1] mode=ap-bridge ssid="${cleanName}" disabled=no
    }
} on-error={}

# 2. Enable DNS & ensure Hotspot DHCP network resolves through the router
:do { /ip dns set allow-remote-requests=yes } on-error={}
:do { /ip dhcp-server network set [find address="10.5.50.0/24"] dns-server=10.5.50.1 } on-error={}

# 3. Configure Hotspot Server Profile & Update Captive Portal login.html
:do { /ip hotspot profile set [find] dns-name="" login-by=http-chap,http-pap,cookie use-radius=no } on-error={}
{
:local pUrl "${redirectTarget}"
:local loginHtml "<!DOCTYPE html><html><head><meta charset=\\"utf-8\\"><meta name=\\"viewport\\" content=\\"width=device-width,initial-scale=1\\"><meta http-equiv=\\"refresh\\" content=\\"0; url=\$pUrl\\"><title>WiFi Portal</title></head><body style=\\"font-family:sans-serif;text-align:center;padding:40px;background:#0f172a;color:#fff\\"><h3>Opening ${cleanName} WiFi Portal...</h3><p><a href=\\"\$pUrl\\" style=\\"display:inline-block;padding:12px 24px;background:#2563eb;color:#fff;border-radius:10px;text-decoration:none;font-weight:bold\\">Tap here to Buy WiFi Package</a></p><script>window.location.replace(\\"\$pUrl\\");</script></body></html>"
:local updated 0
:foreach f in=[/file find name~"login\\\\.html\\\$"] do={
    :local fn [/file get \$f name]
    :if ((\$fn = "login.html") || (\$fn ~ "/login\\\\.html\\\$")) do={
        /file set \$f contents=\$loginHtml
        :set updated (\$updated + 1)
    }
}
:if (\$updated = 0) do={
    :local hdir "hotspot"
    :do {
        :local profs [/ip hotspot profile find name!="default"]
        :if ([:len \$profs] > 0) do={ :set hdir [/ip hotspot profile get [:pick \$profs 0] html-directory] }
    } on-error={}
    :if ([:len \$hdir] = 0) do={ :set hdir "hotspot" }
    :do { /file add name="\$hdir/login.html" contents=\$loginHtml; :set updated 1 } on-error={}
}
:put "Hotspot login.html updated count: \$updated"
}

# 4. Allow Walled Garden Access (Host + IP rules so HTTPS landing page loads pre-payment)
/ip hotspot walled-garden
:do { remove [find comment~"^(Allow |MyNet )"] } on-error={}
:do { add dst-host="www.ispmynet.site" action=allow comment="MyNet Portal WWW" } on-error={}
:do { add dst-host="ispmynet.site" action=allow comment="MyNet Portal Apex" } on-error={}
:do { add dst-host="*.ispmynet.site" action=allow comment="MyNet Subdomains" } on-error={}
:do { add dst-host="*.vercel.app" action=allow comment="MyNet Vercel Portal" } on-error={}
:do { add dst-host="*.onrender.com" action=allow comment="MyNet Render Backend" } on-error={}
:do { add dst-host="*.supabase.co" action=allow comment="MyNet Supabase Cloud" } on-error={}
:do { add dst-host="*.payhero.co.ke" action=allow comment="MyNet PayHero Gateway" } on-error={}
:do { add dst-host="*.safaricom.co.ke" action=allow comment="MyNet Safaricom M-Pesa" } on-error={}
:do { add dst-host="*mynet*" action=allow comment="MyNet Billing Portal" } on-error={}

/ip hotspot walled-garden ip
:do { remove [find comment~"^MyNet "] } on-error={}
:do { add dst-host="www.ispmynet.site" action=accept comment="MyNet Portal WWW IP" } on-error={}
:do { add dst-host="ispmynet.site" action=accept comment="MyNet Portal Apex IP" } on-error={}
:do { add dst-host="isp-my-net.onrender.com" action=accept comment="MyNet Render IP" } on-error={}
:do { add dst-host="asuxwdfunyfsymjhmexx.supabase.co" action=accept comment="MyNet Supabase IP" } on-error={}

# 5. Ensure Hotspot User Profile & Gateway Auto-Login User exist
/ip hotspot user profile
:do { :if ([:len [find name="default-billing"]] = 0) do={ add name="default-billing" shared-users=unlimited keepalive-timeout=5m status-autorefresh=1m transparent-proxy=no } else={ set [find name="default-billing"] shared-users=unlimited } } on-error={}
/ip hotspot user
:do { :if ([:len [find name="mynet"]] = 0) do={ add name="mynet" password="mynet123" profile="default-billing" comment="MyNet Gateway" } } on-error={}

:if ([:len [/ip hotspot find disabled=no]] = 0) do={ :put "WARNING: No active Hotspot server exists on this router! Run Hotspot Setup first." }
:put "MyNet Hotspot configuration applied for ${cleanName}! Portal Link: ${safePortalUrl}"`;
}
