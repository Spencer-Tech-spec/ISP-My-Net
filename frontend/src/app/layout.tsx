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
  themeColor: "#0b0f17",
};

export const metadata: Metadata = {
  metadataBase: new URL("https://www.ispmynet.site"),
  title: "ISP My Net — Manage • Connect • Grow",
  description:
    "ISP billing software and network automation in one platform. Automate M-Pesa billing, manage MikroTik Hotspot & PPPoE routers, and customize your captive portal free. 3% revenue share pricing.",
  applicationName: "ISP My Net",
  keywords: [
    "ISP My Net",
    "My Net",
    "ISP billing software Kenya",
    "M-Pesa ISP billing",
    "MikroTik hotspot billing",
    "PPPoE billing",
    "SmartOLT",
    "captive portal Kenya",
  ],
  authors: [{ name: "ISP My Net" }],
  alternates: {
    canonical: "/",
  },
  icons: {
    icon: [
      { url: "/icon.svg", type: "image/svg+xml" },
      { url: "/emblem.png", type: "image/png", sizes: "512x512" },
    ],
    shortcut: "/emblem.png",
    apple: "/apple-icon.png",
  },
  openGraph: {
    title: "ISP My Net — Manage • Connect • Grow",
    description:
      "Bill subscribers automatically with M-Pesa, manage MikroTik routers & captive portals, and only pay 3% when you collect.",
    url: "https://www.ispmynet.site",
    siteName: "ISP My Net",
    type: "website",
    images: [{ url: "/logo.png", width: 980, height: 603, alt: "ISP My Net Logo" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "ISP My Net — Manage • Connect • Grow",
    description:
      "ISP billing software and network automation for Kenyan ISPs. Pure 3% revenue share.",
    images: ["/logo.png"],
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
    name: "ISP My Net",
    url: "https://www.ispmynet.site",
    logo: "https://www.ispmynet.site/logo.png",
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
