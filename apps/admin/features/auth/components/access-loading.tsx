import { useTranslations } from "@workspace/i18n"

export function AccessLoading() {
  const t = useTranslations("Auth")
  return (
    <main
      className="flex min-h-svh items-center justify-center bg-background p-6"
      data-slot="access-loading"
      aria-busy="true"
    >
      <div role="status" aria-label={t("checkingAccess")}>
        <span
          aria-hidden="true"
          data-slot="access-spinner"
          className="block size-6 animate-spin rounded-full border-2 border-muted border-t-primary motion-reduce:animate-none"
        />
      </div>
    </main>
  )
}
