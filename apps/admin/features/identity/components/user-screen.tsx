import { PermissionFields } from "./permission-fields"
import { getLocale, getTranslations } from "@workspace/i18n/server"
import { CAPABILITIES as C } from "@workspace/auth/access"
import { ActionForm } from "@workspace/ui/compositions/action-form"
import { getAdminAuth } from "@/features/auth/server"
import { AccessDenied } from "@/features/auth/components/access-denied"
import { DetailHeading } from "@/components/icon-action"
import { routes } from "@/config/routes"
import { identityAccess, actionLabels } from "../server"
import { updateGrants, changeBan, revokeSession } from "../actions"

export async function UserScreen({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const headers = await identityAccess([C.usersRead])
  if (!headers) return <AccessDenied />
  const { id } = await params,
    service = getAdminAuth(),
    t = await getTranslations("Identity")
  const locale = await getLocale()
  const user = await service.getUser(headers, id),
    capabilities = await service.getCapabilities(headers)
  const revokeLabels = await actionLabels("revoke")
  const permissionLabels = Object.fromEntries(
    Object.values(C).map((capability) => [
      capability,
      t(`capabilities.${capability}`),
    ])
  )
  const sessions = capabilities.includes(C.sessionsRead)
    ? await service.listUserSessions(headers, id)
    : []
  return (
    <div className="grid gap-6">
      <DetailHeading
        href={routes.users}
        label={t("back")}
        locale={locale}
        title={user.name}
      />
      <section className="grid gap-2">
        <p dir="ltr">{user.email}</p>
        <p>{user.username}</p>
        <p>{t(user.banned ? "banned" : "active")}</p>
        {user.disabled && <p>{t("grantDisabled")}</p>}
      </section>
      {capabilities.includes(C.usersBan) && (
        <ActionForm
          action={changeBan.bind(null, id, !user.banned)}
          labels={await actionLabels(user.banned ? "unban" : "ban")}
        />
      )}
      <section className="grid gap-3">
        <h2 className="text-lg font-semibold">{t("permissions")}</h2>
        <p className="text-sm text-muted-foreground">{t("permissionsHint")}</p>
        {capabilities.includes(C.grantsWrite) ? (
          <ActionForm
            key={user.capabilities.join(",")}
            action={updateGrants.bind(null, id)}
            labels={await actionLabels("save")}
          >
            <PermissionFields
              granted={user.capabilities}
              editable={Object.values(C)}
              labels={permissionLabels}
            />
          </ActionForm>
        ) : (
          <div className="grid gap-3">
            <p role="status" className="text-sm text-muted-foreground">
              {t("cannotManagePermissions")}
            </p>
            <PermissionFields
              granted={user.capabilities}
              editable={[]}
              labels={permissionLabels}
            />
          </div>
        )}
      </section>
      {capabilities.includes(C.sessionsRead) && (
        <section className="grid gap-3">
          <h2 className="text-lg font-semibold">{t("sessions")}</h2>
          {sessions.length === 0 && <p>{t("empty")}</p>}
          {sessions.map((session) => (
            <div key={session.id} className="grid gap-3 rounded-lg border p-4">
              <p>
                {t("created")}{" "}
                <time dateTime={session.createdAt}>{session.createdAt}</time>
              </p>
              <p>
                {t("expires")}{" "}
                <time dateTime={session.expiresAt}>{session.expiresAt}</time>
              </p>
              {capabilities.includes(C.sessionsRevoke) && (
                <ActionForm
                  action={revokeSession.bind(null, id, session.id)}
                  labels={revokeLabels}
                />
              )}
            </div>
          ))}
        </section>
      )}
    </div>
  )
}
