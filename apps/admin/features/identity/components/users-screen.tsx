import { IdentityPagination } from "./identity-pagination"
import Form from "next/form"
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
import { AdminTable } from "@/components/admin-table"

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
    search = typeof query.search === "string" ? query.search.trim() : ""
  const result = await getAdminAuth().listUsers(
    headers,
    offset,
    IDENTITY_PAGE_SIZE,
    search
  )
  return (
    <div className="grid gap-6">
      <Form
        action=""
        key={search}
        prefetch={false}
        className="flex flex-wrap items-end gap-3"
      >
        <div className="grid gap-2">
          <Label htmlFor="user-search">{t("search")}</Label>
          <Input
            id="user-search"
            type="search"
            name="search"
            defaultValue={search}
          />
        </div>
        <Button type="submit">{t("applySearch")}</Button>
      </Form>
      <p className="text-sm text-muted-foreground">
        {t("total", { count: result.total })}
      </p>
      <AdminTable
        caption={t("users")}
        rows={result.users}
        getKey={(user) => user.id}
        empty={t("empty")}
        columns={[
          {
            key: "user",
            heading: t("name"),
            cell: (user) => (
              <div className="grid max-w-[24rem] gap-1 [overflow-wrap:anywhere] whitespace-normal">
                <Link
                  href={`${routes.users}/${user.id}`}
                  prefetch={false}
                  className="w-fit font-medium hover:underline"
                >
                  {user.name}
                </Link>
                <bdi className="text-muted-foreground">{user.email}</bdi>
              </div>
            ),
          },
          {
            key: "status",
            heading: t("statusColumn"),
            cell: (user) => (
              <Badge variant={user.banned ? "outline" : "secondary"}>
                {t(user.banned ? "banned" : "active")}
              </Badge>
            ),
          },
        ]}
      />
      <IdentityPagination
        pathname={routes.users}
        offset={offset}
        total={result.total}
        search={search}
      />
    </div>
  )
}
