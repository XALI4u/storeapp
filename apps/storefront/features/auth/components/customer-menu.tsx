import { getLocale, getTranslations } from "@workspace/i18n/server"
import { HugeiconsIcon } from "@hugeicons/react"
import { UserCircleIcon } from "@hugeicons/core-free-icons"
import { buttonVariants } from "@workspace/ui/components/button"
import { ToolbarTooltip } from "@workspace/ui/compositions/toolbar-tooltip"
import { Link } from "@/i18n/navigation"
import { siteHref } from "@/config/site"
import { getCustomer, getCustomerAuth } from "../server"
import { SessionRefresh } from "./session-refresh"
export async function CustomerMenu({
  refreshSession = true,
}: { refreshSession?: boolean } = {}) {
  const locale = await getLocale()
  const t = await getTranslations("Account")
  const customer = await getCustomer()
  const label = customer ? t("title") : t("signIn")
  const href = siteHref({ pageId: customer ? "account" : "login", locale })
  return (
    <>
      <ToolbarTooltip
        label={label}
        trigger={
          <Link
            href={href}
            aria-label={label}
            className={buttonVariants({ variant: "ghost", size: "icon-lg" })}
          >
            <HugeiconsIcon icon={UserCircleIcon} aria-hidden="true" />
          </Link>
        }
      />
      {customer && refreshSession && (
        <SessionRefresh
          intervalSeconds={getCustomerAuth().sessionRefreshInterval}
        />
      )}
    </>
  )
}
