import { getTranslations } from "@workspace/i18n/server"

export async function mediaLabels() {
  const t = await getTranslations("Media")
  return {
    title: t("title"),
    description: t("description"),
    upload: t("upload"),
    file: t("file"),
    uploading: t("uploading"),
    empty: t("empty"),
    more: t("more"),
    retry: t("retry"),
    choose: t("choose"),
    close: t("close"),
    remove: t("remove"),
    confirm: t("confirm"),
    cancel: t("cancel"),
    inUse: t("inUse"),
    failed: t("failed"),
    invalid: t("invalid"),
    tooLarge: t("tooLarge"),
    conflict: t("conflict"),
    incompatible: t("incompatible"),
  }
}

export type MediaLabels = Awaited<ReturnType<typeof mediaLabels>>
