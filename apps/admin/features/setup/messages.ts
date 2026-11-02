import "server-only"
import { getTranslations } from "@workspace/i18n/server"
import type { SetupLabels, PasswordPolicy } from "./contracts"

export async function getSetupLabels(
  passwordPolicy: PasswordPolicy
): Promise<SetupLabels> {
  const t = await getTranslations("Setup")
  return {
    title: t("title"),
    description: t("description"),
    begin: t("begin"),
    pending: t("pending"),
    complete: t("complete"),
    name: t("name"),
    email: t("email"),
    password: t("password"),
    passwordHint: t("passwordHint", {
      min: passwordPolicy.minLength,
      max: passwordPolicy.maxLength,
    }),
    storeName: t("storeName"),
    defaultLocale: t("defaultLocale"),
    timeZone: t("timeZone"),
    timeZoneHint: t("timeZoneHint"),
    selectLocale: t("selectLocale"),
    linkRequired: t("linkRequired"),
    closed: t("closed"),
    done: t("done"),
    presentationPending: t("presentationPending"),
    login: t("login"),
    errors: {
      CLOSED: t("errors.CLOSED"),
      INVALID: t("errors.INVALID"),
      ACTIVE_LINK: t("errors.ACTIVE_LINK"),
      RATE_LIMITED: t("errors.RATE_LIMITED"),
      INVALID_DATA: t("errors.INVALID_DATA"),
      INVALID_LOCALE: t("errors.INVALID_LOCALE"),
      INVALID_TIME_ZONE: t("errors.INVALID_TIME_ZONE"),
      INVALID_EMAIL: t("errors.INVALID_EMAIL"),
      PASSWORD_TOO_SHORT: t("errors.PASSWORD_TOO_SHORT", {
        min: passwordPolicy.minLength,
      }),
      PASSWORD_TOO_LONG: t("errors.PASSWORD_TOO_LONG", {
        max: passwordPolicy.maxLength,
      }),
      USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: t(
        "errors.USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL"
      ),
      UNAVAILABLE: t("errors.UNAVAILABLE"),
    },
  }
}
