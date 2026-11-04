import { getTranslations } from "@workspace/i18n/server"
import { CAPABILITIES as C } from "@workspace/auth/access"
import { Checkbox } from "@workspace/ui/components/checkbox"
import { Label } from "@workspace/ui/components/label"
import { ActionForm } from "@workspace/ui/compositions/action-form"
import { getAdminAuth } from "@/features/auth/server"
import { AccessDenied } from "@/features/auth/components/access-denied"
import { Link } from "@/i18n/navigation"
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
  const user = await service.getUser(headers, id),
    capabilities = await service.getCapabilities(headers)
  const revokeLabels = await actionLabels("revoke")
  const sessions = capabilities.includes(C.sessionsRead)
    ? await service.listUserSessions(headers, id)
    : []
  return (
    <div className="grid gap-6">
      <Link href={routes.users}>{t("back")}</Link>
      <section className="grid gap-2">
        <h2 className="text-xl font-semibold">{user.name}</h2>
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
        {capabilities.includes(C.grantsWrite) &&
        user.capabilities.every((c) => capabilities.includes(c)) ? (
          <ActionForm
            key={user.capabilities.join(",")}
            action={updateGrants.bind(null, id)}
            labels={await actionLabels("save")}
          >
            {capabilities.map((capability) => (
              <div key={capability} className="flex items-center gap-2">
                <Checkbox
                  id={`grant-${capability}`}
                  name="capabilities"
                  value={capability}
                  defaultChecked={user.capabilities.includes(capability)}
                />
                <Label htmlFor={`grant-${capability}`}>
                  {t(`capabilities.${capability}`)}
                </Label>
              </div>
            ))}
          </ActionForm>
        ) : (
          <ul>
            {user.capabilities.map((capability) => (
              <li key={capability}>{t(`capabilities.${capability}`)}</li>
            ))}
          </ul>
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
