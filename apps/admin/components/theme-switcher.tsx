"use client"

import { useSyncExternalStore } from "react"
import { useTheme } from "next-themes"
import { useTranslations } from "@workspace/i18n"
import { Button } from "@workspace/ui/components/button"

const subscribe = () => () => {}
const clientSnapshot = () => true
const serverSnapshot = () => false

export function ThemeSwitcher() {
  const ready = useSyncExternalStore(subscribe, clientSnapshot, serverSnapshot)
  const { resolvedTheme, setTheme } = useTheme()
  const t = useTranslations("ThemeSwitcher")
  return (
    <Button
      type="button"
      variant="outline"
      disabled={!ready}
      aria-pressed={ready && resolvedTheme === "dark"}
      onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
    >
      {t("label")}
    </Button>
  )
}
