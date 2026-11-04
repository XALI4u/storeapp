import { getTranslations } from "@workspace/i18n/server"
import { CAPABILITIES as C } from "@workspace/auth/access"
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
} from "@workspace/ui/components/card"
import { Input } from "@workspace/ui/components/input"
import { Label } from "@workspace/ui/components/label"
import { Button, buttonVariants } from "@workspace/ui/components/button"
import { getAdminAuth } from "@/features/auth/server"
import { AccessDenied } from "@/features/auth/components/access-denied"
import { routes } from "@/config/routes"
import { Link } from "@/i18n/navigation"
import { identityAccess, IDENTITY_PAGE_SIZE, pageOffset } from "../server"

export async function UsersScreen({
  searchParams,
}: {
  searchParams: Promise<{ offset?: string; search?: string }>
}) {
  const headers = await identityAccess([C.usersRead])
  if (!headers) return <AccessDenied />
  const t = await getTranslations("Identity"),
    query = await searchParams
  const offset = pageOffset(query.offset),
    search = typeof query.search === "string" ? query.search : ""
  const result = await getAdminAuth().listUsers(
    headers,
    offset,
    IDENTITY_PAGE_SIZE,
    search
  )
  return (
    <div className="grid gap-6">
      <form className="flex flex-wrap items-end gap-3">
        <div className="grid gap-2">
          <Label htmlFor="user-search">{t("search")}</Label>
          <Input id="user-search" name="search" defaultValue={search} />
        </div>
        <Button type="submit">{t("search")}</Button>
      </form>
      <p>{t("total", { count: result.total })}</p>
      {result.users.length === 0 && <p>{t("empty")}</p>}
      <div className="grid gap-4 md:grid-cols-2">
        {result.users.map((user) => (
          <Card key={user.id}>
            <CardHeader>
              <CardTitle>{user.name}</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid gap-3">
                <p dir="ltr">{user.email}</p>
                <p>{t(user.banned ? "banned" : "active")}</p>
                <Link
                  href={`${routes.users}/${user.id}`}
                  className={buttonVariants({ variant: "outline" })}
                >
                  {t("manage")}
                </Link>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
      <nav aria-label={t("pages")} className="flex gap-3">
        {offset > 0 && (
          <Link
            href={{
              pathname: routes.users,
              query: {
                search,
                offset: Math.max(0, offset - IDENTITY_PAGE_SIZE),
              },
            }}
          >
            {t("previous")}
          </Link>
        )}
        {offset + IDENTITY_PAGE_SIZE < result.total && (
          <Link
            href={{
              pathname: routes.users,
              query: { search, offset: offset + IDENTITY_PAGE_SIZE },
            }}
          >
            {t("next")}
          </Link>
        )}
      </nav>
    </div>
  )
}
