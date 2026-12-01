import type { Metadata, Viewport } from "next";
import { Providers } from "@/components/app/providers";
import Script from "next/script";
import { THEME_SCRIPT } from "@/lib/theme";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "VAULT", template: "%s · VAULT" },
  description: "VAULT: ניהול הון אישי. הכנסות והוצאות, תקציב, נכסים, התחייבויות ויעדים במקום אחד.",
  robots: { index: false, follow: false },
  applicationName: "VAULT",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#0a0c0b" },
    { media: "(prefers-color-scheme: light)", color: "#f3f2ee" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="he" dir="rtl" suppressHydrationWarning className="dark h-full" style={{ colorScheme: "dark" }}>
      <head>
        {/* applies the saved theme before first paint (dark by default) */}
        <Script id="vault-theme" strategy="beforeInteractive">{THEME_SCRIPT}</Script>
      </head>
      <body className="min-h-full">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
