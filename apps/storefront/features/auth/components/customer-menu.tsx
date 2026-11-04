import { getTranslations } from "@workspace/i18n/server"
import { buttonVariants } from "@workspace/ui/components/button"
import { Link } from "@/i18n/navigation"
import { routes } from "@/config/routes"
import { getCustomer, getCustomerAuth } from "../server"
import { SessionRefresh } from "./session-refresh"
export async function CustomerMenu() {
  const t = await getTranslations("Account")
  const customer = await getCustomer()
  return (
    <>
      <Link
        href={customer ? routes.account : routes.login}
        className={buttonVariants({ variant: "outline", size: "sm" })}
      >
        {customer ? t("title") : t("signIn")}
      </Link>
      {customer && (
        <SessionRefresh
          intervalSeconds={getCustomerAuth().sessionRefreshInterval}
        />
      )}
    </>
  )
}
