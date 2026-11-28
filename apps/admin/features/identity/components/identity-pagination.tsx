import { getTranslations } from "@workspace/i18n/server"
import { AdminListPagination } from "@/components/admin-list-pagination"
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
  return (
    <AdminListPagination
      label={t("pages")}
      previous={
        hasPrevious
          ? {
              href: href(Math.max(0, offset - IDENTITY_PAGE_SIZE)),
              label: t("previous"),
            }
          : undefined
      }
      next={
        hasNext
          ? { href: href(offset + IDENTITY_PAGE_SIZE), label: t("next") }
          : undefined
      }
    />
  )
}
