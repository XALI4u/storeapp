import { Suspense } from "react"
import { getLocale, getTranslations } from "@workspace/i18n/server"
import { Skeleton } from "@workspace/ui/components/skeleton"
import { getAdminAccess } from "@/features/auth/server"
import { AccessDenied } from "@/features/auth/components/access-denied"
import { routes } from "@/config/routes"
import { redirect } from "@/i18n/navigation"
import { mediaLabels } from "../messages"
import { listMedia } from "../server"
import { MediaLibrary } from "./media-library"

async function Library() {
  const access = await getAdminAccess()
  if (access.status === "unauthenticated")
    redirect({ href: routes.login, locale: await getLocale() })
  if (access.status !== "authorized") return <AccessDenied />
  const [labels, initial] = await Promise.all([
    mediaLabels(),
    listMedia(null).catch(() => undefined),
  ])
  return <MediaLibrary labels={labels} initial={initial} />
}

export async function MediaScreen() {
  const t = await getTranslations("Media")
  return (
    <section className="grid gap-6" aria-labelledby="media-title">
      <div>
        <h2 id="media-title" className="text-xl font-semibold">
          {t("title")}
        </h2>
        <p className="mt-2 text-sm text-muted-foreground">{t("description")}</p>
      </div>
      <Suspense fallback={<Skeleton className="h-40 w-full" />}>
        <Library />
      </Suspense>
    </section>
  )
}
