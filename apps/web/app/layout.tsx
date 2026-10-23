import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { NuqsAdapter } from "nuqs/adapters/next/app";

import "@karakeep/tailwind-config/globals.css";

import type { Viewport } from "next";
import React from "react";
import Providers from "@/lib/providers";
import { MobileAppProvider } from "@/components/shared/MobileApp";
import { getUserLocalSettings } from "@/lib/userLocalSettings/userLocalSettings";
import { getServerAuthSession } from "@/server/auth";
import { ReactQueryDevtools } from "@tanstack/react-query-devtools";
import { Toaster } from "sonner";

import { clientConfig } from "@karakeep/shared/config";
import { PERSONAL_BRAND } from "@karakeep/shared/brand";

const inter = Inter({
  subsets: ["latin"],
  fallback: ["sans-serif"],
});

export const metadata: Metadata = {
  title: PERSONAL_BRAND.name,
  applicationName: PERSONAL_BRAND.name,
  description: PERSONAL_BRAND.description,
  icons: {
    icon: [
      {
        url: "/icons/logo-icon.svg",
        type: "image/svg+xml",
        sizes: "any",
        media: "(prefers-color-scheme: light)",
      },
      {
        url: "/icons/logo-icon-dark.svg",
        type: "image/svg+xml",
        sizes: "any",
        media: "(prefers-color-scheme: dark)",
      },
    ],
    apple: "/apple-icon.png",
  },
  appleWebApp: {
    capable: true,
    title: PERSONAL_BRAND.name,
  },
  formatDetection: {
    telephone: false,
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  // Values match the `--background` token in tooling/tailwind/globals.css.
  // These follow the OS color scheme only. An in-app theme override via
  // next-themes is not reflected here, so chrome can differ from the page
  // when a user picks a theme opposite to their system preference.
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#020817" },
  ],
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const session = await getServerAuthSession();
  const userSettings = await getUserLocalSettings();
  const isRTL = userSettings.lang === "ar";
  return (
    <html
      lang={userSettings.lang}
      dir={isRTL ? "rtl" : "ltr"}
      suppressHydrationWarning
    >
      <body className={inter.className}>
        <MobileAppProvider>
          <NuqsAdapter>
            <Providers
              session={session}
              clientConfig={clientConfig}
              userLocalSettings={await getUserLocalSettings()}
            >
              {children}
              <ReactQueryDevtools initialIsOpen={false} />
            </Providers>
            <Toaster />
          </NuqsAdapter>
        </MobileAppProvider>
      </body>
    </html>
  );
}
