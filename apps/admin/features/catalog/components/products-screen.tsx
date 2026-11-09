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
import { getItemService } from "../server"
import { NextIntlClientProvider } from "@workspace/i18n"
import { getMessages } from "@workspace/i18n/server"
import { PublicationStatus } from "./publication-status"

export async function ProductsScreen({
  searchParams,
}: {
  searchParams: Promise<{ parent?: string; after?: string }>
}) {
  const requestHeaders = await headers()
  const access = await getAdminAuth().getAccess(requestHeaders, [C.catalogRead])
  if (access.status !== "authorized") return <AccessDenied />
  const t = await getTranslations("Products"),
    locale = await getLocale(),
    query = await searchParams
  const result = await getItemService().list(
    typeof query.after === "string" ? query.after : null
  )
  const canWrite =
    (await getAdminAuth().getAccess(requestHeaders, [C.catalogWrite]))
      .status === "authorized"
  const publication = await getItemService().publication()
  const canRetry =
    (await getAdminAuth().getAccess(requestHeaders, [C.catalogPublish]))
      .status === "authorized"
  const messages = await getMessages()
  return (
    <div className="grid gap-6">
      {publication?.revalidationPending && (
        <NextIntlClientProvider messages={{ Products: messages.Products }}>
          <PublicationStatus canRetry={canRetry} />
        </NextIntlClientProvider>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        {canWrite && result.initialized && (
          <Link
            className={buttonVariants()}
            href={{
              pathname: `${routes.products}/new`,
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
          {result.items.map((item) => (
            <Card key={item.id}>
              <CardContent>
                <div className="flex flex-wrap items-center justify-between gap-4 py-2">
                  <div className="grid gap-2">
                    <div className="flex items-center gap-3">
                      <h2 className="font-semibold">
                        {item.translations[locale]?.name ?? t("untranslated")}
                      </h2>
                      <Badge variant="secondary">{t(item.status)}</Badge>
                    </div>
                    <p className="text-sm text-muted-foreground">
                      {t("translationCount", {
                        count: Object.keys(item.translations).length,
                      })}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Link
                      className={buttonVariants({ variant: "outline" })}
                      href={`${routes.products}/${item.id}`}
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
            pathname: routes.products,
            query: {
              after: result.next,
            },
          }}
        >
          {t("next")}
        </Link>
      )}
    </div>
  )
}
