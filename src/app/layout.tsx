import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import ServiceWorkerRegister from "@/components/service-worker-register";
import "./globals.css";

export const metadata: Metadata = {
  title: "Vendor Trust — Check vendor before you pay",
  description: "Check an Instagram vendor, phone, or payment detail before you send money. Community-led, evidence-based, and fair.",
  applicationName: "Vendor Trust",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icon.svg", apple: "/icon.svg" },
  appleWebApp: { capable: true, statusBarStyle: "default", title: "Vendor Trust" },
  openGraph: {
    title: "Vendor Trust — Check vendor before you pay",
    description: "Community-powered buyer protection. Check vendor first. No story that touches heart.",
    type: "website",
  },
};

export const viewport: Viewport = {
  themeColor: "#19563f",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}<ServiceWorkerRegister /></body>
    </html>
  );
}
