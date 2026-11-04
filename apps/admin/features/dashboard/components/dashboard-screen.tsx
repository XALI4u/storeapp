import { routes } from "@/config/routes"
import { getLocale } from "@workspace/i18n/server"
import { redirect } from "@/i18n/navigation"
import { Suspense } from "react"
import { getAdminAccess } from "@/features/auth/server"
import { AccessDenied } from "@/features/auth/components/access-denied"
import { Overview } from "@/features/dashboard/components/overview"

async function DashboardAccess() {
  const access = await getAdminAccess()
  if (access.status === "unauthenticated")
    redirect({ href: routes.login, locale: await getLocale() })
  if (access.status === "forbidden") return <AccessDenied />
  return null
}

export function DashboardScreen() {
  return (
    <>
      <Suspense fallback={null}>
        <DashboardAccess />
      </Suspense>
      <Overview />
    </>
  )
}
