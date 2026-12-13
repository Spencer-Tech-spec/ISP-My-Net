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
    portalUrl?: string,
    ispId?: string | null
): string {
    const cleanName = String(routerName || `Router-${routerId}`).replace(/"/g, "").trim() || `Router-${routerId}`;
    const safePortalUrl =
        portalUrl && !/vercel\.app|your-app|localhost/i.test(portalUrl)
            ? portalUrl
            : getCanonicalPortalUrl(routerId);
    const encodedName = encodeURIComponent(cleanName);
    const redirectTarget = `${safePortalUrl}&hs-name=${encodedName}&link-login=\\$(link-login-esc)&mac=\\$(mac-esc)`;
    const cleanIspId = String(ispId || "").trim();
    const heartbeatUrl = cleanIspId
        ? `https://isp-my-net.onrender.com/api/mikrotik/heartbeat/${routerId}/${cleanIspId}`
        : `https://isp-my-net.onrender.com/api/mikrotik/heartbeat/${routerId}`;

    return `# ============================================================
# MY NET BILLING - MIKROTIK HOTSPOT CONFIGURATION SCRIPT
# Router: ${cleanName} (ID: ${routerId})
# Portal: ${safePortalUrl}
# ============================================================

# 0. Configure DNS, Walled Garden, User Profile & Auto-Login before any bridge port changes
:do { /ip dns set allow-remote-requests=yes servers=8.8.8.8,1.1.1.1 } on-error={}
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

:do { /ip hotspot user profile add name="default-billing" shared-users=unlimited keepalive-timeout=5m } on-error={}
:do { /ip hotspot user profile set [find name="default-billing"] shared-users=unlimited } on-error={}
:do { /ip hotspot user add name="mynet" password="mynet123" profile="default-billing" } on-error={}

# 1. Pre-write Redirect login.html into active hotspot directories (and bootstrap Hotspot if missing)
:local hsDir "mynet-hotspot"
:if ([:len [/file find name~"^flash/"]] > 0) do={ :set hsDir "flash/mynet-hotspot" }
:if ([:len [/ip hotspot find]] = 0) do={
    :local wanIf "ether1"
    :do {
        :local dc [/ip dhcp-client find disabled=no]
        :if ([:len \$dc] > 0) do={ :set wanIf [/ip dhcp-client get [:pick \$dc 0] interface] }
    } on-error={}
    :if ([:len [/interface bridge find name="bridge-hotspot"]] = 0) do={
        /interface bridge add name="bridge-hotspot" comment="MyNet Hotspot Bridge"
    }
    :if ([:len [/ip address find interface="bridge-hotspot"]] = 0) do={
        /ip address add address=10.5.50.1/24 interface="bridge-hotspot" comment="MyNet Hotspot Gateway"
    }
    :if ([:len [/ip pool find name="hs-pool-1"]] = 0) do={
        /ip pool add name="hs-pool-1" ranges=10.5.50.2-10.5.50.254
    }
    :if ([:len [/ip dhcp-server network find address="10.5.50.0/24"]] = 0) do={
        /ip dhcp-server network add address=10.5.50.0/24 gateway=10.5.50.1 dns-server=10.5.50.1
    }
    :if ([:len [/ip dhcp-server find interface="bridge-hotspot"]] = 0) do={
        /ip dhcp-server add name="hs-dhcp" interface="bridge-hotspot" address-pool="hs-pool-1" lease-time=1h disabled=no
    }
    :if ([:len [/ip firewall nat find src-address="10.5.50.0/24"]] = 0) do={
        /ip firewall nat add chain=srcnat src-address=10.5.50.0/24 action=masquerade comment="MyNet Hotspot NAT"
    }
    :if ([:len [/ip hotspot profile find name="hsprof1"]] = 0) do={
        /ip hotspot profile add name="hsprof1" hotspot-address=10.5.50.1 dns-name="" html-directory=\$hsDir login-by=http-chap,http-pap,cookie use-radius=no
    }
    /ip hotspot add name="hotspot1" interface="bridge-hotspot" address-pool="hs-pool-1" profile="hsprof1" disabled=no
    :delay 2s
    :foreach p in=[/interface find] do={
        :local pn [/interface get \$p name]
        :local pt [/interface get \$p type]
        :if (((\$pt = "wlan") || (\$pt = "ether") || (\$pt = "wifi")) && (\$pn != \$wanIf)) do={
            :if (([:len [/interface bridge port find interface=\$pn]] = 0) && ([:len [/ip address find interface=\$pn]] = 0)) do={
                :do { /interface bridge port add bridge="bridge-hotspot" interface=\$pn } on-error={}
            }
        }
    }
}

# 2. Keep wlan1 attached if Hotspot runs on a Bridge & update SSID safely
:do {
    :local hsIds [/ip hotspot find disabled=no]
    :if ([:len \$hsIds] > 0) do={
        :local hsIface [/ip hotspot get [:pick \$hsIds 0] interface]
        :local isBr ([:len [/interface bridge find name=\$hsIface]] > 0)
        :local hasWlan ([:len [/interface wireless find default-name=wlan1]] > 0)
        :local inBr ([:len [/interface bridge port find interface="wlan1"]] > 0)
        :if (\$isBr && \$hasWlan && (\$inBr = false)) do={
            /interface bridge port add bridge=\$hsIface interface=wlan1
        }
    }
} on-error={}
:do {
    :if ([:len [/interface wireless find default-name=wlan1]] > 0) do={
        /interface wireless set [find default-name=wlan1] mode=ap-bridge ssid="${cleanName}" disabled=no
    }
} on-error={}

# 3. Configure Hotspot Server Profile & Update Captive Portal login.html
:do { /ip dhcp-server network set [find address="10.5.50.0/24"] dns-server=10.5.50.1 } on-error={}
:do { /ip hotspot profile set [find] dns-name="" login-by=http-chap,http-pap,cookie use-radius=no } on-error={}
{
:local pUrl "${redirectTarget}"
:local loginHtml "<!DOCTYPE html><html><head><meta charset=\\"utf-8\\"><meta name=\\"viewport\\" content=\\"width=device-width,initial-scale=1\\"><meta http-equiv=\\"refresh\\" content=\\"0; url=\$pUrl\\"><title>WiFi Portal</title></head><body style=\\"font-family:sans-serif;text-align:center;padding:40px;background:#0f172a;color:#fff\\"><h3>Opening ${cleanName} WiFi Portal...</h3><p><a href=\\"\$pUrl\\" style=\\"display:inline-block;padding:12px 24px;background:#2563eb;color:#fff;border-radius:10px;text-decoration:none;font-weight:bold\\">Tap here to Buy WiFi Package</a></p><script>window.location.replace(\\"\$pUrl\\");</script></body></html>"
:local updated 0
:do { /file set [find name="flash/mynet-hotspot/login.html"] contents=\$loginHtml; :set updated (\$updated + 1) } on-error={}
:do { /file set [find name="mynet-hotspot/login.html"] contents=\$loginHtml; :set updated (\$updated + 1) } on-error={}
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
    :do { /file add name="\$hdir" type=directory } on-error={}
    :do { /file add name="\$hdir/login.html" contents=\$loginHtml; :set updated 1 } on-error={}
}
:put "Hotspot login.html updated count: \$updated"
}

# 4. Enable 45s Outbound Cloud Heartbeat (keeps private-IP/CGNAT routers Online & enables SMS alerts)
:do { /system scheduler remove [find name="mynet-heartbeat"] } on-error={}
:do { /system scheduler add name="mynet-heartbeat" interval=45s start-time=startup on-event=":do { /tool fetch url=${heartbeatUrl} output=none check-certificate=no } on-error={}" } on-error={}
:do { /tool fetch url=${heartbeatUrl} output=none check-certificate=no } on-error={}

:put "Active Hotspots: $[:len [/ip hotspot find disabled=no]]"
:put "MyNet Hotspot configuration applied for ${cleanName}! Portal Link: ${safePortalUrl}"`;
}
