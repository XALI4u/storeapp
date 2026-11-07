import { getLocale, getTranslations } from "@workspace/i18n/server"
import { buttonVariants } from "@workspace/ui/components/button"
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
  return (
    <>
      <Link
        href={
          customer
            ? siteHref({ pageId: "account", locale })
            : siteHref({ pageId: "login", locale })
        }
        className={buttonVariants({ variant: "outline", size: "sm" })}
      >
        {customer ? t("title") : t("signIn")}
      </Link>
      {customer && refreshSession && (
        <SessionRefresh
          intervalSeconds={getCustomerAuth().sessionRefreshInterval}
        />
      )}
    </>
  )
}
