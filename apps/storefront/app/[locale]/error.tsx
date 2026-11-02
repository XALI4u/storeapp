"use client"
import { useTranslations } from "@workspace/i18n"
import { Button } from "@workspace/ui/components/button"
export default function ErrorPage({ reset }: { reset: () => void }) {
  const t = useTranslations("Store")
  return (
    <main
      className="grid min-h-svh content-center justify-center gap-6 p-6"
      role="alert"
    >
      <p>{t("unavailable")}</p>
      <Button onClick={reset}>{t("retry")}</Button>
    </main>
  )
}
