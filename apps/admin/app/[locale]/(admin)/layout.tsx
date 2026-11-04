import { Suspense, type ReactNode } from "react"
import { AdminShell } from "@/components/shell/shell"
import { AdminSession } from "@/features/auth/components/admin-session"

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={null}>
      <AdminSession>
        <AdminShell>{children}</AdminShell>
      </AdminSession>
    </Suspense>
  )
}
