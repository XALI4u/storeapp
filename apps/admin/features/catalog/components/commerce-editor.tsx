"use client"

import { PricingEditor } from "@/features/pricing/editor"
import { Alert, AlertDescription } from "@workspace/ui/components/alert"
import { Button } from "@workspace/ui/components/button"
import { retryCommercePublication } from "../commerce-actions"
import { useCommerceEditor } from "../use-commerce-editor"
import { OptionsPanel, VariantsPanel, OffersPanel } from "./commerce-panels"

export function CommerceEditor(props: Parameters<typeof useCommerceEditor>[0]) {
  const model = useCommerceEditor(props)
  const {
    t,
    pending,
    step,
    setStep,
    activeSection,
    refreshFailed,
    refreshLists,
    start,
    permissions,
    result,
    perform,
    pricing,
    setPricing,
  } = model
  return (
    <div className="grid gap-6" aria-busy={pending}>
      <div
        role="group"
        aria-label={t("workflow")}
        className="flex flex-wrap gap-2"
      >
        {(
          [
            "groups",
            "variants",
            ...(permissions.offersRead ? (["offers"] as const) : []),
          ] as const
        ).map((section) => (
          <Button
            key={section}
            ref={step === section ? activeSection : undefined}
            type="button"
            variant={step === section ? "default" : "outline"}
            aria-pressed={step === section}
            disabled={pending}
            onClick={() => setStep(section)}
          >
            {t(section)}
          </Button>
        ))}
      </div>
      {result && (
        <Alert
          variant={
            result.status === "saved" || result.status === "deleted"
              ? "default"
              : "destructive"
          }
          role={
            result.status === "saved" || result.status === "deleted"
              ? "status"
              : "alert"
          }
        >
          <AlertDescription>{t(result.status)}</AlertDescription>
          {result.revalidationPending && (
            <>
              <AlertDescription>{t("revalidationPending")}</AlertDescription>
              <Button
                type="button"
                variant="outline"
                disabled={pending}
                onClick={() => perform(retryCommercePublication)}
              >
                {t("retry")}
              </Button>
            </>
          )}
        </Alert>
      )}
      {refreshFailed && (
        <Alert variant="destructive">
          <AlertDescription>{t("listRefreshFailed")}</AlertDescription>
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            onClick={() => start(refreshLists)}
          >
            {t("refreshList")}
          </Button>
        </Alert>
      )}
      {step === "groups" && <OptionsPanel model={model} />}
      {step === "variants" && <VariantsPanel model={model} />}
      {step === "offers" && pricing && (
        <section
          className="grid gap-3 rounded-xl border p-4"
          aria-label={t("prices")}
        >
          <Button
            type="button"
            variant="outline"
            className="w-fit"
            onClick={() => setPricing(null)}
          >
            {t("closePrices")}
          </Button>
          <PricingEditor
            key={pricing.offer.id}
            initial={pricing.initial}
            offer={pricing.offer}
            canWrite={pricing.canWrite}
            initialMarkets={pricing.initialMarkets}
            scoped
          />
        </section>
      )}
      {step === "offers" && !pricing && permissions.offersRead && (
        <OffersPanel model={model} />
      )}
    </div>
  )
}
