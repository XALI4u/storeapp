import localFont from "next/font/local"
import { NextIntlClientProvider } from "@workspace/i18n"
import { getLocale } from "@workspace/i18n/server"
import { localeInfo, locales, type Locale } from "@/i18n/config"
import { DirectionProvider } from "@workspace/ui/components/direction"
import { cn } from "@workspace/ui/lib/utils"

import "../globals.css"
import { ThemeProvider } from "@/components/theme-provider"
import { getClientMessages } from "@/i18n/client-messages"

const inter = localFont({
  src: "../../../../packages/ui/fonts/Inter-Latin.woff2",
  weight: "100 900",
  display: "swap",
  variable: "--font-sans",
})
const arabic = localFont({
  src: "../../../../packages/ui/fonts/NotoSansArabic-Variable.ttf",
  weight: "100 900",
  style: "normal",
  display: "swap",
  variable: "--font-sans",
})
const mono = localFont({
  src: "../../../../packages/ui/fonts/GeistMono-Latin.woff2",
  weight: "100 900",
  display: "swap",
  variable: "--font-mono",
})
const fonts = { ar: arabic, en: inter } satisfies Record<
  Locale,
  { variable: string }
>

export function generateStaticParams() {
  return locales.map((locale) => ({ locale }))
}

export default async function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const locale = await getLocale()
  const direction = localeInfo[locale].direction

  return (
    <html
      lang={locale}
      dir={direction}
      suppressHydrationWarning
      className={cn(
        "font-sans antialiased",
        mono.variable,
        fonts[locale].variable
      )}
    >
      <body>
        <NextIntlClientProvider messages={await getClientMessages()}>
          <DirectionProvider direction={direction}>
            <ThemeProvider>{children}</ThemeProvider>
          </DirectionProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  )
}
