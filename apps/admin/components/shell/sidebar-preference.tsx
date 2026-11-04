"use client"

import { useLayoutEffect } from "react"
import { useSidebar } from "@workspace/ui/components/sidebar"

/** Restore the existing SidebarProvider cookie contract without blocking HTML. */
export function SidebarPreference() {
  const { setOpen } = useSidebar()
  useLayoutEffect(() => {
    const saved = document.cookie
      .split("; ")
      .find((cookie) => cookie.startsWith("sidebar_state="))
      ?.split("=")[1]
    if (saved === "true" || saved === "false") setOpen(saved === "true")
  }, [setOpen])
  return null
}
