import "server-only"

import { getDatabase } from "@workspace/database/server"
import { readCustomerDownloads } from "@workspace/commerce/orders/server"
import { getTranslations } from "@workspace/i18n/server"
import type { DownloadListView } from "@workspace/theme-contract/downloads"
import { getStoreDatabaseConfig } from "@/server/store-config"
import { siteHref } from "@/config/site"
import { getPathname } from "@/i18n/navigation"
import type { Locale } from "@/i18n/config"

export const downloadsQuery = "downloadsBefore"

export async function downloadPresentation(
  accountId: string,
  locale: Locale,
  options: { orderId?: string; before?: unknown } = {}
): Promise<DownloadListView> {
  const [{ items, next }, t] = await Promise.all([
    readCustomerDownloads(
      getDatabase(getStoreDatabaseConfig()).db,
      accountId,
      options.orderId,
      typeof options.before === "string" ? options.before : undefined
    ),
    getTranslations({ locale, namespace: "Downloads" }),
  ])
  return {
    title: t("title"),
    download: t("download"),
    items: items.map(({ orderId, offerId, title, fileName }) => ({
      title,
      fileName,
      href:
        "/api/downloads/" +
        encodeURIComponent(orderId) +
        "/" +
        encodeURIComponent(offerId),
    })),
    ...(next && {
      next: {
        href:
          getPathname({
            locale,
            href: siteHref({ pageId: "account", locale }),
          }) +
          "?" +
          new URLSearchParams({ [downloadsQuery]: next }),
        label: t("next"),
      },
    }),
  }
}
