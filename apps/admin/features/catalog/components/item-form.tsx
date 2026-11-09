"use client"
import { useState, useTransition, type FormEvent } from "react"
import Image from "next/image"
import { useLocale, useTranslations } from "@workspace/i18n"
import {
  ITEM_LIMITS,
  ITEM_STATUSES,
  type ItemView,
  type ItemInput,
  type ItemTranslation,
} from "@workspace/catalog/items"
import { PHYSICAL_MODES, type PhysicalMode } from "@workspace/catalog/variants"
import { Button } from "@workspace/ui/components/button"
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@workspace/ui/components/card"
import { Label } from "@workspace/ui/components/label"
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@workspace/ui/components/select"
import { Textarea } from "@workspace/ui/components/textarea"
import { TextField } from "@/components/forms/text-field"
import { useRouter } from "@/i18n/navigation"
import { routes } from "@/config/routes"
import { localeInfo } from "@/i18n/config"
import { MediaPicker } from "@/features/media/components/media-picker"
import { mediaItemPath } from "@/features/media/paths"
import type { MediaLabels } from "@/features/media/messages"
import { saveItem, removeItem, type ItemActionState } from "../actions"
import { ItemCategories } from "./item-categories"

const emptyTranslation = (): ItemTranslation => ({
  name: "",
  slug: "",
  description: "",
  seoTitle: "",
  seoDescription: "",
  imageAlt: "",
})
const editValues = ({
  status,
  imageId,
  translations,
}: ItemInput): ItemInput => ({
  status,
  imageId,
  translations,
})
export function ItemForm({
  item,
  contentLocales,
  mediaLabels,
  canWrite,
  canPublish,
  canDelete,
}: {
  item: ItemView | null
  contentLocales: readonly { value: string; label: string }[]
  mediaLabels: MediaLabels
  canWrite: boolean
  canPublish: boolean
  canDelete: boolean
}) {
  const t = useTranslations("Products"),
    locale = useLocale(),
    router = useRouter()
  const [preparation, setPreparation] = useState<PhysicalMode | null>(null)
  const [current, setCurrent] = useState(item)
  const [input, setInput] = useState<ItemInput>(() =>
    item
      ? editValues(item)
      : {
          status: "draft",
          imageId: null,
          translations: {},
        }
  )
  const [activeLocale, setActiveLocale] = useState(contentLocales[0]!.value)
  const [result, setResult] = useState<ItemActionState>({ status: "idle" })
  const [confirmDelete, setConfirmDelete] = useState(false),
    [pending, startTransition] = useTransition()
  const text = input.translations[activeLocale] ?? emptyTranslation()
  const updateText = (field: keyof ItemTranslation, value: string) =>
    setInput((previous) => ({
      ...previous,
      translations: {
        ...previous.translations,
        [activeLocale]: {
          ...(previous.translations[activeLocale] ?? emptyTranslation()),
          [field]: value,
        },
      },
    }))
  const readOnly =
    !canWrite ||
    pending ||
    Boolean(current?.status !== "draft" && current && !canPublish)
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    startTransition(async () => {
      const clean = {
        ...input,
        translations: Object.fromEntries(
          Object.entries(input.translations).filter(([, value]) =>
            Object.values(value).some((field) => field.trim())
          )
        ),
      }
      const next = await saveItem(
        locale,
        current?.id ?? null,
        current?.revision ?? null,
        clean
      )
      setResult(next)
      if (next.item) {
        setCurrent(next.item)
        setInput(editValues(next.item))
        if (!current)
          router.replace(
            `${routes.products}/${next.item.id}${preparation ? `?preparation=${preparation}` : ""}#product-sale`
          )
        else router.refresh()
      }
    })
  }
  return (
    <form onSubmit={submit} className="grid gap-6" aria-busy={pending}>
      {!item && (
        <Card>
          <CardHeader>
            <CardTitle>{t("preparation")}</CardTitle>
          </CardHeader>
          <CardContent>
            <div
              role="group"
              aria-label={t("preparation")}
              className="flex flex-wrap gap-2"
            >
              {PHYSICAL_MODES.map((mode) => (
                <Button
                  key={mode}
                  type="button"
                  variant={preparation === mode ? "default" : "outline"}
                  aria-pressed={preparation === mode}
                  disabled={readOnly}
                  onClick={() => setPreparation(mode)}
                >
                  {t(mode)}
                </Button>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(16rem,22rem)]">
        <Card>
          <CardHeader>
            <CardTitle>{t("content")}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid gap-5">
              <div className="grid gap-2">
                <Label htmlFor="item-language">{t("contentLanguage")}</Label>
                <Select
                  value={activeLocale}
                  onValueChange={(value) => {
                    if (value) setActiveLocale(value)
                  }}
                >
                  <SelectTrigger id="item-language">
                    <SelectValue>
                      {
                        contentLocales.find(
                          (item) => item.value === activeLocale
                        )?.label
                      }
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {contentLocales.map((item) => (
                      <SelectItem key={item.value} value={item.value}>
                        {item.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <p className="text-sm text-muted-foreground">
                {t("translationHelp")}
              </p>
              <div
                className="grid gap-5"
                dir={
                  localeInfo[activeLocale as keyof typeof localeInfo]
                    ?.direction ?? "ltr"
                }
              >
                <TextField
                  id="item-name"
                  label={t("name")}
                  value={text.name}
                  maxLength={ITEM_LIMITS.name}
                  disabled={readOnly}
                  onChange={(event) => updateText("name", event.target.value)}
                />
                <TextField
                  id="item-slug"
                  label={t("slug")}
                  description={t("slugHelp")}
                  value={text.slug}
                  maxLength={ITEM_LIMITS.slug}
                  disabled={
                    readOnly || current?.publishedLocales.includes(activeLocale)
                  }
                  onChange={(event) => updateText("slug", event.target.value)}
                />
                <div className="grid gap-2">
                  <Label htmlFor="item-description">
                    {t("contentDescription")}
                  </Label>
                  <Textarea
                    id="item-description"
                    value={text.description}
                    maxLength={ITEM_LIMITS.description}
                    disabled={readOnly}
                    onChange={(event) =>
                      updateText("description", event.target.value)
                    }
                  />
                </div>
                <details className="rounded-lg border p-3">
                  <summary className="cursor-pointer text-sm font-medium">
                    {t("searchAppearance")}
                  </summary>
                  <div className="mt-3 grid gap-4">
                    <TextField
                      id="item-seo-title"
                      label={t("seoTitle")}
                      description={t("seoHelp")}
                      value={text.seoTitle}
                      maxLength={ITEM_LIMITS.seoTitle}
                      disabled={readOnly}
                      onChange={(event) =>
                        updateText("seoTitle", event.target.value)
                      }
                    />
                    <TextField
                      id="item-seo-description"
                      label={t("seoDescription")}
                      value={text.seoDescription}
                      maxLength={ITEM_LIMITS.seoDescription}
                      disabled={readOnly}
                      onChange={(event) =>
                        updateText("seoDescription", event.target.value)
                      }
                    />
                  </div>
                </details>
                {input.imageId && (
                  <TextField
                    id="item-image-alt"
                    label={t("imageAlt")}
                    value={text.imageAlt}
                    maxLength={ITEM_LIMITS.imageAlt}
                    disabled={readOnly}
                    onChange={(event) =>
                      updateText("imageAlt", event.target.value)
                    }
                  />
                )}
              </div>
            </div>
          </CardContent>
        </Card>
        <div className="grid gap-6">
          <Card>
            <CardHeader>
              <CardTitle>{t("organization")}</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid gap-5">
                <div className="grid gap-2">
                  <Label htmlFor="item-status">{t("status")}</Label>
                  <Select
                    value={input.status}
                    disabled={readOnly || !canPublish}
                    onValueChange={(value) => {
                      if (ITEM_STATUSES.includes(value as ItemInput["status"]))
                        setInput((previous) => ({
                          ...previous,
                          status: value as ItemInput["status"],
                        }))
                    }}
                  >
                    <SelectTrigger id="item-status">
                      <SelectValue>{t(input.status)}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {ITEM_STATUSES.map((status) => (
                        <SelectItem key={status} value={status}>
                          {t(status)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-sm text-muted-foreground">
                    {t("publishHelp")}
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>{t("image")}</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid gap-3">
                {input.imageId ? (
                  <div className="relative aspect-square overflow-hidden rounded-lg border">
                    <Image
                      src={mediaItemPath(input.imageId)}
                      alt={text.imageAlt}
                      fill
                      sizes="22rem"
                      className="object-contain"
                      unoptimized
                    />
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    {t("noImage")}
                  </p>
                )}
                <MediaPicker
                  labels={mediaLabels}
                  field={{}}
                  disabled={readOnly}
                  direction={localeInfo[locale].direction}
                  onSelect={(image) =>
                    setInput((previous) => ({ ...previous, imageId: image.id }))
                  }
                />
                {input.imageId && (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={readOnly}
                    onClick={() =>
                      setInput((previous) => ({ ...previous, imageId: null }))
                    }
                  >
                    {t("clearImage")}
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
      {current && (
        <ItemCategories
          item={current}
          disabled={readOnly}
          onRevision={(revision) =>
            setCurrent((previous) =>
              previous ? { ...previous, revision } : previous
            )
          }
        />
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={readOnly}>
          {t(pending ? "saving" : "save")}
        </Button>
        {current && canDelete && (
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            onClick={() => setConfirmDelete(!confirmDelete)}
          >
            {t("delete")}
          </Button>
        )}
        <p
          role={
            result.status !== "idle" && result.status !== "saved"
              ? "alert"
              : "status"
          }
          className="text-sm"
        >
          {result.status !== "idle" && t(result.status)}
          {result.revalidationPending && <> {t("revalidationPending")}</>}
        </p>
      </div>
      {confirmDelete && current && (
        <div className="border-danger-border bg-danger text-danger-foreground grid justify-items-start gap-3 rounded-xl border p-4">
          <p>{t("deleteHelp")}</p>
          <Button
            type="button"
            variant="destructive"
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                const next = await removeItem(
                  locale,
                  current.id,
                  current.revision
                )
                setResult(next)
                if (next.status === "deleted") router.replace(routes.products)
              })
            }
          >
            {t("confirmDelete")}
          </Button>
        </div>
      )}
    </form>
  )
}
