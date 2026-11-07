"use client"
import { useActionState, useState } from "react"
import type { SettingField } from "@workspace/theme-contract/definition"
import { MediaPicker } from "@/features/media/components/media-picker"
import type { MediaLabels } from "@/features/media/messages"
import { Button } from "@workspace/ui/components/button"
import { Input } from "@workspace/ui/components/input"
import { Label } from "@workspace/ui/components/label"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui/components/select"
import {
  saveTheme,
  activateTheme,
  retryRevalidation,
  initializeThemes,
  type ThemeActionState,
} from "../actions"

export type ThemeField = {
  key: string
  label: string
  description?: string
  value: string
} & (
  | { kind: "color" }
  | { kind: "choice"; options: readonly { value: string; label: string }[] }
  | {
      kind: "image"
      options: readonly { value: string; label: string }[]
      constraints: Pick<
        Extract<SettingField, { kind: "image" }>,
        "minWidth" | "minHeight" | "aspectRatio"
      >
      labels: MediaLabels
      direction: "ltr" | "rtl"
      selectedLabel?: string
    }
)

function ImageSetting({
  field,
  id,
  name,
  helpId,
  disabled,
}: {
  field: Extract<ThemeField, { kind: "image" }>
  id: string
  name: string
  helpId?: string
  disabled: boolean
}) {
  const [value, setValue] = useState(field.value)
  const [selected, setSelected] = useState(field.selectedLabel)
  const options = value.startsWith("media:")
    ? [...field.options, { value, label: selected ?? field.labels.choose }]
    : field.options
  return (
    <div className="flex flex-wrap items-center gap-2">
      <input type="hidden" name={name} value={value} />
      <Select
        items={options}
        value={value}
        onValueChange={(next) => {
          if (next !== null) setValue(next)
        }}
        disabled={disabled}
      >
        <SelectTrigger id={id} aria-describedby={helpId}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            {options.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
      <MediaPicker
        labels={field.labels}
        field={field.constraints}
        direction={field.direction}
        disabled={disabled}
        onSelect={(item) => {
          setValue(`media:${item.id}`)
          setSelected(item.name)
        }}
      />
    </div>
  )
}
export type ThemeLabels = Record<
  | "activate"
  | "pending"
  | "save"
  | "conflict"
  | "invalid"
  | "incompatible"
  | "saved"
  | "savedPending"
  | "failed"
  | "retry",
  string
>
export function InitializeThemeForm({
  label,
  labels,
}: {
  label: string
  labels: ThemeLabels
}) {
  const [state, action, pending] = useActionState(initializeThemes, "idle")
  return (
    <form action={action} className="grid justify-items-start gap-3">
      <Button type="submit" disabled={pending}>
        {pending ? labels.pending : label}
      </Button>
      {state !== "idle" && <p role="status">{labels[state]}</p>}
    </form>
  )
}
function MutationForm({
  id,
  revision,
  labels,
  fields,
  activate,
  disabled,
}: {
  id: string
  revision: number
  labels: ThemeLabels
  fields?: readonly ThemeField[]
  activate?: boolean
  disabled?: boolean
}) {
  const [state, action, pending] = useActionState<ThemeActionState, FormData>(
    activate ? activateTheme : saveTheme,
    "idle"
  )
  return (
    <form action={action} className="grid justify-items-start gap-3">
      <input type="hidden" name="theme" value={id} />
      <input type="hidden" name="revision" value={revision} />
      {fields && (
        <fieldset
          key={revision}
          disabled={pending}
          className="grid w-full gap-4"
        >
          {fields.map((field) => {
            const inputId = `${id}-setting-${field.key}`
            const name = `setting:${field.key}`
            const helpId = field.description ? `${inputId}-help` : undefined
            return (
              <div key={field.key} className="grid gap-2">
                <Label htmlFor={inputId}>{field.label}</Label>
                {field.kind === "color" ? (
                  <Input
                    id={inputId}
                    name={name}
                    type="color"
                    defaultValue={field.value}
                    aria-describedby={helpId}
                    required
                  />
                ) : field.kind === "image" ? (
                  <ImageSetting
                    field={field}
                    id={inputId}
                    name={name}
                    helpId={helpId}
                    disabled={pending}
                  />
                ) : (
                  <Select
                    name={name}
                    items={field.options}
                    defaultValue={field.value}
                    disabled={pending}
                  >
                    <SelectTrigger id={inputId} aria-describedby={helpId}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {field.options.map((option) => (
                          <SelectItem key={option.value} value={option.value}>
                            {option.label}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                )}
                {field.description && (
                  <p id={helpId} className="text-sm text-muted-foreground">
                    {field.description}
                  </p>
                )}
              </div>
            )
          })}
        </fieldset>
      )}
      <Button
        type="submit"
        variant={activate ? "outline" : "default"}
        disabled={pending || disabled}
      >
        {pending ? labels.pending : activate ? labels.activate : labels.save}
      </Button>
      {state !== "idle" && (
        <p role="status" className="text-sm">
          {labels[state]}
        </p>
      )}
    </form>
  )
}

export function ThemeForm({
  active,
  compatible,
  ...props
}: {
  id: string
  revision: number
  fields: readonly ThemeField[]
  labels: ThemeLabels
  active: boolean
  compatible: boolean
}) {
  const { fields, ...common } = props
  return (
    <div className="grid gap-4">
      {fields.length > 0 && <MutationForm {...common} fields={fields} />}
      {!active && <MutationForm {...common} activate disabled={!compatible} />}
    </div>
  )
}

export function RevalidationForm({ labels }: { labels: ThemeLabels }) {
  const [state, action, pending] = useActionState(retryRevalidation, "idle")
  return (
    <form action={action} className="grid justify-items-start gap-3">
      <Button variant="outline" type="submit" disabled={pending}>
        {pending ? labels.pending : labels.retry}
      </Button>
      {state !== "idle" && <p role="status">{labels[state]}</p>}
    </form>
  )
}
