"use client"
import { useState, useTransition } from "react"
import { useLocale, useTranslations } from "@workspace/i18n"
import { Button } from "@workspace/ui/components/button"
import { DrawerTrigger } from "@workspace/ui/components/drawer"
import { AdminDrawer } from "@/components/admin-drawer"
import { browseCategoryParents } from "../actions"

type Result = Awaited<ReturnType<typeof browseCategoryParents>>
export function ParentPicker({
  value,
  disabled,
  onChange,
  labels,
}: {
  labels?: {
    title: string
    description: string
    choose: string
    empty?: string
  }
  value: string | null
  disabled: boolean
  onChange: (id: string | null) => void
}) {
  const t = useTranslations("Categories"),
    locale = useLocale()
  const [open, setOpen] = useState(false),
    [result, setResult] = useState<Result | null>(null)
  const [pending, startTransition] = useTransition()
  const [selected, setSelected] = useState<string | null>(null)
  const load = (
    id: string | null,
    after: { position: number; id: string } | null = null
  ) =>
    startTransition(async () =>
      setResult(await browseCategoryParents(id, after))
    )
  const choose = (id: string | null, name: string) => {
    onChange(id)
    setSelected(name)
    setOpen(false)
  }
  const data = result?.ok ? result.data : null
  return (
    <div className="grid gap-2">
      <p className="text-sm font-medium">{labels?.title ?? t("parent")}</p>
      <AdminDrawer
        open={open}
        onOpenChange={(next) => {
          setOpen(next)
          if (next) load(value)
        }}
        title={labels?.title ?? t("parent")}
        description={labels?.description ?? t("parentDescription")}
        closeLabel={t("close")}
        trigger={
          <DrawerTrigger
            render={
              <Button type="button" variant="outline" disabled={disabled} />
            }
          >
            {selected ??
              (value ? t("changeParent") : (labels?.empty ?? t("root")))}
          </DrawerTrigger>
        }
      >
        <div className="grid gap-4" aria-busy={pending}>
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            onClick={() => load(null)}
          >
            {t("root")}
          </Button>
          {data && (
            <>
              <div className="flex flex-wrap gap-2">
                {data.parents.map((parent) => (
                  <Button
                    key={parent.id}
                    type="button"
                    variant="ghost"
                    disabled={pending}
                    onClick={() => load(parent.id)}
                  >
                    {parent.translations[locale]?.name ?? t("untranslated")}
                  </Button>
                ))}
              </div>
              <Button
                type="button"
                disabled={pending}
                onClick={() =>
                  choose(
                    data.parents.at(-1)?.id ?? null,
                    data.parents.at(-1)?.translations[locale]?.name ?? t("root")
                  )
                }
              >
                {labels?.choose ?? t("chooseParent")}
              </Button>
              {data.items.map((item) => (
                <Button
                  key={item.id}
                  type="button"
                  variant="outline"
                  disabled={pending}
                  onClick={() => load(item.id)}
                >
                  {item.translations[locale]?.name ?? t("untranslated")}
                </Button>
              ))}
              {data.next && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={pending}
                  onClick={() =>
                    load(data.parents.at(-1)?.id ?? null, data.next)
                  }
                >
                  {t("next")}
                </Button>
              )}
            </>
          )}
          {!result?.ok && result !== null && <p role="alert">{t("failed")}</p>}
          {pending && <p role="status">{t("loading")}</p>}
        </div>
      </AdminDrawer>
    </div>
  )
}
