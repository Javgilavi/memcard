import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Inter, JetBrains_Mono, Pixelify_Sans } from "next/font/google";
import { Suspense } from "react";
import { Backdrop } from "@/components/layout/backdrop";
import { Header } from "@/components/layout/header";
import { ServiceWorker } from "@/components/layout/service-worker";
import { SiteFooter } from "@/components/layout/site-footer";
import { SuspendedBanner } from "@/components/layout/suspended-banner";
import { VerifyEmailBanner } from "@/components/layout/verify-email-banner";
import { ToastProvider } from "@/components/ui/toast";
import { t } from "@/lib/i18n";
import { openGraphBase, siteOrigin } from "@/lib/site";
import "./globals.css";
import "./community/community.css";

const display = Bricolage_Grotesque({ subsets: ["latin"], variable: "--font-bricolage" });
const sans = Inter({ subsets: ["latin"], variable: "--font-inter" });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-jetbrains" });
const pixel = Pixelify_Sans({ subsets: ["latin"], variable: "--font-pixelify" });

export const metadata: Metadata = {
  title: {
    default: `${t("brand.name")} — ${t("brand.tagline")}`,
    template: `%s · ${t("brand.name")}`,
  },
  description: t("home.heroBody"),
  applicationName: t("brand.name"),
  // Makes share-card and canonical addresses absolute, as social sites and search engines need.
  metadataBase: new URL(siteOrigin()),
  openGraph: openGraphBase,
  twitter: { card: "summary_large_image" },
  // On iPhone, "Add to Home Screen" opens full screen with the card icon (apple-icon.png).
  appleWebApp: { capable: true, title: t("brand.name"), statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f4efe6" },
    { media: "(prefers-color-scheme: dark)", color: "#151412" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${display.variable} ${sans.variable} ${mono.variable} ${pixel.variable}`}
    >
      <body className="min-h-dvh overflow-x-clip">
        <Backdrop />
        <ToastProvider>
          <Header />
          {/* They stream in, so the checks never hold up a page. Hardly anyone sees one. */}
          <Suspense fallback={null}>
            <VerifyEmailBanner />
          </Suspense>
          <Suspense fallback={null}>
            <SuspendedBanner />
          </Suspense>
          <main className="mx-auto max-w-6xl px-4 pt-5 pb-12 sm:pt-8 2xl:max-w-7xl">
            {children}
          </main>
          <SiteFooter />
        </ToastProvider>
        <ServiceWorker />
      </body>
    </html>
  );
}
