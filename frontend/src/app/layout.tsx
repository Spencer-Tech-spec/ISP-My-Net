import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import ChatAssistant from "@/components/ChatAssistant";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  themeColor: "#0d0f0e",
};

export const metadata: Metadata = {
  metadataBase: new URL("https://www.ispmynet.site"),
  title: "My Net — ISP Billing & Network Management Platform",
  description:
    "ISP billing software and network automation in one platform. Automate M-Pesa billing, manage MikroTik Hotspot & PPPoE routers, and customize your captive portal free. 3% revenue share pricing.",
  applicationName: "My Net",
  keywords: [
    "My Net",
    "ISP billing software Kenya",
    "M-Pesa ISP billing",
    "MikroTik hotspot billing",
    "PPPoE billing",
    "SmartOLT",
    "captive portal Kenya",
  ],
  authors: [{ name: "My Net" }],
  alternates: {
    canonical: "/",
  },
  icons: {
    icon: [{ url: "/icon.svg", type: "image/svg+xml" }],
    shortcut: "/icon.svg",
    apple: "/icon.svg",
  },
  openGraph: {
    title: "My Net — ISP Billing & Network Management Platform",
    description:
      "Bill subscribers automatically with M-Pesa, manage MikroTik routers & captive portals, and only pay 3% when you collect.",
    url: "https://www.ispmynet.site",
    siteName: "My Net",
    type: "website",
    images: [{ url: "/icon.svg", width: 64, height: 64, alt: "My Net Logo" }],
  },
  twitter: {
    card: "summary",
    title: "My Net — ISP Billing & Network Management Platform",
    description:
      "ISP billing software and network automation for Kenyan ISPs. Pure 3% revenue share.",
    images: ["/icon.svg"],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: "My Net",
    url: "https://www.ispmynet.site",
    logo: "https://www.ispmynet.site/icon.svg",
  };

  return (
    <html lang="en">
      <body className={`${geistSans.variable} ${geistMono.variable} antialiased`}>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
        {children}
        <ChatAssistant />
      </body>
    </html>
  );
}
