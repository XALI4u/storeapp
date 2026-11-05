import { Suspense, type ReactNode } from "react"
import { AdminShell } from "@/components/shell/shell"
import { AdminSession } from "@/features/auth/components/admin-session"
import { AccessLoading } from "@/features/auth/components/access-loading"

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<AccessLoading />}>
      <AdminSession>
        <AdminShell>{children}</AdminShell>
      </AdminSession>
    </Suspense>
  )
}
