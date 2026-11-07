import { headers } from "next/headers"
import { getLocale, getTranslations } from "@workspace/i18n/server"
import { CAPABILITIES as C } from "@workspace/auth/access"
import { buttonVariants } from "@workspace/ui/components/button"
import { Badge } from "@workspace/ui/components/badge"
import { Card, CardContent } from "@workspace/ui/components/card"
import { getAdminAuth } from "@/features/auth/server"
import { AccessDenied } from "@/features/auth/components/access-denied"
import { Link } from "@/i18n/navigation"
import { routes } from "@/config/routes"
import { getCategoryService } from "../server"
import { NextIntlClientProvider } from "@workspace/i18n"
import { getMessages } from "@workspace/i18n/server"
import { PublicationStatus } from "./publication-status"

export async function CategoriesScreen({
  searchParams,
}: {
  searchParams: Promise<{ parent?: string; after?: string }>
}) {
  const requestHeaders = await headers()
  const access = await getAdminAuth().getAccess(requestHeaders, [
    C.categoriesRead,
  ])
  if (access.status !== "authorized") return <AccessDenied />
  const t = await getTranslations("Categories"),
    locale = await getLocale(),
    query = await searchParams
  const [position, id] =
    typeof query.after === "string" ? query.after.split(":") : []
  const result = await getCategoryService().list(
    typeof query.parent === "string" ? query.parent : null,
    id ? { position: Number(position), id } : null
  )
  const canWrite =
    (await getAdminAuth().getAccess(requestHeaders, [C.categoriesWrite]))
      .status === "authorized"
  const publication = await getCategoryService().publication()
  const canRetry =
    (await getAdminAuth().getAccess(requestHeaders, [C.categoriesPublish]))
      .status === "authorized"
  const messages = await getMessages()
  const href = (parent: string | null) => ({
    pathname: routes.categories,
    query: parent ? { parent } : {},
  })
  return (
    <div className="grid gap-6">
      {publication?.revalidationPending && (
        <NextIntlClientProvider messages={{ Categories: messages.Categories }}>
          <PublicationStatus canRetry={canRetry} />
        </NextIntlClientProvider>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav
          aria-label={t("location")}
          className="flex flex-wrap items-center gap-3 text-sm"
        >
          <Link href={href(null)}>{t("root")}</Link>
          {result.parents.map((parent) => (
            <Link key={parent.id} href={href(parent.id)}>
              <span aria-hidden="true"> / </span>
              {parent.translations[locale]?.name ?? t("untranslated")}
            </Link>
          ))}
        </nav>
        {canWrite && result.initialized && (
          <Link
            className={buttonVariants()}
            href={{
              pathname: `${routes.categories}/new`,
              query: query.parent ? { parent: query.parent } : {},
            }}
          >
            {t("create")}
          </Link>
        )}
      </div>
      {!result.initialized && (
        <p
          role="status"
          className="border-warning-border bg-warning text-warning-foreground rounded-xl border p-4"
        >
          {t("notInitialized")}
        </p>
      )}
      {result.items.length === 0 ? (
        <Card>
          <CardContent>
            <div className="grid justify-items-start gap-3 py-8">
              <h2 className="text-lg font-semibold">{t("empty")}</h2>
              <p className="text-sm text-muted-foreground">
                {t("emptyDescription")}
              </p>
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-3">
          {result.items.map((category) => (
            <Card key={category.id}>
              <CardContent>
                <div className="flex flex-wrap items-center justify-between gap-4 py-2">
                  <div className="grid gap-2">
                    <div className="flex items-center gap-3">
                      <h2 className="font-semibold">
                        {category.translations[locale]?.name ??
                          t("untranslated")}
                      </h2>
                      <Badge variant="secondary">{t(category.status)}</Badge>
                    </div>
                    <p className="text-sm text-muted-foreground">
                      {t("translationCount", {
                        count: Object.keys(category.translations).length,
                      })}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Link
                      className={buttonVariants({ variant: "outline" })}
                      href={href(category.id)}
                    >
                      {t("children")}
                    </Link>
                    <Link
                      className={buttonVariants({ variant: "outline" })}
                      href={`${routes.categories}/${category.id}`}
                    >
                      {t("edit")}
                    </Link>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
      {result.next && (
        <Link
          className={buttonVariants({ variant: "outline" })}
          href={{
            pathname: routes.categories,
            query: {
              parent: query.parent,
              after: `${result.next.position}:${result.next.id}`,
            },
          }}
        >
          {t("next")}
        </Link>
      )}
    </div>
  )
}
