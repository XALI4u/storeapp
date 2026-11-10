import { getTranslations } from "@workspace/i18n/server"
import { buttonVariants } from "@workspace/ui/components/button"
import { Link } from "@/i18n/navigation"
import { IDENTITY_PAGE_SIZE } from "../server"

export async function IdentityPagination({
  pathname,
  offset,
  total,
  search,
}: {
  pathname: string
  offset: number
  total: number
  search?: string
}) {
  const hasPrevious = offset > 0
  const hasNext = offset + IDENTITY_PAGE_SIZE < total
  if (!hasPrevious && !hasNext) return null

  const t = await getTranslations("Identity")
  const href = (offset: number) => ({ pathname, query: { offset, search } })
  const className = buttonVariants({ variant: "outline", size: "sm" })
  return (
    <nav aria-label={t("pages")} className="flex flex-wrap gap-2">
      {hasPrevious && (
        <Link
          className={className}
          href={href(Math.max(0, offset - IDENTITY_PAGE_SIZE))}
        >
          {t("previous")}
        </Link>
      )}
      {hasNext && (
        <Link className={className} href={href(offset + IDENTITY_PAGE_SIZE)}>
          {t("next")}
        </Link>
      )}
    </nav>
  )
}
