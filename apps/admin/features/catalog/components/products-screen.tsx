import Image from "next/image"
import { HugeiconsIcon } from "@hugeicons/react"
import {
  Add01Icon,
  PackageIcon,
  PencilEdit01Icon,
} from "@hugeicons/core-free-icons"
import { IconLink } from "@/components/icon-action"
import { mediaItemPath } from "@/features/media/paths"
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
import { getItemService, getCommerceService } from "../server"
import { NextIntlClientProvider } from "@workspace/i18n"
import { getMessages } from "@workspace/i18n/server"
import { createProductCapabilities } from "../create-access"
import { PublicationStatus } from "./publication-status"

export async function ProductsScreen({
  searchParams,
}: {
  searchParams: Promise<{ after?: string }>
}) {
  const requestHeaders = await headers()
  const access = await getAdminAuth().getAccess(requestHeaders, [C.catalogRead])
  const canCategories =
    (await getAdminAuth().getAccess(requestHeaders, [C.categoriesRead]))
      .status === "authorized"
  if (access.status !== "authorized") {
    if (!canCategories) return <AccessDenied />
    const labels = await getTranslations("Products")
    return (
      <Link
        className={buttonVariants({ variant: "outline", className: "w-fit" })}
        href={routes.categories}
      >
        {labels("categories")}
      </Link>
    )
  }
  const t = await getTranslations("Products"),
    locale = await getLocale(),
    query = await searchParams
  const result = await getItemService().list(
    typeof query.after === "string" ? query.after : null
  )
  const canWrite =
    (await getAdminAuth().getAccess(requestHeaders, [C.catalogWrite]))
      .status === "authorized"
  const canCreate =
    canWrite &&
    (await getAdminAuth().getAccess(requestHeaders, createProductCapabilities))
      .status === "authorized"
  const legacyIds = result.items
    .filter((row) => !row.editorMode)
    .map((row) => row.id)
  const legacyModes =
    legacyIds.length &&
    (await getAdminAuth().getAccess(requestHeaders, [C.offersRead])).status ===
      "authorized"
      ? await getCommerceService().offerModesByItem(legacyIds)
      : null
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
      <div className="flex flex-wrap items-center justify-between gap-3 ltr:flex-row-reverse">
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <nav
          aria-label={t("title")}
          className="flex flex-wrap items-center gap-2"
        >
          <Link
            href={routes.variants}
            className={buttonVariants({ variant: "outline" })}
          >
            {t("variantLibrary")}
          </Link>
          {canCategories && (
            <Link
              href={routes.categories}
              className={buttonVariants({ variant: "outline" })}
            >
              {t("categories")}
            </Link>
          )}
          {canCreate && result.initialized && (
            <Link
              className={buttonVariants({ size: "lg" })}
              href={`${routes.products}/new`}
            >
              <HugeiconsIcon
                icon={Add01Icon}
                aria-hidden="true"
                data-icon="inline-start"
              />
              {t("create")}
            </Link>
          )}
        </nav>
      </div>
      {!result.initialized && (
        <p
          role="status"
          className="border-warning-border bg-warning text-warning-foreground rounded-xl border p-4"
        >
          {t("notInitialized")}
        </p>
      )}
      {result.items.length ? (
        <ul className="divide-y rounded-xl border bg-card">
          {result.items.map((item) => {
            const translation =
              item.translations[locale] ?? Object.values(item.translations)[0]
            const modes = item.editorMode
              ? [item.editorMode]
              : (legacyModes?.get(item.id) ?? [])
            const href = `${routes.products}/${item.id}`
            return (
              <li
                key={item.id}
                className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3 px-3 py-2.5 sm:px-4"
              >
                <Link
                  href={href}
                  className="flex min-w-0 items-center gap-3 rounded-md font-medium hover:underline"
                >
                  <span className="relative grid size-10 shrink-0 place-items-center overflow-hidden rounded-md border bg-muted">
                    {item.imageId ? (
                      <Image
                        src={mediaItemPath(item.imageId)}
                        alt=""
                        fill
                        sizes="40px"
                        className="object-cover"
                        unoptimized
                      />
                    ) : (
                      <HugeiconsIcon
                        icon={PackageIcon}
                        aria-hidden="true"
                        className="size-4 text-muted-foreground"
                      />
                    )}
                  </span>
                  <span className="grid min-w-0 gap-0.5">
                    <span className="truncate">
                      {translation?.name ?? t("untranslated")}
                    </span>
                    {modes.map((mode) => (
                      <span
                        key={mode}
                        className="text-xs font-normal text-muted-foreground"
                      >
                        {mode === "digital"
                          ? t("digitalProduct")
                          : t("physicalMode", { mode: t(mode) })}
                      </span>
                    ))}
                  </span>
                </Link>
                <Badge
                  variant={
                    item.status === "published" ? "secondary" : "outline"
                  }
                >
                  {t(item.status)}
                </Badge>
                {canWrite && (
                  <IconLink
                    href={href}
                    icon={PencilEdit01Icon}
                    label={t("editNamed", {
                      name: translation?.name ?? t("untranslated"),
                    })}
                  />
                )}
              </li>
            )
          })}
        </ul>
      ) : result.initialized && !query.after ? (
        <Card>
          <CardContent>
            <div className="grid justify-items-center gap-2 py-10 text-center">
              <HugeiconsIcon
                icon={PackageIcon}
                aria-hidden="true"
                className="size-6 text-muted-foreground"
              />
              <h2 className="font-semibold">{t("empty")}</h2>
            </div>
          </CardContent>
        </Card>
      ) : null}
      {(query.after || result.next) && (
        <nav className="flex flex-wrap gap-2" aria-label={t("title")}>
          {query.after && (
            <Link
              className={buttonVariants({ variant: "outline" })}
              href={routes.products}
            >
              {t("firstPage")}
            </Link>
          )}
          {result.next && (
            <Link
              className={buttonVariants({ variant: "outline" })}
              href={{
                pathname: routes.products,
                query: { after: result.next },
              }}
            >
              {t("next")}
            </Link>
          )}
        </nav>
      )}
    </div>
  )
}
