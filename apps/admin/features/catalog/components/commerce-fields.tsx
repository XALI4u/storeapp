import { useState, useTransition } from "react"
import { readCommerce } from "../commerce-actions"
import { Button } from "@workspace/ui/components/button"
import { Label } from "@workspace/ui/components/label"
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
  OFFER_MODES,
  type OptionView,
  type CatalogPage,
  type VariantInput,
  type OfferInput,
} from "@workspace/commerce/catalog/variants"
import type { useCommerceEditor } from "../use-commerce-editor"

export type CommerceModel = ReturnType<typeof useCommerceEditor>

export function commerceFields({
  contentLocales,
  t,
}: Pick<CommerceModel, "contentLocales" | "t">) {
  const textFields = (
    value: Readonly<Record<string, string>>,
    change: (value: Record<string, string>) => void,
    disabled: boolean,
    prefix: string,
    placeholder?: string
  ) =>
    contentLocales.map((contentLocale) => (
      <TextField
        key={contentLocale.value}
        id={`${prefix}-${contentLocale.value}`}
        label={t("translatedName", { language: contentLocale.label })}
        value={value[contentLocale.value] ?? ""}
        placeholder={placeholder}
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
      <Label htmlFor={id}>{t("status")}</Label>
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
  return { textFields, cleanLabels, stateSelect }
}

function GroupValueSelect({
  model,
  group,
}: {
  model: CommerceModel
  group: OptionView
}) {
  const {
    t,
    itemId,
    locale,
    groupName,
    variant,
    variantInput,
    setVariantInput,
  } = model
  const [values, setValues] = useState<CatalogPage<OptionView> | null>(null)
  const [failed, setFailed] = useState(false)
  const [loading, start] = useTransition()
  const selected = variantInput.selections[group.id]
  const value = values?.items.find((row) => row.id === selected)
  const original = variant?.choiceLabels?.find(
    (choice) => choice.groupId === group.id
  )
  const load = (after: string | null) =>
    start(async () => {
      const result = await readCommerce(itemId, "values", group.id, after)
      if (!result.ok || result.kind !== "values") {
        setFailed(true)
        return
      }
      setFailed(false)
      setValues((previous) => ({
        items: after
          ? [...(previous?.items ?? []), ...result.data.items]
          : result.data.items,
        next: result.data.next,
      }))
    })
  return (
    <div className="grid gap-2">
      <Label htmlFor={group.id}>{groupName(group)}</Label>
      <Select
        value={selected ?? null}
        onOpenChange={(open) => {
          if (open && !values && !loading) load(null)
        }}
        onValueChange={(id) => {
          if (id)
            setVariantInput((previous) => ({
              ...previous,
              selections: { ...previous.selections, [group.id]: id },
            }))
        }}
      >
        <SelectTrigger id={group.id} className="w-full">
          <SelectValue>
            {value
              ? groupName(value)
              : (original?.value[locale] ?? t("selectValue"))}
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          {values?.items.map((row) => (
            <SelectItem key={row.id} value={row.id}>
              {groupName(row)}
            </SelectItem>
          ))}
          {!values?.items.length && (
            <p className="px-3 py-2 text-sm" role="status">
              {t(loading ? "loadingValues" : failed ? "failed" : "emptyValues")}
            </p>
          )}
        </SelectContent>
      </Select>
      {(values?.next || failed) && (
        <Button
          type="button"
          variant="ghost"
          disabled={loading}
          onClick={() => load(values?.next ?? null)}
        >
          {t(failed ? "refreshList" : "moreValues")}
        </Button>
      )}
    </div>
  )
}

export function VariantFields({ model }: { model: CommerceModel }) {
  const {
    t,
    groups,
    variant,
    variantInput,
    setVariantInput,
    permissions,
    pending,
    start,
    load,
    contentLocales,
  } = model
  const { stateSelect } = commerceFields({ contentLocales, t })
  return (
    <>
      {variant?.published ? (
        <p className="text-sm font-medium">{model.variantName(variant, 0)}</p>
      ) : (
        <fieldset
          className="grid gap-4"
          disabled={pending || !permissions.write}
        >
          {!groups.items.length && <p>{t("needOptions")}</p>}
          {groups.items.map((group) => (
            <GroupValueSelect key={group.id} group={group} model={model} />
          ))}
          {groups.next && (
            <Button
              type="button"
              variant="outline"
              onClick={() => start(() => load("groups", groups.next))}
            >
              {t("moreGroups")}
            </Button>
          )}
        </fieldset>
      )}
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
        (status) => setVariantInput((previous) => ({ ...previous, status })),
        pending || !permissions.publish,
        "variant-status"
      )}
    </>
  )
}

export function OfferFields({ model }: { model: CommerceModel }) {
  const {
    t,
    variants,
    offer,
    offerInput,
    setOfferInput,
    permissions,
    pending,
    variantName,
    selectedOfferVariant,
    contentLocales,
  } = model
  const { textFields, stateSelect } = commerceFields({ contentLocales, t })
  return (
    <>
      <div className="grid gap-2">
        <Label htmlFor="offer-subject">{t("offerSubject")}</Label>
        <Select
          value={offerInput.variantId ?? ""}
          disabled={pending || offer?.published || !permissions.offersWrite}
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
      {!model.fixedMode && (
        <>
          <Label htmlFor="offer-mode">{t("mode")}</Label>
          <Select
            value={offerInput.mode}
            disabled={pending || offer?.published || !permissions.offersWrite}
            onValueChange={(value) => {
              if (value && OFFER_MODES.includes(value as OfferInput["mode"]))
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
              {OFFER_MODES.map((mode) => (
                <SelectItem key={mode} value={mode}>
                  {t(mode)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </>
      )}
      <fieldset className="grid gap-3">
        <legend className="mb-2 text-sm font-medium">{t("offerNaming")}</legend>
        {textFields(
          offerInput.labels,
          (labels) => setOfferInput((previous) => ({ ...previous, labels })),
          pending || !permissions.offersWrite,
          "offer-name"
        )}
      </fieldset>
      {stateSelect(
        offerInput.status,
        (status) => setOfferInput((previous) => ({ ...previous, status })),
        pending || !permissions.offersPublish,
        "offer-status"
      )}
    </>
  )
}
