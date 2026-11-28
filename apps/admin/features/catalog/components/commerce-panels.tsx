import { useId, useState, type ReactNode } from "react"
import { AdminDrawer } from "@/components/admin-drawer"
import { Alert, AlertDescription } from "@workspace/ui/components/alert"
import { Badge } from "@workspace/ui/components/badge"
import { Empty, EmptyHeader, EmptyTitle } from "@workspace/ui/components/empty"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@workspace/ui/components/alert-dialog"
import { HugeiconsIcon } from "@hugeicons/react"
import type { CommerceResult } from "../commerce-actions"
import { storeBlueprint, storeProductGroup } from "../library-actions"
import { Button } from "@workspace/ui/components/button"
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  CardAction,
} from "@workspace/ui/components/card"
import { TextField } from "@/components/forms/text-field"
import { IconButton } from "@/components/icon-action"
import {
  PencilEdit01Icon,
  Delete02Icon,
  Bookmark01Icon,
  ArrowDown01Icon,
  Add01Icon,
  Tag01Icon,
} from "@hugeicons/core-free-icons"
import { VARIANT_LIMITS } from "@workspace/commerce/catalog/variants"
import {
  readSimpleSku,
  saveSimpleSku,
  saveCommerce,
  removeCommerce,
} from "../commerce-actions"
import {
  commerceFields,
  OfferFields,
  VariantFields,
  type CommerceModel,
} from "./commerce-fields"

function SaveLibraryButton({
  model,
  save,
}: {
  model: CommerceModel
  save: () => Promise<{ ok: boolean }>
}) {
  const [status, setStatus] = useState<"saved" | "failed" | null>(null)
  return (
    <div>
      <IconButton
        icon={Bookmark01Icon}
        label={model.t("saveLibrary")}
        disabled={model.pending}
        onClick={() =>
          model.start(async () => {
            setStatus((await save()).ok ? "saved" : "failed")
          })
        }
      />
      {status && <p role="status">{model.t(status)}</p>}
    </div>
  )
}

function CommerceDrawer({
  model,
  kind,
  title,
  saveLabel,
  disabled,
  onSave,
  children,
}: {
  model: CommerceModel
  kind: NonNullable<CommerceModel["editor"]>
  title: string
  saveLabel: string
  disabled?: boolean
  onSave: () => Promise<CommerceResult>
  children: ReactNode
}) {
  const formId = useId()
  const {
    t,
    editor,
    setEditor,
    opener,
    activeSection,
    formError,
    pending,
    perform,
  } = model
  return (
    <AdminDrawer
      open={editor === kind}
      onOpenChange={(open, details) => {
        if (pending) details.cancel()
        else if (!open) setEditor(null)
      }}
      title={title}
      closeLabel={t("close")}
      busy={pending}
      finalFocus={() =>
        opener.current?.isConnected
          ? opener.current
          : (activeSection.current ?? true)
      }
      footer={
        <>
          {formError && (
            <Alert variant="destructive">
              <AlertDescription>{t(formError)}</AlertDescription>
            </Alert>
          )}
          <Button type="submit" form={formId} disabled={pending || disabled}>
            {pending ? t("saving") : saveLabel}
          </Button>
        </>
      }
    >
      <form
        id={formId}
        className="grid gap-4"
        aria-busy={pending}
        onSubmit={(event) => {
          event.preventDefault()
          event.stopPropagation()
          if (!pending && !disabled) perform(onSave, kind)
        }}
      >
        {children}
      </form>
    </AdminDrawer>
  )
}

function CommerceEmpty({ title }: { title: string }) {
  return (
    <Empty>
      <EmptyHeader>
        <EmptyTitle>{title}</EmptyTitle>
      </EmptyHeader>
    </Empty>
  )
}

