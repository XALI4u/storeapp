"use client"
import { Cancel01Icon, Delete02Icon } from "@hugeicons/core-free-icons"
import { IconButton } from "@/components/icon-action"
import { useState, useTransition, type FormEvent } from "react"
import Image from "next/image"
import { useLocale, useTranslations } from "@workspace/i18n"
import {
  CATEGORY_LIMITS,
  CATEGORY_STATUSES,
  type CategoryView,
  type CategoryInput,
  type CategoryTranslation,
} from "@workspace/commerce/catalog/categories"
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
import {
  saveCategory,
  removeCategory,
  type CategoryActionState,
} from "../actions"
import { ParentPicker } from "./parent-picker"

const emptyTranslation = (): CategoryTranslation => ({
  name: "",
  slug: "",
  description: "",
  seoTitle: "",
  seoDescription: "",
  imageAlt: "",
})
const editValues = ({
  parentId,
  position,
  status,
  imageId,
  translations,
}: CategoryInput): CategoryInput => ({
  parentId,
  position,
  status,
  imageId,
  translations,
})
export function CategoryForm({
  category,
  parentId,
  contentLocales,
  mediaLabels,
  canWrite,
  canPublish,
  canDelete,
}: {
  category: CategoryView | null
  parentId: string | null
  contentLocales: readonly { value: string; label: string }[]
  mediaLabels: MediaLabels
  canWrite: boolean
  canPublish: boolean
  canDelete: boolean
}) {
  const t = useTranslations("Categories"),
    locale = useLocale(),
    router = useRouter()
  const [current, setCurrent] = useState(category)
  const [input, setInput] = useState<CategoryInput>(() =>
    category
      ? editValues(category)
      : {
          parentId,
          position: 0,
          status: "draft",
          imageId: null,
          translations: {},
        }
  )
  const [activeLocale, setActiveLocale] = useState(contentLocales[0]!.value)
  const [result, setResult] = useState<CategoryActionState>({ status: "idle" })
  const [confirmDelete, setConfirmDelete] = useState(false),
    [pending, startTransition] = useTransition()
  const text = input.translations[activeLocale] ?? emptyTranslation()
  const updateText = (field: keyof CategoryTranslation, value: string) =>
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
      const next = await saveCategory(
        locale,
        current?.id ?? null,
        current?.revision ?? null,
        clean
      )
      setResult(next)
      if (next.category) {
        setCurrent(next.category)
        setInput(editValues(next.category))
        if (!current) router.replace(`${routes.categories}/${next.category.id}`)
        else router.refresh()
      }
    })
  }
  return (
    <form onSubmit={submit} className="grid gap-6" aria-busy={pending}>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(16rem,22rem)]">
        <Card>
          <CardHeader>
            <CardTitle>{t("content")}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid gap-5">
              <div className="grid gap-2">
                <Label htmlFor="category-language">
                  {t("contentLanguage")}
                </Label>
                <Select
                  value={activeLocale}
                  onValueChange={(value) => {
                    if (value) setActiveLocale(value)
                  }}
                >
                  <SelectTrigger id="category-language">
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
                  id="category-name"
                  label={t("name")}
                  value={text.name}
                  maxLength={CATEGORY_LIMITS.name}
                  disabled={readOnly}
                  onChange={(event) => updateText("name", event.target.value)}
                />
                <TextField
                  id="category-slug"
                  label={t("slug")}
                  description={t("slugHelp")}
                  value={text.slug}
                  maxLength={CATEGORY_LIMITS.slug}
                  disabled={
                    readOnly || current?.publishedLocales.includes(activeLocale)
                  }
                  onChange={(event) => updateText("slug", event.target.value)}
                />
                <div className="grid gap-2">
                  <Label htmlFor="category-description">
                    {t("contentDescription")}
                  </Label>
                  <Textarea
                    id="category-description"
                    value={text.description}
                    maxLength={CATEGORY_LIMITS.description}
                    disabled={readOnly}
                    onChange={(event) =>
                      updateText("description", event.target.value)
                    }
                  />
                </div>
                <TextField
                  id="category-seo-title"
                  label={t("seoTitle")}
                  description={t("seoHelp")}
                  value={text.seoTitle}
                  maxLength={CATEGORY_LIMITS.seoTitle}
                  disabled={readOnly}
                  onChange={(event) =>
                    updateText("seoTitle", event.target.value)
                  }
                />
                <TextField
                  id="category-seo-description"
                  label={t("seoDescription")}
                  value={text.seoDescription}
                  maxLength={CATEGORY_LIMITS.seoDescription}
                  disabled={readOnly}
                  onChange={(event) =>
                    updateText("seoDescription", event.target.value)
                  }
                />
                {input.imageId && (
                  <TextField
                    id="category-image-alt"
                    label={t("imageAlt")}
                    value={text.imageAlt}
                    maxLength={CATEGORY_LIMITS.imageAlt}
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
                <ParentPicker
                  value={input.parentId}
                  disabled={readOnly}
                  onChange={(value) =>
                    setInput((previous) => ({ ...previous, parentId: value }))
                  }
                />
                <TextField
                  id="category-position"
                  label={t("position")}
                  description={t("positionHelp")}
                  type="number"
                  min={0}
                  step={1}
                  value={input.position}
                  disabled={readOnly}
                  onChange={(event) =>
                    setInput((previous) => ({
                      ...previous,
                      position:
                        event.target.value === ""
                          ? 0
                          : Number(event.target.value),
                    }))
                  }
                />
                <div className="grid gap-2">
                  <Label htmlFor="category-status">{t("status")}</Label>
                  <Select
                    value={input.status}
                    disabled={readOnly || !canPublish}
                    onValueChange={(value) => {
                      if (
                        CATEGORY_STATUSES.includes(
                          value as CategoryInput["status"]
                        )
                      )
                        setInput((previous) => ({
                          ...previous,
                          status: value as CategoryInput["status"],
                        }))
                    }}
                  >
                    <SelectTrigger id="category-status">
                      <SelectValue>{t(input.status)}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {CATEGORY_STATUSES.map((status) => (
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
                  onSelect={(image) =>
                    setInput((previous) => ({ ...previous, imageId: image.id }))
                  }
                />
                {input.imageId && (
                  <IconButton
                    icon={Cancel01Icon}
                    label={t("clearImage")}
                    disabled={readOnly}
                    onClick={() =>
                      setInput((previous) => ({ ...previous, imageId: null }))
                    }
                  />
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={readOnly}>
          {t(pending ? "saving" : "save")}
        </Button>
        {current && canDelete && (
          <IconButton
            icon={Delete02Icon}
            label={t("delete")}
            aria-expanded={confirmDelete}
            aria-controls={
              confirmDelete ? "category-delete-confirmation" : undefined
            }
            disabled={pending}
            onClick={() => setConfirmDelete(!confirmDelete)}
          />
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
        <div
          id="category-delete-confirmation"
          className="border-danger-border bg-danger text-danger-foreground grid justify-items-start gap-3 rounded-xl border p-4"
        >
          <p>{t("deleteHelp")}</p>
          <Button
            type="button"
            variant="destructive"
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                const next = await removeCategory(
                  locale,
                  current.id,
                  current.revision
                )
                setResult(next)
                if (next.status === "deleted") router.replace(routes.categories)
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
