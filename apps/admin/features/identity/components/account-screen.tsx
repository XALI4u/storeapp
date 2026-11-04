import { getTranslations } from "@workspace/i18n/server"
import { IdentityForm } from "@workspace/ui/compositions/identity-form"
import { getAdminAuth } from "@/features/auth/server"
import { AccessDenied } from "@/features/auth/components/access-denied"
import { identityAccess } from "../server"
import { saveProfile } from "../actions"
export async function AccountScreen() {
  const headers = await identityAccess()
  if (!headers) return <AccessDenied />
  const user = await getAdminAuth().getAccount(headers),
    t = await getTranslations("Identity")
  if (!user) return <AccessDenied />
  return (
    <section className="grid max-w-md gap-5">
      <p dir="ltr">{user.email}</p>
      <IdentityForm
        mode="profile"
        action={saveProfile}
        initial={user}
        labels={{
          name: t("name"),
          email: t("email"),
          identifier: t("identifier"),
          username: t("username"),
          usernameHint: t("usernameHint"),
          password: t("password"),
          submit: t("save"),
          pending: t("pending"),
          saved: t("saved"),
          errors: { invalid: t("invalid"), unavailable: t("failed") },
        }}
      />
    </section>
  )
}