function DeleteDraft({
  model,
  name,
  remove,
}: {
  model: CommerceModel
  name: string
  remove: () => Promise<CommerceResult>
}) {
  const { t, pending, perform } = model
  const [open, setOpen] = useState(false)
  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger
        render={
          <Button
            type="button"
            size="icon-lg"
            variant="ghost"
            disabled={pending}
            aria-label={t("deleteDraft")}
            title={t("deleteDraft")}
          />
        }
      >
        <HugeiconsIcon icon={Delete02Icon} aria-hidden="true" />
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("deleteDraft")}</AlertDialogTitle>
          <AlertDialogDescription>
            {t("confirmDraft", { name })}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel type="button">{t("cancel")}</AlertDialogCancel>
          <AlertDialogAction
            type="button"
            variant="destructive"
            onClick={() => {
              setOpen(false)
              perform(remove)
            }}
          >
            {t("confirmDelete")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

export function OptionsPanel({ model }: { model: CommerceModel }) {
  const {
    t,
    openEditor,
    locale,
    itemId,
    permissions,
    simpleSku,
    setSimpleSku,
    groups,
    values,
    setValues,
    group,
    setGroup,
    option,
    setOption,
    optionKind,
    setOptionKind,
    labels,
    setLabels,
    pending,
    start,
    load,
    groupName,
    contentLocales,
  } = model
  const [skuDraft, setSkuDraft] = useState("")
  const { textFields, cleanLabels } = commerceFields({ contentLocales, t })
  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle className="sr-only">{t("groups")}</CardTitle>
          {permissions.write && (
            <CardAction>
              <Button
                type="button"
                variant="outline"
                disabled={pending || !permissions.write}
                onClick={(event) => {
                  openEditor("option", event.currentTarget)
                  setOptionKind("group")
                  setOption(null)
                  setLabels({})
                }}
              >
                {t("newGroup")}
              </Button>
            </CardAction>
          )}
        </CardHeader>
        <CardContent>
          <div className="grid gap-4">
            {groups.items.length === 0 && (
              <CommerceEmpty title={t("emptyGroups")} />
            )}
            {groups.items.map((row) => (
              <div
                key={row.id}
                className="flex flex-wrap items-center gap-2 border-b py-2"
              >
                <Button
                  type="button"
                  variant="ghost"
                  className="h-auto min-w-0 flex-1 justify-start text-start whitespace-normal"
                  aria-expanded={group?.id === row.id}
                  disabled={pending}
                  onClick={() =>
                    start(async () => {
                      if (group?.id === row.id) {
                        setGroup(null)
                        return
                      }
                      setGroup(row)
                      setValues({ items: [], next: null })
                      await load("values", null, row.id)
                    })
                  }
                >
                  <HugeiconsIcon
                    icon={ArrowDown01Icon}
                    className={group?.id === row.id ? "rotate-180" : undefined}
                    aria-hidden="true"
                  />
                  {groupName(row)}
                </Button>
                {permissions.write && (
                  <SaveLibraryButton
                    model={model}
                    save={() => storeProductGroup(itemId, row)}
                  />
                )}
                <IconButton
                  icon={PencilEdit01Icon}
                  label={t("edit")}
                  disabled={pending || !permissions.write}
                  onClick={(event) => {
                    openEditor("option", event.currentTarget)
                    setOptionKind("group")
                    setOption(row)
                    setLabels({ ...row.labels })
                  }}
                />
                {permissions.remove && (
                  <DeleteDraft
                    model={model}
                    name={groupName(row)}
                    remove={() =>
                      removeCommerce(
                        locale,
                        itemId,
                        "option",
                        row.id,
                        row.revision
                      )
                    }
                  />
                )}
                {group?.id === row.id && (
                  <div className="grid w-full gap-2 border-s ps-3">
                    <Button
                      type="button"
                      variant="outline"
                      disabled={pending || !permissions.write}
                      onClick={(event) => {
                        openEditor("option", event.currentTarget)
                        setOptionKind("value")
                        setOption(null)
                        setLabels({})
                      }}
                    >
                      {t("newValue")}
                    </Button>
                    {values.items.length === 0 && (
                      <CommerceEmpty title={t("emptyValues")} />
                    )}
                    {values.items.map((row) => (
                      <div
                        key={row.id}
                        className="flex flex-wrap items-center gap-2 border-b py-2"
                      >
                        <span className="min-w-0 flex-1 font-medium break-words">
                          {groupName(row)}
                        </span>
                        <IconButton
                          icon={PencilEdit01Icon}
                          label={t("edit")}
                          disabled={pending || !permissions.write}
                          onClick={(event) => {
                            openEditor("option", event.currentTarget)
                            setOptionKind("value")
                            setOption(row)
                            setLabels({ ...row.labels })
                          }}
                        />
                        {permissions.remove && (
                          <DeleteDraft
                            model={model}
                            name={groupName(row)}
                            remove={() =>
                              removeCommerce(
                                locale,
                                itemId,
                                "option",
                                row.id,
                                row.revision
                              )
                            }
                          />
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
            <CommerceDrawer
              model={model}
              kind="option"
              title={t(
                optionKind === "group"
                  ? option
                    ? "groupForm"
                    : "newGroup"
                  : option
                    ? "valueForm"
                    : "newValue"
              )}
              saveLabel={t("save")}
              disabled={
                !permissions.write || (optionKind === "value" && !group)
              }
              onSave={() =>
                saveCommerce(locale, itemId, {
                  kind: "option",
                  groupId: optionKind === "value" ? (group?.id ?? null) : null,
                  id: option?.id ?? null,
                  revision: option?.revision ?? null,
                  labels: cleanLabels(labels),
                })
              }
            >
              {optionKind === "value" && group && (
                <p className="text-muted-foreground">{groupName(group)}</p>
              )}
              {textFields(
                labels,
                setLabels,
                pending || !permissions.write,
                "option-name",
                t(optionKind === "group" ? "groupExample" : "valueExample")
              )}
            </CommerceDrawer>
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>{t("simpleSku")}</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex items-center justify-between gap-2">
            <bdi>{simpleSku.sku ?? t("noSku")}</bdi>
            {permissions.write && (
              <IconButton
                icon={PencilEdit01Icon}
                label={t("edit")}
                disabled={pending}
                onClick={(event) => {
                  setSkuDraft(simpleSku.sku ?? "")
                  openEditor("sku", event.currentTarget)
                }}
              />
            )}
          </div>
          <CommerceDrawer
            model={model}
            kind="sku"
            title={t("simpleSku")}
            saveLabel={t("saveSku")}
            disabled={!permissions.write}
            onSave={async () => {
              const response = await saveSimpleSku(
                locale,
                itemId,
                simpleSku.revision,
                skuDraft || null
              )
              if (response.status === "saved") {
                const value = await readSimpleSku(itemId)
                if (value.ok) setSimpleSku(value.data)
              }
              return response
            }}
          >
            <TextField
              id="simple-sku"
              label={t("sku")}
              value={skuDraft}
              maxLength={VARIANT_LIMITS.sku}
              disabled={pending || !permissions.write}
              onChange={(event) => setSkuDraft(event.target.value)}
            />
          </CommerceDrawer>
        </CardContent>
      </Card>
    </>
  )
}

export function VariantsPanel({ model }: { model: CommerceModel }) {
  const {
    t,
    openEditor,
    locale,
    itemId,
    permissions,
    preparation,
    productLabels,
    setStep,
    variants,
    variant,
    setVariant,
    variantInput,
    setVariantInput,
    setOffer,
    setOfferInput,
    pending,
    start,
    load,
    variantName,
  } = model
  return (
    <Card>
      <CardHeader>
        <CardTitle className="sr-only">{t("variants")}</CardTitle>
        {permissions.write && (
          <CardAction>
            <Button
              type="button"
              variant="outline"
              disabled={pending || !permissions.write}
              onClick={(event) => {
                openEditor("variant", event.currentTarget)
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
          </CardAction>
        )}
      </CardHeader>
      <CardContent>
        <div className="grid gap-4">
          {variants.items.length === 0 && (
            <CommerceEmpty title={t("emptyVariants")} />
          )}
          {variants.items.map((row, index) => (
            <div
              key={row.id}
              className="flex flex-wrap items-center gap-2 border-b py-2"
            >
              <div className="min-w-0 flex-1 break-words">
                <p className="font-medium">{variantName(row, index)}</p>
                {row.sku && row.choiceLabels?.length ? (
                  <bdi className="text-sm text-muted-foreground">{row.sku}</bdi>
                ) : null}
              </div>
              {permissions.write && !!row.choiceLabels?.length && (
                <SaveLibraryButton
                  model={model}
                  save={() =>
                    storeBlueprint({
                      groups: row.choiceLabels!.map((choice) => ({
                        labels: choice.group,
                        values: [choice.value],
                        selected: 0,
                      })),
                    })
                  }
                />
              )}
              <Badge variant="secondary">{t(row.status)}</Badge>
              <IconButton
                icon={PencilEdit01Icon}
                label={t("edit")}
                disabled={pending || !permissions.write}
                onClick={(event) => {
                  openEditor("variant", event.currentTarget)
                  setVariant(row)
                  setVariantInput({
                    status: row.status,
                    sku: row.sku,
                    selections: row.selections,
                  })
                }}
              />
              {permissions.offersRead && permissions.offersWrite && (
                <IconButton
                  icon={Add01Icon}
                  label={t("newOffer")}
                  disabled={pending || !permissions.offersWrite}
                  onClick={(event) => {
                    openEditor("offer", event.currentTarget)
                    setOffer(null)
                    setOfferInput({
                      variantId: row.id,
                      status: "draft",
                      mode: preparation,
                      labels: productLabels,
                    })
                    setStep("offers")
                  }}
                />
              )}
              {permissions.remove && !row.published && (
                <DeleteDraft
                  model={model}
                  name={variantName(row, index)}
                  remove={() =>
                    removeCommerce(
                      locale,
                      itemId,
                      "variant",
                      row.id,
                      row.revision
                    )
                  }
                />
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

          <CommerceDrawer
            model={model}
            kind="variant"
            title={variant ? t("editVariant") : t("newVariant")}
            saveLabel={t("saveVariant")}
            disabled={
              !permissions.write ||
              (Boolean(variant && variant.status !== "draft") &&
                !permissions.publish)
            }
            onSave={() =>
              saveCommerce(locale, itemId, {
                kind: "variant",
                id: variant?.id ?? null,
                revision: variant?.revision ?? null,
                input: variantInput,
              })
            }
          >
            <VariantFields model={model} />
          </CommerceDrawer>
        </div>
      </CardContent>
    </Card>
  )
}

export function OffersPanel({ model }: { model: CommerceModel }) {
  const {
    t,
    openEditor,
    locale,
    itemId,
    permissions,
    preparation,
    productLabels,
    offers,
    showPricing,
    offer,
    setOffer,
    offerInput,
    setOfferInput,
    pending,
    start,
    load,
    contentLocales,
  } = model
  const { cleanLabels } = commerceFields({
    contentLocales,
    t,
  })
  return (
    <Card>
      <CardHeader>
        <CardTitle className="sr-only">{t("offers")}</CardTitle>
        {permissions.offersWrite && (
          <CardAction>
            <Button
              type="button"
              variant="outline"
              disabled={pending || !permissions.offersWrite}
              onClick={(event) => {
                openEditor("offer", event.currentTarget)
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
          </CardAction>
        )}
      </CardHeader>
      <CardContent>
        <div className="grid gap-4">
          {offers?.items.length === 0 && (
            <CommerceEmpty title={t("emptyOffers")} />
          )}
          {offers?.items.map((row) => (
            <div
              key={row.id}
              className="flex flex-wrap items-center gap-2 border-b py-2"
            >
              <div className="min-w-0 flex-1 break-words">
                <p className="font-medium">
                  {row.labels[locale] ?? t("untranslated")}
                </p>
                <p className="text-sm text-muted-foreground">{t(row.mode)}</p>
              </div>
              <Badge variant="secondary">{t(row.status)}</Badge>
              <IconButton
                icon={PencilEdit01Icon}
                label={t("edit")}
                disabled={pending || !permissions.offersWrite}
                onClick={(event) => {
                  openEditor("offer", event.currentTarget)
                  setOffer(row)
                  setOfferInput({
                    variantId: row.variantId,
                    status: row.status,
                    mode: row.mode,
                    labels: row.labels,
                  })
                }}
              />
              {permissions.pricingRead && (
                <IconButton
                  icon={Tag01Icon}
                  label={t("prices")}
                  disabled={pending}
                  onClick={() => start(() => showPricing(row.id))}
                />
              )}
              {permissions.offersDelete && !row.published && (
                <DeleteDraft
                  model={model}
                  name={row.labels[locale] ?? t("untranslated")}
                  remove={() =>
                    removeCommerce(
                      locale,
                      itemId,
                      "offer",
                      row.id,
                      row.revision
                    )
                  }
                />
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

          <CommerceDrawer
            model={model}
            kind="offer"
            title={offer ? t("editOffer") : t("newOffer")}
            saveLabel={t("saveOffer")}
            disabled={
              !permissions.offersWrite ||
              (Boolean(offer && offer.status !== "draft") &&
                !permissions.offersPublish)
            }
            onSave={() =>
              saveCommerce(locale, itemId, {
                kind: "offer",
                id: offer?.id ?? null,
                revision: offer?.revision ?? null,
                input: {
                  ...offerInput,
                  labels: cleanLabels(offerInput.labels),
                },
              })
            }
          >
            <OfferFields model={model} />
          </CommerceDrawer>
        </div>
      </CardContent>
    </Card>
  )
}
