import type { Metadata } from "next"
import type { ReactNode } from "react"
import { RootProvider } from "fumadocs-ui/provider/next"
import { i18nProvider } from "fumadocs-ui/i18n"
import { translations } from "../lib/translations"
import { docsSite } from "../lib/site"
import "./globals.css"

const { title, description, locale, direction } = docsSite

export const metadata: Metadata = {
  title: { default: title, template: `%s | ${title}` },
  description,
}

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang={locale} dir={direction} suppressHydrationWarning>
      <body dir={direction} className="flex min-h-screen flex-col">
        <RootProvider dir={direction} i18n={i18nProvider(translations)}>
          {children}
        </RootProvider>
      </body>
    </html>
  )
}
