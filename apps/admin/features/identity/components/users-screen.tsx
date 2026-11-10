import { IdentityPagination } from "./identity-pagination"
import { getTranslations } from "@workspace/i18n/server"
import { CAPABILITIES as C } from "@workspace/auth/access"
import { Badge } from "@workspace/ui/components/badge"
import { Input } from "@workspace/ui/components/input"
import { Label } from "@workspace/ui/components/label"
import { Button } from "@workspace/ui/components/button"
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
      {result.users.length > 0 && (
        <ul className="divide-y rounded-xl border bg-card">
          {result.users.map((user) => (
            <li
              key={user.id}
              className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
            >
              <div className="grid min-w-0 gap-1">
                <Link
                  href={`${routes.users}/${user.id}`}
                  className="w-fit font-medium break-words hover:underline"
                >
                  {user.name}
                </Link>
                <bdi className="text-sm break-all text-muted-foreground">
                  {user.email}
                </bdi>
              </div>
              <Badge variant="secondary">
                {t(user.banned ? "banned" : "active")}
              </Badge>
            </li>
          ))}
        </ul>
      )}
      <IdentityPagination
        pathname={routes.users}
        offset={offset}
        total={result.total}
        search={search}
      />
    </div>
  )
}
