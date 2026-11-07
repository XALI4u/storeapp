"use client"

import { useTranslations } from "@workspace/i18n"
import { Button } from "@workspace/ui/components/button"

export default function ErrorPage({ retry }: { retry: () => void }) {
  const t = useTranslations("Auth")
  return (
    <main className="flex min-h-svh items-center justify-center p-6">
      <section className="grid max-w-md gap-4" role="alert">
        <h1 className="text-xl font-semibold">{t("loadError")}</h1>
        <Button type="button" onClick={retry}>
          {t("retry")}
        </Button>
      </section>
    </main>
  )
}
