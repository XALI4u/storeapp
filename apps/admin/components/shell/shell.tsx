import { Suspense, type ReactNode } from "react"
import { SidebarInset, SidebarProvider } from "@workspace/ui/components/sidebar"
import { TooltipProvider } from "@workspace/ui/components/tooltip"
import { AppSidebar } from "./sidebar"
import { Header } from "./header"
import { AdminSession } from "@/features/auth/components/admin-session"
import { SidebarPreference } from "./sidebar-preference"

export function AdminShell({ children }: { children: ReactNode }) {
  return (
    <TooltipProvider>
      <Suspense fallback={null}>
        <AdminSession />
      </Suspense>
      <SidebarProvider className="bg-background">
        <SidebarPreference />
        <AppSidebar />
        <SidebarInset className="rounded-frame md:peer-data-[variant=inset]:rounded-frame m-(--shell-gap) h-[calc(100svh-var(--shell-gap)*2)] min-w-0 overflow-auto border-(length:--border-width) border-input bg-card shadow-none md:peer-data-[variant=inset]:m-(--shell-gap) md:peer-data-[variant=inset]:ms-(--shell-gap) md:peer-data-[variant=inset]:shadow-none md:peer-data-[variant=inset]:peer-data-[state=collapsed]:ms-(--shell-gap)">
          <Header />
          <div className="min-w-0 flex-1 p-5 md:p-6">{children}</div>
        </SidebarInset>
      </SidebarProvider>
    </TooltipProvider>
  )
}
