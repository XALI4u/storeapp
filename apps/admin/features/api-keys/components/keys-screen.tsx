import { getTranslations } from "@workspace/i18n/server"
import { API_KEY_SCOPES, CAPABILITIES as C } from "@workspace/auth/access"
import { ActionForm } from "@workspace/ui/compositions/action-form"
import { Checkbox } from "@workspace/ui/components/checkbox"
import { Label } from "@workspace/ui/components/label"
import { getAdminAuth } from "@/features/auth/server"
import { AccessDenied } from "@/features/auth/components/access-denied"
import {
  identityAccess,
  actionLabels,
  IDENTITY_PAGE_SIZE,
  pageOffset,
} from "@/features/identity/server"
import { Link } from "@/i18n/navigation"
import { routes } from "@/config/routes"
import { issueKey, revokeKey } from "../actions"
export async function KeysScreen({
  searchParams,
}: {
  searchParams: Promise<{ offset?: string }>
}) {
  const headers = await identityAccess()
  if (!headers) return <AccessDenied />
  const service = getAdminAuth(),
    t = await getTranslations("Identity")
  const capabilities = await service.getCapabilities(headers),
    offset = pageOffset((await searchParams).offset)
  const result = await service.listApiKeys(headers, offset, IDENTITY_PAGE_SIZE)
  const revokeLabels = await actionLabels("revoke")
  const scopes = API_KEY_SCOPES.filter((scope) => capabilities.includes(scope))
  return (
    <div className="grid gap-6">
      <p>{t("keysDescription")}</p>
      {!service.apiKeysEnabled ? (
        <p role="status">{t("keysDisabled")}</p>
      ) : capabilities.includes(C.keysIssue) && scopes.length > 0 ? (
        <ActionForm action={issueKey} labels={await actionLabels("issue")}>
          {scopes.map((scope) => (
            <div className="flex items-center gap-2" key={scope}>
              <Checkbox id={`scope-${scope}`} name="scopes" value={scope} />
              <Label htmlFor={`scope-${scope}`}>
                {t(`capabilities.${scope}`)}
              </Label>
            </div>
          ))}
        </ActionForm>
      ) : (
        <p>{t("cannotIssue")}</p>
      )}
      {result.keys.length === 0 && <p>{t("empty")}</p>}
      {result.keys.map((key) => (
        <div key={key.id} className="grid gap-3 rounded-lg border p-4">
          <p>
            {t("keyId")} <code>{key.id}</code>
          </p>
          <p>
            {t("created")} {key.createdAt}
          </p>
          <p>
            {t("expires")} {key.expiresAt ?? t("noExpiry")}
          </p>
          {capabilities.includes(C.keysRevoke) && (
            <ActionForm
              action={revokeKey.bind(null, key.id)}
              labels={revokeLabels}
            />
          )}
        </div>
      ))}
      <nav aria-label={t("pages")} className="flex gap-3">
        {offset > 0 && (
          <Link
            href={{
              pathname: routes.apiKeys,
              query: { offset: Math.max(0, offset - IDENTITY_PAGE_SIZE) },
            }}
          >
            {t("previous")}
          </Link>
        )}
        {offset + IDENTITY_PAGE_SIZE < result.total && (
          <Link
            href={{
              pathname: routes.apiKeys,
              query: { offset: offset + IDENTITY_PAGE_SIZE },
            }}
          >
            {t("next")}
          </Link>
        )}
      </nav>
    </div>
  )
}
