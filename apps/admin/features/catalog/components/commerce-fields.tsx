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
  PHYSICAL_MODES,
  type VariantInput,
  type OfferInput,
} from "@workspace/catalog/variants"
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

export function VariantFields({ model }: { model: CommerceModel }) {
  const {
    t,
    groups,
    values,
    group,
    setGroup,
    setValues,
    variant,
    variantInput,
    setVariantInput,
    permissions,
    pending,
    start,
    load,
    groupName,
    contentLocales,
  } = model
  const { stateSelect } = commerceFields({ contentLocales, t })
  return (
    <>
      <p>
        {t("selectionCount", {
          count: Object.keys(variantInput.selections).length,
        })}
      </p>
      <p className="text-sm text-muted-foreground">{t("variantHelp")}</p>
      <fieldset
        className="grid gap-3 rounded-lg border p-4"
        disabled={pending || variant?.published || !permissions.write}
      >
        <legend className="px-1 font-medium">{t("variantChoices")}</legend>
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
                  aria-pressed={variantInput.selections[group.id] === row.id}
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
                  onClick={() => start(() => load("values", values.next))}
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
      <Label htmlFor="offer-mode">{t("mode")}</Label>
      <Select
        value={offerInput.mode}
        disabled={pending || offer?.published || !permissions.offersWrite}
        onValueChange={(value) => {
          if (value && PHYSICAL_MODES.includes(value as OfferInput["mode"]))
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
