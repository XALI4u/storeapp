"use client"
import { useState, useTransition } from "react"
import { useTranslations } from "@workspace/i18n"
import { Button } from "@workspace/ui/components/button"
import { retryCategoryRevalidation } from "../actions"
import { useRouter } from "@/i18n/navigation"
export function PublicationStatus({ canRetry }: { canRetry: boolean }) {
  const t = useTranslations("Categories"),
    router = useRouter()
  const [pending, startTransition] = useTransition(),
    [failed, setFailed] = useState(false)
  return (
    <div
      className="border-warning-border bg-warning text-warning-foreground grid justify-items-start gap-3 rounded-xl border p-4"
      role="status"
    >
      <p>{t(failed ? "revalidationFailed" : "revalidationPending")}</p>
      {canRetry && (
        <Button
          type="button"
          variant="outline"
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              const result = await retryCategoryRevalidation()
              setFailed(result.status !== "saved")
              router.refresh()
            })
          }
        >
          {t(pending ? "saving" : "retryPublication")}
        </Button>
      )}
    </div>
  )
}
