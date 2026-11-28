"use client"
import { useState, useTransition } from "react"
import { useLocale, useTranslations } from "@workspace/i18n"
import {
  VARIANT_LIMITS,
  type Labels,
  type OptionBlueprint,
  type LibraryEntry,
} from "@workspace/commerce/catalog/variants"
import { Button } from "@workspace/ui/components/button"
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
} from "@workspace/ui/components/card"
import { Input } from "@workspace/ui/components/input"
import { Label } from "@workspace/ui/components/label"
import { Checkbox } from "@workspace/ui/components/checkbox"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui/components/select"
import { localeInfo, type Locale } from "@/i18n/config"
import { AdminDrawer } from "@/components/admin-drawer"
import {
  browseBlueprints,
  checkProductOptions,
  storeBlueprint,
} from "../library-actions"

type Group = OptionBlueprint["groups"][number]
const emptyGroup = (): Group => ({ labels: {}, values: [{}], selected: null })

export function BlueprintEditor({
  existing,
  standalone,
  itemId,
  initial,
  canWrite,
  languages,
}: {
  existing: { labels: Labels[]; more: boolean } | null
  itemId?: string
  standalone: boolean
  initial: Awaited<ReturnType<typeof browseBlueprints>>
  canWrite: boolean
  languages: readonly Locale[]
}) {
  const t = useTranslations("VariantLibrary"),
    locale = useLocale()
  const [groups, setGroups] = useState<Group[]>([]),
    [page, setPage] = useState(initial)
  const [language, setLanguage] = useState<Locale>(
    languages.find(
      (language) => initial.ok && language === initial.page.defaultLocale
    ) ?? locale
  )
  const [pending, start] = useTransition(),
    [notice, setNotice] = useState<
      | ""
      | "invalid"
      | "saved"
      | "forbidden"
      | "loadFailed"
      | "incompleteCombination"
    >("")
  const [selecting, setSelecting] = useState(standalone)
  const [combination, setCombination] = useState(false)
  const [open, setOpen] = useState(false)
  const [applied, setApplied] = useState<Group[]>([])
  const [editing, setEditing] = useState(standalone)
  function openPicker() {
    setGroups(applied)
    setCombination(applied.some((group) => group.selected !== null))
    setEditing(false)
    setSelecting(true)
    setNotice("")
    setOpen(true)
  }
  function apply() {
    start(async () => {
      if (groups.length) {
        const result = await checkProductOptions({ groups }, itemId)
        if (!result.ok) {
          setNotice(
            result.error === "incompleteCombination"
              ? "incompleteCombination"
              : result.error === "failed"
                ? "loadFailed"
                : result.error === "forbidden"
                  ? "forbidden"
                  : "invalid"
          )
          return
        }
      }
      setApplied(groups)
      setOpen(false)
    })
  }
  function change(next: Group[]) {
    setGroups(next)
    setNotice("")
  }
  function update(index: number, group: Group) {
    change(groups.map((old, i) => (i === index ? group : old)))
  }
  function editLabel(previous: Labels, text: string) {
    const next = { ...previous }
    if (text) next[language] = text
    else delete next[language]
    return next
  }
  function translated(labels: Labels) {
    return labels[locale] ?? Object.values(labels)[0] ?? t("unnamed")
  }
  function describe(entry: OptionBlueprint) {
    return entry.groups
      .map(
        (g) =>
          translated(g.labels) +
          " · " +
          (g.selected === null ? g.values : [g.values[g.selected]!])
            .map(translated)
            .join(" / ")
      )
      .join(" + ")
  }
  function choose(entry: LibraryEntry) {
    if (!page.ok) return
    const key = (labels: Labels) =>
      labels[page.page.defaultLocale]?.trim().normalize("NFC")
    const next = standalone ? [] : [...groups]
    for (const incoming of entry.groups) {
      const index = next.findIndex(
        (group) => key(group.labels) === key(incoming.labels)
      )
      const previous = next[index]
      if (!previous) {
        next.push(incoming)
        continue
      }
      const values = [...previous.values]
      for (const value of incoming.values) {
        if (!values.some((existing) => key(existing) === key(value)))
          values.push(value)
      }
      const selected =
        incoming.selected === null
          ? previous.selected
          : values.findIndex(
              (value) =>
                key(value) === key(incoming.values[incoming.selected!]!)
            )
      next[index] = { ...previous, values, selected }
    }
    const complete = next.every((g) => g.selected !== null)
    change(complete ? next : next.map((g) => ({ ...g, selected: null })))
    setEditing(standalone)
    setCombination(complete)
    setSelecting(false)
  }
  function load(after: string | null) {
    start(async () => setPage(await browseBlueprints(after)))
  }
  function save() {
    start(async () => {
      const result = await storeBlueprint({ groups })
      if (!result.ok) {
        setNotice(result.error === "forbidden" ? "forbidden" : "invalid")
        return
      }
      setNotice("saved")
      setPage(await browseBlueprints(null))
      if (standalone) {
        setGroups([])
        setCombination(false)
        setSelecting(true)
      }
    })
  }
  const controls = (
    <div className="grid gap-4">
      {!standalone && groups.length > 0 && !editing && (
        <div className="flex items-center justify-between gap-2 rounded-md border p-3">
          <span>{describe({ groups })}</span>
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              setEditing(true)
              setSelecting(false)
            }}
          >
            {t("edit")}
          </Button>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {canWrite && !selecting && (
          <Button
            type="button"
            variant="outline"
            aria-expanded={selecting}
            onClick={() => setSelecting(!selecting)}
          >
            {t("choose")}
          </Button>
        )}
        {canWrite && (
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setEditing(true)
              change([
                ...groups,
                { ...emptyGroup(), selected: combination ? 0 : null },
              ])
              setSelecting(false)
            }}
          >
            {t(groups.length && editing ? "addGroup" : "custom")}
          </Button>
        )}
      </div>
      {selecting && (
        <div className="grid gap-2">
          {page.ok &&
            page.page.items.map((entry) => (
              <div
                key={entry.id}
                className="flex flex-wrap items-center justify-between gap-2 border-b py-2"
              >
                {canWrite ? (
                  <Button
                    type="button"
                    disabled={pending}
                    variant="ghost"
                    className="h-auto w-full justify-start text-start whitespace-normal"
                    onClick={() => choose(entry)}
                  >
                    {describe(entry)}
                  </Button>
                ) : (
                  <span className="break-words">{describe(entry)}</span>
                )}
              </div>
            ))}
          {page.ok && !page.page.items.length && (
            <p className="text-muted-foreground">{t("empty")}</p>
          )}
          {!page.ok && <p role="alert">{t("loadFailed")}</p>}
          <div className="flex gap-2">
            {(!page.ok || page !== initial) && (
              <Button
                type="button"
                variant="outline"
                disabled={pending}
                onClick={() => load(null)}
              >
                {t("first")}
              </Button>
            )}
            {page.ok && page.page.next && (
              <Button
                type="button"
                variant="outline"
                disabled={pending}
                onClick={() => load(page.page.next)}
              >
                {t("next")}
              </Button>
            )}
          </div>
        </div>
      )}
      {groups.length > 0 && (
        <div className="flex items-center gap-2">
          <Checkbox
            id="variant-library-combination"
            checked={combination}
            onCheckedChange={(checked) => {
              setCombination(checked)
              change(
                groups.map((g) => ({
                  ...g,
                  selected: checked ? 0 : null,
                }))
              )
            }}
          />
          <Label htmlFor="variant-library-combination">
            {t("combination")}
          </Label>
        </div>
      )}
      {!editing &&
        combination &&
        groups.map((group, index) => (
          <div key={index} className="grid gap-2">
            <Label htmlFor={`choice-${index}`}>
              {translated(group.labels)}
            </Label>
            <Select
              value={String(group.selected)}
              onValueChange={(value) => {
                if (value !== null)
                  update(index, { ...group, selected: Number(value) })
              }}
            >
              <SelectTrigger id={`choice-${index}`}>
                <SelectValue>
                  {translated(group.values[group.selected!]!)}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {group.values.map((value, i) => (
                  <SelectItem key={i} value={String(i)}>
                    {translated(value)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ))}
      {editing && !!groups.length && (
        <fieldset
          disabled={pending || !canWrite}
          className="grid min-w-0 gap-4"
        >
          <div className="grid gap-2">
            <Label htmlFor="variant-library-language">{t("language")}</Label>
            <Select
              value={language}
              onValueChange={(value) => {
                if (value && languages.includes(value as Locale))
                  setLanguage(value as Locale)
              }}
            >
              <SelectTrigger id="variant-library-language">
                <SelectValue>{localeInfo[language].label}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {languages.map((l) => (
                  <SelectItem key={l} value={l}>
                    {localeInfo[l].label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {groups.map((g, i) => (
            <fieldset key={i} className="grid gap-3 rounded-lg border p-3">
              <legend className="px-1 font-medium">
                {t("group", { n: i + 1 })}
              </legend>
              <Label>
                {t("groupName")}
                <Input
                  dir={localeInfo[language].direction}
                  value={g.labels[language] ?? ""}
                  maxLength={VARIANT_LIMITS.name}
                  onChange={(e) =>
                    update(i, {
                      ...g,
                      labels: editLabel(g.labels, e.target.value),
                    })
                  }
                />
              </Label>
              {g.values.map((value, j) => (
                <div key={j} className="flex flex-wrap items-center gap-2">
                  {combination && (
                    <input
                      type="radio"
                      name={`variant-library-selection-${i}`}
                      aria-label={t("useValue", { n: j + 1 })}
                      checked={g.selected === j}
                      onChange={() => update(i, { ...g, selected: j })}
                    />
                  )}
                  <Label className="min-w-0 flex-1">
                    {t("value", { n: j + 1 })}
                    <Input
                      dir={localeInfo[language].direction}
                      value={value[language] ?? ""}
                      maxLength={VARIANT_LIMITS.name}
                      onChange={(e) =>
                        update(i, {
                          ...g,
                          values: g.values.map((v, n) =>
                            n === j ? editLabel(v, e.target.value) : v
                          ),
                        })
                      }
                    />
                  </Label>
                  {g.values.length > 1 && (
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() =>
                        update(i, {
                          ...g,
                          values: g.values.filter((_, n) => n !== j),
                          selected:
                            g.selected === null
                              ? null
                              : g.selected === j
                                ? 0
                                : g.selected > j
                                  ? g.selected - 1
                                  : g.selected,
                        })
                      }
                    >
                      {t("removeValue")}
                    </Button>
                  )}
                </div>
              ))}
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => update(i, { ...g, values: [...g.values, {}] })}
                >
                  {t("addValue")}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    change(groups.filter((_, n) => n !== i))
                    if (groups.length === 1) setCombination(false)
                  }}
                >
                  {t("removeGroup")}
                </Button>
              </div>
            </fieldset>
          ))}
          <Button
            type="button"
            className="w-fit"
            variant={standalone ? "default" : "outline"}
            disabled={pending}
            onClick={save}
          >
            {t("saveLibrary")}
          </Button>
        </fieldset>
      )}
      {notice && <p role="status">{t(notice)}</p>}
    </div>
  )
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t(standalone ? "ready" : "options")}</CardTitle>
      </CardHeader>
      <CardContent>
        {existing && existing.labels.length > 0 && (
          <p className="mb-2 text-sm text-muted-foreground">
            {new Intl.ListFormat(locale).format(
              existing.labels.map(translated)
            )}
            {existing.more && "…"}
          </p>
        )}
        {standalone ? (
          controls
        ) : (
          <div className="grid gap-2">
            {applied.length > 0 && (
              <>
                <input
                  type="hidden"
                  name="blueprint"
                  value={JSON.stringify({ groups: applied })}
                />
                <span className="text-sm">{describe({ groups: applied })}</span>
              </>
            )}
            {canWrite && (
              <Button
                type="button"
                variant="outline"
                className="w-fit"
                onClick={openPicker}
              >
                {t(applied.length ? "edit" : "chooseOptions")}
              </Button>
            )}
            <AdminDrawer
              open={open}
              onOpenChange={setOpen}
              busy={pending}
              title={t("options")}
              closeLabel={t("close")}
              footer={
                <Button type="button" disabled={pending} onClick={apply}>
                  {t("apply")}
                </Button>
              }
            >
              {controls}
            </AdminDrawer>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
