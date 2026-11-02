import type { ReactNode } from "react"
import { cookies } from "next/headers"
import { SidebarInset, SidebarProvider } from "@workspace/ui/components/sidebar"
import { TooltipProvider } from "@workspace/ui/components/tooltip"
import { AppSidebar } from "./sidebar"
import { Header } from "./header"
import { SessionRefresh } from "@/features/auth/components/session-refresh"
import { getSessionRefreshInterval } from "@/features/auth/server"

export async function AdminShell({ children }: { children: ReactNode }) {
  // Cookie name and boolean strings are the original SidebarProvider contract.
  const savedState = (await cookies()).get("sidebar_state")?.value
  const defaultOpen =
    savedState === "true" || savedState === "false"
      ? savedState === "true"
      : undefined

  return (
    <TooltipProvider>
      <SessionRefresh intervalSeconds={getSessionRefreshInterval()} />
      <SidebarProvider defaultOpen={defaultOpen} className="bg-background">
        <AppSidebar />
        <SidebarInset className="rounded-frame md:peer-data-[variant=inset]:rounded-frame m-(--shell-gap) h-[calc(100svh-var(--shell-gap)*2)] min-w-0 overflow-auto border-(length:--border-width) border-input bg-card shadow-none md:peer-data-[variant=inset]:m-(--shell-gap) md:peer-data-[variant=inset]:ms-(--shell-gap) md:peer-data-[variant=inset]:shadow-none md:peer-data-[variant=inset]:peer-data-[state=collapsed]:ms-(--shell-gap)">
          <Header />
          <div className="min-w-0 flex-1 p-5 md:p-6">{children}</div>
        </SidebarInset>
      </SidebarProvider>
    </TooltipProvider>
  )
}
