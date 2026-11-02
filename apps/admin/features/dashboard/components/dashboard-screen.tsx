import { routes } from "@/config/routes"
import { getLocale } from "@workspace/i18n/server"
import { redirect } from "@/i18n/navigation"
import { AdminShell } from "@/components/shell/shell"
import { getAdminAccess } from "@/features/auth/server"
import { AccessDenied } from "@/features/auth/components/access-denied"
import { Overview } from "@/features/dashboard/components/overview"

export async function DashboardScreen() {
  const access = await getAdminAccess()
  if (access.status === "unauthenticated")
    redirect({ href: routes.login, locale: await getLocale() })
  if (access.status === "forbidden") return <AccessDenied />
  return (
    <AdminShell>
      <Overview />
    </AdminShell>
  )
}
