"use client"
import { PricingEditor } from "@/features/pricing/editor"
import { openOfferPricing } from "@/features/pricing/actions"
import { useState, useTransition } from "react"
import { useLocale, useTranslations } from "@workspace/i18n"
import { Button } from "@workspace/ui/components/button"
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
} from "@workspace/ui/components/card"
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@workspace/ui/components/select"
import { TextField } from "@/components/forms/text-field"
import {
  VARIANT_LIMITS,
  VARIANT_STATUSES,
  PHYSICAL_MODES,
  type OptionView,
  type VariantView,
  type OfferView,
  type VariantInput,
  type OfferInput,
  type PhysicalMode,
  type CatalogPage,
} from "@workspace/catalog/variants"
import {
  readSimpleSku,
  saveSimpleSku,
  readCommerce,
  saveCommerce,
  removeCommerce,
  retryCommercePublication,
  type CommerceResult,
} from "../commerce-actions"
type Permissions = {
  pricingRead: boolean
  write: boolean
  publish: boolean
  remove: boolean
  offersRead: boolean
  offersWrite: boolean
  offersPublish: boolean
  offersDelete: boolean
}
export function CommerceEditor({
  itemId,
  productLabels,
  preparation = "ready",
  simpleSku: initialSimpleSku,
  contentLocales,
  permissions,
  groups: initialGroups,
  variants: initialVariants,
  offers: initialOffers,
  initialStep = "groups",
}: {
  itemId: string
  productLabels: Readonly<Record<string, string>>
  preparation?: PhysicalMode
  simpleSku: { sku: string | null; revision: number }
  contentLocales: readonly { value: string; label: string }[]
  permissions: Permissions
  groups: CatalogPage<OptionView>
  variants: CatalogPage<VariantView>
  offers: CatalogPage<OfferView> | null
  initialStep?: "groups" | "variants" | "offers"
}) {
  const t = useTranslations("Commerce"),
    locale = useLocale()
  const [step, setStep] = useState(initialStep)
  const [simpleSku, setSimpleSku] = useState(initialSimpleSku)
  const [groups, setGroups] = useState(initialGroups),
    [values, setValues] = useState<CatalogPage<OptionView>>({
      items: [],
      next: null,
    }),
    [variants, setVariants] = useState(initialVariants),
    [offers, setOffers] = useState(initialOffers)
  const [group, setGroup] = useState<OptionView | null>(null),
    [option, setOption] = useState<OptionView | null>(null),
    [optionKind, setOptionKind] = useState<"group" | "value">("group"),
    [labels, setLabels] = useState<Record<string, string>>({})
  const [variant, setVariant] = useState<VariantView | null>(null),
    [variantInput, setVariantInput] = useState<VariantInput>({
      status: "draft",
      sku: null,
      selections: {},
    })
  const [pricing, setPricing] = useState<Extract<
    Awaited<ReturnType<typeof openOfferPricing>>,
    { ok: true }
  > | null>(null)
  const showPricing = async (id: string) => {
    const response = await openOfferPricing(id)
    if (response.ok) setPricing(response)
    else setResult({ status: "failed" })
  }
  const [offer, setOffer] = useState<OfferView | null>(null),
    [offerInput, setOfferInput] = useState<OfferInput>({
      variantId: null,
      status: "draft",
      mode: preparation,
      labels: productLabels,
    })
  const [result, setResult] = useState<CommerceResult | null>(null),
    [pending, start] = useTransition()
  const load = async (
    kind: "groups" | "values" | "variants" | "offers",
    after: string | null = null,
    groupId: string | null = group?.id ?? null
  ) => {
    const response = await readCommerce(itemId, kind, groupId, after)
    if (!response.ok) {
      setResult({ status: "failed" })
      return
    }
    if (response.kind === "groups") setGroups(response.data)
    if (response.kind === "values") setValues(response.data)
    if (response.kind === "variants") setVariants(response.data)
    if (response.kind === "offers") setOffers(response.data)
  }
  const perform = (
    action: () => Promise<CommerceResult>,
    reset?: "option" | "variant" | "offer"
  ) =>
    start(async () => {
      const response = await action()
      setResult(response)
      if (response.status === "saved" || response.status === "deleted") {
        await load("groups")
        await load("variants")
        if (group) await load("values")
        if (permissions.offersRead) await load("offers")
        if (reset === "option") {
          setOption(null)
          setLabels({})
        }
        if (reset === "variant") {
          setVariant(null)
          setVariantInput({ status: "draft", sku: null, selections: {} })
        }
        if (reset === "offer") {
          if (response.offer && permissions.pricingRead)
            await showPricing(response.offer.id)
          setOffer(null)
          setOfferInput({
            variantId: null,
            status: "draft",
            mode: preparation,
            labels: productLabels,
          })
        }
      }
    })
  const textFields = (
    value: Readonly<Record<string, string>>,
    change: (value: Record<string, string>) => void,
    disabled: boolean,
    prefix: string
  ) =>
    contentLocales.map((contentLocale) => (
      <TextField
        key={contentLocale.value}
        id={`${prefix}-${contentLocale.value}`}
        label={t("translatedName", { language: contentLocale.label })}
        value={value[contentLocale.value] ?? ""}
        maxLength={VARIANT_LIMITS.name}
        disabled={disabled}
        onChange={(event) =>
          change({ ...value, [contentLocale.value]: event.target.value })
        }
      />
    ))
  const cleanLabels = (value: Readonly<Record<string, string>>) =>
    Object.fromEntries(Object.entries(value).filter(([, text]) => text.trim()))
  const stateSelect = (
    value: VariantInput["status"],
    onChange: (status: VariantInput["status"]) => void,
    disabled: boolean,
    id: string
  ) => (
    <div className="grid gap-2">
      <label htmlFor={id}>{t("status")}</label>
      <Select
        value={value}
        disabled={disabled}
        onValueChange={(next) => {
          if (next && VARIANT_STATUSES.includes(next as VariantInput["status"]))
            onChange(next as VariantInput["status"])
        }}
      >
        <SelectTrigger id={id}>
          <SelectValue>{t(value)}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          {VARIANT_STATUSES.map((status) => (
            <SelectItem key={status} value={status}>
              {t(status)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
  const groupName = (value: OptionView) =>
    value.labels[locale] ?? t("untranslated")
  const selectedOfferVariant = variants.items.find(
    (row) => row.id === offerInput.variantId
  )
  const variantName = (row: VariantView, index: number) =>
    row.choiceLabels?.length
      ? row.choiceLabels
          .map(
            ({ group, value }) =>
              `${group[locale] ?? t("untranslated")}: ${value[locale] ?? t("untranslated")}`
          )
          .join(" / ")
      : (row.sku ?? t("variantNumber", { number: index + 1 }))
  return (
    <div className="grid gap-6" aria-busy={pending}>
      <div
        role="group"
        aria-label={t("workflow")}
        className="flex flex-wrap gap-2 rounded-xl border p-3"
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
      <p className="text-sm text-muted-foreground">
        {t(
          step === "groups"
            ? "optionsGuide"
            : step === "variants"
              ? "variantsGuide"
              : "offersGuide"
        )}
      </p>
      {result && (
        <div
          role={
            result.status === "saved" || result.status === "deleted"
              ? "status"
              : "alert"
          }
          className="grid justify-items-start gap-3"
        >
          <p>{t(result.status)}</p>
          {result.revalidationPending && (
            <>
              <p>{t("revalidationPending")}</p>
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
        </div>
      )}
      {step === "groups" && (
        <>
          <Card>
            <CardHeader>
              <CardTitle>{t("groups")}</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid gap-4">
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={pending}
                    onClick={() => {
                      setOptionKind("group")
                      setOption(null)
                      setLabels({})
                    }}
                  >
                    {t("newGroup")}
                  </Button>
                </div>
                {groups.items.length === 0 && <p>{t("emptyGroups")}</p>}
                {groups.items.map((row) => (
                  <div
                    key={row.id}
                    className="flex flex-wrap items-center gap-3"
                  >
                    <span>{groupName(row)}</span>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={pending}
                      onClick={() =>
                        start(async () => {
                          setGroup(row)
                          setValues({ items: [], next: null })
                          await load("values", null, row.id)
                        })
                      }
                    >
                      {t("browseValues")}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={pending || !permissions.write}
                      onClick={() => {
                        setOptionKind("group")
                        setOption(row)
                        setLabels({ ...row.labels })
                      }}
                    >
                      {t("edit")}
                    </Button>
                    {permissions.remove && (
                      <Button
                        type="button"
                        variant="outline"
                        disabled={pending}
                        onClick={() =>
                          perform(() =>
                            removeCommerce(
                              locale,
                              itemId,
                              "option",
                              row.id,
                              row.revision
                            )
                          )
                        }
                      >
                        {t("deleteDraft")}
                      </Button>
                    )}
                  </div>
                ))}
                {groups.next && (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={pending}
                    onClick={() => start(() => load("groups", groups.next))}
                  >
                    {t("next")}
                  </Button>
                )}
                {group && (
                  <div className="grid gap-3 rounded-lg border p-4">
                    <h3 className="font-medium">{groupName(group)}</h3>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={pending}
                      onClick={() => {
                        setOptionKind("value")
                        setOption(null)
                        setLabels({})
                      }}
                    >
                      {t("newValue")}
                    </Button>
                    {values.items.length === 0 && <p>{t("emptyValues")}</p>}
                    {values.items.map((row) => (
                      <div
                        key={row.id}
                        className="flex flex-wrap items-center gap-2"
                      >
                        <span>{groupName(row)}</span>
                        <Button
                          type="button"
                          variant="outline"
                          disabled={pending || !permissions.write}
                          onClick={() => {
                            setOptionKind("value")
                            setOption(row)
                            setLabels({ ...row.labels })
                          }}
                        >
                          {t("edit")}
                        </Button>
                        {permissions.remove && (
                          <Button
                            type="button"
                            variant="outline"
                            disabled={pending}
                            onClick={() =>
                              perform(() =>
                                removeCommerce(
                                  locale,
                                  itemId,
                                  "option",
                                  row.id,
                                  row.revision
                                )
                              )
                            }
                          >
                            {t("deleteDraft")}
                          </Button>
                        )}
                      </div>
                    ))}
                    {values.next && (
                      <Button
                        type="button"
                        variant="outline"
                        disabled={pending}
                        onClick={() => start(() => load("values", values.next))}
                      >
                        {t("next")}
                      </Button>
                    )}
                  </div>
                )}
                <form
                  className="grid gap-4"
                  onSubmit={(event) => {
                    event.preventDefault()
                    perform(
                      () =>
                        saveCommerce(locale, itemId, {
                          kind: "option",
                          groupId:
                            optionKind === "value" ? (group?.id ?? null) : null,
                          id: option?.id ?? null,
                          revision: option?.revision ?? null,
                          labels: cleanLabels(labels),
                        }),
                      "option"
                    )
                  }}
                >
                  <h3 className="font-medium">
                    {t(optionKind === "group" ? "groupForm" : "valueForm")}
                  </h3>
                  {textFields(
                    labels,
                    setLabels,
                    pending || !permissions.write,
                    "option-name"
                  )}
                  <Button
                    type="submit"
                    disabled={
                      pending ||
                      !permissions.write ||
                      (optionKind === "value" && !group)
                    }
                  >
                    {t("save")}
                  </Button>
                </form>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>{t("simpleSku")}</CardTitle>
            </CardHeader>
            <CardContent>
              <form
                className="grid gap-3"
                onSubmit={(event) => {
                  event.preventDefault()
                  start(async () => {
                    const response = await saveSimpleSku(
                      locale,
                      itemId,
                      simpleSku.revision,
                      simpleSku.sku
                    )
                    setResult(response)
                    if (response.status === "saved") {
                      const value = await readSimpleSku(itemId)
                      if (value.ok) setSimpleSku(value.data)
                    }
                  })
                }}
              >
                <TextField
                  id="simple-sku"
                  label={t("sku")}
                  value={simpleSku.sku ?? ""}
                  maxLength={VARIANT_LIMITS.sku}
                  disabled={pending || !permissions.write}
                  onChange={(event) =>
                    setSimpleSku((previous) => ({
                      ...previous,
                      sku: event.target.value || null,
                    }))
                  }
                />
                <Button type="submit" disabled={pending || !permissions.write}>
                  {t("save")}
                </Button>
              </form>
            </CardContent>
          </Card>
        </>
      )}
      {step === "variants" && (
        <Card>
          <CardHeader>
            <CardTitle>{t("variants")}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid gap-4">
              {variants.items.length === 0 && <p>{t("emptyVariants")}</p>}
              {variants.items.map((row, index) => (
                <div key={row.id} className="flex flex-wrap items-center gap-3">
                  <span>
                    {variantName(row, index)} · {t(row.status)}
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={pending}
                    onClick={() => {
                      setVariant(row)
                      setVariantInput({
                        status: row.status,
                        sku: row.sku,
                        selections: row.selections,
                      })
                    }}
                  >
                    {t("edit")}
                  </Button>
                  {permissions.offersRead && permissions.offersWrite && (
                    <Button
                      type="button"
                      variant="outline"
                      disabled={pending}
                      onClick={() => {
                        setOffer(null)
                        setOfferInput({
                          variantId: row.id,
                          status: "draft",
                          mode: preparation,
                          labels: productLabels,
                        })
                        setStep("offers")
                      }}
                    >
                      {t("newOffer")}
                    </Button>
                  )}
                  {permissions.remove && (
                    <Button
                      type="button"
                      variant="outline"
                      disabled={pending || row.published}
                      onClick={() =>
                        perform(() =>
                          removeCommerce(
                            locale,
                            itemId,
                            "variant",
                            row.id,
                            row.revision
                          )
                        )
                      }
                    >
                      {t("deleteDraft")}
                    </Button>
                  )}
                </div>
              ))}
              {variants.next && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={pending}
                  onClick={() => start(() => load("variants", variants.next))}
                >
                  {t("next")}
                </Button>
              )}
              <Button
                type="button"
                variant="outline"
                disabled={pending}
                onClick={() => {
                  setVariant(null)
                  setVariantInput({
                    status: "draft",
                    sku: null,
                    selections: {},
                  })
                }}
              >
                {t("newVariant")}
              </Button>
              <p>
                {t("selectionCount", {
                  count: Object.keys(variantInput.selections).length,
                })}
              </p>
              <p className="text-sm text-muted-foreground">
                {t("variantHelp")}
              </p>
              <form
                className="grid gap-4"
                onSubmit={(event) => {
                  event.preventDefault()
                  perform(
                    () =>
                      saveCommerce(locale, itemId, {
                        kind: "variant",
                        id: variant?.id ?? null,
                        revision: variant?.revision ?? null,
                        input: variantInput,
                      }),
                    "variant"
                  )
                }}
              >
                <fieldset
                  className="grid gap-3 rounded-lg border p-4"
                  disabled={pending || variant?.published || !permissions.write}
                >
                  <legend className="px-1 font-medium">
                    {t("variantChoices")}
                  </legend>
                  <div className="flex flex-wrap gap-2">
                    {groups.items.map((row) => (
                      <Button
                        key={row.id}
                        type="button"
                        variant={group?.id === row.id ? "default" : "outline"}
                        aria-pressed={group?.id === row.id}
                        onClick={() =>
                          start(async () => {
                            setGroup(row)
                            setValues({ items: [], next: null })
                            await load("values", null, row.id)
                          })
                        }
                      >
                        {groupName(row)}
                        {variantInput.selections[row.id] ? " ✓" : ""}
                      </Button>
                    ))}
                    {groups.next && (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => start(() => load("groups", groups.next))}
                      >
                        {t("next")}
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => start(() => load("groups"))}
                    >
                      {t("firstGroups")}
                    </Button>
                  </div>
                  {group && (
                    <div className="grid gap-2">
                      <span>{groupName(group)}</span>
                      <div className="flex flex-wrap gap-2">
                        {values.items.map((row) => (
                          <Button
                            key={row.id}
                            type="button"
                            variant={
                              variantInput.selections[group.id] === row.id
                                ? "default"
                                : "outline"
                            }
                            aria-pressed={
                              variantInput.selections[group.id] === row.id
                            }
                            onClick={() =>
                              setVariantInput((previous) => ({
                                ...previous,
                                selections: {
                                  ...previous.selections,
                                  [group.id]: row.id,
                                },
                              }))
                            }
                          >
                            {groupName(row)}
                          </Button>
                        ))}
                        {values.next && (
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() =>
                              start(() => load("values", values.next))
                            }
                          >
                            {t("next")}
                          </Button>
                        )}
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => start(() => load("values"))}
                        >
                          {t("firstValues")}
                        </Button>
                      </div>
                    </div>
                  )}
                </fieldset>
                <TextField
                  id="variant-sku"
                  label={t("sku")}
                  value={variantInput.sku ?? ""}
                  maxLength={VARIANT_LIMITS.sku}
                  disabled={pending || !permissions.write}
                  onChange={(event) =>
                    setVariantInput((previous) => ({
                      ...previous,
                      sku: event.target.value || null,
                    }))
                  }
                />
                {stateSelect(
                  variantInput.status,
                  (status) =>
                    setVariantInput((previous) => ({ ...previous, status })),
                  pending || !permissions.publish,
                  "variant-status"
                )}
                <Button
                  type="submit"
                  disabled={
                    pending ||
                    !permissions.write ||
                    (variant?.status !== undefined &&
                      variant.status !== "draft" &&
                      !permissions.publish)
                  }
                >
                  {t("saveVariant")}
                </Button>
              </form>
            </div>
          </CardContent>
        </Card>
      )}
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
        <Card>
          <CardHeader>
            <CardTitle>{t("offers")}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid gap-4">
              {offers?.items.length === 0 && <p>{t("emptyOffers")}</p>}
              {offers?.items.map((row) => (
                <div key={row.id} className="flex flex-wrap items-center gap-3">
                  <span>
                    {row.labels[locale] ?? t("untranslated")} · {t(row.status)}{" "}
                    · {t(row.mode)}
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={pending}
                    onClick={() => {
                      setOffer(row)
                      setOfferInput({
                        variantId: row.variantId,
                        status: row.status,
                        mode: row.mode,
                        labels: row.labels,
                      })
                    }}
                  >
                    {t("edit")}
                  </Button>
                  {permissions.pricingRead && (
                    <Button
                      type="button"
                      variant="outline"
                      disabled={pending}
                      onClick={() => start(() => showPricing(row.id))}
                    >
                      {t("prices")}
                    </Button>
                  )}
                  {permissions.offersDelete && (
                    <Button
                      type="button"
                      variant="outline"
                      disabled={pending || row.published}
                      onClick={() =>
                        perform(() =>
                          removeCommerce(
                            locale,
                            itemId,
                            "offer",
                            row.id,
                            row.revision
                          )
                        )
                      }
                    >
                      {t("deleteDraft")}
                    </Button>
                  )}
                </div>
              ))}
              {offers?.next && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={pending}
                  onClick={() => start(() => load("offers", offers.next))}
                >
                  {t("next")}
                </Button>
              )}
              <Button
                type="button"
                variant="outline"
                disabled={pending}
                onClick={() => {
                  setOffer(null)
                  setOfferInput({
                    variantId: null,
                    status: "draft",
                    mode: preparation,
                    labels: productLabels,
                  })
                }}
              >
                {t("newOffer")}
              </Button>
              <div className="grid gap-2">
                <label htmlFor="offer-subject">{t("offerSubject")}</label>
                <Select
                  value={offerInput.variantId ?? ""}
                  disabled={
                    pending || offer?.published || !permissions.offersWrite
                  }
                  onValueChange={(value) => {
                    if (value !== null)
                      setOfferInput((previous) => ({
                        ...previous,
                        variantId: value || null,
                      }))
                  }}
                >
                  <SelectTrigger id="offer-subject">
                    <SelectValue>
                      {offerInput.variantId
                        ? selectedOfferVariant
                          ? variantName(
                              selectedOfferVariant,
                              variants.items.indexOf(selectedOfferVariant)
                            )
                          : t("variantSubject")
                        : t("simpleSubject")}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="">{t("simpleSubject")}</SelectItem>
                    {variants.items.map((row, index) => (
                      <SelectItem key={row.id} value={row.id}>
                        {variantName(row, index)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <form
                className="grid gap-4"
                onSubmit={(event) => {
                  event.preventDefault()
                  perform(
                    () =>
                      saveCommerce(locale, itemId, {
                        kind: "offer",
                        id: offer?.id ?? null,
                        revision: offer?.revision ?? null,
                        input: {
                          ...offerInput,
                          labels: cleanLabels(offerInput.labels),
                        },
                      }),
                    "offer"
                  )
                }}
              >
                <label htmlFor="offer-mode">{t("mode")}</label>
                <Select
                  value={offerInput.mode}
                  disabled={
                    pending || offer?.published || !permissions.offersWrite
                  }
                  onValueChange={(value) => {
                    if (
                      value &&
                      PHYSICAL_MODES.includes(value as OfferInput["mode"])
                    )
                      setOfferInput((previous) => ({
                        ...previous,
                        mode: value as OfferInput["mode"],
                      }))
                  }}
                >
                  <SelectTrigger id="offer-mode">
                    <SelectValue>{t(offerInput.mode)}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {PHYSICAL_MODES.map((mode) => (
                      <SelectItem key={mode} value={mode}>
                        {t(mode)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <details
                  open={
                    Object.keys(offerInput.labels).length === 0
                      ? true
                      : undefined
                  }
                >
                  <summary className="cursor-pointer text-sm font-medium">
                    {t("offerNaming")}
                  </summary>
                  <div className="mt-3 grid gap-3">
                    {textFields(
                      offerInput.labels,
                      (labels) =>
                        setOfferInput((previous) => ({ ...previous, labels })),
                      pending || !permissions.offersWrite,
                      "offer-name"
                    )}
                  </div>
                </details>
                {stateSelect(
                  offerInput.status,
                  (status) =>
                    setOfferInput((previous) => ({ ...previous, status })),
                  pending || !permissions.offersPublish,
                  "offer-status"
                )}
                <Button
                  type="submit"
                  disabled={
                    pending ||
                    !permissions.offersWrite ||
                    (offer?.status !== undefined &&
                      offer.status !== "draft" &&
                      !permissions.offersPublish)
                  }
                >
                  {t("saveOffer")}
                </Button>
              </form>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
