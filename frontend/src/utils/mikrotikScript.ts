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

export function buildHotspotLoginHtml(
    routerId: number | string,
    routerName: string,
    portalUrl?: string
): string {
    const cleanName = String(routerName || `Router-${routerId}`).replace(/[<>"']/g, "").trim() || `Router-${routerId}`;
    const safePortalUrl =
        portalUrl && !/vercel\.app|your-app|localhost/i.test(portalUrl)
            ? portalUrl
            : getCanonicalPortalUrl(routerId);
    const encodedName = encodeURIComponent(cleanName);
    const targetUrl = `${safePortalUrl}&hs-name=${encodedName}&link-login=$(link-login-esc)&mac=$(mac-esc)`;

    return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="refresh" content="0; url=${targetUrl}"><title>${cleanName} WiFi Portal</title></head><body style="font-family:sans-serif;text-align:center;padding:40px;background:#0f172a;color:#fff"><h3>Opening ${cleanName} WiFi Portal...</h3><p><a href="${targetUrl}" style="display:inline-block;padding:12px 24px;background:#2563eb;color:#fff;border-radius:10px;text-decoration:none;font-weight:bold">Tap here to Buy WiFi Package</a></p><script>window.location.replace("${targetUrl}");</script></body></html>`;
}

export function buildOneLineProvisionCommand(routerId: number | string, setupKey = ""): string {
    return `:do { /tool fetch url="https://www.ispmynet.site/api/mikrotik/provision?router=${routerId}&key=${setupKey}" dst-path="mynet-setup.rsc" mode=https check-certificate=no } on-error={ :put "Download failed - verify internet/DNS" }; :delay 1s; :if ([:len [/file find name="mynet-setup.rsc"]] > 0) do={ /import file-name=mynet-setup.rsc }`;
}

export function buildMikrotikHotspotScript(
    routerId: number | string,
    routerName: string,
    portalUrl?: string,
    ispId?: string | null,
    syncToken?: string
): string {
    const cleanName = String(routerName || `Router-${routerId}`).replace(/"/g, "").trim() || `Router-${routerId}`;
    const safePortalUrl =
        portalUrl && !/vercel\.app|your-app|localhost/i.test(portalUrl)
            ? portalUrl
            : getCanonicalPortalUrl(routerId);
    const encodedName = encodeURIComponent(cleanName);
    const redirectTarget = `${safePortalUrl}&hs-name=${encodedName}&link-login=\\$(link-login-esc)&mac=\\$(mac-esc)`;
    const loginHtmlUrl = `https://www.ispmynet.site/api/mikrotik/login-html?router=${routerId}&name=${encodedName}`;
    const syncUrl = `https://isp-my-net.onrender.com/api/mikrotik/sync/${routerId}/${syncToken || ""}`;
    const syncBlock = syncToken
        ? `# 5. Per-customer logins: every 10s the router fetches its newly paid vouchers and creates a unique login for each
:do { /system scheduler remove [find name="mynet-sync"] } on-error={}
:do { /system script remove [find name="mynet-sync"] } on-error={}
:do {
    /system script add name="mynet-sync" policy=read,write,test,ftp,policy,sensitive source={
        :do { /file remove [find name="mynet-sync.rsc"] } on-error={}
        :do { /tool fetch url="${syncUrl}" dst-path="mynet-sync.rsc" mode=https check-certificate=no } on-error={}
        :if ([:len [/file find name="mynet-sync.rsc"]] > 0) do={
            :do { /import file-name=mynet-sync.rsc } on-error={}
            :do { /file remove [find name="mynet-sync.rsc"] } on-error={}
        }
    }
} on-error={}
:do { /system scheduler add name="mynet-sync" interval=10s start-time=startup policy=read,write,test,ftp,policy,sensitive on-event="mynet-sync" } on-error={}
:do { /system script run mynet-sync } on-error={}
`
        : `:put "WARNING: no sync key in this script. Copy it again from your dashboard, or paying customers cannot log in."
`;
    const cleanIspId = String(ispId || "").trim();
    const heartbeatUrl = cleanIspId
        ? `https://isp-my-net.onrender.com/api/mikrotik/heartbeat/${routerId}/${cleanIspId}`
        : `https://isp-my-net.onrender.com/api/mikrotik/heartbeat/${routerId}`;

    return `# ============================================================
# MY NET BILLING - MIKROTIK HOTSPOT CONFIGURATION SCRIPT
# Router: ${cleanName} (ID: ${routerId})
# Portal: ${safePortalUrl}
# ============================================================

# 0. Configure DNS, Walled Garden, User Profile & Auto-Login before bridge changes
:do { /ip dns set allow-remote-requests=yes } on-error={}
:do { :if ([:len [/ip dns get servers]] = 0) do={ /ip dns set servers=8.8.8.8,1.1.1.1 } } on-error={}
/ip hotspot walled-garden
:do { remove [find comment~"^MyNet "] } on-error={}
:do { add dst-host="www.ispmynet.site" action=allow comment="MyNet Portal WWW" } on-error={}
:do { add dst-host="ispmynet.site" action=allow comment="MyNet Portal Apex" } on-error={}
:do { add dst-host="*.ispmynet.site" action=allow comment="MyNet Subdomains" } on-error={}
:do { add dst-host="*.vercel-dns-017.com" action=allow comment="MyNet Vercel CNAME" } on-error={}
:do { add dst-host="*.vercel.app" action=allow comment="MyNet Vercel Portal" } on-error={}
:do { add dst-host="*.onrender.com" action=allow comment="MyNet Render Backend" } on-error={}
:do { add dst-host="*.supabase.co" action=allow comment="MyNet Supabase Cloud" } on-error={}
:do { add dst-host="*.payhero.co.ke" action=allow comment="MyNet PayHero Gateway" } on-error={}
:do { add dst-host="*.safaricom.co.ke" action=allow comment="MyNet Safaricom M-Pesa" } on-error={}
:do { add dst-host="fonts.googleapis.com" action=allow comment="MyNet Fonts" } on-error={}
:do { add dst-host="fonts.gstatic.com" action=allow comment="MyNet Font Files" } on-error={}
:do { add dst-host="*mynet*" action=allow comment="MyNet Billing Portal" } on-error={}

/ip hotspot walled-garden ip
:do { remove [find comment~"^MyNet "] } on-error={}
:do { add dst-host="www.ispmynet.site" action=accept comment="MyNet Portal WWW IP" } on-error={}
:do { add dst-host="ispmynet.site" action=accept comment="MyNet Portal Apex IP" } on-error={}
:do { add dst-address=64.29.17.0/24 action=accept comment="MyNet Portal Edge1" } on-error={}
:do { add dst-address=216.198.79.0/24 action=accept comment="MyNet Portal Edge2" } on-error={}
:do { add dst-address=76.76.21.0/24 action=accept comment="MyNet Portal Edge3" } on-error={}
:do { add dst-host="isp-my-net.onrender.com" action=accept comment="MyNet Render IP" } on-error={}
:do { add dst-host="asuxwdfunyfsymjhmexx.supabase.co" action=accept comment="MyNet Supabase IP" } on-error={}
:do { add dst-host="fonts.googleapis.com" action=accept comment="MyNet Fonts IP" } on-error={}
:do { add dst-host="fonts.gstatic.com" action=accept comment="MyNet Font Files IP" } on-error={}

:do { /ip hotspot user profile add name="default-billing" shared-users=unlimited keepalive-timeout=5m } on-error={}
:do { /ip hotspot user profile set [find name="default-billing"] shared-users=unlimited } on-error={}
# Remove the old shared login. Every paid customer now gets a unique login (step 5).
:do { /ip hotspot user remove [find name="mynet"] } on-error={}

# 1. Detect Flash storage & Bootstrap Bridge/IP/DHCP/NAT/Hotspot if none exists yet
:local hasFlash (([:len [/file find name="flash"]] > 0) || ([:len [/file find name~"^flash/"]] > 0))
:local hsDir "mynet-hotspot"
:if (\$hasFlash) do={ :set hsDir "flash/mynet-hotspot" }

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
        /ip hotspot profile add name="hsprof1" hotspot-address=10.5.50.1 dns-name="" html-directory=\$hsDir html-directory-override="" login-by=http-chap,http-pap,cookie use-radius=no
    } else={
        /ip hotspot profile set [find name="hsprof1"] hotspot-address=10.5.50.1 dns-name="" html-directory=\$hsDir html-directory-override="" login-by=http-chap,http-pap,cookie use-radius=no
    }
    /ip hotspot add name="hotspot1" interface="bridge-hotspot" address-pool="hs-pool-1" profile="hsprof1" disabled=no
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

# 2. Keep wlan1 attached if Hotspot runs on a Bridge & update SSID safely (skipped if wlan1 is uplink)
:do {
    :local hsIds [/ip hotspot find disabled=no]
    :if ([:len \$hsIds] > 0) do={
        :local hsIface [/ip hotspot get [:pick \$hsIds 0] interface]
        :local isBr ([:len [/interface bridge find name=\$hsIface]] > 0)
        :local hasWlan ([:len [/interface find type="wlan"]] > 0)
        :local inBr ([:len [/interface bridge port find interface="wlan1"]] > 0)
        :local isUplink ([:len [/ip dhcp-client find interface="wlan1"]] > 0)
        :if (\$isBr && \$hasWlan && (\$inBr = false) && (\$isUplink = false)) do={
            :do { /interface bridge port add bridge=\$hsIface interface=wlan1 } on-error={}
        }
    }
} on-error={}
:if (([:len [/interface find type="wifi"]] > 0) && ([:len [/ip dhcp-client find interface="wifi1"]] = 0)) do={
    :do { /interface wifi set [find default-name=wifi1] configuration.ssid="${cleanName}" disabled=no } on-error={}
}
:if (([:len [/interface find type="wlan"]] > 0) && ([:len [/ip dhcp-client find interface="wlan1"]] = 0)) do={
    :do {
        :local wCmd [:parse "/interface wireless set [find default-name=wlan1] mode=ap-bridge ssid=\\"${cleanName}\\" disabled=no"]
        \$wCmd
    } on-error={}
}

# 3. Clear overrides, wait for Hotspot HTML unpack, then replace & verify login.html
:do { /ip dhcp-server network set [find address="10.5.50.0/24"] dns-server=10.5.50.1 } on-error={}
:foreach hs in=[/ip hotspot find] do={
    :do { /ip hotspot profile set [find name=[/ip hotspot get \$hs profile]] html-directory-override="" login-by=http-chap,http-pap,cookie use-radius=no } on-error={}
}

:local pUrl "${redirectTarget}"
:local loginHtml "<!DOCTYPE html><html><head><meta charset=\\"utf-8\\"><meta name=\\"viewport\\" content=\\"width=device-width,initial-scale=1\\"><meta http-equiv=\\"refresh\\" content=\\"0; url=\$pUrl\\"><title>${cleanName} WiFi Portal</title></head><body style=\\"font-family:sans-serif;text-align:center;padding:40px;background:#0f172a;color:#fff\\"><h3>Opening ${cleanName} WiFi Portal...</h3><p><a href=\\"\$pUrl\\" style=\\"display:inline-block;padding:12px 24px;background:#2563eb;color:#fff;border-radius:10px;text-decoration:none;font-weight:bold\\">Tap here to Buy WiFi Package</a></p><script>window.location.replace(\\"\$pUrl\\");</script></body></html>"
:local updated 0

:foreach hsId in=[/ip hotspot find] do={
    :local profName [/ip hotspot get \$hsId profile]
    :if ([:len [/ip hotspot profile find name=\$profName]] > 0) do={
        :local targetDir [/ip hotspot profile get [find name=\$profName] html-directory]
        :if ([:len \$targetDir] = 0) do={
            :set targetDir \$hsDir
            :do { /ip hotspot profile set [find name=\$profName] html-directory=\$targetDir } on-error={}
        }
        :local tries 0
        :while (([:len [/file find name="\$targetDir/login.html"]] = 0) && ([:len [/file find name="flash/\$targetDir/login.html"]] = 0) && (\$tries < 8)) do={
            :delay 1s
            :set tries (\$tries + 1)
        }
        :if ([:len [/file find name="\$targetDir/login.html"]] > 0) do={
            :do { /file set [find name="\$targetDir/login.html"] contents=\$loginHtml } on-error={}
        } else={
            :if ([:len [/file find name="flash/\$targetDir/login.html"]] > 0) do={
                :do { /file set [find name="flash/\$targetDir/login.html"] contents=\$loginHtml } on-error={}
            } else={
                :do { /tool fetch url="${loginHtmlUrl}" dst-path="\$targetDir/login.html" mode=https check-certificate=no } on-error={}
            }
        }
        :if ([:len [/file find name="\$targetDir/login.html"]] > 0) do={
            :local fsz [/file get [find name="\$targetDir/login.html"] size]
            :if (\$fsz < 1500) do={ :set updated (\$updated + 1) }
            :put "Verified \$targetDir/login.html (\$fsz bytes)"
        }
        :if ([:len [/file find name="flash/\$targetDir/login.html"]] > 0) do={
            :local fsz2 [/file get [find name="flash/\$targetDir/login.html"] size]
            :if (\$fsz2 < 1500) do={ :set updated (\$updated + 1) }
            :put "Verified flash/\$targetDir/login.html (\$fsz2 bytes)"
        }
    }
}

:put "Verified MyNet login.html writes: \$updated"

# Replace every login page still on the router with yours, then say clearly whether it worked
:local portalOk false
:foreach f in=[/file find name~"login\\\\.html\\\$"] do={
    :local fn [/file get \$f name]
    :if ((\$fn = "login.html") || (\$fn ~ "/login\\\\.html\\\$")) do={
        :do { /tool fetch url="${loginHtmlUrl}" dst-path=\$fn mode=https check-certificate=no } on-error={ :put "Could not download the portal page to \$fn" }
        :delay 2s
        :do { :if ([:typeof [:find [/file get [find name=\$fn] contents] "hs-name="]] = "num") do={ :set portalOk true; :put "PORTAL PAGE OK: \$fn" } else={ :put "PORTAL PAGE NOT REPLACED: \$fn" } } on-error={ :put "Could not check \$fn" }
    }
}
:if (\$portalOk = false) do={ :put "FAILED: customers will see the MikroTik login page. Check the router has internet, then run the setup command again." }

# 4. Install 45s Outbound Heartbeat + Auto-Heal Script & Scheduler
:do { /system scheduler remove [find name="mynet-heartbeat"] } on-error={}
:do { /system script remove [find name="mynet-heartbeat"] } on-error={}
:do {
    /system script add name="mynet-heartbeat" policy=read,write,test,ftp,sensitive source={
        :do { /tool fetch url="${heartbeatUrl}" output=none check-certificate=no } on-error={}
        :do {
            :local hs [/ip hotspot find disabled=no]
            :if ([:len \$hs] > 0) do={
                :local pn [/ip hotspot get [:pick \$hs 0] profile]
                :local hd [/ip hotspot profile get [find name=\$pn] html-directory]
                :local f [/file find name="\$hd/login.html"]
                :if ([:len \$f] = 0) do={ :set f [/file find name="flash/\$hd/login.html"] }
                :local needFix false
                :local dstPath "\$hd/login.html"
                :if ([:len \$f] = 0) do={
                    :set needFix true
                } else={
                    :set dstPath [/file get [:pick \$f 0] name]
                    :if ([/file get [:pick \$f 0] size] > 1500) do={ :set needFix true }
                }
                :if (\$needFix) do={
                    :do { /tool fetch url="${loginHtmlUrl}" dst-path=\$dstPath mode=https check-certificate=no } on-error={}
                }
            }
        } on-error={}
    }
} on-error={}
:do { /system scheduler add name="mynet-heartbeat" interval=45s start-time=startup policy=read,write,test,ftp,sensitive on-event="mynet-heartbeat" } on-error={}
:do { /system script run mynet-heartbeat } on-error={}

${syncBlock}
# 6. Put every customer port (LAN + Wi-Fi) behind the hotspot
# Factory routers keep these ports in the default "bridge", which has no hotspot = free internet.
# WAN ports and PPPoE server ports are left alone.
:do { /system script remove [find name="mynet-lan-ports"] } on-error={}
/system script add name="mynet-lan-ports" policy=read,write,test source={
    :delay 3s
    :local target ""
    :foreach h in=[/ip hotspot find disabled=no] do={
        :local i [/ip hotspot get \$h interface]
        :if ((\$target = "") && ([:len [/interface bridge find name=\$i]] > 0)) do={ :set target \$i }
    }
    :if (\$target != "") do={
        :do { /interface list member add list=LAN interface=\$target } on-error={}
        :local noUplink (([:len [/ip dhcp-client find]] = 0) && ([:len [/interface pppoe-client find]] = 0))
        :foreach p in=[/interface find] do={
            :local pn [/interface get \$p name]
            :local pt [/interface get \$p type]
            :if ((\$pt = "ether") || (\$pt = "wlan") || (\$pt = "wifi")) do={
                :local skip (\$noUplink && (\$pn = "ether1"))
                :if ([:len [/ip dhcp-client find interface=\$pn]] > 0) do={ :set skip true }
                :if ([:len [/interface pppoe-client find interface=\$pn]] > 0) do={ :set skip true }
                :if ([:len [/ip address find interface=\$pn]] > 0) do={ :set skip true }
                :do { :if ([:len [/interface list member find list="WAN" interface=\$pn]] > 0) do={ :set skip true } } on-error={}
                :if ([:len [/interface pppoe-server server find interface=\$pn]] > 0) do={ :set skip true }
                :local bp [/interface bridge port find interface=\$pn]
                :local cur ""
                :if ([:len \$bp] > 0) do={ :set cur [/interface bridge port get [:pick \$bp 0] bridge] }
                :if (\$cur != "") do={
                    :if ([:len [/ip hotspot find interface=\$cur]] > 0) do={ :set skip true }
                    :if ([:len [/interface pppoe-server server find interface=\$cur]] > 0) do={ :set skip true }
                    :if ([:len [/ip dhcp-client find interface=\$cur]] > 0) do={ :set skip true }
                }
                :if (\$skip = false) do={
                    :do {
                        :if (\$cur != "") do={ /interface bridge port remove \$bp }
                        /interface bridge port add bridge=\$target interface=\$pn
                        :log info "MyNet: \$pn moved behind hotspot"
                    } on-error={ :log warning "MyNet: could not move \$pn" }
                }
            }
        }
    }
    # Force everyone to sign in again
    :do { /ip hotspot cookie remove [find] } on-error={}
    :do { /ip hotspot active remove [find] } on-error={}
    :do { /ip hotspot host remove [find] } on-error={}
}

:local activeHs [:len [/ip hotspot find disabled=no]]
:put "Active Hotspots: \$activeHs"
:put "MyNet Hotspot configuration applied for ${cleanName}! Portal Link: ${safePortalUrl}"
:put "Moving LAN/Wi-Fi ports behind the hotspot. WinBox may disconnect for a few seconds."
:execute script="/system script run mynet-lan-ports"`;
}
