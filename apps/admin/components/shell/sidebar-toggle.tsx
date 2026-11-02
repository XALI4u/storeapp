"use client"

import { useTranslations } from "@workspace/i18n"
import { SidebarTrigger, useSidebar } from "@workspace/ui/components/sidebar"

export function SidebarToggle({
  location,
}: {
  location: "header" | "sidebar"
}) {
  const { state, isMobile } = useSidebar()
  const t = useTranslations("AdminShell")
  const inside = state === "expanded" && !isMobile
  if ((location === "sidebar") !== inside) return null
  return <SidebarTrigger aria-label={t("toggleSidebar")} />
}
